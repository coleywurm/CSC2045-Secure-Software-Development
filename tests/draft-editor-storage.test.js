import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync, chmodSync, statSync, existsSync, writeFileSync, readFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AnnouncementDraftStore, DraftConflictError } from '../src/storage/announcement-drafts.js';
import { openDemoDraftStore, prepareDemoDraftDirectory, readDemoDraftFilename } from '../src/storage/demo-database.js';
import { createApp } from '../src/app.js';

const input = { title: 'Synthetic draft', body: 'Test data only.', startsAt: 100, endsAt: 200 };
function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'pcc-editor-storage-'));
  const filename = join(directory, 'test.sqlite');
  const stores = [];
  t.after(() => {
    for (const store of stores) store.close();
    rmSync(directory, { recursive: true, force: true });
  });
  return {
    directory, filename,
    open(now = () => 1000) {
      const store = openDemoDraftStore(filename, { now });
      stores.push(store);
      return store;
    },
  };
}

test('runtime opener creates a private file and does not use implicit shared data', (t) => {
  const f = fixture(t);
  assert.equal(readDemoDraftFilename({}), null);
  assert.equal(existsSync(f.filename), false);
  const store = f.open();
  assert.equal(statSync(f.filename).mode & 0o777, 0o600);
  assert.equal(store.list().length, 0);
});

test('updates require the loaded version and preserve creation time', (t) => {
  let now = 1000;
  const store = fixture(t).open(() => now);
  const saved = store.create(input);
  now = 2000;
  const updated = store.update(saved.id, { ...input, title: 'Changed draft', startsAt: null }, saved.version);
  assert.equal(updated.title, 'Changed draft');
  assert.equal(updated.startsAt, null);
  assert.equal(updated.version, 2);
  assert.equal(updated.createdAt, 1000);
  assert.equal(updated.updatedAt, 2000);
});

test('stale concurrent edit fails without replacing newer data', (t) => {
  const store = fixture(t).open();
  const saved = store.create(input);
  store.update(saved.id, { ...input, title: 'Newer edit' }, 1);
  assert.throws(() => store.update(saved.id, { ...input, title: 'Stale edit' }, 1), DraftConflictError);
  assert.equal(store.get(saved.id).title, 'Newer edit');
  assert.equal(store.get(saved.id).version, 2);
});

test('invalid update inserts nothing and preserves the saved version', (t) => {
  const store = fixture(t).open();
  const saved = store.create(input);
  assert.throws(() => store.update(saved.id, { ...input, title: '' }, 1));
  assert.throws(() => store.update(saved.id, { ...input, published: true }, 1));
  assert.deepEqual(store.get(saved.id), saved);
  assert.equal(store.update(999, input, 1), null);
});

for (const version of [undefined, 0, -1, 1.5, '1', Number.MAX_SAFE_INTEGER]) {
  test(`update rejects invalid expected version ${version}`, (t) => {
    const store = fixture(t).open();
    const saved = store.create(input);
    assert.throws(() => store.update(saved.id, input, version), TypeError);
    assert.deepEqual(store.get(saved.id), saved);
  });
}

test('clock rollback cannot move update time backward; invalid clocks cannot write', (t) => {
  let now = 1000;
  const store = fixture(t).open(() => now);
  const saved = store.create(input);
  now = 500;
  const changed = store.update(saved.id, input, 1);
  assert.equal(changed.updatedAt, 1000);
  assert.equal(changed.version, 2);
  now = NaN;
  assert.throws(() => store.update(saved.id, input, 2));
  assert.deepEqual(store.get(saved.id), changed);
});

test('list is deterministically bounded to the latest100 without deleting older drafts', (t) => {
  const store = fixture(t).open();
  for (let i = 0; i < 101; i += 1) store.create(input);
  const list = store.list();
  assert.equal(list.length, 100);
  assert.equal(list[0].id, 101);
  assert.equal(list[99].id, 2);
  assert.equal(store.get(1).id, 1);
});

