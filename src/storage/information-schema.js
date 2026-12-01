// Called inside the store's existing BEGIN IMMEDIATE transaction. Fixed SQL names only.
export function upgradeInformationSchema(database) {
  const tables = ['announcement_drafts', 'announcement_publications'];
  const upgraded = tables.map((table) => database.prepare(`PRAGMA table_info(${table})`).all()
    .some((column) => column.name === 'content_data'));
  const revision = database.prepare('PRAGMA user_version').get().user_version;
  if ([1, 2].includes(revision) && upgraded.every(Boolean)) return;
  if (revision !== 0) throw new Error('Unsupported schema revision; review database before upgrade.');
  if (upgraded.some(Boolean) && !upgraded.every(Boolean)) throw new Error('Incomplete information schema; review database before upgrade.');
  const informationTypes = "'hours','rules','rankings','signup','news-placeholder','photo-placeholder'";
  const custom = database.prepare(`SELECT name FROM sqlite_schema WHERE (tbl_name IN (?, ?)
    AND type IN ('trigger', 'index') AND sql IS NOT NULL) OR type = 'view'`).all(...tables);
  if (custom.length) throw new Error('Custom database objects require a reviewed migration.');
  const content = `title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 120),
    body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),
    starts_at INTEGER CHECK(starts_at BETWEEN -8640000000000000 AND 8640000000000000),
    ends_at INTEGER CHECK(ends_at BETWEEN -8640000000000000 AND 8640000000000000),
    content_type TEXT NOT NULL DEFAULT 'announcement' CHECK(content_type IN ('announcement','countdown',${informationTypes})),
    target_at INTEGER,
    content_data TEXT,
    CHECK(starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at),
    CHECK((content_type = 'countdown' AND target_at IS NOT NULL AND target_at BETWEEN -8640000000000000 AND 8640000000000000)
      OR (content_type != 'countdown' AND target_at IS NULL)),
    CHECK((content_type IN (${informationTypes}) AND content_data IS NOT NULL AND length(content_data) <= 16384 AND json_valid(content_data))
      OR (content_type NOT IN (${informationTypes}) AND content_data IS NULL)),
    CHECK(content_type NOT IN (${informationTypes}) OR length(body) <= 240)`;
  database.exec(`CREATE TABLE announcement_drafts_next (
    id INTEGER PRIMARY KEY, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
    version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0), ${content}) STRICT;
    CREATE TABLE announcement_publications_next (
    draft_id INTEGER PRIMARY KEY REFERENCES announcement_drafts_next(id) ON DELETE RESTRICT,
    public_id TEXT NOT NULL UNIQUE, source_version INTEGER NOT NULL CHECK(source_version > 0),
    publication_version INTEGER NOT NULL CHECK(publication_version > 0),
    is_active INTEGER NOT NULL CHECK(is_active IN (0,1)), published_at INTEGER NOT NULL,
    withdrawn_at INTEGER, ${content},
    CHECK((is_active = 1 AND withdrawn_at IS NULL) OR (is_active = 0 AND withdrawn_at IS NOT NULL))) STRICT;`);
  const fields = 'title, body, starts_at, ends_at, content_type, target_at'
    + (upgraded.every(Boolean) ? ', content_data' : '');
  database.exec(`INSERT INTO announcement_drafts_next (id, created_at, updated_at, version, ${fields})
    SELECT id, created_at, updated_at, version, ${fields} FROM announcement_drafts;
    INSERT INTO announcement_publications_next (draft_id, public_id, source_version, publication_version,
      is_active, published_at, withdrawn_at, ${fields})
    SELECT draft_id, public_id, source_version, publication_version, is_active, published_at, withdrawn_at, ${fields}
      FROM announcement_publications;
    DROP TABLE announcement_publications;
    DROP TABLE announcement_drafts;
    ALTER TABLE announcement_drafts_next RENAME TO announcement_drafts;
    ALTER TABLE announcement_publications_next RENAME TO announcement_publications;`);
  if (database.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Migration foreign-key check failed.');
  database.exec('PRAGMA user_version = 1');
}
