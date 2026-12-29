#!/usr/bin/env node
import { demo } from './demo.mjs'
import { tools, run } from './tools.mjs'
import { moduleMenu } from './access.mjs'
const menu = { uri: 'basket://modules', name: 'Weekly modules', mimeType: 'application/json' }
const print = (x) => console.log(JSON.stringify(x))
const versions = ['2025-11-25', '2025-06-18', '2025-03-26']
function rpc(line) {
  let id = null
  const fail = (code, message) => print({ jsonrpc: '2.0', id, error: { code, message } })
  try {
    const req = JSON.parse(line)
    if (req?.jsonrpc !== '2.0' || typeof req.method !== 'string')
      return fail(-32600, 'Invalid request')
    if (!Object.hasOwn(req, 'id')) return
    id = req.id
    const ok = (result) => print({ jsonrpc: '2.0', id, result })
    switch (req.method) {
      case 'initialize':
        return ok({
          protocolVersion: versions.includes(req.params?.protocolVersion)
            ? req.params.protocolVersion
            : versions[0],
          serverInfo: { name: 'basket-agent', version: '0.4.0' },
          capabilities: { tools: {}, resources: {} },
        })
      case 'resources/list':
        return ok({ resources: [menu] })
      case 'resources/read':
        return req.params?.uri === menu.uri
          ? ok({
              contents: [
                { uri: menu.uri, mimeType: menu.mimeType, text: JSON.stringify(moduleMenu()) },
              ],
            })
          : fail(-32002, 'Resource not found')
      case 'ping':
        return ok({})
      case 'tools/list':
        return ok({ tools })
      case 'tools/call': {
        try {
          const data = run(req.params?.name, req.params?.arguments)
          return ok({
            structuredContent: data,
            content: [{ type: 'text', text: JSON.stringify(data) }],
          })
        } catch (e) {
          return ok({ isError: true, content: [{ type: 'text', text: e.message }] })
        }
      }
      default:
        return fail(-32601, 'Unknown method')
    }
  } catch {
    return fail(-32700, 'Parse error')
  }
}
const MAX_INPUT_BYTES = 1024 * 1024
async function* cappedLines() {
  let buf = '',
    bytes = 0,
    overflow = false
  for await (const chunk of process.stdin.setEncoding('utf8')) {
    let rest = chunk
    while (rest) {
      const i = rest.indexOf('\n'),
        part = i < 0 ? rest : rest.slice(0, i)
      if (!overflow) {
        bytes += Buffer.byteLength(part)
        if (bytes > MAX_INPUT_BYTES) {
          overflow = true
          buf = ''
        } else buf += part
      }
      if (i < 0) break
      yield overflow ? null : buf.replace(/\r$/, '')
      buf = ''
      bytes = 0
      overflow = false
      rest = rest.slice(i + 1)
    }
  }
  if (overflow) yield null
  else if (buf) yield buf
}
const command = process.argv[2]
if (command === 'mcp') {
  for await (const line of cappedLines()) {
    if (line === null)
      print({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Input too large' } })
    else if (line.trim()) rpc(line)
  }
} else {
  try {
    if (command === 'modules') print(moduleMenu())
    else if (command === 'manifest') print((await import('./catalogue.mjs')).catalogue())
    else if (command === 'fixture') print(demo())
    else if (command === 'tools') print(tools)
    else {
      let body = '',
        bodyBytes = 0
      if (!process.stdin.isTTY || command !== 'demo_shop') {
        for await (const chunk of process.stdin.setEncoding('utf8')) {
          bodyBytes += Buffer.byteLength(chunk)
          if (bodyBytes > MAX_INPUT_BYTES) throw Error('input_too_large')
          body += chunk
        }
      }
      let args
      try {
        args = command === 'demo_shop' && !body.trim() ? {} : JSON.parse(body)
      } catch {
        throw Error('invalid_input')
      }
      print(run(command, args))
    }
  } catch (e) {
    print({ error: e.message, may_pay: false })
    process.exitCode = 1
  }
}
