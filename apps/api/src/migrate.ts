import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { db, transaction } from './db';

async function migrate() {
  const dir = resolve(__dirname, '../migrations');
  await transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(241130)');
    await client.query('CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    for (const name of (await readdir(dir)).filter(n => n.endsWith('.sql')).sort()) {
      if ((await client.query('SELECT 1 FROM migrations WHERE name=$1', [name])).rowCount) continue;
      await client.query(await readFile(resolve(dir, name), 'utf8'));
      await client.query('INSERT INTO migrations(name) VALUES($1)', [name]);
      console.log(name);
    }
  });
}
migrate().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.end());
