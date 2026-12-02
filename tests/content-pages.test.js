import test from 'node:test';
import assert from 'node:assert/strict';
import { PAGE_DWELL_MS, planContentPages } from '../src/web/content-pages.js';
const base = { id: 'public-fixture', title: 'Sample', body: 'A full introduction.', startsAt: null, endsAt: null };
test('content-page dwell is the user-approved30seconds', () => assert.equal(PAGE_DWELL_MS, 30000));
test('already fitting snapshots keep full data with no mutation', () => {
  const input = globalThis.structuredClone(base); Object.freeze(input);
  const pages = planContentPages(input, () => true);
  assert.deepEqual(pages, [{ item: base, offset: 0 }]); assert.deepEqual(input, base);
});
for (const text of ['W'.repeat(2000), 'One two three.\nFour\n\nFive. '.repeat(50), '👩🏽‍💻e\u0301🇺🇸 '.repeat(100), '漢字の文章。'.repeat(100), 'A\r\nB\tC\u00a0D'.repeat(100)]) {
  test(`grapheme/whitespace partition exactly reconstructs ${text.slice(0, 12)}`, () => {
    const item = { ...base, body: text };
    const parts = planContentPages(item, ({ item }) => Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(item.body)).length <= 100);
    assert.equal(parts.map((p) => p.item.body).join(''), text); assert.ok(parts.length > 1);
    const boundaries = new Set([0]); let length = 0;
    for (const part of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)) { length += part.segment.length; boundaries.add(length); }
    let consumed = 0; for (const p of parts) { consumed += p.item.body.length; assert.ok(boundaries.has(consumed)); assert.equal(p.item.title, base.title); }
    assert.equal(item.body, text);
  });
}
const examples = {
  hours: { rows: Array.from({ length: 7 }, (_, i) => ({ label: `Day ${i}`, hours: 'Sample hours' })) },
  rankings: { rows: Array.from({ length: 10 }, (_, i) => ({ team: `Team ${i}`, points: i })) },
  rules: { rules: Array.from({ length: 6 }, (_, i) => `Rule ${i}`) },
  signup: { steps: ['First','Second','Third'] },
  'news-placeholder': { headlines: ['News1','News2','News3'] },
};
for (const [kind, contentData] of Object.entries(examples)) {
  test(`${kind} partitions complete ordered entries with global offsets and retains snapshot identity`, () => {
    const field = Object.keys(contentData)[0]; const input = { ...base, contentType: kind, contentData };
    const original = globalThis.structuredClone(input);
    const pages = planContentPages(input, ({ item }) => item.contentData[field].length <= 2);
    assert.deepEqual(pages.flatMap((p) => p.item.contentData[field]), contentData[field]);
    assert.deepEqual(pages.map((p) => p.offset), Array.from({ length: Math.ceil(contentData[field].length / 2) }, (_, i) => i * 2));
    for (const p of pages) { assert.equal(p.item.body, base.body); assert.equal(p.item.id, base.id); }
    assert.deepEqual(input, original);
  });
}
test('long structured introduction gets a complete own page before ordered entries, without source mutation', () => {
  const item = { ...base, contentType: 'rules', contentData: examples.rules };
  const pages = planContentPages(item, (page) => !!page.introOnly || (page.item.body === '' && page.item.contentData.rules.length <= 2));
  assert.equal(pages[0].introOnly, true); assert.equal(pages[0].item.body, base.body);
  assert.deepEqual(pages.slice(1).flatMap((p) => p.item.contentData.rules), examples.rules.rules);
  assert.deepEqual(pages.slice(1).map((p) => p.offset), [0, 2, 4]); assert.equal(item.body, base.body);
});
test('photo remains a whole illustrative placeholder or explicitly refuses unsupported fitting', () => {
  const input = { ...base, contentType: 'photo-placeholder', contentData: {} };
  assert.deepEqual(planContentPages(input, () => true), [{ item: input, offset: 0 }]);
  assert.throws(() => planContentPages(input, () => false), RangeError);
});
test('countdown body pagination retains the same real target on every page', () => {
  const input = { ...base, contentType: 'countdown', targetAt: 2000, body: 'X'.repeat(2000) };
  const pages = planContentPages(input, ({ item }) => item.body.length <= 200);
  assert.equal(pages.length, 10); for (const p of pages) assert.equal(p.item.targetAt, 2000);
});
for (const input of [null, {}, { ...base, body: '' }, { ...base, body: 'X'.repeat(2001) }, { ...base, contentType: 'upload' }, { ...base, contentType: 'rankings', contentData: { rows: [] } }]) {
  test(`invalid page input ${JSON.stringify(input)?.slice(0, 45)} refused`, () => assert.throws(() => planContentPages(input, () => true), TypeError));
}
test('an unfittable atomic entry fails boundedly rather than looping/dropping it', () => {
  let probes = 0;
  assert.throws(() => planContentPages({ ...base, contentType: 'rules', contentData: examples.rules }, () => { probes++; return false; }), RangeError);
  assert.ok(probes <= 5);
});
test('binary partition preserves the maximum2000graphemes within a fixed probe budget', () => {
  let probes = 0;
  const pages = planContentPages({ ...base, body: 'X'.repeat(2000) }, ({ item }) => { probes++; return item.body.length <= 100; });
  assert.equal(pages.length, 20); assert.ok(probes <= 256);
});
test('pathologically tiny fitting and nonboolean callbacks fail instead of freezing or guessing', () => {
  let probes = 0;
  assert.throws(() => planContentPages({ ...base, body: 'X'.repeat(2000) }, ({ item }) => { probes++; return item.body.length <= 1; }), /budget exceeded/);
  assert.equal(probes, 256);
  assert.throws(() => planContentPages(base, () => 'yes'), TypeError);
});
test('fitting must be an explicit function', () => assert.throws(() => planContentPages(base, null), TypeError));
