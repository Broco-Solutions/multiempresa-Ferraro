import { emitKeypressEvents } from 'node:readline';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { Pool } from 'pg';
import { z } from 'zod';
import { authDatabasePoolOptions, authEnvSchema } from '../src/infrastructure/auth/config';
import { hashPassword } from '../src/infrastructure/auth/password';
import { enableSecondAccess, inspectSecondAccess } from './second-access-operation';

// Private operator utility. Never import from application routes or build scripts.
const args = process.argv.slice(2);
const apply = args.length === 1 && args[0] === '--apply';
const inspectOnly = args.length === 0 || (args.length === 1 && args[0] === '--check');
let keypressInitialized = false;

async function hiddenInput(label: string): Promise<string> {
  if (!stdin.isTTY || !stdout.isTTY) throw new Error('INTERACTIVE_TTY_REQUIRED');
  stdout.write(label);
  if (!keypressInitialized) {
    emitKeypressEvents(stdin);
    keypressInitialized = true;
  }
  const previousRaw = stdin.isRaw;
  stdin.setRawMode(true);
  stdin.resume();
  return new Promise<string>((resolve, reject) => {
    let value = '';
    const finish = (error?: Error) => {
      stdin.off('keypress', onKeypress);
      stdin.setRawMode(previousRaw);
      stdin.pause();
      stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    };
    const onKeypress = (sequence: string, key: { name?: string; ctrl?: boolean; meta?: boolean }) => {
      if (key.ctrl && key.name === 'c') return finish(new Error('ABORTED'));
      if (key.name === 'return' || key.name === 'enter') return finish();
      if (key.name === 'backspace') {
        value = Array.from(value).slice(0, -1).join('');
        return;
      }
      if (!key.ctrl && !key.meta && !/[\x00-\x1f\x7f]/.test(sequence) && value.length < 128) {
        value += sequence;
      }
    };
    stdin.on('keypress', onKeypress);
  });
}

async function run() {
  if (!apply && !inspectOnly) throw new Error('INVALID_ARGUMENTS');
  const parsed = authEnvSchema.safeParse(process.env);
  if (!parsed.success) throw new Error('AUTH_NOT_CONFIGURED');
  const pool = new Pool({
    ...authDatabasePoolOptions(parsed.data),
    max: 1,
    connectionTimeoutMillis: 5000,
    query_timeout: 5000,
  });
  try {
    const client = await pool.connect();
    let state: Awaited<ReturnType<typeof inspectSecondAccess>>;
    try { state = await inspectSecondAccess(client); }
    finally { client.release(); }

    if (inspectOnly) {
      if (state.mode === 'single') console.info('Verificación: una cuenta protegida; alta privada disponible.');
      else if (state.mode === 'double') console.info('Verificación: dos cuentas; el segundo acceso ya está habilitado.');
      else throw new Error('INVALID_AUTH_STATE');
      return;
    }

    if (state.mode !== 'single') throw new Error('SECOND_ACCESS_NOT_READY');
    if (!stdin.isTTY || !stdout.isTTY) throw new Error('INTERACTIVE_TTY_REQUIRED');

    const rl = createInterface({ input: stdin, output: stdout });
    let name = '';
    let email = '';
    let confirmation = '';
    try {
      name = await rl.question('Nombre del propietario: ');
      email = await rl.question('Correo del propietario: ');
      confirmation = await rl.question('Escribí HABILITAR para confirmar el alta privada: ');
    } finally {
      rl.close();
    }
    if (confirmation !== 'HABILITAR') throw new Error('ABORTED');

    const password = await hiddenInput('Contraseña nueva (no se muestra): ');
    const repeat = await hiddenInput('Repetir contraseña: ');
    if (password !== repeat) throw new Error('PASSWORD_MISMATCH');
    const candidate = z.object({
      name: z.string().trim().min(2).max(120),
      email: z.email().transform(value => value.trim().toLowerCase()),
      password: z.string().min(12).max(128),
    }).safeParse({ name, email: email.trim(), password });
    if (!candidate.success) throw new Error('INVALID_SECOND_ACCOUNT');

    const hash = await hashPassword(candidate.data.password);
    await enableSecondAccess(pool, {
      name: candidate.data.name,
      email: candidate.data.email,
      passwordHash: hash,
    });
    console.info('Segunda cuenta creada. Verificá ambos inicios de sesión de forma privada.');
  } finally {
    await pool.end();
  }
}

try {
  await run();
} catch {
  console.error('Operación rechazada: revisá los requisitos y el estado del acceso antes de reintentar.');
  process.exitCode = 1;
}
