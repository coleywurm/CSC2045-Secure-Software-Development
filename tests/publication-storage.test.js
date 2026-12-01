import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDemoDraftStore } from '../src/storage/demo-database.js';
import { PublicationConflictError } from '../src/storage/announcement-drafts.js';

const input = { title: 'Synthetic published title', body: 'Fictional public text.', startsAt: 100, endsAt: 200 };
function fixture(t, initial = 100) {
  const directory = mkdtempSync(join(tmpdir(), 'pcc-publication-storage-'));
  const filename = join(directory, 'test.sqlite');
  const opened = [];
  let clock = initial;
  t.after(() => {
    for (const entry of opened) if (!entry.closed) entry.store.close();
    rmSync(directory, { recursive: true, force: true });
  });
  return {
    filename, setNow: (value) => { clock = value; },
    open() {
      const entry = { store: openDemoDraftStore(filename, { now: () => clock }), closed: false };
      opened.push(entry);
      return { store: entry.store, close: () => { entry.store.close(); entry.closed = true; } };
    },
  };
}

test('new saved drafts never enter the feed without explicit publication', (t) => {
  const { store } = fixture(t).open();
  const draft = store.create(input);
  assert.deepEqual(store.displayFeed(), []);
  assert.deepEqual(store.publicationStatus(draft.id), {
    publicationVersion: 0, isPublished: false, sourceVersion: null,
    publicId: null, publishedAt: null, withdrawnAt: null,
  });
});

