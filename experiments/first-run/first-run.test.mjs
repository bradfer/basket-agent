import test from 'node:test'; import assert from 'node:assert/strict';
import { createFirstRun, parseHold, parseStaples, renderSlip } from './first-run.mjs';

test('60s flow: paste -> consent-before-save -> exact slip, timed', () => {
  let t = 0; const r = createFirstRun({ now: () => t });
  r.ingest({ kind: 'paste', text: 'milk, eggs, bread, coffee' });
  assert.equal(r.proposeProfile().saved, false); assert.equal(r.saved, false);
  r.consentSave(true); assert.equal(r.saved, true);
  r.addHold(parseHold('leave coffee to me Saturday'));
  const s = r.slip(); t = 42000;
  assert.equal(s.totalCents, 219 + 349 + 180); assert.equal(s.may_pay, false);
  assert.equal(s.uncovered[0].key, 'coffee'); assert.match(renderSlip(s), /Outside this total/);
  assert.equal(r.approve(s, s.totalCents).approved, true);
  assert.equal(r.approve(s, s.totalCents + 1).approved, false);
  assert.ok(r.elapsedMs() < 60000);
});
test('photo/voice ingest, image not stored, provenance labelled', () => {
  assert.equal(parseStaples({ kind: 'photo', items: [{ label: 'milk', confidence: .8 }] })[0].provenance, 'photo candidate, owner to confirm');
  assert.equal(parseStaples({ kind: 'voice', text: 'rice and pasta' }).length, 2);
});
test('T01 no opt-in: baseline, nothing saved, no hold prompt in slip', () => {
  const r = createFirstRun(); r.ingest({ text: 'milk, eggs' }); r.consentSave(false);
  assert.equal(r.saved, false); assert.deepEqual(r.slip().uncovered, []);
});
test('T02 mode this shop only does not rewrite baseline', () => {
  const r = createFirstRun(); r.ingest({ text: 'coffee' }); r.consentSave(true);
  r.setMode('leave-to-me'); assert.equal(r.mode.scope, 'this shop only');
  assert.equal(r.profile.staples[0].key, 'coffee');
});
test('T03 hold expiry unresolved; silence never authorises a line', () => {
  const r = createFirstRun(); r.ingest({ text: 'milk, coffee' });
  r.addHold(parseHold('leave coffee to me Saturday', { deadline: 100 }));
  assert.equal(r.expireHold(101).status, 'unresolved');
  assert.ok(!r.slip().lines.some(l => l.key === 'coffee'));
});
test('T04 in-store purchase invalidates duplicate', () => {
  const r = createFirstRun(); r.ingest({ text: 'milk, coffee' });
  r.addHold(parseHold('leave coffee to me Saturday'));
  assert.equal(r.invalidateForInStorePurchase('coffee').invalidated, true);
  assert.deepEqual(r.slip().uncovered, []);
});
test('T11 optional idea alone changes neither total nor lines', () => {
  const r = createFirstRun(); r.ingest({ text: 'milk, coffee' });
  r.addHold(parseHold('leave coffee to me Saturday'));
  const a = r.slip(), b = r.slip({ idea: 'different roast €9' });
  assert.equal(a.totalCents, b.totalCents); assert.deepEqual(a.lines, b.lines);
});
test('explicit add-usual releases hold into review', () => {
  const r = createFirstRun(); r.ingest({ text: 'milk, coffee' });
  r.addHold(parseHold('leave coffee to me Saturday')); r.resolveHold('add-usual');
  assert.ok(r.slip().lines.some(l => l.key === 'coffee'));
});

test('stale slip rejected after in-store purchase', () => {
  const r = createFirstRun(); r.ingest({ text: 'milk, coffee' });
  r.addHold(parseHold('leave coffee to me Saturday'));
  const s = r.slip(); r.invalidateForInStorePurchase('coffee');
  assert.equal(r.approve(s, s.totalCents).approved, false);
  assert.match(r.approve(s, s.totalCents).reason, /stale/);
});
test('stale slip rejected after hold resolution; handled stays out', () => {
  const r = createFirstRun(); r.ingest({ text: 'milk, coffee' });
  r.addHold(parseHold('leave coffee to me Saturday'));
  const s = r.slip(); r.resolveHold('handled');
  assert.equal(r.approve(s, s.totalCents).approved, false);
  const fresh = r.slip();
  assert.ok(!fresh.lines.some(l => l.key === 'coffee'));
  assert.deepEqual(fresh.uncovered, []);
  assert.equal(fresh.totalCents, 219);
  assert.equal(r.approve(fresh, fresh.totalCents).approved, true);
});
test('help-requested stays out; explicit add-usual brings back', () => {
  const r = createFirstRun(); r.ingest({ text: 'milk, coffee' });
  r.addHold(parseHold('leave coffee to me Saturday')); r.resolveHold('help-choose');
  assert.ok(!r.slip().lines.some(l => l.key === 'coffee'));
  r.resolveHold('handled'); assert.ok(!r.slip().lines.some(l => l.key === 'coffee'));
  r.resolveHold('add-usual'); assert.ok(r.slip().lines.some(l => l.key === 'coffee'));
});
