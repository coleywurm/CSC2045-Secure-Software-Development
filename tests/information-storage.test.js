import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AnnouncementDraftStore, PublicationConflictError } from '../src/storage/announcement-drafts.js';
const base = { title: 'Sample lab information', body: 'Synthetic guidance.', startsAt: null, endsAt: null };
const hours = { ...base, contentType: 'hours', contentData: { rows: [{ label: 'Monday', hours: 'Closed' }] } };
const rules = { ...base, contentType: 'rules', contentData: { rules: ['Respect every player.', 'Ask staff.'] } };
function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'pcc-information-store-')); const filename = join(directory, 'test.sqlite');
  const stores = new Set(); let now = 1000;
  t.after(() => { for (const store of stores) store.close(); rmSync(directory, { recursive: true, force: true }); });
  return { filename, now: (value) => { now = value; }, open: () => {
    const store = new AnnouncementDraftStore({ filename, now: () => now }); stores.add(store); return store;
  }, close: (store) => { store.close(); stores.delete(store); } };
}
for (const data of [hours, rules]) {
  test(`${data.contentType} snapshots persist and private structured edits cannot change published rows`, (t) => {
    const f = fixture(t); const store = f.open(); const draft = store.create(data);
    assert.equal(store.displayFeed().length, 0);
    const state = store.publish(draft.id, 1, 0, 3);
    const published = store.displayFeed()[0]; assert.deepEqual(published, { ...data, id: state.publicId });
    const changed = data.contentType === 'hours' ? { rows: [{ label: 'Tuesday', hours: 'Sample: 1–2 PM' }] } : { rules: ['Private revised rule.'] };
    store.update(draft.id, { ...data, contentData: changed }, 1);
    assert.deepEqual(store.displayFeed()[0], published);
    assert.throws(() => store.publish(draft.id, 1, 1, 3), PublicationConflictError);
    store.publish(draft.id, 2, 1, 3); assert.deepEqual(store.displayFeed()[0].contentData, changed);
    f.close(store); const reopened = f.open(); assert.deepEqual(reopened.get(draft.id).contentData, changed);
    assert.deepEqual(reopened.list()[0].contentData, changed);
    reopened.withdraw(draft.id, 2); assert.equal(reopened.displayFeed().length, 0);
    assert.deepEqual(reopened.get(draft.id).contentData, changed);
  });
}
test('structured review protocol3 and explicit type edits prevent old-client publication and silent downgrade', (t) => {
  const f = fixture(t); const store = f.open(); const draft = store.create(hours);
  for (const protocol of [1, 2]) assert.throws(() => store.publish(draft.id, 1, 0, protocol), /complete hours\/rules/);
  assert.throws(() => store.update(draft.id, base, 1), /explicit content type/);
  assert.equal(store.get(draft.id).version, 1); assert.equal(store.publicationStatus(draft.id).publicationVersion, 0);
  store.publish(draft.id, 1, 0, 3);
  store.update(draft.id, { ...base, contentType: 'announcement' }, 1);
  assert.equal(store.displayFeed()[0].contentType, 'hours');
  store.publish(draft.id, 2, 1); assert.equal(store.displayFeed()[0].contentData, undefined);
});
test('structured schedule remains server-controlled and withdrawal works for future eligible rows', (t) => {
  const f = fixture(t); const store = f.open(); const draft = store.create({ ...rules, startsAt: 1100, endsAt: 1200 });
  store.publish(draft.id, 1, 0, 3); assert.equal(store.displayFeed().length, 0);
  f.now(1100); assert.equal(store.displayFeed().length, 1);
  f.now(1200); assert.equal(store.displayFeed().length, 0);
  store.withdraw(draft.id, 1); f.now(1150); assert.equal(store.displayFeed().length, 0);
});
function legacy(f) {
  const db = new DatabaseSync(f.filename);
  const common = `title TEXT NOT NULL, body TEXT NOT NULL, starts_at INTEGER, ends_at INTEGER,
    content_type TEXT NOT NULL DEFAULT 'announcement' CHECK(content_type IN ('announcement','countdown')),
    target_at INTEGER CHECK((content_type = 'announcement' AND target_at IS NULL) OR
      (content_type = 'countdown' AND target_at IS NOT NULL AND target_at BETWEEN -8640000000000000 AND 8640000000000000))`;
  db.exec(`CREATE TABLE announcement_drafts (id INTEGER PRIMARY KEY, created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL, version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0), ${common}) STRICT;
    CREATE TABLE announcement_publications (draft_id INTEGER PRIMARY KEY REFERENCES announcement_drafts(id) ON DELETE RESTRICT,
    public_id TEXT NOT NULL UNIQUE, source_version INTEGER NOT NULL, publication_version INTEGER NOT NULL,
    is_active INTEGER NOT NULL, published_at INTEGER NOT NULL, withdrawn_at INTEGER, ${common}) STRICT;
    INSERT INTO announcement_drafts VALUES (1,1000,1100,2,'Private revised countdown','Unpublished target edit.',NULL,NULL,'countdown',9000);
    INSERT INTO announcement_drafts VALUES (2,1000,1000,1,'Private announcement','Never published.',NULL,NULL,'announcement',NULL);
    INSERT INTO announcement_drafts VALUES (3,1000,1000,1,'Withdrawn draft','Retained.',NULL,NULL,'announcement',NULL);
    INSERT INTO announcement_publications VALUES (1,'577bef84-63ba-4a97-a6cd-a4119d4ff165',1,1,1,1000,NULL,
      'Approved countdown','Old approved target.',NULL,NULL,'countdown',2000);
    INSERT INTO announcement_publications VALUES (3,'00000000-63ba-4a97-a6cd-a4119d4ff165',1,2,0,1000,1100,
      'Withdrawn copy','Retained snapshot.',NULL,NULL,'announcement',NULL);`);
  return db;
}
test('v2 table rebuild preserves IDs, versions, targets, private rows and withdrawn snapshots with FK enforcement', (t) => {
  const f = fixture(t); const old = legacy(f); old.close(); const store = f.open();
  assert.equal(store.get(1).targetAt, 9000); assert.equal(store.get(1).version, 2);
  assert.equal(store.get(1).updatedAt, 1100); assert.equal(store.displayFeed()[0].targetAt, 2000);
  assert.equal(store.displayFeed()[0].id, '577bef84-63ba-4a97-a6cd-a4119d4ff165');
  assert.equal(store.publicationStatus(1).sourceVersion, 1); assert.equal(store.publicationStatus(1).publishedAt, 1000);
  assert.equal(store.publicationStatus(3).withdrawnAt, 1100);
  assert.equal(store.publicationStatus(2).publicationVersion, 0); assert.equal(store.publicationStatus(3).publicationVersion, 2);
  assert.equal(store.publicationStatus(3).isPublished, false);
  const check = new DatabaseSync(f.filename);
  try {
    assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(), []);
    assert.equal(check.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
    assert.throws(() => check.exec('DELETE FROM announcement_drafts WHERE id = 1'));
    assert.equal(check.prepare('SELECT body FROM announcement_publications WHERE draft_id = 3').get().body, 'Retained snapshot.');
  } finally { check.close(); }
  assert.equal(store.create(hours).contentType, 'hours'); f.close(store);
  assert.equal(f.open().displayFeed()[0].targetAt, 2000);
});
test('mid-upgrade failure rolls back the newly created table and leaves original data/constraints intact', (t) => {
  const f = fixture(t); const old = legacy(f);
  old.exec('CREATE TABLE announcement_publications_next (marker TEXT);'); old.close();
  assert.throws(() => f.open());
  const check = new DatabaseSync(f.filename);
  try {
    assert.equal(check.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE name = 'announcement_drafts_next'").get().n, 0);
    assert.equal(check.prepare('SELECT target_at FROM announcement_drafts WHERE id = 1').get().target_at, 9000);
    assert.equal(check.prepare('SELECT target_at FROM announcement_publications WHERE draft_id = 1').get().target_at, 2000);
    assert.equal(check.prepare('PRAGMA table_info(announcement_drafts)').all().some((column) => column.name === 'content_data'), false);
    assert.throws(() => check.exec("UPDATE announcement_drafts SET content_type = 'hours' WHERE id = 1"));
  } finally { check.close(); }
});
test('custom schema objects block rebuild rather than silently disappearing', (t) => {
  const f = fixture(t); const old = legacy(f); old.exec('CREATE INDEX custom_title ON announcement_drafts(title)'); old.close();
  assert.throws(() => f.open(), /Custom database objects/);
  const check = new DatabaseSync(f.filename);
  try { assert.equal(check.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE name = 'custom_title'").get().n, 1); }
  finally { check.close(); }
});
test('partial information schema fails closed without altering the other legacy table', (t) => {
  const f = fixture(t); const old = legacy(f); old.exec('ALTER TABLE announcement_drafts ADD COLUMN content_data TEXT'); old.close();
  assert.throws(() => f.open(), /Incomplete information schema/);
  const check = new DatabaseSync(f.filename);
  try {
    assert.equal(check.prepare('PRAGMA table_info(announcement_publications)').all().some((column) => column.name === 'content_data'), false);
    assert.equal(check.prepare('SELECT target_at FROM announcement_publications WHERE draft_id = 1').get().target_at, 2000);
  } finally { check.close(); }
});
test('failed information republish rolls back and SQL constraints reject wrong data/target combinations', (t) => {
  const f = fixture(t); const store = f.open(); const draft = store.create(rules); store.publish(draft.id, 1, 0, 3);
  const db = new DatabaseSync(f.filename);
  try {
    assert.throws(() => db.exec('UPDATE announcement_publications SET target_at = 1000'));
    assert.throws(() => db.exec("UPDATE announcement_publications SET content_data = 'not JSON'"));
    db.exec("CREATE TRIGGER fail_info AFTER UPDATE ON announcement_publications BEGIN SELECT RAISE(FAIL,'Synthetic failure'); END");
    store.update(draft.id, { ...rules, contentData: { rules: ['Private update.'] } }, 1);
    assert.throws(() => store.publish(draft.id, 2, 1, 3));
    assert.deepEqual(store.displayFeed()[0].contentData, rules.contentData);
    assert.equal(store.publicationStatus(draft.id).publicationVersion, 1);
  } finally { db.close(); }
});