test('publication copies a saved version and projects only an opaque ID and display fields', (t) => {
  const { store } = fixture(t).open();
  const draft = store.create(input);
  const state = store.publish(draft.id, 1, 0);
  assert.equal(state.isPublished, true);
  assert.equal(state.publicationVersion, 1);
  assert.equal(state.sourceVersion, 1);
  assert.match(state.publicId, /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  assert.deepEqual(store.displayFeed(), [{ id: state.publicId, ...input }]);
  assert.deepEqual(store.get(draft.id), draft); // Publishing is not a draft edit.
});

test('later draft edits cannot leak content or changed schedules into the published copy', (t) => {
  const f = fixture(t);
  const { store } = f.open();
  const draft = store.create(input);
  const first = store.publish(draft.id, 1, 0);
  const edited = { title: 'Private newer title', body: 'Private newer body.', startsAt: 300, endsAt: 400 };
  store.update(draft.id, edited, 1);
  assert.deepEqual(store.displayFeed(), [{ id: first.publicId, ...input }]);
  assert.equal(store.publicationStatus(draft.id).sourceVersion, 1);
  const replaced = store.publish(draft.id, 2, 1);
  assert.equal(replaced.publicId, first.publicId);
  assert.equal(replaced.sourceVersion, 2);
  assert.equal(replaced.publicationVersion, 2);
  assert.deepEqual(store.displayFeed(), []); // Explicit future replacement hides the old copy now.
  f.setNow(300);
  assert.deepEqual(store.displayFeed(), [{ id: first.publicId, ...edited }]);
});

test('withdrawal hides the public copy but preserves the draft and monotonic publication version', (t) => {
  const { store } = fixture(t).open();
  const draft = store.create(input);
  const published = store.publish(draft.id, 1, 0);
  store.update(draft.id, { ...input, body: 'Private new draft.' }, 1);
  const withdrawn = store.withdraw(draft.id, 1);
  assert.equal(withdrawn.isPublished, false);
  assert.equal(withdrawn.publicationVersion, 2);
  assert.equal(withdrawn.sourceVersion, 1);
  assert.deepEqual(store.displayFeed(), []);
  assert.equal(store.get(draft.id).body, 'Private new draft.');
  assert.throws(() => store.publish(draft.id, 2, 0), PublicationConflictError);
  const republished = store.publish(draft.id, 2, 2);
  assert.equal(republished.publicId, published.publicId);
  assert.equal(republished.publicationVersion, 3);
  assert.equal(store.displayFeed()[0].body, 'Private new draft.');
});

test('stale draft review cannot publish a newer version that the caller did not review', (t) => {
  const { store } = fixture(t).open();
  const draft = store.create(input);
  store.update(draft.id, { ...input, body: 'Unreviewed changes.' }, 1);
  assert.throws(() => store.publish(draft.id, 1, 0), PublicationConflictError);
  assert.equal(store.publicationStatus(draft.id).publicationVersion, 0);
  assert.deepEqual(store.displayFeed(), []);
});

test('stale publish and withdraw actions cannot replace or remove a newer publication', (t) => {
  const { store } = fixture(t).open();
  const draft = store.create(input);
  store.publish(draft.id, 1, 0);
  store.publish(draft.id, 1, 1);
  assert.throws(() => store.publish(draft.id, 1, 1), PublicationConflictError);
  assert.throws(() => store.withdraw(draft.id, 1), PublicationConflictError);
  assert.equal(store.publicationStatus(draft.id).publicationVersion, 2);
  assert.equal(store.displayFeed().length, 1);
  store.withdraw(draft.id, 2);
  assert.throws(() => store.publish(draft.id, 1, 2), PublicationConflictError);
  assert.deepEqual(store.displayFeed(), []);
});

test('withdrawing a never-published or already-withdrawn copy does not invent a publication', (t) => {
  const { store } = fixture(t).open();
  const draft = store.create(input);
  assert.throws(() => store.withdraw(draft.id, 1), PublicationConflictError);
  store.publish(draft.id, 1, 0);
  store.withdraw(draft.id, 1);
  assert.throws(() => store.withdraw(draft.id, 2), PublicationConflictError);
  assert.equal(store.publicationStatus(draft.id).publicationVersion, 2);
});

for (const value of [undefined, -1, 1.5, '0', Number.MAX_SAFE_INTEGER]) {
  test(`publish rejects invalid publication version ${value} without changing state`, (t) => {
    const { store } = fixture(t).open();
    const draft = store.create(input);
    assert.throws(() => store.publish(draft.id, 1, value), TypeError);
    assert.equal(store.publicationStatus(draft.id).publicationVersion, 0);
  });
}
for (const value of [undefined, 0, -1, 1.5, '1']) {
  test(`publish rejects invalid saved draft version ${value}`, (t) => {
    const { store } = fixture(t).open();
    const draft = store.create(input);
    assert.throws(() => store.publish(draft.id, value, 0), TypeError);
    assert.deepEqual(store.displayFeed(), []);
  });
}

test('unknown IDs stay missing and invalid IDs cannot become SQL', (t) => {
  const { store } = fixture(t).open();
  assert.equal(store.publish(999, 1, 0), null);
  assert.equal(store.withdraw(999, 1), null);
  assert.equal(store.publicationStatus(999), null);
  assert.throws(() => store.publish('1 OR 1=1', 1, 0), TypeError);
});

test('published eligibility has inclusive start/exclusive end with no real-time waiting', (t) => {
  const f = fixture(t, 99);
  const { store } = f.open();
  store.publish(store.create(input).id, 1, 0);
  assert.deepEqual(store.displayFeed(), []);
  f.setNow(100); assert.equal(store.displayFeed().length, 1);
  f.setNow(199); assert.equal(store.displayFeed().length, 1);
  f.setNow(200); assert.deepEqual(store.displayFeed(), []);
});

test('unbounded and timestamp-zero windows are handled without treating zero as absent', (t) => {
  const f = fixture(t, 0);
  const { store } = f.open();
  store.publish(store.create({ ...input, startsAt: 0, endsAt: 1 }).id, 1, 0);
  store.publish(store.create({ ...input, startsAt: null, endsAt: null }).id, 1, 0);
  assert.equal(store.displayFeed().length, 2);
  f.setNow(1); assert.equal(store.displayFeed().length, 1);
});

test('future rows are filtered before the public cap and old private rows are not deleted', (t) => {
  const { store } = fixture(t).open();
  for (let i = 0; i < 101; i += 1) {
    store.publish(store.create({ ...input, startsAt: 500, endsAt: 600 }).id, 1, 0);
  }
  const visible = store.create({ ...input, title: 'Eligible after future rows' });
  const state = store.publish(visible.id, 1, 0);
  assert.deepEqual(store.displayFeed().map((item) => item.id), [state.publicId]);
  for (let i = 0; i < 100; i += 1) store.publish(store.create(input).id, 1, 0);
  assert.equal(store.displayFeed().length, 100);
  assert.equal(store.get(1).id, 1);
});

test('failed publication clock rolls back atomically and the connection remains usable', (t) => {
  const f = fixture(t);
  const { store } = f.open();
  const draft = store.create(input);
  f.setNow(NaN);
  assert.throws(() => store.publish(draft.id, 1, 0));
  assert.equal(store.publicationStatus(draft.id).publicationVersion, 0);
  assert.throws(() => store.displayFeed());
  f.setNow(100); store.publish(draft.id, 1, 0);
  f.setNow(NaN); assert.throws(() => store.withdraw(draft.id, 1));
  assert.equal(store.publicationStatus(draft.id).publicationVersion, 1);
  f.setNow(100); assert.equal(store.displayFeed().length, 1);
});

test('snapshot times corrupted in a synthetic database fail closed in the shared eligibility rule', (t) => {
  const f = fixture(t);
  const { store } = f.open();
  store.publish(store.create(input).id, 1, 0);
  const corruption = new DatabaseSync(f.filename);
  try {
    corruption.exec('PRAGMA ignore_check_constraints = ON'); // Synthetic fixture ONLY, never app configuration.
    corruption.exec('UPDATE announcement_publications SET ends_at = 9000000000000000');
  } finally { corruption.close(); }
  assert.deepEqual(store.displayFeed(), []);
});

test('snapshots and withdrawn tombstones survive reopen while the private draft stays unchanged', (t) => {
  const f = fixture(t);
  const first = f.open();
  const draft = first.store.create(input);
  const published = first.store.publish(draft.id, 1, 0);
  first.close();
  const second = f.open();
  assert.equal(second.store.displayFeed()[0].id, published.publicId);
  second.store.withdraw(draft.id, 1);
  second.close();
  const third = f.open();
  assert.deepEqual(third.store.displayFeed(), []);
  assert.equal(third.store.publicationStatus(draft.id).publicationVersion, 2);
  assert.deepEqual(third.store.get(draft.id), draft);
});

test('adding publication schema never exposes preexisting private drafts', (t) => {
  const f = fixture(t);
  writeFileSync(f.filename, '', { mode: 0o600 });
  const old = new DatabaseSync(f.filename);
  try {
    old.exec(`CREATE TABLE announcement_drafts (
      id INTEGER PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL,
      starts_at INTEGER, ends_at INTEGER, created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL, version INTEGER NOT NULL DEFAULT 1
    ) STRICT;`);
    old.prepare('INSERT INTO announcement_drafts VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(7, 'Earlier PRIVATE draft', 'Never approved for publication.', null, null, 100, 100, 1);
  } finally { old.close(); }
  const { store } = f.open();
  assert.equal(store.get(7).body, 'Never approved for publication.');
  assert.equal(store.publicationStatus(7).publicationVersion, 0);
  assert.deepEqual(store.displayFeed(), []);
});

test('a synthetic failure after snapshot insertion rolls back the write and leaves the connection usable', (t) => {
  const f = fixture(t);
  const { store } = f.open();
  const draft = store.create(input);
  const fault = new DatabaseSync(f.filename);
  try {
    fault.exec(`CREATE TRIGGER publication_test_failure AFTER INSERT ON announcement_publications
      BEGIN SELECT RAISE(FAIL, 'Synthetic post-insert failure'); END;`);
    assert.throws(() => store.publish(draft.id, 1, 0));
    assert.equal(store.publicationStatus(draft.id).publicationVersion, 0);
    assert.deepEqual(store.displayFeed(), []);
    fault.exec('DROP TRIGGER publication_test_failure');
    assert.equal(store.publish(draft.id, 1, 0).publicationVersion, 1);
  } finally { fault.close(); }
});

test('independent connections recheck publication versions rather than trusting process memory', (t) => {
  const f = fixture(t);
  const a = f.open().store;
  const b = f.open().store;
  const draft = a.create(input);
  a.publish(draft.id, 1, 0);
  assert.throws(() => b.publish(draft.id, 1, 0), PublicationConflictError);
  b.withdraw(draft.id, 1);
  assert.throws(() => a.publish(draft.id, 1, 1), PublicationConflictError);
  assert.deepEqual(a.displayFeed(), []);
});
