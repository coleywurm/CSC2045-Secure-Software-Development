import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DisplayEligibilityClock } from '../src/web/display-feed-model.js';
const windowed = (startsAt = null, endsAt = null) => Object.freeze({ id: 'synthetic', startsAt, endsAt });
test('schedule clock needs an explicit trusted server sample, never a viewer calendar', () => {
  assert.throws(() => new DisplayEligibilityClock().bounds(0), TypeError);
  const c = new DisplayEligibilityClock(); c.observe(1000, 0, 0);
  assert.deepEqual(c.bounds(500), { earliest: 1500, latest: 1500 });
});
test('exact inclusive start and exclusive end; null and zero remain real values', () => {
  const c = new DisplayEligibilityClock(); c.observe(0, 0, 0);
  assert.equal(c.filter([windowed(0, 1)], 0).length, 1);
  assert.equal(c.filter([windowed(0, 1)], 1).length, 0);
  assert.equal(c.filter([windowed(null, 0)], 1).length, 0);
  assert.equal(c.filter([windowed(null, null)], 2).length, 1);
});
test('request uncertainty refuses overlapping boundaries instead of trusting arrival time', () => {
  const c = new DisplayEligibilityClock(); c.observe(1000, 0, 3000);
  assert.deepEqual(c.bounds(3000), { earliest: 1000, latest: 4000 });
  assert.equal(c.filter([windowed(null, 2000)], 3000).length, 0);
  assert.equal(c.filter([windowed(2000, null)], 3000).length, 0);
  assert.equal(c.filter([windowed(1000, 4001)], 3000).length, 1);
});
test('older delayed samples cannot roll back known expiry bounds', () => {
  const c = new DisplayEligibilityClock(); c.observe(1000, 0, 0);
  assert.equal(c.filter([windowed(null, 2000)], 3000).length, 0);
  c.observe(1000, 3000, 3000);
  assert.deepEqual(c.bounds(3000), { earliest: 1000, latest: 4000 });
  assert.equal(c.filter([windowed(null, 2000)], 3000).length, 0);
});
test('legitimate republished extended schedules work without permanent ID tombstones', () => {
  const c = new DisplayEligibilityClock(); c.observe(1000, 0, 0);
  assert.equal(c.filter([windowed(null, 2000)], 3000).length, 0);
  c.observe(4000, 3000, 3000);
  assert.equal(c.filter([windowed(null, 8000)], 3000).length, 1);
});
test('fractional monotonic uncertainty rounds outward even near maximum UTC timestamp', () => {
  const max = 8640000000000000;
  const c = new DisplayEligibilityClock(); c.observe(max - 10, 1000, 1000.1);
  assert.deepEqual(c.bounds(1000.2), { earliest: max - 10, latest: max - 8 });
  assert.equal(c.filter([windowed(null, max - 8)], 1000.2).length, 0);
});
for (const server of [-8640000000000000, -1, 0, 8640000000000000]) {
  test(`full supported UTC sample ${server} and unbounded content remain finite`, () => {
    const c = new DisplayEligibilityClock(); c.observe(server, 0, 0);
    assert.equal(c.filter([windowed(null, null)], 3000).length, 1);
    assert.ok(Number.isFinite(c.bounds(3000).latest));
  });
}
test('invalid server samples/request bounds fail closed', () => {
  for (const args of [[null, 0, 0], [NaN, 0, 0], [1.5, 0, 0], [8640000000000001, 0, 0], [0, -1, 0], [0, 10, 9], [0, 0, Infinity]]) {
    assert.throws(() => new DisplayEligibilityClock().observe(...args), TypeError);
  }
});
test('backward or nonfinite monotonic readings are rejected even after an earlier read', () => {
  const c = new DisplayEligibilityClock(); c.observe(0, 0, 0); c.bounds(100);
  assert.throws(() => c.bounds(99), TypeError);
  assert.throws(() => c.observe(0, 0, 99), TypeError);
  assert.throws(() => c.bounds(Infinity), TypeError);
});
test('filter preserves raw snapshot identity, entered order and schedules without mutation', () => {
  const c = new DisplayEligibilityClock(); c.observe(1000, 0, 0);
  const a = windowed(null, 3000), b = windowed(null, 1500), d = windowed(1000, null);
  const source = Object.freeze([a, b, d]); const before = JSON.stringify(source);
  assert.deepEqual(c.filter(source, 1000), [a, d]); assert.equal(c.filter(source, 1000)[0], a);
  assert.equal(JSON.stringify(source), before);
});
test('invalid schedules and unbounded input lists are rejected', () => {
  const c = new DisplayEligibilityClock(); c.observe(1000, 0, 0);
  for (const items of [null, Array(101).fill(windowed()), [null], [{ startsAt: 0 }], [windowed(2, 1)], [windowed(0, 0)]]) {
    assert.throws(() => c.filter(items, 0), TypeError);
  }
});
