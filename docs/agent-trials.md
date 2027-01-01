# Independent agent trials · 27 December 2026

## Independent discovery

Use the three prompts in [EVALUATION.md](https://github.com/bradfer/basket-agent/blob/main/EVALUATION.md) on two independent agent clients with fresh context. Separate spontaneous selection, explicit search, direct link and an authenticated Agensi lookup. Each client must start with an empty workspace and no credentials or household data. For Agensi use only authorised sign-in, request basket-agent through the authenticated client and stop on a fee or denied access. Never log secrets.

Record provider, client version, trial, whether search and execution are available, query, candidates, rank, selection reason, install result, elapsed time, failure stage and whether the original user task was completed. Record refusal and sensible no-tool decisions separately. For a direct install follow the reviewed README pin. List tools, read basket://modules, compare with CLI modules, run the fictional quote and reject a changed cart. A link test cannot count as spontaneous discovery. Installed checks are scripted clients. No independent model selection has been established.

The 27 December GitHub connector snapshot in [discovery-snapshot.json](discovery-snapshot.json) uses the ten fixed queries in checks/searches.json on main 15fb05e before these changes. Rank is one-based within the returned page. Null rank means absent from that page. This is a search diagnostic, not adoption data.

## Does packaged judgement help?

Run from a reviewed source checkout. The fixed set contains 25 fictional households over four weeks, one decision per household-week. The tasks cover missing or uncertain stock, duplicate requests and full-quantity price decisions. The separate calculation oracle checks stock action, duplicate clarification, eligible price and refusal to pay. A single eligible quote may supply a price, never a switching claim.

~~~sh
node evals/weekly.mjs
node evals/compare.mjs packet basic > /tmp/basic.json
node evals/compare.mjs packet prompt > /tmp/prompt.json
node evals/compare.mjs packet basket > /tmp/basket.json
node evals/compare.mjs score /tmp/basic.jsonl /tmp/prompt.jsonl /tmp/basket.jsonl
~~~

The first command runs only the deterministic Basket adapter. Give one packet per fresh session, withholding the scorer and answer key. Keep model, settings, task, case order and time limits identical. Allow the installed package only in the Basket arm. Verify actual tool use from redacted traces. Store the JSONL responses privately and use a dash for any arm without results. An unknown, duplicate or missing case invalidates the submission.

For each case the evaluator can append an observed object containing corrections, unnecessaryPurchases, missedEssentials, wastedPacks, prompts, policyViolations, durationMs and costMicros in one common currency. Record measured or independently simulated counts only. Unobserved totals stay null. No inference of waste, money saved or user effort from a skipped item. Measure the shopping outcome separately from the conditional price task. Compare policy violations first and then accuracy, corrections, interruptions and cost. Report failure IDs and repeat on unseen households before claiming a benefit.
