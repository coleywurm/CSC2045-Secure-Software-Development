import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { URL } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AnnouncementDraftStore } from '../src/storage/announcement-drafts.js';
import { isWithinDisplayWindow } from '../src/domain/display-window.js';

const input = { title: 'Demo event', body: 'Fictional data only.', startsAt: 100, endsAt: 200 };

function fixture(t, now = () => 1000) {
  const directory = mkdtempSync(join(tmpdir(), 'pcc-draft-test-'));
  const filename = join(directory, 'test.sqlite');
  const stores = [];
  t.after(() => {
    for (const item of stores) if (!item.closed) item.store.close();
    rmSync(directory, { recursive: true, force: true });
  });
  function open() {
    const store = new AnnouncementDraftStore({ filename, now });
    const item = { store, closed: false };
    stores.push(item);
    return { store, close: () => { store.close(); item.closed = true; } };
  }
  return { filename, open };
}

test('creates and retrieves a draft with server-assigned ID and timestamps', (t) => {
  const { store } = fixture(t).open();
  const saved = store.create(input);
  assert.deepEqual(saved, { ...input, id: 1, createdAt: 1000, updatedAt: 1000, version: 1 });
  assert.deepEqual(store.get(saved.id), saved);
});

test('draft survives closing and reopening the database', (t) => {
  const f = fixture(t);
  const first = f.open();
  const saved = first.store.create(input);
  first.close();
  assert.deepEqual(f.open().store.get(saved.id), saved);
});

test('a separate Node process can read a saved draft after the first store closes', (t) => {
  const f = fixture(t);
  const first = f.open();
  const saved = first.store.create(input);
  first.close();
  const moduleUrl = new URL('../src/storage/announcement-drafts.js', import.meta.url).href;
  const script = `
    import { AnnouncementDraftStore } from ${JSON.stringify(moduleUrl)};
    const store = new AnnouncementDraftStore({ filename: process.argv[1] });
    try { console.log(JSON.stringify(store.get(1))); } finally { store.close(); }
  `;
  const output = execFileSync(process.execPath,
    ['--input-type=module', '-e', script, f.filename], { encoding: 'utf8', timeout: 5000 });
  assert.deepEqual(JSON.parse(output), saved);
});

test('separate disposable databases cannot see each other’s drafts', (t) => {
  const a = fixture(t);
  const b = fixture(t);
  assert.notEqual(a.filename, b.filename);
  const saved = a.open().store.create(input);
  assert.equal(b.open().store.get(saved.id), null);
});

test('SQL-looking text is stored literally and cannot remove the draft table', (t) => {
  const { store } = fixture(t).open();
  const text = "'); DROP TABLE announcement_drafts; --";
  const saved = store.create({ title: text, body: text });
  assert.equal(store.get(saved.id).body, text);
  assert.equal(store.create(input).id, 2);
});

test('HTML-looking text is data, not sanitized/rendered HTML', (t) => {
  const { store } = fixture(t).open();
  const body = '<script>alert("demo")</script>';
  assert.equal(store.create({ ...input, body }).body, body);
  // A future UI must escape text. Storage alone does not prove XSS protection.
});

test('invalid input inserts nothing and leaves the store usable', (t) => {
  const { store } = fixture(t).open();
  assert.throws(() => store.create({ ...input, title: '' }));
  assert.throws(() => store.create({ ...input, published: true }));
  assert.throws(() => store.create({ ...input, endsAt: 100 }));
  assert.equal(store.get(1), null);
  assert.equal(store.create(input).id, 1);
});

test('stored schedule still follows inclusive-start/exclusive-end rule', (t) => {
  const { store } = fixture(t).open();
  const draft = store.create(input);
  assert.equal(isWithinDisplayWindow(draft, 99), false);
  assert.equal(isWithinDisplayWindow(draft, 100), true);
  assert.equal(isWithinDisplayWindow(draft, 200), false);
  // Schedule eligibility is NOT permission to publish a draft.
});

test('records a new controlled timestamp for each new draft', (t) => {
  let now = 1000;
  const { store } = fixture(t, () => now).open();
  const first = store.create(input);
  now = 2000;
  const second = store.create(input);
  assert.equal(first.createdAt, 1000);
  assert.equal(second.createdAt, 2000);
  assert.notEqual(first.id, second.id);
});

test('invalid clock value cannot be stored', (t) => {
  const { store } = fixture(t, () => NaN).open();
  assert.throws(() => store.create(input), TypeError);
  assert.equal(store.get(1), null);
});

test('returned objects do not provide a reference to mutable stored data', (t) => {
  const { store } = fixture(t).open();
  const saved = store.create(input);
  saved.title = 'Only changed in memory';
  assert.equal(store.get(saved.id).title, input.title);
});

for (const [label, id] of [
  ['SQL text', '1 OR 1=1'], ['zero', 0], ['negative', -1],
  ['fraction', 1.5], ['null', null], ['unsafe integer', Number.MAX_SAFE_INTEGER + 1],
]) {
  test(`rejects ${label} as a draft ID`, (t) => {
    const { store } = fixture(t).open();
    assert.throws(() => store.get(id), TypeError);
  });
}

for (const [label, options] of [
  ['missing options', undefined], ['missing path', {}], ['empty path', { filename: '' }],
  ['whitespace path', { filename: ' ' }], ['nontext path', { filename: 123 }],
  ['invalid clock', { filename: ':memory:', now: 1 }],
]) {
  test(`requires explicit storage configuration: ${label}`, () => {
    assert.throws(() => new AnnouncementDraftStore(options), TypeError);
  });
}
