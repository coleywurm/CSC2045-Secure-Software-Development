import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { AnnouncementDraftStore, PublicationConflictError, DraftConflictError } from '../src/storage/announcement-drafts.js';
const input = { title: 'Fictional record', body: 'Public text.', startsAt: null, endsAt: null };
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pcc-management-'));
  const filename = join(dir, 'test.sqlite');
  const stores = new Set();
  t.after(() => { for (const store of stores) store.close(); rmSync(dir, { force: true, recursive: true }); });
  return { filename, open() { const store = new AnnouncementDraftStore({ filename, now: () => 1000 }); stores.add(store); return store; },
    close(store) { store.close(); stores.delete(store); } };
}
function expected(store, id) {
  return { version: store.get(id).version, publicationVersion: store.publicationStatus(id).publicationVersion,
    managementVersion: store.managementStatus(id).managementVersion };
}
function act(store, id, action, priority) { return store.manage(id, action, expected(store, id), priority); }
test('priority is independent of saved/private/published content and persists with deterministic ties', (t) => {
  const f = fixture(t); const s = f.open();
  const ids = ['First', 'Second', 'Third'].map((title) => s.create({ ...input, title }).id);
  ids.forEach((id) => s.publish(id, 1, 0));
  assert.deepEqual(s.displayFeed().map((r) => r.title), ['First', 'Second', 'Third']);
  const publicBefore = s.displayFeed();
  s.update(ids[0], { ...input, title: 'Never published private title' }, 1);
  const draft = s.get(ids[0]); const publication = s.publicationStatus(ids[0]);
  act(s, ids[0], 'priority', 9);
  assert.deepEqual(s.get(ids[0]), draft); assert.deepEqual(s.publicationStatus(ids[0]), publication);
  assert.deepEqual(s.displayFeed(), [publicBefore[1], publicBefore[2], publicBefore[0]]);
  assert.equal(s.managementStatus(ids[0]).publicTitle, 'First');
  f.close(s); const reopened = f.open(); assert.equal(reopened.managementStatus(ids[0]).displayPriority, 9);
  assert.deepEqual(reopened.displayFeed(), [publicBefore[1], publicBefore[2], publicBefore[0]]);
  for (const row of reopened.displayFeed()) assert.deepEqual(Object.keys(row).sort(), ['body','endsAt','id','startsAt','title']);
});
for (const priority of [undefined, null, '', '1', 0, -1, 1.1, NaN, Infinity, 1000000, {}, []]) {
  test(`invalid priority ${String(priority)} cannot write`, (t) => {
    const s = fixture(t).open(); const d = s.create(input); const before = s.managementStatus(d.id);
    assert.throws(() => act(s, d.id, 'priority', priority), TypeError); assert.deepEqual(s.managementStatus(d.id), before);
  });
}
test('boundary priorities are valid but do not change team ranking order', (t) => {
  const s = fixture(t).open(); const contentData = { rows: [{ team: 'Orbit', points: 0 }, { team: 'Aurora', points: 999999 }] };
  const d = s.create({ ...input, contentType: 'rankings', contentData }); s.publish(d.id, 1, 0, 4);
  act(s, d.id, 'priority', 999999); act(s, d.id, 'priority', 1);
  assert.deepEqual(s.displayFeed()[0].contentData, contentData);
});
for (const published of [true, false]) {
  test(`archive/restore retain data without implicit publication (published=${published})`, (t) => {
    const s = fixture(t).open(); const d = s.create(input);
    if (published) s.publish(d.id, 1, 0);
    const original = s.publicationStatus(d.id);
    const loaded = expected(s, d.id);
    s.update(d.id, { ...input, body: 'Private unsent edit.' }, 1);
    assert.throws(() => s.manage(d.id, 'archive', loaded), PublicationConflictError);
    const archived = act(s, d.id, 'archive');
    assert.equal(archived.version, 3); assert.equal(archived.management.managementVersion, 2);
    assert.equal(archived.publication.publicationVersion, Number(published) * 2);
    assert.equal(archived.publication.publicId, original.publicId);
    assert.equal(archived.body, 'Private unsent edit.'); assert.deepEqual(s.list(), []); assert.deepEqual(s.displayFeed(), []);
    assert.throws(() => s.update(d.id, input, 3), DraftConflictError);
    assert.throws(() => s.publish(d.id, 3, archived.publication.publicationVersion, 4), PublicationConflictError);
    assert.throws(() => act(s, d.id, 'priority', 1), PublicationConflictError);
    assert.throws(() => act(s, d.id, 'archive'), PublicationConflictError);
    const restored = act(s, d.id, 'restore');
    assert.equal(restored.version, 4); assert.equal(restored.management.managementVersion, 3);
    assert.deepEqual(restored.publication, archived.publication); assert.deepEqual(s.displayFeed(), []);
    assert.throws(() => s.publish(d.id, 3, restored.publication.publicationVersion), PublicationConflictError);
    assert.throws(() => act(s, d.id, 'restore'), PublicationConflictError);
    s.publish(d.id, 4, restored.publication.publicationVersion);
    assert.equal(s.displayFeed()[0].body, 'Private unsent edit.');
    if (published) assert.equal(s.displayFeed()[0].id, original.publicId);
  });
}
test('archive retains old public content and tombstone rather than copying private edits', (t) => {
  const f = fixture(t); const s = f.open(); const d = s.create(input); s.publish(d.id, 1, 0);
  s.update(d.id, { ...input, title: 'Private new title' }, 1); const a = act(s, d.id, 'archive');
  const db = new DatabaseSync(f.filename);
  try { const row = db.prepare('SELECT * FROM announcement_publications').get(); assert.equal(row.title, input.title); assert.equal(row.source_version, 1); assert.equal(row.is_active, 0); assert.equal(row.withdrawn_at, 1000); }
  finally { db.close(); }
  act(s, d.id, 'restore'); assert.equal(s.publicationStatus(d.id).publicationVersion, a.publication.publicationVersion);
});
for (const change of ['save', 'publish', 'withdraw', 'priority', 'archive', 'restore']) {
  test(`management preconditions reject a concurrent ${change}`, (t) => {
    const s = fixture(t).open(); const d = s.create(input); s.publish(d.id, 1, 0);
    if (change === 'restore') act(s, d.id, 'archive');
    const stale = expected(s, d.id);
    if (change === 'save') s.update(d.id, { ...input, body: 'Concurrent private change' }, 1);
    if (change === 'publish') s.publish(d.id, 1, 1);
    if (change === 'withdraw') s.withdraw(d.id, 1);
    if (change === 'priority') act(s, d.id, 'priority', 8);
    if (change === 'archive') act(s, d.id, 'archive');
    if (change === 'restore') act(s, d.id, 'restore');
    const before = { draft: s.get(d.id), meta: s.managementStatus(d.id), pub: s.publicationStatus(d.id) };
    assert.throws(() => s.manage(d.id, change === 'restore' ? 'restore' : 'archive', stale), PublicationConflictError);
    assert.deepEqual({ draft: s.get(d.id), meta: s.managementStatus(d.id), pub: s.publicationStatus(d.id) }, before);
  });
}
test('archive rolls back all state if snapshot withdrawal fails', (t) => {
  const f = fixture(t); const s = f.open(); const d = s.create(input); s.publish(d.id, 1, 0);
  const db = new DatabaseSync(f.filename);
  try {
    db.exec("CREATE TRIGGER fail_archive AFTER UPDATE ON announcement_publications BEGIN SELECT RAISE(FAIL,'Synthetic failure'); END");
    assert.throws(() => act(s, d.id, 'archive'));
    assert.equal(s.get(d.id).version, 1); assert.equal(s.managementStatus(d.id).isArchived, false);
    assert.equal(s.managementStatus(d.id).managementVersion, 1); assert.equal(s.publicationStatus(d.id).publicationVersion, 1);
    assert.equal(s.displayFeed().length, 1);
  } finally { db.close(); }
});
test('eligibility filtering precedes priority ordering and100 cap; archived excluded defensively', (t) => {
  const f = fixture(t); const s = f.open();
  for (let n = 0; n < 105; n++) { const d = s.create({ ...input, title: `Eligible ${n}` }); s.publish(d.id, 1, 0); act(s, d.id, 'priority', 50); }
  for (const window of [{ startsAt: 2000 }, { endsAt: 1000 }]) { const d = s.create({ ...input, ...window }); s.publish(d.id, 1, 0); }
  const last = s.create({ ...input, title: 'Low number first' }); s.publish(last.id, 1, 0);
  assert.equal(s.displayFeed().length, 100); assert.equal(s.displayFeed()[0].title, 'Low number first');
  const db = new DatabaseSync(f.filename);
  try { db.prepare('UPDATE announcement_drafts SET is_archived = 1 WHERE id = ?').run(last.id); }
  finally { db.close(); }
  assert.equal(s.displayFeed().length, 100); assert.equal(s.displayFeed()[0].title, 'Eligible 0');
});
test('keyset pages expose older records without dropping archived data or returning unbounded lists', (t) => {
  const s = fixture(t).open();
  for (let n = 0; n < 205; n++) s.create({ ...input, title: `Record ${n}` });
  const p1 = s.managementList(); const p2 = s.managementList({ after: p1.nextAfter }); const p3 = s.managementList({ after: p2.nextAfter });
  assert.equal(p1.records.length, 100); assert.equal(p2.records.length, 100); assert.equal(p3.records.length, 5); assert.equal(p3.nextAfter, null);
  assert.equal(new Set([...p1.records, ...p2.records, ...p3.records].map((r) => r.id)).size, 205);
  act(s, 1, 'archive'); assert.equal(s.managementList({ archived: true }).records[0].id, 1);
  assert.equal(s.managementList().records[0].id, 2); assert.equal(s.list().some((d) => d.id === 1), false);
  for (const bad of [{ after: -1 }, { after: 1.5 }, { after: '1' }, { archived: 'true' }, { after: Infinity }]) assert.throws(() => s.managementList(bad), TypeError);
});
test('exact version fields and management action shape are required at store boundary', (t) => {
  const s = fixture(t).open(); const d = s.create(input); const e = expected(s, d.id);
  for (const bad of [null, {}, { ...e, content: 'injected' }, { ...e, version: 0 }, { ...e, publicationVersion: -1 }, { ...e, managementVersion: '1' }, { ...e, version: Number.MAX_SAFE_INTEGER }]) assert.throws(() => s.manage(d.id, 'archive', bad), TypeError);
  assert.throws(() => s.manage(d.id, 'delete', e), TypeError);
  assert.throws(() => s.manage(d.id, 'archive', e, 1), TypeError);
  assert.equal(s.manage(999, 'archive', e), null);
});
function asRevision1(filename) {
  const db = new DatabaseSync(filename);
  db.exec('ALTER TABLE announcement_drafts DROP COLUMN display_priority; ALTER TABLE announcement_drafts DROP COLUMN is_archived; ALTER TABLE announcement_drafts DROP COLUMN management_version; PRAGMA user_version = 1');
  return db;
}
const types = [input, { ...input, contentType: 'countdown', targetAt: 2000 },
  { ...input, contentType: 'hours', contentData: { rows: [{ label: 'Mon', hours: 'Sample' }] } },
  { ...input, contentType: 'rules', contentData: { rules: ['Sample'] } },
  { ...input, contentType: 'rankings', contentData: { rows: [{ team: 'Aurora', points: 0 }] } },
  { ...input, contentType: 'signup', contentData: { steps: ['Ask staff.'] } },
  { ...input, contentType: 'news-placeholder', contentData: { headlines: ['Fictional news'] } },
  { ...input, contentType: 'photo-placeholder', contentData: {} }];
