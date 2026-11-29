import test from 'node:test';
import assert from 'node:assert/strict';
import { isWithinDisplayWindow } from '../src/domain/display-window.js';

// Explicit UTC timestamps make these examples independent of the host timezone.
const start = Date.parse('2026-11-30T17:00:00Z');
const end = Date.parse('2026-11-30T18:00:00Z');

const cases = [
  ['before the start is hidden', { startsAt: start, endsAt: end }, start - 1, false],
  ['the exact start is included', { startsAt: start, endsAt: end }, start, true],
  ['inside the window is included', { startsAt: start, endsAt: end }, start + 1, true],
  ['the instant before the end is included', { startsAt: start, endsAt: end }, end - 1, true],
  ['the exact end is excluded', { startsAt: start, endsAt: end }, end, false],
  ['after the end is hidden', { startsAt: start, endsAt: end }, end + 1, false],
  ['null bounds are unrestricted', { startsAt: null, endsAt: null }, start, true],
  ['omitted bounds are unrestricted', {}, start, true],
  ['start-only content waits for its start', { startsAt: start }, start - 1, false],
  ['start-only content can remain eligible', { startsAt: start }, end + 1, true],
  ['end-only content is eligible before expiry', { endsAt: end }, start, true],
  ['end-only content expires at its end', { endsAt: end }, end, false],
  ['a zero-length window is invalid', { startsAt: start, endsAt: start }, start, false],
  ['an end before the start is invalid', { startsAt: end, endsAt: start }, start, false],
  ['timestamp zero is a real boundary, not an omitted value', { endsAt: 0 }, 0, false],
  ['negative timestamps are valid instants', { startsAt: -1000, endsAt: 0 }, -500, true],
];
for (const [name, window, now, expected] of cases) {
  test(name, () => assert.equal(isWithinDisplayWindow(window, now), expected));
}

for (const [name, value] of [
  ['NaN', NaN], ['positive infinity', Infinity], ['negative infinity', -Infinity],
  ['string', '2026-11-30T17:00:00Z'], ['boolean', true], ['object', {}],
  ['out-of-range timestamp', 9e15],
]) {
  test(`invalid ${name} start fails closed`, () => {
    assert.equal(isWithinDisplayWindow({ startsAt: value }, start), false);
  });
  test(`invalid ${name} end fails closed`, () => {
    assert.equal(isWithinDisplayWindow({ endsAt: value }, start), false);
  });
  test(`invalid ${name} current time fails closed`, () => {
    assert.equal(isWithinDisplayWindow({}, value), false);
  });
}

for (const [name, value] of [['null', null], ['array', []], ['string', 'schedule']]) {
  test(`invalid ${name} window fails closed`, () => {
    assert.equal(isWithinDisplayWindow(value, start), false);
  });
}

test('default current time comes from a controllable clock', (t) => {
  t.mock.method(Date, 'now', () => start);
  assert.equal(isWithinDisplayWindow({ startsAt: start, endsAt: end }), true);
});

test('the rule does not mutate its input', () => {
  const window = Object.freeze({ startsAt: start, endsAt: end });
  assert.equal(isWithinDisplayWindow(window, start), true);
  assert.deepEqual(window, { startsAt: start, endsAt: end });
});
