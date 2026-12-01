import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AnnouncementDraftStore, PublicationConflictError } from '../src/storage/announcement-drafts.js';
const input = { title: 'Synthetic countdown', body: 'Fictional release.', startsAt: null, endsAt: null, contentType: 'countdown', targetAt: 2000 };
function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'pcc-countdown-store-'));
  const filename = join(directory, 'test.sqlite');
  const opened = new Set(); let now = 1000;
  t.after(() => { for (const store of opened) store.close(); rmSync(directory, { recursive: true, force: true }); });
  return { filename, setNow: (value) => { now = value; },
    open: () => { const store = new AnnouncementDraftStore({ filename, now: () => now }); opened.add(store); return store; },
    close: (store) => { store.close(); opened.delete(store); } };
}
test('countdown target and type persist across reopen while new countdowns stay private', (t) => {
  const f = fixture(t); const first = f.open(); const draft = first.create(input);
  assert.deepEqual(first.displayFeed(), []); f.close(first);
  const second = f.open(); assert.deepEqual(second.get(draft.id), draft);
  assert.equal(second.list()[0].targetAt, 2000);
});
test('saved countdown edits and type changes stay isolated until explicit version-matched republish', (t) => {
  const f = fixture(t); const store = f.open(); const draft = store.create(input);
  const publication = store.publish(draft.id, 1, 0, 2);
  assert.deepEqual(store.displayEnvelope(), { serverNow: 1000, limit: 100, items: [{ ...input, id: publication.publicId }] });
  store.update(draft.id, { ...input, targetAt: 9000 }, 1);
  assert.equal(store.displayFeed()[0].targetAt, 2000);
  assert.throws(() => store.publish(draft.id, 1, 1, 2), PublicationConflictError);
  store.publish(draft.id, 2, 1, 2); assert.equal(store.displayFeed()[0].targetAt, 9000);
  store.update(draft.id, { title: 'Now announcement', body: 'Saved only.', contentType: 'announcement' }, 2);
  assert.equal(store.displayFeed()[0].contentType, 'countdown');
  store.publish(draft.id, 3, 2);
  assert.equal(store.displayFeed()[0].contentType, undefined);
  assert.equal(store.displayFeed()[0].targetAt, undefined);
  assert.equal(store.displayFeed()[0].id, publication.publicId);
});
test('display window and countdown target are independent; withdrawal retains the private target', (t) => {
  const f = fixture(t); const store = f.open();
  const draft = store.create({ ...input, targetAt: 0, startsAt: 1100, endsAt: 1200 });
  store.publish(draft.id, 1, 0, 2); assert.equal(store.displayFeed().length, 0);
  f.setNow(1100); assert.equal(store.displayFeed()[0].targetAt, 0);
  f.setNow(1200); assert.equal(store.displayFeed().length, 0);
  store.withdraw(draft.id, 1); f.setNow(1150);
  assert.equal(store.displayFeed().length, 0); assert.equal(store.get(draft.id).targetAt, 0);
});
function legacy(f) {
  // Genuine pre-countdown fixture, not reverse alterations of today's schema.
  const old = new DatabaseSync(f.filename);
  old.exec(`CREATE TABLE announcement_drafts (
    id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL,
    starts_at INTEGER, ends_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
    version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0)) STRICT;
    CREATE TABLE announcement_publications (
    draft_id INTEGER PRIMARY KEY REFERENCES announcement_drafts(id), public_id TEXT NOT NULL UNIQUE,
    source_version INTEGER NOT NULL, publication_version INTEGER NOT NULL, is_active INTEGER NOT NULL,
    title TEXT NOT NULL, body TEXT NOT NULL, starts_at INTEGER, ends_at INTEGER,
    published_at INTEGER NOT NULL, withdrawn_at INTEGER) STRICT;
    INSERT INTO announcement_drafts VALUES (1,'Earlier approved announcement','Synthetic legacy public text.',NULL,NULL,1000,1000,1);
    INSERT INTO announcement_drafts VALUES (2,'Earlier private announcement','Never published.',NULL,NULL,1000,1000,1);
    INSERT INTO announcement_publications VALUES (1,'577bef84-63ba-4a97-a6cd-a4119d4ff165',1,1,1,
      'Earlier approved announcement','Synthetic legacy public text.',NULL,NULL,1000,NULL);`);
  const saved = { id: 1, title: 'Earlier approved announcement', body: 'Synthetic legacy public text.',
    startsAt: null, endsAt: null, createdAt: 1000, updatedAt: 1000, version: 1 };
  return { old, saved };
}
test('additive migration preserves old snapshots/drafts and never publishes private rows', (t) => {
  const f = fixture(t); const { old, saved } = legacy(f); old.close();
  const store = f.open(); assert.deepEqual(store.get(saved.id), saved);
  assert.equal(store.displayFeed().length, 1);
  assert.equal(store.displayFeed()[0].body, 'Synthetic legacy public text.');
  assert.equal(store.publicationStatus(2).publicationVersion, 0);
  assert.equal(store.create(input).contentType, 'countdown');
});
test('failed schema upgrade rolls back earlier version migration and preserves old data', (t) => {
  const f = fixture(t); const { old } = legacy(f);
  // Deliberately inconsistent synthetic prior schema, not a runtime bypass.
  old.exec("ALTER TABLE announcement_drafts DROP COLUMN version; ALTER TABLE announcement_drafts ADD COLUMN content_type TEXT NOT NULL DEFAULT 'countdown'");
  old.close();
  assert.throws(() => f.open());
  const check = new DatabaseSync(f.filename);
  try {
    const names = check.prepare('PRAGMA table_info(announcement_drafts)').all().map((row) => row.name);
    assert.equal(names.includes('version'), false); assert.equal(names.includes('target_at'), false);
    assert.equal(check.prepare('SELECT body FROM announcement_drafts WHERE id = 2').get().body, 'Never published.');
    assert.equal(check.prepare('SELECT count(*) AS n FROM announcement_publications').get().n, 1);
  } finally { check.close(); }
});
test('SQL constraints reject inconsistent countdown target/type and failed actions preserve the previous copy', (t) => {
  const f = fixture(t); const store = f.open(); const draft = store.create(input); store.publish(draft.id, 1, 0, 2);
  const raw = new DatabaseSync(f.filename);
  try {
    assert.throws(() => raw.exec('UPDATE announcement_drafts SET target_at = NULL'));
    assert.throws(() => raw.exec("UPDATE announcement_publications SET content_type = 'announcement'"));
    raw.exec("CREATE TRIGGER fail_countdown AFTER UPDATE ON announcement_publications BEGIN SELECT RAISE(FAIL, 'Synthetic update failure'); END;");
    store.update(draft.id, { ...input, targetAt: 4000 }, 1);
    assert.throws(() => store.publish(draft.id, 2, 1, 2));
    assert.equal(store.displayFeed()[0].targetAt, 2000);
    assert.equal(store.publicationStatus(draft.id).publicationVersion, 1);
  } finally { raw.close(); }
});
test('legacy callers cannot publish structured content without review protocol or silently downgrade it', (t) => {
  const f = fixture(t); const store = f.open(); const draft = store.create(input);
  assert.throws(() => store.publish(draft.id, 1, 0), /countdown-aware/);
  assert.equal(store.publicationStatus(draft.id).publicationVersion, 0);
  assert.throws(() => store.update(draft.id, { title: 'Old client text', body: 'No type field.' }, 1), /explicit content type/);
  assert.equal(store.get(draft.id).version, 1); assert.equal(store.get(draft.id).targetAt, 2000);
  store.publish(draft.id, 1, 0, 2); assert.equal(store.displayFeed()[0].targetAt, 2000);
});
test('one server clock reading defines both eligibility and the public envelope', (t) => {
  const f = fixture(t); const store = f.open(); const draft = store.create({ ...input, startsAt: 1000, endsAt: 1001 });
  store.publish(draft.id, 1, 0, 2); f.close(store);
  let calls = 0;
  const reader = new AnnouncementDraftStore({ filename: f.filename, now: () => { calls += 1; return 1000; } });
  try { assert.equal(reader.displayEnvelope().items.length, 1); assert.equal(calls, 1); }
  finally { reader.close(); }
});