test('genuine revision1 eight-type migration preserves separate snapshots, IDs, versions, targets, JSON and tombstones', (t) => {
  const f = fixture(t); const s = f.open();
  for (const data of types) { const d = s.create(data); s.publish(d.id, 1, 0, 4); s.update(d.id, { ...data, body: 'Private changed intro' }, 1); }
  s.withdraw(1, 1); const drafts = types.map((_, i) => s.get(i + 1)); const feed = s.displayFeed(); const states = types.map((_, i) => s.publicationStatus(i + 1));
  f.close(s); asRevision1(f.filename).close(); const next = f.open();
  assert.deepEqual(types.map((_, i) => next.get(i + 1)), drafts); assert.deepEqual(next.displayFeed(), feed);
  assert.deepEqual(types.map((_, i) => next.publicationStatus(i + 1)), states);
  for (const d of drafts) assert.equal(next.managementStatus(d.id).displayPriority, 1);
  f.close(next); assert.deepEqual(f.open().displayFeed(), feed);
  const db = new DatabaseSync(f.filename); try { assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2); assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []); } finally { db.close(); }
});
test('failed revision1 foreign-key check rolls back management columns and revision', (t) => {
  const f = fixture(t); const s = f.open(); const d = s.create(input); s.publish(d.id, 1, 0); f.close(s);
  const old = asRevision1(f.filename); old.exec('PRAGMA foreign_keys = OFF; UPDATE announcement_publications SET draft_id = 999'); old.close();
  assert.throws(() => f.open(), /foreign-key check/);
  const db = new DatabaseSync(f.filename); try {
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 1);
    assert.equal(db.prepare('PRAGMA table_info(announcement_drafts)').all().some((c) => c.name === 'display_priority'), false);
    assert.equal(db.prepare('SELECT title FROM announcement_publications').get().title, input.title);
  } finally { db.close(); }
});
for (const revision of [0, 1, 2]) {
  test(`partial management schema revision${revision} fails closed`, (t) => {
    const f = fixture(t); const s = f.open(); s.create(input); f.close(s);
    const db = asRevision1(f.filename); db.exec(`ALTER TABLE announcement_drafts ADD COLUMN display_priority INTEGER; PRAGMA user_version = ${revision}`); db.close();
    assert.throws(() => f.open(), /management schema/);
    const check = new DatabaseSync(f.filename); try { assert.equal(check.prepare('PRAGMA user_version').get().user_version, revision); assert.equal(check.prepare('SELECT count(*) AS n FROM announcement_drafts').get().n, 1); } finally { check.close(); }
  });
}
test('custom revision1 objects require review and survive refusal', (t) => {
  const f = fixture(t); const s = f.open(); f.close(s); const old = asRevision1(f.filename);
  old.exec('CREATE INDEX custom_management ON announcement_drafts(title)'); old.close();
  assert.throws(() => f.open(), /Custom database objects/);
});
test('archived structured data and withdrawn state survive reopen and private restoration', (t) => {
  const f = fixture(t); const s = f.open(); const d = s.create(types[4]); s.publish(d.id, 1, 0, 4);
  act(s, d.id, 'priority', 90); const archived = act(s, d.id, 'archive'); f.close(s);
  const next = f.open(); assert.deepEqual(next.managementList({ archived: true }).records, [archived]);
  const restored = act(next, d.id, 'restore'); assert.deepEqual(restored.contentData, types[4].contentData);
  assert.equal(restored.management.displayPriority, 90); assert.deepEqual(next.displayFeed(), []);
});
test('SQL management constraints reject invalid priority, archived flag and revision', (t) => {
  const f = fixture(t); const s = f.open(); s.create(input); const db = new DatabaseSync(f.filename);
  try { for (const statement of ['display_priority = 0', 'display_priority = 1000000', 'display_priority = 1.5', 'is_archived = 2', 'management_version = 0']) assert.throws(() => db.exec(`UPDATE announcement_drafts SET ${statement}`)); }
  finally { db.close(); }
});
test('unknown custom columns cannot be silently dropped even from unversioned schemas', (t) => {
  const f = fixture(t); const s = f.open(); f.close(s); const db = asRevision1(f.filename);
  db.exec('ALTER TABLE announcement_drafts ADD COLUMN custom_private TEXT; PRAGMA user_version = 0'); db.close();
  assert.throws(() => f.open(), /Custom database columns/);
  const check = new DatabaseSync(f.filename); try { assert.equal(check.prepare('PRAGMA table_info(announcement_drafts)').all().some((c) => c.name === 'custom_private'), true); } finally { check.close(); }
});
test('forged revision2 without authored metadata constraints fails closed', (t) => {
  const f = fixture(t); const s = f.open(); f.close(s); const db = asRevision1(f.filename);
  db.exec('ALTER TABLE announcement_drafts ADD COLUMN display_priority INTEGER; ALTER TABLE announcement_drafts ADD COLUMN is_archived INTEGER; ALTER TABLE announcement_drafts ADD COLUMN management_version INTEGER; PRAGMA user_version = 2'); db.close();
  assert.throws(() => f.open(), /Custom management schema/);
});
test('exhausted publication version refuses archive or republish without overflow', (t) => {
  const f = fixture(t); const s = f.open(); const d = s.create(input); s.publish(d.id, 1, 0); const db = new DatabaseSync(f.filename);
  try { db.exec(`UPDATE announcement_publications SET publication_version = ${Number.MAX_SAFE_INTEGER}`); } finally { db.close(); }
  assert.throws(() => act(s, d.id, 'archive'), TypeError);
  assert.throws(() => s.publish(d.id, 1, Number.MAX_SAFE_INTEGER - 1), PublicationConflictError);
  assert.equal(s.managementStatus(d.id).isArchived, false); assert.equal(s.get(d.id).version, 1);
});
for (const field of ['version', 'management_version']) {
  test(`exhausted ${field} refuses archive without overflow`, (t) => {
    const f = fixture(t); const s = f.open(); const d = s.create(input); const db = new DatabaseSync(f.filename);
    try { db.exec(`UPDATE announcement_drafts SET ${field} = ${Number.MAX_SAFE_INTEGER}`); } finally { db.close(); }
    assert.throws(() => act(s, d.id, 'archive'), TypeError); assert.equal(s.managementStatus(d.id).isArchived, false);
  });
}
