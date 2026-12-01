import { DatabaseSync } from 'node:sqlite';
import { isStoredTimestamp, validateAnnouncementDraft } from '../domain/announcement-draft.js';

/** Internal persistence only: callers must authorize access before exposing it. */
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
          CHECK(starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at)
        ) STRICT;
      `);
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

  get(id) {
    if (!Number.isSafeInteger(id) || id <= 0) {
      throw new TypeError('Draft ID must be a positive safe integer.');
    }
    const row = this.#database.prepare(`
      SELECT id, title, body, starts_at AS startsAt, ends_at AS endsAt,
        created_at AS createdAt, updated_at AS updatedAt
      FROM announcement_drafts WHERE id = ?
    `).get(id);
    return row ? { ...row } : null;
  }

  close() {
    this.#database.close();
  }
}
