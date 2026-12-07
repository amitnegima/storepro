import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';

export async function localDatabase(filename = ':memory:') {
  const sqlite = new DatabaseSync(filename);
  sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  const migrations = ['0000_bookmax.sql', '0001_trip_stops.sql', '0002_requests.sql', '0003_request_tracking.sql'];
  const schemaVersion = sqlite.prepare('PRAGMA user_version');
  try {
    for (const [index, file] of migrations.entries()) {
      const version = index + 1;
      if (schemaVersion.get().user_version >= version) continue;
      const sql = await readFile(new URL(`../drizzle/${file}`, import.meta.url), 'utf8');
      sqlite.exec('BEGIN IMMEDIATE;');
      try {
        if (schemaVersion.get().user_version < version) sqlite.exec(`${sql}\nPRAGMA user_version = ${version};`);
        sqlite.exec('COMMIT;');
      } catch (error) {
        sqlite.exec('ROLLBACK;');
        throw error;
      }
    }
  } catch (error) {
    sqlite.close();
    throw error;
  }
  function prepare(sql) {
    const statement = sqlite.prepare(sql);
    const bind = (...parameters) => {
      const inputs = parameters.map(value => value instanceof ArrayBuffer ? new Uint8Array(value) : value);
      return {
        async first() { return statement.get(...inputs) ?? null; },
        async all() { return {results: statement.all(...inputs)}; },
        async run() { return {meta: {changes: statement.run(...inputs).changes}}; },
        execute() {
          if (statement.columns().length) return {results: statement.all(...inputs)};
          return {meta: {changes: statement.run(...inputs).changes}};
        },
      };
    };
    return {...bind(), bind};
  }
  return {
    prepare,
    async batch(statements) {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const results = statements.map(statement => statement.execute());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
    close: () => sqlite.close(),
  };
}
