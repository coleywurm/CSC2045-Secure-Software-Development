import { upgradeManagementSchema } from './management-schema.js';
import { upgradeInformationSchema } from './information-schema.js';
import { INFORMATION_TYPES, validateInformationData } from '../web/information-data.js';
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
  created_at AS createdAt, updated_at AS updatedAt, version,
  content_type AS contentType, target_at AS targetAt, content_data AS contentData`;

function contentView(row) {
  const { contentType, targetAt, contentData, ...base } = row;
  if (contentType === 'announcement') return base;
  if (contentType === 'countdown') return { ...base, contentType, targetAt };
  return { ...base, contentType, contentData: validateInformationData(contentType, JSON.parse(contentData)) };
}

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
      this.#transaction(() => {
      const revision = this.#database.prepare('PRAGMA user_version').get().user_version;
      const originalColumns = this.#database.prepare('PRAGMA table_info(announcement_drafts)').all();
      const contentColumns = ['title', 'body', 'starts_at', 'ends_at', 'content_type', 'target_at', 'content_data'];
      const draftColumns = [...contentColumns, 'id', 'created_at', 'updated_at', 'version', 'display_priority', 'is_archived', 'management_version'];
      const publicColumns = [...contentColumns, 'draft_id', 'public_id', 'source_version', 'publication_version', 'is_active', 'published_at', 'withdrawn_at'];
      if (originalColumns.some((c) => !draftColumns.includes(c.name))
          || this.#database.prepare('PRAGMA table_info(announcement_publications)').all().some((c) => !publicColumns.includes(c.name))) {
        throw new Error('Custom database columns require a reviewed migration.');
      }
      if (revision < 2 && originalColumns.some((c) => ['display_priority', 'is_archived', 'management_version'].includes(c.name))) {
        throw new Error('Incomplete management schema; review database before upgrade.');
      }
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
      // Upgrade both tables atomically; defaults never publish private drafts.
      for (const table of ['announcement_drafts', 'announcement_publications']) {
        const columns = this.#database.prepare(`PRAGMA table_info(${table})`).all();
        if (!columns.some((column) => column.name === 'content_type')) {
          this.#database.exec(`ALTER TABLE ${table} ADD COLUMN content_type TEXT NOT NULL
            DEFAULT 'announcement' CHECK(content_type IN ('announcement', 'countdown'))`);
        }
        if (!columns.some((column) => column.name === 'target_at')) {
          this.#database.exec(`ALTER TABLE ${table} ADD COLUMN target_at INTEGER
            CHECK((content_type = 'announcement' AND target_at IS NULL) OR
              (content_type = 'countdown' AND target_at IS NOT NULL
                AND target_at BETWEEN -8640000000000000 AND 8640000000000000))`);
        }
      }
      upgradeInformationSchema(this.#database);
      upgradeManagementSchema(this.#database);
      });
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
        (title, body, starts_at, ends_at, created_at, updated_at, content_type, target_at, content_data)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(draft.title, draft.body, draft.startsAt, draft.endsAt, timestamp, timestamp,
      draft.contentType ?? 'announcement', draft.targetAt ?? null,
      draft.contentData ? JSON.stringify(draft.contentData) : null);
    return this.get(Number(result.lastInsertRowid));
  }

  list() {
    return this.#database.prepare(`SELECT ${SELECT_FIELDS} FROM announcement_drafts WHERE is_archived = 0
      ORDER BY updated_at DESC, id DESC LIMIT 100`).all().map(contentView);
  }

  update(id, input, expectedVersion) {
    requireDraftId(id);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion <= 0
        || expectedVersion === Number.MAX_SAFE_INTEGER) {
      throw new TypeError('A valid draft version is required.');
    }
    if (input?.contentType === undefined && this.get(id)?.contentType !== undefined) {
      throw new TypeError('Reload the editor: structured edits require an explicit content type.');
    }
    const draft = validateAnnouncementDraft(input);
    const timestamp = this.#now();
    if (!isStoredTimestamp(timestamp)) throw new TypeError('Clock returned an invalid timestamp.');
    const result = this.#database.prepare(`
      UPDATE announcement_drafts SET title = ?, body = ?, starts_at = ?, ends_at = ?,
        updated_at = MAX(updated_at, ?), version = version + 1, content_type = ?, target_at = ?, content_data = ?
      WHERE id = ? AND version = ? AND is_archived = 0
    `).run(draft.title, draft.body, draft.startsAt, draft.endsAt, timestamp,
      draft.contentType ?? 'announcement', draft.targetAt ?? null,
      draft.contentData ? JSON.stringify(draft.contentData) : null, id, expectedVersion);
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
    return row ? contentView(row) : null;
  }

  managementStatus(id) {
    requireDraftId(id);
    const row = this.#database.prepare(`SELECT display_priority AS displayPriority,
      is_archived AS archived, management_version AS managementVersion FROM announcement_drafts WHERE id = ?`).get(id);
    if (!row) return null;
    const snapshot = this.#database.prepare(`SELECT title, starts_at, ends_at FROM announcement_publications WHERE draft_id = ?`).get(id);
    return { displayPriority: row.displayPriority, isArchived: row.archived === 1, managementVersion: row.managementVersion,
      publicTitle: snapshot?.title ?? null, publicStartsAt: snapshot?.starts_at ?? null, publicEndsAt: snapshot?.ends_at ?? null };
  }

  managementList({ archived = false, after = 0 } = {}) {
    if (typeof archived !== 'boolean' || !Number.isSafeInteger(after) || after < 0) throw new TypeError('Invalid management page.');
    const rows = this.#database.prepare(`SELECT id FROM announcement_drafts WHERE is_archived = ? AND id > ? ORDER BY id ASC LIMIT 101`)
      .all(Number(archived), after);
    return { records: rows.slice(0, 100).map(({ id }) => ({ ...this.get(id), management: this.managementStatus(id), publication: this.publicationStatus(id) })),
      limit: 100, nextAfter: rows.length > 100 ? rows[99].id : null };
  }

  manage(id, action, expected, priority) {
    requireDraftId(id);
    if (!['priority', 'archive', 'restore'].includes(action)) throw new TypeError('Unknown management action.');
    if (!expected || Object.keys(expected).length !== 3 || !['version', 'publicationVersion', 'managementVersion'].every((key) => Object.hasOwn(expected, key))) {
      throw new TypeError('Exact management version fields required.');
    }
    for (const key of ['version', 'managementVersion']) {
      if (!Number.isSafeInteger(expected[key]) || expected[key] < 1 || expected[key] >= Number.MAX_SAFE_INTEGER) throw new TypeError('Invalid management version.');
    }
    requirePublicationVersion(expected.publicationVersion, true);
    if (action === 'priority' ? !Number.isInteger(priority) || priority < 1 || priority > 999999 : priority !== undefined) throw new TypeError('Invalid display priority.');
    return this.#transaction(() => {
      const draft = this.get(id);
      if (!draft) return null;
      const state = this.publicationStatus(id);
      const management = this.managementStatus(id);
      if (draft.version !== expected.version || state.publicationVersion !== expected.publicationVersion
          || management.managementVersion !== expected.managementVersion || management.isArchived !== (action === 'restore')) {
        throw new PublicationConflictError();
      }
      if (action === 'priority') {
        this.#database.prepare(`UPDATE announcement_drafts SET display_priority = ?, management_version = management_version + 1 WHERE id = ?`).run(priority, id);
      } else {
        this.#database.prepare(`UPDATE announcement_drafts SET is_archived = ?, version = version + 1,
          management_version = management_version + 1 WHERE id = ?`).run(Number(action === 'archive'), id);
        if (action === 'archive' && state.isPublished) {
          this.#database.prepare(`UPDATE announcement_publications SET is_active = 0,
            publication_version = publication_version + 1, withdrawn_at = ? WHERE draft_id = ?`).run(this.#publicationTime(state), id);
        }
      }
      return { ...this.get(id), management: this.managementStatus(id), publication: this.publicationStatus(id) };
    });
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

  publish(id, expectedDraftVersion, expectedPublicationVersion, reviewVersion = 1) {
    requireDraftId(id);
    if (!Number.isSafeInteger(expectedDraftVersion) || expectedDraftVersion <= 0) {
      throw new TypeError('A valid draft version is required.');
    }
    requirePublicationVersion(expectedPublicationVersion, true);
    return this.#transaction(() => {
      const draft = this.get(id);
      if (!draft) return null;
      const state = this.publicationStatus(id);
      if (this.managementStatus(id).isArchived) throw new PublicationConflictError();
      if (draft.version !== expectedDraftVersion || state.publicationVersion !== expectedPublicationVersion) {
        throw new PublicationConflictError();
      }
      if (draft.contentType === 'countdown' && ![2, 3, 4].includes(reviewVersion)) {
        throw new TypeError('Reload the editor: countdown-aware publication review is required.');
      }
      if (['hours', 'rules'].includes(draft.contentType) && ![3, 4].includes(reviewVersion)) {
        throw new TypeError('Reload the editor: complete hours/rules publication review is required.');
      }
      if (INFORMATION_TYPES.includes(draft.contentType) && !['hours', 'rules'].includes(draft.contentType) && reviewVersion !== 4) {
        throw new TypeError('Reload the editor: complete demo-screen publication review is required.');
      }
      // Revalidate the stored saved version; never accept caller-supplied content here.
      const snapshot = validateAnnouncementDraft({
        title: draft.title, body: draft.body, startsAt: draft.startsAt, endsAt: draft.endsAt,
        contentType: draft.contentType, targetAt: draft.targetAt, contentData: draft.contentData,
      });
      if (state.publicationVersion >= Number.MAX_SAFE_INTEGER) throw new PublicationConflictError();
      const timestamp = this.#publicationTime(state);
      this.#database.prepare(`
        INSERT INTO announcement_publications
          (draft_id, public_id, source_version, publication_version, is_active,
            title, body, starts_at, ends_at, published_at, withdrawn_at, content_type, target_at, content_data)
        VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, NULL, ?, ?, ?)
        ON CONFLICT(draft_id) DO UPDATE SET source_version = excluded.source_version,
          publication_version = excluded.publication_version, is_active = 1,
          title = excluded.title, body = excluded.body, starts_at = excluded.starts_at,
          ends_at = excluded.ends_at, published_at = excluded.published_at, withdrawn_at = NULL,
          content_type = excluded.content_type, target_at = excluded.target_at, content_data = excluded.content_data
      `).run(id, state.publicId ?? randomUUID(), draft.version, state.publicationVersion + 1,
        snapshot.title, snapshot.body, snapshot.startsAt, snapshot.endsAt, timestamp,
        snapshot.contentType ?? 'announcement', snapshot.targetAt ?? null,
        snapshot.contentData ? JSON.stringify(snapshot.contentData) : null);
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

  displayFeed() { return this.displayEnvelope().items; }

  displayEnvelope() {
    const now = this.#now();
    if (!isStoredTimestamp(now)) throw new Error('Invalid feed clock.');
    // Filter before LIMIT so future/expired rows cannot crowd out eligible ones.
    const rows = this.#database.prepare(`SELECT p.public_id AS id, p.title, p.body,
      p.starts_at AS startsAt, p.ends_at AS endsAt, p.content_type AS contentType,
      p.target_at AS targetAt, p.content_data AS contentData FROM announcement_publications p
      JOIN announcement_drafts d ON d.id = p.draft_id
      WHERE p.is_active = 1 AND d.is_archived = 0 AND (p.starts_at IS NULL OR p.starts_at <= ?)
        AND (p.ends_at IS NULL OR p.ends_at > ?) ORDER BY d.display_priority ASC, p.draft_id ASC LIMIT 100`).all(now, now);
    return { serverNow: now, limit: 100,
      items: rows.filter((row) => isWithinDisplayWindow(row, now)).map(contentView) };
  }

  close() {
    this.#database.close();
  }
}
