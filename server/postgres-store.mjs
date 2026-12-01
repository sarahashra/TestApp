import { createMemoryStore, createSeedState } from './memory-store.mjs';

export function createPostgresStore(pool, adminUsers) {
  let initialization;

  async function initialize() {
    const seed = createSeedState({ includeLocalAdmin: false });
    if (!seed.products.length) throw new Error('The catalog snapshot is missing or empty');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(932713501)');
      await client.query(`
        CREATE TABLE IF NOT EXISTS nisa_store_state (
          id integer PRIMARY KEY CHECK (id = 1),
          data jsonb NOT NULL
        )
      `);
      await client.query(
        'INSERT INTO nisa_store_state (id, data) VALUES (1, $1) ON CONFLICT (id) DO NOTHING',
        [JSON.stringify(seed)],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  return async function openStore({ writable }) {
    initialization ??= initialize().catch(error => {
      initialization = undefined;
      throw error;
    });
    await initialization;

    if (!writable) {
      const { rows } = await pool.query('SELECT data FROM nisa_store_state WHERE id = 1');
      return {
        store: createMemoryStore({
          state: rows[0].data,
          adminUsers,
          save() { throw new Error('Cannot write through a read-only request'); },
        }),
        async finish() {},
      };
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Serialize read-modify-write operations across serverless instances.
      const { rows } = await client.query('SELECT data FROM nisa_store_state WHERE id = 1 FOR UPDATE');
      const state = rows[0].data;
      let changed = false;
      const store = createMemoryStore({ state, adminUsers, save() { changed = true; } });
      return {
        store,
        async finish(success) {
          try {
            if (success && changed) {
              await client.query('UPDATE nisa_store_state SET data = $1 WHERE id = 1', [JSON.stringify(state)]);
            }
            await client.query(success ? 'COMMIT' : 'ROLLBACK');
          } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
          } finally {
            client.release();
          }
        },
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      client.release();
      throw error;
    }
  };
}
