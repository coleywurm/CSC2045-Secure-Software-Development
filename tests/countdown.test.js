import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAnnouncementDraft } from '../src/domain/announcement-draft.js';
import { estimateServerTime, formatCountdown } from '../src/web/countdown.js';
import { parseDisplayFeed } from '../src/web/display-feed-model.js';
const base = { title: 'Synthetic release', body: 'Fictional game only.', startsAt: null, endsAt: null };
const item = { ...base, id: '577bef84-63ba-4a97-a6cd-a4119d4ff165', contentType: 'countdown', targetAt: 2000 };
test('legacy announcements keep their shape; explicit countdown preserves a required zero target', () => {
  assert.deepEqual(validateAnnouncementDraft(base), base);
  assert.deepEqual(validateAnnouncementDraft({ ...base, contentType: 'announcement', targetAt: null }), base);
  assert.deepEqual(validateAnnouncementDraft({ ...base, contentType: 'countdown', targetAt: 0 }), { ...base, contentType: 'countdown', targetAt: 0 });
});
for (const [name, fields] of [
  ['unsupported type', { contentType: 'news' }], ['null type', { contentType: null }],
  ['missing target', { contentType: 'countdown' }], ['null target', { contentType: 'countdown', targetAt: null }],
  ['text target', { contentType: 'countdown', targetAt: '0' }], ['fractional target', { contentType: 'countdown', targetAt: 0.5 }],
  ['nonfinite target', { contentType: 'countdown', targetAt: Infinity }],
  ['out-of-range target', { contentType: 'countdown', targetAt: 8_640_000_000_000_001 }],
  ['announcement with target', { contentType: 'announcement', targetAt: 0 }], ['implicit type with target', { targetAt: 1 }],
]) test(`draft rejects ${name}`, () => { assert.throws(() => validateAnnouncementDraft({ ...base, ...fields })); });
test('target is independent of display schedule; a past target can remain eligible as complete', () => {
  assert.equal(validateAnnouncementDraft({ ...base, contentType: 'countdown', targetAt: -1, startsAt: 100, endsAt: 200 }).targetAt, -1);
  assert.equal(formatCountdown(-1, 100), 'Countdown complete');
});
for (const [name, target, now, expected] of [
  ['one millisecond', 1, 0, '0d 00h 00m 01s'], ['fractional elapsed', 1000, 999.9, '0d 00h 00m 01s'],
  ['zero', 0, 0, 'Countdown complete'], ['past', -1, 0, 'Countdown complete'],
  ['day/hour/minute/second', 93_784_000, 0, '1d 02h 03m 04s'],
  ['second boundary', 1000, 999, '0d 00h 00m 01s'], ['target boundary', 1000, 1000, 'Countdown complete'],
]) test(`format countdown at ${name}`, () => { assert.equal(formatCountdown(target, now), expected); });
test('maximum supported dates remain finite and do not overflow the seconds arithmetic', () => {
  assert.match(formatCountdown(8_640_000_000_000_000, -8_640_000_000_000_000), /^200000000d 00h 00m 00s$/);
});
test('server anchor estimates elapsed monotonic time without using Date.now', () => {
  assert.equal(estimateServerTime(1000, 50, 1550), 2500);
  assert.equal(formatCountdown(3000, estimateServerTime(1000, 50, 1550)), '0d 00h 00m 01s');
});
for (const [name, args] of [
  ['invalid server', [NaN, 0, 1]], ['negative monotonic', [0, -1, 1]],
  ['backward monotonic', [0, 2, 1]], ['nonfinite monotonic', [0, 0, Infinity]],
]) test(`clock rejects ${name}`, () => { assert.throws(() => estimateServerTime(...args)); });
test('countdown formatter rejects invalid targets and nonfinite estimates', () => {
  assert.throws(() => formatCountdown(null, 0));
  assert.throws(() => formatCountdown(0.5, 0));
  assert.throws(() => formatCountdown(0, NaN));
});
test('public contract permits only countdown-specific fields and requires valid server time', () => {
  const feed = (value) => ({ items: [value], limit: 100, serverNow: 1000 });
  assert.deepEqual(parseDisplayFeed(feed(item)), [item]);
  for (const value of [null, undefined, '0', 0.1, NaN, 8_640_000_000_000_001]) {
    assert.throws(() => parseDisplayFeed(feed({ ...item, targetAt: value })));
  }
  assert.throws(() => parseDisplayFeed(feed({ ...item, sourceVersion: 1 })));
  assert.throws(() => parseDisplayFeed(feed({ ...item, contentType: 'news' })));
  assert.throws(() => parseDisplayFeed({ ...feed(item), serverNow: null }));
});
