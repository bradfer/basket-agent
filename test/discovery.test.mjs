import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const evalData = JSON.parse(
  readFileSync(new URL("../evals/discovery-requests.json", import.meta.url)),
);

test("discovery eval has 30 requests across six categories", () => {
  assert.equal(evalData.requests.length, 30);
  const counts = {};
  for (const r of evalData.requests) counts[r.category] = (counts[r.category] ?? 0) + 1;
  assert.deepEqual(Object.values(counts).sort(), [5, 5, 5, 5, 5, 5]);
  assert.equal(evalData.simulated, true);
  for (const r of evalData.requests) {
    if (r.category === "out-of-scope") assert.equal(r.expectedActivation, false);
    else assert.equal(r.expectedActivation, true);
  }
});

test("discovery docs exist and README links resolve", () => {
  const docs = [
    "ai-grocery-shopping-assistant",
    "grocery-shopping-mcp-server",
    "grocery-shopping-agent-skill",
    "shared-family-shopping-list",
    "pantry-inventory",
    "household-memory",
    "shopping-agent-guardrails",
    "ireland-grocery-shopping",
    "discovery-audit",
  ];
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  for (const doc of docs) {
    assert.ok(existsSync(new URL(`../docs/${doc}.md`, import.meta.url)), doc);
    assert.ok(readme.includes(`docs/${doc}.md`), `README links ${doc}`);
  }
  assert.ok(readme.includes("Looking for a technical co-maintainer"));
});
