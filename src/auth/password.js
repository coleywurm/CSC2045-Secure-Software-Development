import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
// Fixed parameters: N=2^15, r=8, p=3 (roughly 32 MiB work memory).
const OPTIONS = Object.freeze({ N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
const HASH_FORMAT = /^scrypt\$32768\$8\$3\$([a-f0-9]{32})\$([a-f0-9]{64})$/;

export function validatePasswordHash(encoded) {
  if (typeof encoded !== 'string' || !HASH_FORMAT.test(encoded)) {
    throw new TypeError('A supported scrypt password hash is required.');
  }
}

export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 15 || password.length > 128) {
    throw new TypeError('Demo password must contain 15–128 characters.');
  }
  const salt = randomBytes(16).toString('hex');
  const key = await derive(password, salt, 32, OPTIONS);
  return `scrypt$32768$8$3$${salt}$${key.toString('hex')}`;
}

export async function verifyPassword(password, encoded) {
  validatePasswordHash(encoded);
  if (typeof password !== 'string' || password.length === 0 || password.length > 128) return false;
  const [, salt, expected] = HASH_FORMAT.exec(encoded);
  const actual = await derive(password, salt, 32, OPTIONS);
  return timingSafeEqual(actual, Buffer.from(expected, 'hex'));
}
