// Sets a new password for any account, run on the server — mainly for the owner's own forgotten password
// (employees' passwords are reset by the owner in the app). Ends that account's sessions.
// Usage: npm run user:reset-password -- <username>   (asks for the new password twice, without showing it)
import { eq } from 'drizzle-orm';
import { createDb, type Db } from './client.ts';
import { users } from './schema.ts';
import { endSessionsOf, hashPassword } from '../auth.ts';
import { passwordProblem } from '../../shared/permissions.ts';

export async function resetPassword(db: Db, username: string, password: string) {
  const problem = passwordProblem(password);
  if (problem) throw new Error(problem);
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.username, username.trim().toLowerCase()));
  if (!user) throw new Error(`No account with username "${username}".`);
  await db.update(users).set({ passwordHash: await hashPassword(password) }).where(eq(users.id, user.id));
  await endSessionsOf(db, user.id);
}

/** Reads a line from the terminal without echoing it. */
function askHidden(question: string): Promise<string> {
  const { stdin, stdout } = process;
  stdout.write(question);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding('utf8');
  let value = '';
  return new Promise((resolve) => {
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          stdin.off('data', onData);
          stdin.setRawMode(false);
          stdin.pause();
          stdout.write('\n');
          resolve(value);
          return;
        }
        if (ch === '\u0003') process.exit(130); // Ctrl+C
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

if (import.meta.main) {
  const username = process.argv[2];
  if (!username) {
    console.error('Usage: npm run user:reset-password -- <username>');
    process.exit(1);
  }
  if (!process.stdin.isTTY) {
    console.error('Run this in a terminal: it asks for the new password.');
    process.exit(1);
  }
  const password = await askHidden(`New password for ${username} (at least 8 characters): `);
  if ((await askHidden('Type it again: ')) !== password) {
    console.error('The two passwords are different. Nothing changed.');
    process.exit(1);
  }
  const { env } = await import('../env.ts');
  const db = createDb(env.databaseUrl());
  try {
    await resetPassword(db, username, password);
    console.log(`Password changed for ${username}. They need to log in again.`);
  } catch (e) {
    console.error((e as Error).message);
    process.exitCode = 1;
  } finally {
    await db.$client.end();
  }
}