test('update binds SQL-looking text as data', (t) => {
  const store = fixture(t).open();
  const saved = store.create(input);
  const title = "'); DROP TABLE announcement_drafts; --";
  assert.equal(store.update(saved.id, { ...input, title }, 1).title, title);
  assert.equal(store.create(input).id, 2);
});

test('older create/get schema gains a version without losing saved content', (t) => {
  const f = fixture(t);
  const old = new DatabaseSync(f.filename);
  old.exec(`CREATE TABLE announcement_drafts (
    id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL,
    starts_at INTEGER, ends_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  ) STRICT;`);
  old.prepare('INSERT INTO announcement_drafts VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(7, 'Preserved draft', 'Synthetic migration data.', null, null, 1000, 1000);
  old.close();
  // Earlier standalone store used the process umask; place this fixture under strict runtime policy.
  chmodSync(f.filename, 0o600);
  const store = f.open();
  assert.equal(store.get(7).title, 'Preserved draft');
  assert.equal(store.get(7).version, 1);
  assert.equal(store.update(7, input, 1).version, 2);
});

test('directory preparation creates only an explicitly selected private parent', (t) => {
  const f = fixture(t);
  const filename = join(f.directory, 'demo', 'drafts.sqlite');
  prepareDemoDraftDirectory(filename);
  assert.equal(statSync(join(f.directory, 'demo')).mode & 0o777, 0o700);
  assert.equal(existsSync(filename), false);
});

test('an existing permissive parent is rejected without chmod or database creation', (t) => {
  const f = fixture(t);
  chmodSync(f.directory, 0o755);
  assert.throws(() => openDemoDraftStore(f.filename));
  assert.throws(() => prepareDemoDraftDirectory(f.filename));
  assert.equal(existsSync(f.filename), false);
  assert.equal(statSync(f.directory).mode & 0o777, 0o755);
});

test('a permissive existing database is rejected without changing its mode', (t) => {
  const f = fixture(t);
  writeFileSync(f.filename, '', { mode: 0o644 });
  chmodSync(f.filename, 0o644);
  assert.throws(() => openDemoDraftStore(f.filename));
  assert.equal(statSync(f.filename).mode & 0o777, 0o644);
});

test('a database symlink is rejected without touching the target', (t) => {
  const f = fixture(t);
  const target = join(f.directory, 'do-not-change.txt');
  writeFileSync(target, 'Synthetic target remains unchanged.', { mode: 0o600 });
  symlinkSync(target, f.filename);
  assert.throws(() => openDemoDraftStore(f.filename));
  assert.equal(readFileSync(target, 'utf8'), 'Synthetic target remains unchanged.');
});

for (const filename of ['', 'relative.sqlite', ':memory:', '/tmp/not-a-database.txt', null]) {
  test(`runtime filename rejects ${JSON.stringify(filename)}`, () => {
    assert.throws(() => readDemoDraftFilename({ DEMO_DRAFT_DB: filename }), TypeError);
  });
}

test('storage cannot be enabled without configured authentication', (t) => {
  const f = fixture(t);
  assert.throws(() => createApp({ draftDatabasePath: f.filename }), TypeError);
  assert.equal(existsSync(f.filename), false);
});

test('updated drafts survive a repository reopen', (t) => {
  const f = fixture(t);
  const first = new AnnouncementDraftStore({ filename: f.filename, now: () => 1000 });
  const saved = first.create(input);
  const changed = first.update(saved.id, { ...input, body: 'Saved update.' }, 1);
  first.close();
  chmodSync(f.filename, 0o600);
  assert.deepEqual(f.open().get(saved.id), changed);
});

test('invalid authentication fails before creating a configured database file', (t) => {
  const f = fixture(t);
  assert.throws(() => createApp({ demoAuth: {}, draftDatabasePath: f.filename }), TypeError);
  assert.equal(existsSync(f.filename), false);
});
