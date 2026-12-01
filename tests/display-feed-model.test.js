import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDisplayFeed } from '../src/web/display-feed-model.js';
import { DRAFT_LIMITS } from '../src/domain/announcement-draft.js';

const item = { id: '577bef84-63ba-4a97-a6cd-a4119d4ff165', title: 'Synthetic title', body: 'Synthetic body', startsAt: null, endsAt: null };
const feed = (items = [item]) => ({ items, limit: 100, serverNow: 100 });
test('empty feed and valid cloned public projection preserve literal text, newlines and zero', () => {
  assert.deepEqual(parseDisplayFeed(feed([])), []);
  const raw = { ...item, body: '<script>fictional</script>\nSecond line.', startsAt: 0, endsAt: 1 };
  const result = parseDisplayFeed(feed([raw]));
  assert.deepEqual(result, [raw]);
  assert.notEqual(result[0], raw);
});
test('client bounds match saved announcement limits including maximum UTC date range', () => {
  const raw = { ...item, title: 'T'.repeat(DRAFT_LIMITS.title), body: 'B'.repeat(DRAFT_LIMITS.body),
    startsAt: -8_640_000_000_000_000, endsAt: 8_640_000_000_000_000 };
  assert.deepEqual(parseDisplayFeed(feed([raw])), [raw]);
  assert.throws(() => parseDisplayFeed(feed([{ ...raw, title: raw.title + 'T' }])));
  assert.throws(() => parseDisplayFeed(feed([{ ...raw, body: raw.body + 'B' }])));
});
for (const [name, value] of [
  ['null', null], ['array', []], ['missing items', { limit: 100, serverNow: 100 }],
  ['missing limit', { items: [], serverNow: 100 }], ['wrong limit', { items: [], limit: 101, serverNow: 100 }],
  ['non-array items', { items: {}, limit: 100, serverNow: 100 }],
  ['missing server time', { items: [], limit: 100 }],
  ['null server time', { ...feed(), serverNow: null }],
  ['invalid server time', { ...feed(), serverNow: NaN }],
  ['private root field', { ...feed(), drafts: [] }],
  ['over-cap list', feed(Array(101).fill(item))],
]) {
  test(`feed rejects ${name}`, () => { assert.throws(() => parseDisplayFeed(value)); });
}
for (const [name, value] of [
  ['null item', null], ['array item', []], ['private metadata', { ...item, version: 1 }],
  ['internal numeric ID', { ...item, id: 1 }], ['invalid public ID', { ...item, id: '../staff' }],
  ['empty title', { ...item, title: ' ' }], ['non-text body', { ...item, body: {} }],
  ['null byte', { ...item, body: 'A\u0000B' }], ['missing schedule', { id: item.id, title: 'T', body: 'B' }],
  ['fractional date', { ...item, startsAt: 0.1 }], ['string date', { ...item, startsAt: '0' }],
  ['out-of-range date', { ...item, endsAt: 8_640_000_000_000_001 }],
  ['non-finite date', { ...item, endsAt: NaN }], ['reversed window', { ...item, startsAt: 2, endsAt: 1 }],
  ['empty window', { ...item, startsAt: 0, endsAt: 0 }],
]) {
  test(`whole feed fails closed for ${name}`, () => { assert.throws(() => parseDisplayFeed(feed([value]))); });
}
test('invalid later item rejects the feed rather than accepting a partial list', () => {
  const invalid = { ...item, id: '00000000-63ba-4a97-a6cd-a4119d4ff165', body: '' };
  assert.throws(() => parseDisplayFeed(feed([item, invalid])));
});
test('duplicate IDs reject the entire feed; a hundred unique items remain supported', () => {
  assert.throws(() => parseDisplayFeed(feed([item, { ...item }])));
  const items = Array.from({ length: 100 }, (_, i) => ({ ...item, id: `${i.toString(16).padStart(8, '0')}-63ba-4a97-a6cd-a4119d4ff165` }));
  assert.equal(parseDisplayFeed(feed(items)).length, 100);
});
