import { closeSync, lstatSync, mkdirSync, openSync, statSync } from 'node:fs';
import { dirname, isAbsolute } from 'node:path';
import { AnnouncementDraftStore } from './announcement-drafts.js';

function requireFilename(filename) {
  if (typeof filename !== 'string' || !isAbsolute(filename)
      || !filename.endsWith('.sqlite') || filename.includes('\u0000')) {
    throw new TypeError('Demo draft database must be an explicit absolute .sqlite filename.');
  }
}

function requirePrivateDirectory(directory) {
  const info = statSync(directory);
  if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o777) !== 0o700) {
    throw new TypeError('Demo database directory must be owned by this user and private (mode 700).');
  }
}

/** Only the explicit interactive helper creates a demo data directory. */
export function prepareDemoDraftDirectory(filename) {
  requireFilename(filename);
  mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
  requirePrivateDirectory(dirname(filename));
}

export function readDemoDraftFilename(env = process.env) {
  if (env.DEMO_DRAFT_DB === undefined) return null;
  requireFilename(env.DEMO_DRAFT_DB);
  return env.DEMO_DRAFT_DB;
}

export function openDemoDraftStore(filename, { now = Date.now } = {}) {
  requireFilename(filename);
  requirePrivateDirectory(dirname(filename));
  try {
    const descriptor = openSync(filename, 'wx', 0o600);
    closeSync(descriptor);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  const file = lstatSync(filename);
  if (!file.isFile() || file.isSymbolicLink() || file.uid !== process.getuid()
      || (file.mode & 0o777) !== 0o600) {
    throw new TypeError('Demo database must be a private user-owned regular file, not a symlink.');
  }
  return new AnnouncementDraftStore({ filename, now });
}
