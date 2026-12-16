/**
 * Whether a D1 table exists, asked of sqlite_master once per instance.
 *
 * The rates, funds, FX close, Global Latest and notice readers check their
 * table before every read, and each check scans the schema table: up to six
 * extra D1 reads on one market page, three on the homepage, one on every page
 * that shows the notice. A table that exists does not disappear while an
 * instance runs, so a yes is kept for the instance's life. A no is not kept:
 * once the migration runs, the next request sees the table.
 */
const known = new WeakMap();

export async function tableExists(db, name) {
  let tables = known.get(db);
  if (tables?.has(name)) return true;
  const row = await db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1`).bind(name).first();
  if (!row) return false;
  if (!tables) {
    tables = new Set();
    known.set(db, tables);
  }
  tables.add(name);
  return true;
}
