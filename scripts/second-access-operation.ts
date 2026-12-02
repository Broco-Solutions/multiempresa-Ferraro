import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

type AccountRow = {
  id: string;
  email: string;
  active: boolean;
  has_credential: boolean;
};

type IndexRow = { is_unique: boolean; is_valid: boolean; expression: string | null };

/**
 * Private operator-only state check. This is not an HTTP service.
 * A single owner is protected by single_owner; after the atomic transition,
 * precisely two accounts exist without that index. All other states fail closed.
 */
export async function inspectSecondAccess(client: PoolClient) {
  const [usersResult, indexResult] = await Promise.all([
    client.query<AccountRow>(
      'SELECT u.id, u.email, u.active, EXISTS (SELECT 1 FROM account a ' +
      'WHERE a."userId" = u.id AND a."providerId" = \'credential\' ' +
      'AND a.password IS NOT NULL) AS has_credential FROM "user" u ORDER BY u.id',
    ),
    client.query<IndexRow>(
      'SELECT i.indisunique AS is_unique, i.indisvalid AS is_valid, ' +
      'pg_get_expr(i.indexprs, i.indrelid) AS expression ' +
      'FROM pg_index i JOIN pg_class idx ON idx.oid = i.indexrelid ' +
      'JOIN pg_class tbl ON tbl.oid = i.indrelid ' +
      'JOIN pg_namespace ns ON ns.oid = tbl.relnamespace ' +
      'WHERE idx.relname = \'single_owner\' AND tbl.relname = \'user\' ' +
      'AND ns.nspname = current_schema()',
    ),
  ]);
  const users = usersResult.rows;
  const indices = indexResult.rows;
  const validSingleIndex = indices.length === 1 && indices[0]?.is_unique === true &&
    indices[0]?.is_valid === true && indices[0]?.expression === 'true';
  const validAccounts = users.every(user => user.has_credential);
  const mode = users.length === 1 && users[0]?.active === true && validAccounts && validSingleIndex
    ? 'single'
    : users.length === 2 && validAccounts && indices.length === 0
      ? 'double'
      : 'invalid';
  return { mode, users };
}

/**
 * Atomic, explicitly authorized transition. A failed INSERT or verification
 * rolls back DROP INDEX as well, retaining the original single-owner login.
 * Caller must validate and hash credentials before acquiring database locks.
 */
export async function enableSecondAccess(
  pool: Pool,
  input: { name: string; email: string; passwordHash: string },
): Promise<string> {
  const client = await pool.connect();
  let transactionStarted = false;
  try {
    await client.query('BEGIN');
    transactionStarted = true;
    await client.query('LOCK TABLE "user", "account" IN ACCESS EXCLUSIVE MODE');
    const before = await inspectSecondAccess(client);
    if (before.mode !== 'single') throw new Error('SECOND_ACCESS_NOT_READY');
    if (before.users[0]!.email.toLowerCase() === input.email.toLowerCase()) {
      throw new Error('SECOND_ACCESS_EMAIL_EXISTS');
    }

    const id = randomUUID();
    await client.query('DROP INDEX single_owner');
    await client.query(
      'INSERT INTO "user" (id, name, email, "emailVerified", active, "createdAt", "updatedAt") ' +
      'VALUES ($1, $2, $3, true, true, NOW(), NOW())',
      [id, input.name, input.email],
    );
    await client.query(
      'INSERT INTO account (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt") ' +
      'VALUES ($1, $2::text, $3, $2::uuid, $4, NOW(), NOW())',
      [randomUUID(), id, 'credential', input.passwordHash],
    );

    const after = await inspectSecondAccess(client);
    if (after.mode !== 'double' || !after.users.some(user => user.id === id && user.active)) {
      throw new Error('SECOND_ACCESS_VERIFICATION_FAILED');
    }
    await client.query('COMMIT');
    transactionStarted = false;
    return id;
  } catch {
    if (transactionStarted) {
      try { await client.query('ROLLBACK'); } catch { /* Report failure without leaking SQL or secrets. */ }
    }
    throw new Error('SECOND_ACCESS_REFUSED');
  } finally {
    client.release();
  }
}
