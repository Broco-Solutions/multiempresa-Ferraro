import { writeFile } from 'node:fs/promises';
import { Pool } from 'pg';
import { getMigrations } from 'better-auth/db/migration';
import { authDatabasePoolOptions, authEnvSchema, createAuth } from '../src/infrastructure/auth/config';

// Explicit operator command only. Never imported by the application or build.
const config = authEnvSchema.safeParse(process.env);
if (!config.success) {
  console.error('Configuración de autenticación incompleta.');
  process.exit(1);
}

const pool = new Pool({
  ...authDatabasePoolOptions(config.data),
  connectionTimeoutMillis: 5000,
});
try {
  const auth = createAuth(pool, config.data);
  const plan = await getMigrations(auth.options);
  if (process.argv.includes('--apply')) {
    await plan.runMigrations();

    const result = await pool.query<{ total: number }>(
      'SELECT COUNT(*)::integer AS total FROM "user"',
    );
    const indexes = await pool.query<{ is_unique: boolean; is_valid: boolean; expression: string | null }>(
      'SELECT i.indisunique AS is_unique, i.indisvalid AS is_valid, ' +
      'pg_get_expr(i.indexprs, i.indrelid) AS expression ' +
      'FROM pg_index i JOIN pg_class idx ON idx.oid = i.indexrelid ' +
      'JOIN pg_class tbl ON tbl.oid = i.indrelid ' +
      'JOIN pg_namespace ns ON ns.oid = tbl.relnamespace ' +
      'WHERE idx.relname = \'single_owner\' AND tbl.relname = \'user\' ' +
      'AND ns.nspname = current_schema()',
    );
    const count = result.rows[0]?.total;
    const validSingleIndex = indexes.rows.length === 1 &&
      indexes.rows[0]?.is_unique && indexes.rows[0]?.is_valid &&
      indexes.rows[0]?.expression === 'true';

    if (count === 0 && indexes.rows.length === 0) {
      // Fresh installation: enforce exactly one initial bootstrap account.
      await pool.query('CREATE UNIQUE INDEX single_owner ON "user" ((true))');
    } else if ((count === 0 || count === 1) && validSingleIndex) {
      // Empty prepared or original one-owner deployment: unchanged.
    } else if (count === 2 && indexes.rows.length === 0) {
      // Explicitly transitioned deployment: never recreate the old index.
    } else {
      throw new Error('INVALID_AUTH_SCHEMA_STATE');
    }
    console.info('Esquema de identidad verificado.');
  } else {
    await writeFile(
      'docs/auth-schema.sql',
      (await plan.compileMigrations()) +
      '\nCREATE UNIQUE INDEX IF NOT EXISTS single_owner ON "user" ((true));\n',
    );
    console.info('Plan SQL inicial generado; no se aplicaron cambios.');
  }
} catch {
  console.error('No fue posible preparar el esquema de identidad.');
  process.exitCode = 1;
} finally {
  await pool.end();
}
