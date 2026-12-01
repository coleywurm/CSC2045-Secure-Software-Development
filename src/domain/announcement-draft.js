import { INFORMATION_TYPES, INFORMATION_LIMITS, validateInformationData } from '../web/information-data.js';

export const DRAFT_LIMITS = Object.freeze({ title: 120, body: 2000 });
const MAX_TIMESTAMP = 8_640_000_000_000_000;
const INPUT_FIELDS = new Set(['title', 'body', 'startsAt', 'endsAt', 'contentType', 'targetAt', 'contentData']);

export function isStoredTimestamp(value) {
  return Number.isSafeInteger(value) && Math.abs(value) <= MAX_TIMESTAMP;
}

/** Validates internal draft input only; this does not authorize or publish it. */
export function validateAnnouncementDraft(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('Draft must be an object.');
  }
  if (Object.keys(input).some((key) => !INPUT_FIELDS.has(key))) {
    throw new TypeError('Draft contains unsupported fields.');
  }

  const draft = {};
  for (const field of ['title', 'body']) {
    if (typeof input[field] !== 'string') {
      throw new TypeError(`${field} must be text.`);
    }
    const text = input[field].trim();
    // Bound original input too, so whitespace cannot bypass size limits.
    if (text.length === 0 || input[field].length > DRAFT_LIMITS[field]
        || text.includes('\u0000')) {
      throw new RangeError(`${field} must contain 1–${DRAFT_LIMITS[field]} characters.`);
    }
    draft[field] = text;
  }

  for (const field of ['startsAt', 'endsAt']) {
    const value = input[field] ?? null;
    if (value !== null && !isStoredTimestamp(value)) {
      throw new TypeError(`${field} must be an integer UTC timestamp or null.`);
    }
    draft[field] = value;
  }
  if (draft.startsAt !== null && draft.endsAt !== null
      && draft.endsAt <= draft.startsAt) {
    throw new RangeError('End must be later than start.');
  }
  const contentType = input.contentType === undefined ? 'announcement' : input.contentType;
  if (!['announcement', 'countdown', ...INFORMATION_TYPES].includes(contentType)) {
    throw new TypeError('Unsupported content type.');
  }
  if (contentType === 'countdown') {
    if (!isStoredTimestamp(input.targetAt)) throw new TypeError('Countdown requires an integer UTC target.');
    draft.contentType = contentType;
    draft.targetAt = input.targetAt;
  } else if (input.targetAt !== undefined && input.targetAt !== null) {
    throw new TypeError('Only countdowns can have a target.');
  }
  if (INFORMATION_TYPES.includes(contentType)) {
    if (input.body.length > INFORMATION_LIMITS.introduction) throw new RangeError('Hours/rules introduction must be at most 240 characters.');
    draft.contentType = contentType;
    draft.contentData = validateInformationData(contentType, input.contentData);
  } else if (input.contentData !== undefined && input.contentData !== null) {
    throw new TypeError('This content type cannot carry information rows.');
  }
  return draft;
}
