import test from 'node:test';
import assert from 'node:assert/strict';
import { validateInformationData } from '../src/web/information-data.js';
import { validateAnnouncementDraft } from '../src/domain/announcement-draft.js';
import { parseDisplayFeed } from '../src/web/display-feed-model.js';
const hours = { rows: [{ label: 'Mon–Thu', hours: '12–8 PM' }, { label: 'Friday', hours: 'Closed' }] };
const rules = { rules: ['Respect all players.', 'Ask staff for help.'] };
const base = { title: 'Sample information', body: 'Synthetic display text.', startsAt: null, endsAt: null };
const id = '577bef84-63ba-4a97-a6cd-a4119d4ff165';
test('hours/rules normalize plain text without parsing times or changing order; outputs are copied', () => {
  const result = validateInformationData('hours', { rows: [{ label: ' Closed day ', hours: ' Closed ' }, ...hours.rows] });
  assert.deepEqual(result.rows[0], { label: 'Closed day', hours: 'Closed' });
  assert.deepEqual(result.rows.slice(1), hours.rows); assert.notEqual(result.rows[1], hours.rows[0]);
  assert.deepEqual(validateInformationData('rules', rules), rules);
  assert.deepEqual(validateInformationData('rules', { rules: ['<script>fictional</script>'] }), { rules: ['<script>fictional</script>'] });
});
for (const [name, kind, data] of [
  ['unknown type', 'news', hours], ['missing hours', 'hours', null], ['empty rows', 'hours', { rows: [] }],
  ['eight rows', 'hours', { rows: Array(8).fill(hours.rows[0]) }], ['row extra field', 'hours', { rows: [{ ...hours.rows[0], private: true }] }],
  ['missing label', 'hours', { rows: [{ hours: 'Closed' }] }], ['blank label', 'hours', { rows: [{ label: ' ', hours: 'Closed' }] }],
  ['nontext hours', 'hours', { rows: [{ label: 'Mon', hours: 12 }] }], ['long label', 'hours', { rows: [{ label: 'L'.repeat(41), hours: 'Closed' }] }],
  ['long hours', 'hours', { rows: [{ label: 'Mon', hours: 'H'.repeat(81) }] }], ['nested array row', 'hours', { rows: [[]] }],
  ['sparse hours', 'hours', { rows: Array(1) }], ['sparse rules', 'rules', { rules: Array(1) }],
  ['root extra fields', 'hours', { ...hours, now: 1 }], ['empty rules', 'rules', { rules: [] }], ['seven rules', 'rules', { rules: Array(7).fill('Rule') }],
  ['nonarray rules', 'rules', { rules: 'Not a list' }], ['nontext rule', 'rules', { rules: [{}] }], ['blank rule', 'rules', { rules: [' '] }],
  ['long rule', 'rules', { rules: ['R'.repeat(121)] }], ['null byte', 'rules', { rules: ['A\u0000B'] }], ['rules extra fields', 'rules', { ...rules, role: 'publisher' }],
]) test(`structured data rejects ${name}`, () => { assert.throws(() => validateInformationData(kind, data)); });
test('maximum supported counts and field lengths are accepted, not silently truncated', () => {
  assert.equal(validateInformationData('hours', { rows: Array.from({ length: 7 }, () => ({ label: 'L'.repeat(40), hours: 'H'.repeat(80) })) }).rows.length, 7);
  assert.equal(validateInformationData('rules', { rules: Array(6).fill('R'.repeat(120)) }).rules.length, 6);
});
for (const [kind, data] of [['hours', hours], ['rules', rules]]) {
  test(`${kind} draft and public contract accept only matching structured shape and bounded introduction`, () => {
    const draft = { ...base, contentType: kind, contentData: data };
    assert.deepEqual(validateAnnouncementDraft(draft), draft);
    const feed = (value) => ({ items: [value], limit: 100, serverNow: 100 });
    assert.deepEqual(parseDisplayFeed(feed({ ...draft, id })), [{ ...draft, id }]);
    assert.throws(() => validateAnnouncementDraft({ ...draft, targetAt: 0 }));
    assert.throws(() => validateAnnouncementDraft({ ...draft, body: 'B'.repeat(241) }));
    assert.throws(() => parseDisplayFeed(feed({ ...draft, id, body: 'B'.repeat(241) })));
    assert.throws(() => parseDisplayFeed(feed({ ...draft, id, targetAt: null })));
    assert.throws(() => parseDisplayFeed(feed({ ...draft, id, version: 1 })));
    assert.throws(() => validateAnnouncementDraft({ ...draft, contentData: kind === 'hours' ? rules : hours }));
    assert.deepEqual(validateAnnouncementDraft({ ...draft, body: 'B'.repeat(240) }).body, 'B'.repeat(240));
  });
}
test('legacy types reject hidden structured data rather than storing or displaying it', () => {
  assert.throws(() => validateAnnouncementDraft({ ...base, contentData: rules }));
  assert.throws(() => validateAnnouncementDraft({ ...base, contentType: 'countdown', targetAt: 0, contentData: rules }));
  assert.throws(() => parseDisplayFeed({ items: [{ ...base, id, contentData: rules }], limit: 100, serverNow: 100 }));
});
