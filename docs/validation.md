# Basket validation · 27 December 2026

Base [248499e](https://github.com/bradfer/basket-agent/commit/248499e116acb1c760208c8586fb07a15f9736f0) installs [0.4.0 at c54763d](https://github.com/bradfer/basket-agent/tree/c54763ddc28ef191fd8f8c485b0dc3b9fc0520ae). All trials use fictional households. These engineering checks measure compatibility and search visibility only.

## Finding Basket

[Raw queries, page sizes and ranks](validation-search.json) were recorded through the GitHub repository search connector, default ordering, public README search, first 20 results, before this README experiment. Each query ran once. The connector does not certify index completeness. Frozen cohorts can be replayed using an authenticated GitHub CLI with `node checks/discovery.mjs --validation`. Preserve the original ten separately. Record unavailable queries separately from misses.

| Cohort | Found | Observations |
| --- | --- | --- |
| Original ten | 3/10 | Weekly grocery shopping 18th, family grocery 7th, weekly shop with supermarket 8th. Earlier snapshot 2/10. |
| Five feature-specific queries | 4/5 | Family shopping with stock 1st. Fridge with weekly shop and household policy with grocery both 2nd. Use first with grocery 10th. |
| Ten broad queries | 0/10 | Includes fridge inventory MCP and grocery shopping agent. |
| Named positive control | 1/1 | Exclude from discovery rates. |

The later cohorts are exploratory and use vocabulary chosen by the maintainers. A change in rank cannot be attributed to a README edit without further evidence. Repeat after the new description is indexed. Keep host selection and completion results in a separate [trial record](agent-trials.md). No authenticated Agensi result yet.

## Installing and switching hosts

Two prior anonymous archive jobs succeeded on [the release branch](https://github.com/bradfer/basket-agent/actions/runs/52051649920) and [main](https://github.com/bradfer/basket-agent/actions/runs/52052136322). Each checked the four tools, module resource, host imports and owner review. To verify online installation use the reviewed README URL in an empty directory. The automated push job tests the public archive with Node 22. Node 22 and 24 regression jobs additionally test a locally packed archive.

For repeatability, the local trial packed the pinned source from GitHub after checking all 54 package files against the pin. On Linux, Node 24.24.0 and Python MCP SDK 1.29.0, two batches of five independent source/target pairs each installed with lifecycle scripts disabled, offline and with fresh caches. [Twenty installs passed](validation-installs.json). Median time through first fictional demo was 0.432 seconds, excluding download, Python startup and human setup. No reliability extrapolation to other machines.

The source CLI and target Python SDK agreed over 20 MCP sessions including restarts. They escalated duplicate milk requests, preserved the €53.80 plan, handled exact review and stopped changed price, equal-price swap, wrong household and stale revision. Payment was refused. The second batch also transferred a fictional staple subset and four weeks of counts between separate Node hosts. All five pairs reproduced the suggestions after new consent and refused old-owner authority, wrong household, stale policy version, withdrawn consent and newly excluded milk. This is host-enforced test behaviour. No real identity verification, private credential transfer, app installation, model selection or live merchant access was tested.

### Repeat the offline trial

Use a reviewed checkout of the pinned commit to create the tarball. Run the test from the validation checkout with a Python environment containing mcp==1.29.0, Node and npm. Use a unique temporary location for the archive.

~~~sh
# In the pinned checkout
npm pack --offline --ignore-scripts --pack-destination /path/to/empty-directory
# In the validation checkout
python3 checks/portable.py /path/to/empty-directory/bradfer-basket-agent-0.4.0.tgz 5
~~~

The Python SDK is optional test tooling, never a runtime dependency. The script executes an installed package, so use trusted code only. The public download job also runs the Node transfer check across separate processes in a single installation. It does not run the Python matrix.

## Next decision

Use fresh representative agents with no repository link for the natural and assisted trials before supplying a link. Record no-tool choices as such. Test the same weekly shop after host transfer, requiring fresh credentials and checking for policy leakage. Count successful uncoached completion separately from protocol success. No user data is needed.
