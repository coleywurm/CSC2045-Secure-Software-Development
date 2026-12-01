import { DatabaseSync } from 'node:sqlite';
import { isStoredTimestamp, validateAnnouncementDraft } from '../domain/announcement-draft.js';

export class DraftConflictError extends Error {
  constructor() { super('Draft changed since it was loaded. Reload before saving.'); }
}

function requireDraftId(id) {
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new TypeError('Draft ID must be a positive safe integer.');
  }
}

const SELECT_FIELDS = `id, title, body, starts_at AS startsAt, ends_at AS endsAt,
  created_at AS createdAt, updated_at AS updatedAt, version`;

/** Persistence only: callers must authorize access before exposing it. */
export class AnnouncementDraftStore {
  #database;
  #now;

  constructor({ filename, now = Date.now } = {}) {
    if (typeof filename !== 'string' || filename.trim().length === 0) {
      throw new TypeError('An explicit database filename is required.');
    }
    if (typeof now !== 'function') throw new TypeError('Clock must be a function.');
    this.#now = now;
    this.#database = new DatabaseSync(filename, {
      enableForeignKeyConstraints: true,
      enableDoubleQuotedStringLiterals: false,
    });
    try {
      // Dedicated draft table: this is NOT the future public/published snapshot.
      this.#database.exec(`
        CREATE TABLE IF NOT EXISTS announcement_drafts (
          id INTEGER PRIMARY KEY,
          title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 120),
          body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),
          starts_at INTEGER CHECK(starts_at BETWEEN -8640000000000000 AND 8640000000000000),
          ends_at INTEGER CHECK(ends_at BETWEEN -8640000000000000 AND 8640000000000000),
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0),
          CHECK(starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at)
        ) STRICT;
      `);
      // One additive migration for databases made by the earlier create/get slice.
      const fields = this.#database.prepare('PRAGMA table_info(announcement_drafts)').all();
      if (!fields.some((field) => field.name === 'version')) {
        this.#database.exec('ALTER TABLE announcement_drafts ADD COLUMN version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0)');
      }
    } catch (error) {
      this.#database.close();
      throw error;
    }
  }

  create(input) {
    const draft = validateAnnouncementDraft(input);
    const timestamp = this.#now();
    if (!isStoredTimestamp(timestamp)) throw new TypeError('Clock returned an invalid timestamp.');
    const result = this.#database.prepare(`
      INSERT INTO announcement_drafts
        (title, body, starts_at, ends_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(draft.title, draft.body, draft.startsAt, draft.endsAt, timestamp, timestamp);
    return this.get(Number(result.lastInsertRowid));
  }

  list() {
    return this.#database.prepare(`SELECT ${SELECT_FIELDS} FROM announcement_drafts
      ORDER BY updated_at DESC, id DESC LIMIT 100`).all().map((row) => ({ ...row }));
  }

  update(id, input, expectedVersion) {
    requireDraftId(id);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion <= 0
        || expectedVersion === Number.MAX_SAFE_INTEGER) {
      throw new TypeError('A valid draft version is required.');
    }
    const draft = validateAnnouncementDraft(input);
    const timestamp = this.#now();
    if (!isStoredTimestamp(timestamp)) throw new TypeError('Clock returned an invalid timestamp.');
    const result = this.#database.prepare(`
      UPDATE announcement_drafts SET title = ?, body = ?, starts_at = ?, ends_at = ?,
        updated_at = MAX(updated_at, ?), version = version + 1
      WHERE id = ? AND version = ?
    `).run(draft.title, draft.body, draft.startsAt, draft.endsAt, timestamp, id, expectedVersion);
    if (result.changes === 0) {
      if (this.get(id)) throw new DraftConflictError();
      return null;
    }
    return this.get(id);
  }

  get(id) {
    requireDraftId(id);
    const row = this.#database.prepare(`SELECT ${SELECT_FIELDS}
      FROM announcement_drafts WHERE id = ?`).get(id);
    return row ? { ...row } : null;
  }

  close() {
    this.#database.close();
  }
}
