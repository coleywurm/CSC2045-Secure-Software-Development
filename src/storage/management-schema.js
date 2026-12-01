// Invoked only inside the constructor's BEGIN IMMEDIATE transaction.
export function upgradeManagementSchema(database) {
  const revision = database.prepare('PRAGMA user_version').get().user_version;
  const columns = database.prepare('PRAGMA table_info(announcement_drafts)').all();
  const present = ['display_priority', 'is_archived', 'management_version'].map((name) => columns.some((c) => c.name === name));
  if (revision === 2 && !present.every(Boolean)) throw new Error('Incomplete management schema; review database before upgrade.');
  if (revision !== 2 && (revision !== 1 || present.some(Boolean))) throw new Error('Unsupported or incomplete management schema; review database before upgrade.');
  const custom = database.prepare(`SELECT name FROM sqlite_schema WHERE (tbl_name IN ('announcement_drafts','announcement_publications')
    AND type IN ('trigger','index') AND sql IS NOT NULL) OR type = 'view'`).all();
  if (custom.length) throw new Error('Custom database objects require a reviewed migration.');
  if (revision === 2) {
    const sql = database.prepare("SELECT sql FROM sqlite_schema WHERE name = 'announcement_drafts'").get().sql.replace(/\s+/g, '').toLowerCase();
    for (const [name, value, constraint] of [['display_priority', '1', 'display_prioritybetween1and999999'], ['is_archived', '0', 'is_archivedin(0,1)'], ['management_version', '1', 'management_version>0']]) {
      const column = columns.find((c) => c.name === name);
      if (column.type !== 'INTEGER' || column.notnull !== 1 || column.dflt_value !== value || !sql.includes(`check(${constraint})`)) throw new Error('Custom management schema requires review.');
    }
    if (database.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Management schema foreign-key check failed.');
    return;
  }
  database.exec(`ALTER TABLE announcement_drafts ADD COLUMN display_priority INTEGER NOT NULL DEFAULT 1 CHECK(display_priority BETWEEN 1 AND 999999);
    ALTER TABLE announcement_drafts ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0 CHECK(is_archived IN (0,1));
    ALTER TABLE announcement_drafts ADD COLUMN management_version INTEGER NOT NULL DEFAULT 1 CHECK(management_version > 0);`);
  if (database.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Management migration foreign-key check failed.');
  database.exec('PRAGMA user_version = 2');
}
