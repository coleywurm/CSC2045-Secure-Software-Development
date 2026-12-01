import { INFORMATION_TYPES, INFORMATION_LIMITS, validateInformationData } from './information-data.js';
// Public JSON contract only. No staff views, browser storage or HTML generation.
const ITEM_FIELDS = ['id', 'title', 'body', 'startsAt', 'endsAt'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const MAX_TIMESTAMP = 8_640_000_000_000_000;
function exactFields(value, fields) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === fields.length
    && fields.every((key) => Object.hasOwn(value, key));
}
function validText(value, limit) {
  return typeof value === 'string' && value.trim().length > 0
    && value.length <= limit && !value.includes('\u0000');
}
function validTime(value) {
  return value === null || (Number.isSafeInteger(value) && Math.abs(value) <= MAX_TIMESTAMP);
}
export function parseDisplayFeed(value) {
  if (!exactFields(value, ['items', 'limit', 'serverNow']) || value.limit !== 100
      || value.serverNow === null || !validTime(value.serverNow)
      || !Array.isArray(value.items) || value.items.length > value.limit) {
    throw new TypeError('Invalid public display feed.');
  }
  const seen = new Set();
  return value.items.map((item) => {
    const countdown = item?.contentType === 'countdown';
    const information = INFORMATION_TYPES.includes(item?.contentType);
    const fields = countdown ? [...ITEM_FIELDS, 'contentType', 'targetAt']
      : information ? [...ITEM_FIELDS, 'contentType', 'contentData'] : ITEM_FIELDS;
    if (!exactFields(item, fields) || typeof item.id !== 'string' || !UUID.test(item.id)
        || seen.has(item.id) || !validText(item.title, 120) || !validText(item.body, 2000)
        || !validTime(item.startsAt) || !validTime(item.endsAt)
        || (countdown && (item.targetAt === null || !validTime(item.targetAt)))
        || (item.startsAt !== null && item.endsAt !== null && item.endsAt <= item.startsAt)) {
      throw new TypeError('Invalid public display item.');
    }
    seen.add(item.id);
    const result = { id: item.id, title: item.title, body: item.body, startsAt: item.startsAt, endsAt: item.endsAt };
    if (information) {
      if (item.body.length > INFORMATION_LIMITS.introduction) throw new TypeError('Invalid information introduction.');
      return { ...result, contentType: item.contentType, contentData: validateInformationData(item.contentType, item.contentData) };
    }
    return countdown ? { ...result, contentType: 'countdown', targetAt: item.targetAt } : result;
  });
}
