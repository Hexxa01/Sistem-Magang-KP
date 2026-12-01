import { Pool, PoolClient } from 'pg';

export const db = new Pool({ connectionString: process.env.DATABASE_URL });
export type Connection = Pool | PoolClient;

export async function transaction<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
