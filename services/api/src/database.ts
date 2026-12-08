import pg from 'pg';
export type Db = pg.Pool | pg.PoolClient;
export function database() {
  return new pg.Pool({
    max: 8,
    connectionTimeoutMillis: 4000,
    statement_timeout: 10000,
    options: '-c search_path=identity_v3,public',
  });
}
export async function transaction<T>(
  pool: pg.Pool,
  fn: (client: pg.PoolClient) => Promise<T>,
) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const value = await fn(client);
    await client.query('COMMIT');
    return value;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
