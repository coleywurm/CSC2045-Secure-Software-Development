import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { hashPassword } from '../src/auth/password.js';
import { prepareDemoDraftDirectory } from '../src/storage/demo-database.js';

function readHidden(prompt) {
  return new Promise((resolve, reject) => {
    const output = new Writable({ write(_chunk, _encoding, done) { done(); } });
    const terminal = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
    let answered = false;
    process.stdout.write(prompt);
    terminal.once('close', () => {
      if (!answered) reject(new Error('Input cancelled.'));
    });
    terminal.once('SIGINT', () => {
      terminal.close();
      process.stdout.write('\n');
      reject(new Error('Cancelled.'));
    });
    terminal.question('', (answer) => {
      answered = true;
      terminal.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

try {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('Run this helper directly in your local terminal, not chat, a pipe or CI.');
  }
  if (existsSync('.env.demo')) throw new Error('.env.demo already exists; no credentials were overwritten.');
  const password = await readHidden('Choose a demo-only password (15–128 characters; hidden): ');
  const confirmation = await readHidden('Repeat password (hidden): ');
  if (password !== confirmation) throw new Error('Passwords did not match.');
  const passwordHash = await hashPassword(password);
  const databasePath = resolve('.local-data/demo/announcements.sqlite');
  prepareDemoDraftDirectory(databasePath);
  const contents = [
    'HOST=127.0.0.1', 'PORT=3000', 'NODE_ENV=development',
    'DEMO_AUTH_ENABLED=1', 'DEMO_AUTH_ORIGIN=http://127.0.0.1:3000',
    'DEMO_AUTH_USERNAME=demo-publisher',
    `DEMO_DRAFT_DB=${JSON.stringify(databasePath)}`,
    `DEMO_AUTH_PASSWORD_HASH=${passwordHash}`,
    `DEMO_AUTH_SESSION_SECRET=${randomBytes(32).toString('hex')}`,
    '',
  ].join('\n');
  writeFileSync('.env.demo', contents, { flag: 'wx', mode: 0o600 });
  console.log('Created private .env.demo for demo-publisher. Existing files are never overwritten.');
  console.log('Keep that file and your password private. Do not paste either into chat or commit them.');
} catch (error) {
  console.error(error.code === 'EEXIST'
    ? '.env.demo already exists; no credentials were overwritten.' : error.message);
  process.exitCode = 1;
}
