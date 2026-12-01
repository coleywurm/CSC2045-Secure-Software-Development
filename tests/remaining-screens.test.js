import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateInformationData } from '../src/web/information-data.js';
import { validateAnnouncementDraft } from '../src/domain/announcement-draft.js';
import { parseDisplayFeed } from '../src/web/display-feed-model.js';
import { AnnouncementDraftStore, PublicationConflictError } from '../src/storage/announcement-drafts.js';
const base = { title: 'Fictional demo screen', body: 'Synthetic content only.', startsAt: null, endsAt: null };
const examples = { rankings: { rows: [{ team: 'Orbit', points: 0 }, { team: 'Aurora', points: 999999 }] },
  signup: { steps: ['Talk to staff.', 'Ask for approved details.'] },
  'news-placeholder': { headlines: ['Fictional co-op showcase announced.', 'Sample campus club story.'] }, 'photo-placeholder': {} };
const publicId = '577bef84-63ba-4a97-a6cd-a4119d4ff165';
for (const [kind, contentData] of Object.entries(examples)) {
  test(`${kind} exact bounded contract preserves entered order and has no target/private fields`, () => {
    const draft = { ...base, contentType: kind, contentData };
    assert.deepEqual(validateAnnouncementDraft(draft), draft);
    assert.deepEqual(validateInformationData(kind, contentData), contentData);
    const envelope = (item) => ({ items: [item], limit: 100, serverNow: 1000 });
    assert.deepEqual(parseDisplayFeed(envelope({ ...draft, id: publicId })), [{ ...draft, id: publicId }]);
    assert.throws(() => parseDisplayFeed(envelope({ ...draft, id: publicId, sourceVersion: 1 })));
    assert.throws(() => validateAnnouncementDraft({ ...draft, targetAt: 0 }));
    assert.throws(() => validateAnnouncementDraft({ ...draft, body: 'B'.repeat(241) }));
  });
}
for (const [name, kind, value] of [
  ['no ranking rows','rankings',{ rows: [] }], ['eleven teams','rankings',{ rows: Array(11).fill(examples.rankings.rows[0]) }],
  ['blank team','rankings',{ rows: [{ team: ' ', points: 0 }] }], ['long team','rankings',{ rows: [{ team: 'T'.repeat(41), points: 0 }] }],
  ['missing points','rankings',{ rows: [{ team: 'Orbit' }] }], ['text points','rankings',{ rows: [{ team: 'Orbit', points: '0' }] }],
  ['negative points','rankings',{ rows: [{ team: 'Orbit', points: -1 }] }], ['fractional points','rankings',{ rows: [{ team: 'Orbit', points: 0.1 }] }],
  ['too many points','rankings',{ rows: [{ team: 'Orbit', points: 1000000 }] }], ['nonfinite points','rankings',{ rows: [{ team: 'Orbit', points: NaN }] }],
  ['extra team field','rankings',{ rows: [{ team: 'Orbit', points: 0, student: 'Not allowed' }] }], ['sparse rankings','rankings',{ rows: Array(1) }],
  ['four steps','signup',{ steps: Array(4).fill('Sample step') }], ['blank step','signup',{ steps: [' '] }], ['long step','signup',{ steps: ['S'.repeat(121)] }],
  ['signup destination','signup',{ steps: ['Ask staff.'], url: 'https://example.invalid' }],
  ['four headlines','news-placeholder',{ headlines: Array(4).fill('Sample') }], ['bad headline','news-placeholder',{ headlines: [{}] }],
  ['source URL','news-placeholder',{ headlines: ['Sample'], url: 'https://example.invalid' }], ['feed URL','news-placeholder',{ feed: 'https://example.invalid' }],
  ['photo URL','photo-placeholder',{ url: 'https://example.invalid' }], ['photo upload','photo-placeholder',{ file: 'not-an-upload' }],
  ['photo badge override','photo-placeholder',{ badge: '' }], ['null photo','photo-placeholder',null], ['array photo','photo-placeholder',[]],
  ['sparse steps','signup',{ steps: Array(1) }], ['sparse headlines','news-placeholder',{ headlines: Array(1) }],
]) test(`new screen rejects ${name}`, () => { assert.throws(() => validateInformationData(kind, value)); });
test('new screen maximum counts/lengths and numeric zero remain supported without sorting or truncation', () => {
  const rankings = { rows: Array.from({ length: 10 }, (_, index) => ({ team: 'T'.repeat(40), points: index })) };
  assert.deepEqual(validateInformationData('rankings', rankings), rankings);
  assert.equal(validateInformationData('signup', { steps: Array(3).fill('S'.repeat(120)) }).steps.length, 3);
  assert.equal(validateInformationData('news-placeholder', { headlines: Array(3).fill('H'.repeat(120)) }).headlines.length, 3);
});
function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'pcc-demo-screens-')); const filename = join(directory, 'test.sqlite'); const stores = new Set();
  t.after(() => { for (const store of stores) store.close(); rmSync(directory, { recursive: true, force: true }); });
  return { filename, open: () => { const store = new AnnouncementDraftStore({ filename, now: () => 1000 }); stores.add(store); return store; },
    close: (store) => { store.close(); stores.delete(store); } };
}
for (const [kind, contentData] of Object.entries(examples)) {
  test(`${kind} persistence/review compatibility/private edits/withdrawal preserve snapshots`, (t) => {
    const f = fixture(t); const store = f.open(); const input = { ...base, contentType: kind, contentData }; const draft = store.create(input);
    assert.deepEqual(store.displayFeed(), []);
    for (const protocol of [1,2,3]) assert.throws(() => store.publish(draft.id, 1, 0, protocol), /complete demo-screen/);
    store.publish(draft.id, 1, 0, 4); const snapshot = store.displayFeed()[0];
    assert.throws(() => store.update(draft.id, base, 1), /explicit content type/);
    const changed = kind === 'rankings' ? { rows: [{ team: 'Orbit', points: 999 }] }
      : kind === 'signup' ? { steps: ['Private revised step.'] }
        : kind === 'news-placeholder' ? { headlines: ['Private revised headline.'] } : {};
    store.update(draft.id, { ...input, body: 'Private revised introduction.', contentData: changed }, 1);
    assert.deepEqual(store.displayFeed()[0], snapshot);
    assert.throws(() => store.publish(draft.id, 1, 1, 4), PublicationConflictError);
    f.close(store); const reader = f.open(); assert.deepEqual(reader.displayFeed()[0], snapshot);
    assert.equal(reader.get(draft.id).body, 'Private revised introduction.');
    reader.publish(draft.id, 2, 1, 4); assert.equal(reader.displayFeed()[0].body, 'Private revised introduction.');
    reader.withdraw(draft.id, 2); assert.deepEqual(reader.displayFeed(), []);
    assert.deepEqual(reader.get(draft.id).contentData, changed);
  });
}
function legacy(f) {
  const db = new DatabaseSync(f.filename);
  const common = `title TEXT NOT NULL, body TEXT NOT NULL, starts_at INTEGER, ends_at INTEGER,
    content_type TEXT NOT NULL CHECK(content_type IN ('announcement','countdown','hours','rules')),
    target_at INTEGER, content_data TEXT`;
  db.exec(`CREATE TABLE announcement_drafts (id INTEGER PRIMARY KEY, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
    version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0), ${common}) STRICT;
    CREATE TABLE announcement_publications (draft_id INTEGER PRIMARY KEY REFERENCES announcement_drafts(id), public_id TEXT UNIQUE NOT NULL,
    source_version INTEGER NOT NULL, publication_version INTEGER NOT NULL, is_active INTEGER NOT NULL,
    published_at INTEGER NOT NULL, withdrawn_at INTEGER, ${common}) STRICT;`);
  const insertDraft = db.prepare('INSERT INTO announcement_drafts VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  const insertPublic = db.prepare('INSERT INTO announcement_publications VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  insertDraft.run(1,1000,1100,2,'Hours','Private intro.',null,null,'hours',null,JSON.stringify({ rows: [{ label: 'Mon', hours: 'Private hours.' }] }));
  insertDraft.run(2,1000,1100,2,'Countdown','Private target.',null,null,'countdown',9000,null);
  insertDraft.run(3,1000,1000,1,'Rules','Private retained rules.',null,null,'rules',null,JSON.stringify({ rules: ['Retained.'] }));
  insertDraft.run(4,1000,1000,1,'Private announcement','Never published.',null,null,'announcement',null,null);
  insertPublic.run(1,publicId,1,1,1,1000,null,'Hours','Approved intro.',null,null,'hours',null,JSON.stringify({ rows: [{ label: 'Mon', hours: 'Public hours.' }] }));
  insertPublic.run(2,'00000000-63ba-4a97-a6cd-a4119d4ff165',1,1,1,1000,null,'Countdown','Approved target.',null,null,'countdown',2000,null);
  insertPublic.run(3,'00000001-63ba-4a97-a6cd-a4119d4ff165',1,2,0,1000,1100,'Rules','Approved retained.',null,null,'rules',null,JSON.stringify({ rules: ['Approved retained rule.'] }));
  return db;
}
test('unversioned four-type migration preserves structured private/public differences, targets, tombstones and FK integrity', (t) => {
  const f = fixture(t); const old = legacy(f); old.close(); const store = f.open();
  assert.equal(store.get(1).contentData.rows[0].hours, 'Private hours.');
  assert.equal(store.displayFeed()[0].contentData.rows[0].hours, 'Public hours.');
  assert.equal(store.displayFeed()[0].id, publicId); assert.equal(store.get(2).targetAt, 9000); assert.equal(store.displayFeed()[1].targetAt, 2000);
  assert.equal(store.publicationStatus(3).publicationVersion, 2); assert.equal(store.publicationStatus(3).withdrawnAt, 1100);
  assert.equal(store.publicationStatus(4).publicationVersion, 0); assert.equal(store.get(1).version, 2); assert.equal(store.get(1).updatedAt, 1100);
  const check = new DatabaseSync(f.filename);
  try {
    assert.equal(check.prepare('PRAGMA user_version').get().user_version, 2);
    assert.equal(check.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
    assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(), []);
    assert.throws(() => check.exec('DELETE FROM announcement_drafts WHERE id = 1'));
    assert.equal(JSON.parse(check.prepare('SELECT content_data FROM announcement_publications WHERE draft_id = 3').get().content_data).rules[0], 'Approved retained rule.');
  } finally { check.close(); }
  assert.equal(store.create({ ...base, contentType: 'photo-placeholder', contentData: {} }).contentType, 'photo-placeholder');
});
test('four-type migration failure cannot stamp revision or leave partial tables or change old JSON data', (t) => {
  const f = fixture(t); const old = legacy(f); old.exec('CREATE TABLE announcement_publications_next (marker TEXT)'); old.close();
  assert.throws(() => f.open()); const check = new DatabaseSync(f.filename);
  try {
    assert.equal(check.prepare('PRAGMA user_version').get().user_version, 0);
    assert.equal(check.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE name = 'announcement_drafts_next'").get().n, 0);
    assert.equal(JSON.parse(check.prepare('SELECT content_data FROM announcement_publications WHERE draft_id = 1').get().content_data).rows[0].hours, 'Public hours.');
    assert.equal(check.prepare('SELECT target_at FROM announcement_drafts WHERE id = 2').get().target_at, 9000);
  } finally { check.close(); }
});
test('unknown future schema revisions fail closed rather than silently downgrading', (t) => {
  const f = fixture(t); const store = f.open(); const draft = store.create(base); f.close(store);
  const raw = new DatabaseSync(f.filename); raw.exec('PRAGMA user_version = 99'); raw.close();
  assert.throws(() => f.open(), /Unsupported schema revision/);
  const check = new DatabaseSync(f.filename);
  try { assert.equal(check.prepare('SELECT title FROM announcement_drafts WHERE id = ?').get(draft.id).title, base.title); assert.equal(check.prepare('PRAGMA user_version').get().user_version, 99); }
  finally { check.close(); }
});
