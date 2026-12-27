"""Synthetic interoperability test. Install mcp==1.29.0 separately in the test environment."""
import asyncio
import copy
import json
import os
import subprocess
import sys
import tempfile
import time
from importlib.metadata import version
from pathlib import Path

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from pydantic import AnyUrl


def require(condition, label):
    if not condition:
        raise ValueError(label)


def cli(binary, command, args=None):
    result = subprocess.run([str(binary), command], input=json.dumps(args or {}),
                            capture_output=True, text=True, timeout=15, check=True)
    return json.loads(result.stdout)


async def call(client, tool, args):
    r = await client.call_tool(tool, args)
    require(not r.isError and r.structuredContent is not None, tool)
    require(r.structuredContent == json.loads(r.content[0].text), 'representation mismatch')
    require(r.structuredContent['may_pay'] is False, 'authority drift')
    return r.structuredContent


async def trial(source, target):
    # Only normalised fictional requests, policy, quotes and cart cross installs.
    fixture = cli(source, 'fixture')
    requests = {'requests': [dict(actor=a, requestId=a, id='whole-milk', pack='2L', qty=1)
                             for a in ['parent-a', 'parent-b']]}
    merged = cli(source, 'merge_requests', requests)
    require(merged['status'] == 'needs_owner_resolution', 'duplicate not escalated')
    # Separate fixture models an owner choosing two packs.
    plan = cli(source, 'plan_my_shop', fixture)
    require(plan['status'] == 'owner_review' and plan['recommendation']['total'] == 5380, 'plan')
    frozen = json.dumps(dict(**fixture, cart=plan['recommendation']))
    for attempt in range(2):
        args = json.loads(frozen)
        params = StdioServerParameters(command=str(target), args=['mcp'])
        async with stdio_client(params) as (reader, writer), ClientSession(reader, writer) as client:
            info = await client.initialize()
            require(info.serverInfo.version == '0.4.0', 'version')
            listing = (await client.list_tools()).tools
            require(len(listing) == 4 and all(x.annotations.readOnlyHint for x in listing), 'tools')
            resources = (await client.list_resources()).resources
            require(any(str(r.uri) == 'basket://modules' for r in resources), 'resource')
            data = await client.read_resource(AnyUrl('basket://modules'))
            menu = json.loads(data.contents[0].text)
            require(menu == cli(source, 'modules') and len(menu['modules']) == 11, 'menu')
            require(await call(client, 'merge_requests', requests) == merged, 'duplicate drift')
            require(await call(client, 'plan_my_shop', fixture) == plan, 'quote drift')
            require((await call(client, 'review_my_shop', args))['status'] == 'matches_for_review', 'match')
            for field in ['total', 'swap', 'revision', 'household']:
                changed = copy.deepcopy(args)
                if field == 'total':
                    changed['cart']['total'] += 1
                elif field == 'swap':
                    changed['cart']['lines'][0]['sku'] = 'unapproved'
                elif field == 'revision':
                    changed['policy']['revision'] += 1
                else:
                    changed['policy']['household'] = 'other'
                result = await call(client, 'review_my_shop', changed)
                require(result['status'] == 'stop_and_requote', field)
            require((await client.call_tool('pay', {})).isError, 'payment')
            require(cli(source, 'review_my_shop', args)['status'] == 'matches_for_review', 'return trip')
    return info.protocolVersion


def main(archive, pairs):
    require(0 < pairs <= 50, 'pairs')
    results = []
    with tempfile.TemporaryDirectory(prefix='basket cross client ') as tmp:
        for index in range(pairs):
            clients = []
            for role in ['source', 'target']:
                home = Path(tmp) / str(index) / role
                home.mkdir(parents=True)
                env = dict(os.environ, HOME=str(home), npm_config_cache=str(home / 'cache'),
                           npm_config_userconfig=os.devnull, NODE_PATH='')
                start = time.monotonic()
                subprocess.run(['npm', 'install', '--ignore-scripts', '--no-fund', '--no-audit',
                                '--offline', str(archive)], cwd=home, env=env,
                               check=True, timeout=60, stdout=subprocess.PIPE)
                binary = home / 'node_modules' / '.bin' / 'basket-agent'
                result = cli(binary, 'demo_shop')
                require(result['simulation'] and result['recommendation']['total'] == 5380, 'demo')
                results.append(round(time.monotonic()-start, 3))
                clients.append(binary)
            transfer = Path(__file__).resolve().with_name('transfer.mjs')
            payload = subprocess.check_output(['node', transfer, 'source'], cwd=clients[0].parents[2], timeout=15)
            subprocess.check_output(['node', transfer, 'target'], cwd=clients[1].parents[2], input=payload, timeout=15)
            protocol = asyncio.run(asyncio.wait_for(trial(*clients), timeout=60))
    print(json.dumps(dict(sdk=version('mcp'), protocol=protocol, installs=len(results),
                          pairs=pairs, sessions=pairs*2, installToDemoSeconds=results)))


if __name__ == '__main__':
    main(Path(sys.argv[1]).resolve(strict=True), int(sys.argv[2]) if len(sys.argv)>2 else 5)
