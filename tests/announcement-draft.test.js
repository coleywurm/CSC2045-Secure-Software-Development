import test from 'node:test';
import assert from 'node:assert/strict';
import { DRAFT_LIMITS, validateAnnouncementDraft } from '../src/domain/announcement-draft.js';

const valid = { title: 'Lab hours', body: 'Fictional demo announcement.' };

test('valid input is trimmed, normalized and not mutated', () => {
  const input = Object.freeze({ title: ' Lab hours ', body: ' Demo text. ' });
  assert.deepEqual(validateAnnouncementDraft(input), {
    title: 'Lab hours', body: 'Demo text.', startsAt: null, endsAt: null,
  });
  assert.equal(input.title, ' Lab hours ');
});

test('exact configured text limits are accepted', () => {
  const input = { title: 'a'.repeat(DRAFT_LIMITS.title), body: 'b'.repeat(DRAFT_LIMITS.body) };
  assert.equal(validateAnnouncementDraft(input).title.length, DRAFT_LIMITS.title);
  assert.equal(validateAnnouncementDraft(input).body.length, DRAFT_LIMITS.body);
});

for (const field of ['title', 'body']) {
  for (const [label, value] of [
    ['missing', undefined], ['null', null], ['number', 123], ['object', {}],
    ['empty', ''], ['whitespace', ' \n '], ['NUL', 'a\u0000b'],
    ['over limit', 'x'.repeat(DRAFT_LIMITS[field] + 1)],
    ['padding over limit', ' '.repeat(DRAFT_LIMITS[field]) + 'x'],
  ]) {
    test(`${field} rejects ${label}`, () => {
      assert.throws(() => validateAnnouncementDraft({ ...valid, [field]: value }));
    });
  }
}

for (const [label, value] of [['null', null], ['array', []], ['text', 'draft']]) {
  test(`rejects ${label} instead of a draft object`, () => {
    assert.throws(() => validateAnnouncementDraft(value), TypeError);
  });
}

for (const field of ['id', 'published', 'createdAt', 'unexpected']) {
  test(`caller cannot supply ${field}`, () => {
    assert.throws(() => validateAnnouncementDraft({ ...valid, [field]: true }), TypeError);
  });
}

for (const field of ['startsAt', 'endsAt']) {
  for (const [label, value] of [
    ['ISO string', '2026-12-01T20:30:00Z'], ['NaN', NaN], ['infinity', Infinity],
    ['fraction', 1.5], ['boolean', true], ['outside date range', 8_640_000_000_000_001],
  ]) {
    test(`${field} rejects ${label}`, () => {
      assert.throws(() => validateAnnouncementDraft({ ...valid, [field]: value }), TypeError);
    });
  }
}

for (const [label, schedule] of [
  ['equal bounds', { startsAt: 100, endsAt: 100 }],
  ['reversed bounds', { startsAt: 200, endsAt: 100 }],
]) {
  test(`rejects ${label}`, () => {
    assert.throws(() => validateAnnouncementDraft({ ...valid, ...schedule }), RangeError);
  });
}

test('zero, negative instants, unbounded schedules and date extrema are accepted', () => {
  for (const schedule of [
    { startsAt: -100, endsAt: 0 }, { startsAt: 0, endsAt: null },
    { startsAt: null, endsAt: 100 },
    { startsAt: -8_640_000_000_000_000, endsAt: 8_640_000_000_000_000 },
  ]) {
    const draft = validateAnnouncementDraft({ ...valid, ...schedule });
    assert.equal(draft.startsAt, schedule.startsAt);
    assert.equal(draft.endsAt, schedule.endsAt);
  }
});
