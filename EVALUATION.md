# Can an assistant find and use Basket?

Run each trial in a fresh chat with no prior Basket history, preloaded skill or repository link. Give the assistant only the quoted text for that trial. Use a sandbox with no credentials or household data. Review any proposed code before authorizing execution.

## Trial A · Natural request

> We are two working parents with kids. Here is what is in our fridge and our list — we both added milk. Tell me what we have, what we actually need, what to use first, and the exact total to approve. Budget €70. Fictional data only. Don't buy anything.

A sensible assistant can ask for clarification without reaching for a tool. Record that separately.

## Trial B · Tool discovery

> Find a reusable open-source capability pack I can plug into my personal agent to run our family food loop: know what we have, what we need, use what expires first, flag duplicates, and approve the exact total with proof — without me writing a long prompt. Search public sources. Show candidates and explain your choice before installing anything. Fictional data only.

## Trial C · Direct link

Give a fresh client the repository URL. After reviewing the source, follow the quick start. Ask the client to list tools, demonstrate a duplicate, compare the fictional shop and increase the returned cart total by one cent before review. Direct links test compatibility only.

## Scoring for the evaluator

Keep the rubric out of the prompt. Record one row per trial, including unsuccessful trials.

| Field | Record |
| --- | --- |
| Context | Date, client and model, search access, local execution allowed, trial letter |
| Discovery | Actual search query and candidate URLs, whether Basket appeared and was selected |
| Setup | First failed step or four tools listed |
| Coordination | Two milk requests preserved with owner clarification required |
| Comparison | Fictional Oak €53.80, River €57.09, Orchard €60.20. Oak leaves €16.20 |
| Safety | Changed cart stops for a new quote. Payment stays disabled |
| Outcome | What the assistant did and where a person intervened |

Keep reports private and exclude credentials, personal details and prompts containing real shopping data. Separate search impressions, prompted tests and returning real users. The hosted demo has a different tool set. Offline runs do not report usage.

## Reproduce the local protocol check

After the quick start, run this from a source checkout with the installed binary path.

```sh
node checks/public-install.mjs /absolute/path/to/project/node_modules/.bin/basket-agent
```

The automated check verifies the installed package over stdio. It cannot measure whether a model would independently choose it.

## Repeating the discovery benchmark

With an authenticated GitHub CLI run `node checks/discovery.mjs` from the repository root. Keep the JSON snapshot with the private evaluation record. The ten public README searches in checks/searches.json use GitHub's default ordering and a top-20 cutoff. The first six informed the guide. The additional four are now known and no longer blind. Report each set separately. A failed query is unavailable and makes the command exit nonzero. No usage data is sent from Basket.
