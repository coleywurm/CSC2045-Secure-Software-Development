import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { isWithinDisplayWindow } from '../domain/display-window.js';
import { isStoredTimestamp, validateAnnouncementDraft } from '../domain/announcement-draft.js';

export class DraftConflictError extends Error {
  constructor() { super('Draft changed since it was loaded. Reload before saving.'); }
}

export class PublicationConflictError extends Error {
  constructor() { super('Draft or publication changed. Reload and review before acting.'); }
}

function requirePublicationVersion(version, allowZero = false) {
  if (!Number.isSafeInteger(version) || version < (allowZero ? 0 : 1)
      || version >= Number.MAX_SAFE_INTEGER) {
    throw new TypeError('A valid publication version is required.');
  }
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
      // Drafts and published snapshots remain separate tables.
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
      this.#database.exec(`
        CREATE TABLE IF NOT EXISTS announcement_publications (
          draft_id INTEGER PRIMARY KEY REFERENCES announcement_drafts(id) ON DELETE RESTRICT,
          public_id TEXT NOT NULL UNIQUE,
          source_version INTEGER NOT NULL CHECK(source_version > 0),
          publication_version INTEGER NOT NULL CHECK(publication_version > 0),
          is_active INTEGER NOT NULL CHECK(is_active IN (0, 1)),
          title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 120),
          body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),
          starts_at INTEGER CHECK(starts_at BETWEEN -8640000000000000 AND 8640000000000000),
          ends_at INTEGER CHECK(ends_at BETWEEN -8640000000000000 AND 8640000000000000),
          published_at INTEGER NOT NULL,
          withdrawn_at INTEGER,
          CHECK(starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at),
          CHECK((is_active = 1 AND withdrawn_at IS NULL) OR (is_active = 0 AND withdrawn_at IS NOT NULL))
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

  publicationStatus(id) {
    requireDraftId(id);
    if (!this.get(id)) return null;
    const row = this.#database.prepare(`SELECT public_id, source_version,
      publication_version, is_active, published_at, withdrawn_at
      FROM announcement_publications WHERE draft_id = ?`).get(id);
    return {
      publicationVersion: row?.publication_version ?? 0,
      isPublished: row?.is_active === 1,
      sourceVersion: row?.source_version ?? null,
      publicId: row?.public_id ?? null,
      publishedAt: row?.published_at ?? null,
      withdrawnAt: row?.withdrawn_at ?? null,
    };
  }

  #transaction(action) {
    this.#database.exec('BEGIN IMMEDIATE');
    try {
      const result = action();
      this.#database.exec('COMMIT');
      return result;
    } catch (error) {
      try { this.#database.exec('ROLLBACK'); } catch { /* Preserve original failure. */ }
      throw error;
    }
  }

  #publicationTime(state) {
    const timestamp = this.#now();
    if (!isStoredTimestamp(timestamp)) throw new TypeError('Clock returned an invalid timestamp.');
    return Math.max(timestamp, state.publishedAt ?? timestamp, state.withdrawnAt ?? timestamp);
  }

  publish(id, expectedDraftVersion, expectedPublicationVersion) {
    requireDraftId(id);
    if (!Number.isSafeInteger(expectedDraftVersion) || expectedDraftVersion <= 0) {
      throw new TypeError('A valid draft version is required.');
    }
    requirePublicationVersion(expectedPublicationVersion, true);
    return this.#transaction(() => {
      const draft = this.get(id);
      if (!draft) return null;
      const state = this.publicationStatus(id);
      if (draft.version !== expectedDraftVersion || state.publicationVersion !== expectedPublicationVersion) {
        throw new PublicationConflictError();
      }
      // Revalidate the stored saved version; never accept caller-supplied content here.
      const snapshot = validateAnnouncementDraft({
        title: draft.title, body: draft.body, startsAt: draft.startsAt, endsAt: draft.endsAt,
      });
      const timestamp = this.#publicationTime(state);
      this.#database.prepare(`
        INSERT INTO announcement_publications
          (draft_id, public_id, source_version, publication_version, is_active,
            title, body, starts_at, ends_at, published_at, withdrawn_at)
        VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, NULL)
        ON CONFLICT(draft_id) DO UPDATE SET source_version = excluded.source_version,
          publication_version = excluded.publication_version, is_active = 1,
          title = excluded.title, body = excluded.body, starts_at = excluded.starts_at,
          ends_at = excluded.ends_at, published_at = excluded.published_at, withdrawn_at = NULL
      `).run(id, state.publicId ?? randomUUID(), draft.version, state.publicationVersion + 1,
        snapshot.title, snapshot.body, snapshot.startsAt, snapshot.endsAt, timestamp);
      return this.publicationStatus(id);
    });
  }

  withdraw(id, expectedPublicationVersion) {
    requireDraftId(id);
    requirePublicationVersion(expectedPublicationVersion);
    return this.#transaction(() => {
      const state = this.publicationStatus(id);
      if (!state) return null;
      if (!state.isPublished || state.publicationVersion !== expectedPublicationVersion) {
        throw new PublicationConflictError();
      }
      const result = this.#database.prepare(`UPDATE announcement_publications
        SET is_active = 0, publication_version = publication_version + 1, withdrawn_at = ?
        WHERE draft_id = ? AND publication_version = ? AND is_active = 1`)
        .run(this.#publicationTime(state), id, expectedPublicationVersion);
      if (result.changes !== 1) throw new PublicationConflictError();
      return this.publicationStatus(id);
    });
  }

  displayFeed() {
    const now = this.#now();
    if (!isStoredTimestamp(now)) throw new Error('Invalid feed clock.');
    // Filter before LIMIT so future/expired rows cannot crowd out eligible ones.
    const rows = this.#database.prepare(`SELECT public_id AS id, title, body,
      starts_at AS startsAt, ends_at AS endsAt FROM announcement_publications
      WHERE is_active = 1 AND (starts_at IS NULL OR starts_at <= ?)
        AND (ends_at IS NULL OR ends_at > ?) ORDER BY draft_id ASC LIMIT 100`).all(now, now);
    return rows.filter((row) => isWithinDisplayWindow(row, now)).map((row) => ({
      id: row.id, title: row.title, body: row.body, startsAt: row.startsAt, endsAt: row.endsAt,
    }));
  }

  close() {
    this.#database.close();
  }
}
