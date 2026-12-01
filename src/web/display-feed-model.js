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
  if (!exactFields(value, ['items', 'limit']) || value.limit !== 100
      || !Array.isArray(value.items) || value.items.length > value.limit) {
    throw new TypeError('Invalid public display feed.');
  }
  const seen = new Set();
  return value.items.map((item) => {
    // Limits mirror the announcement contract; tests check those boundary values.
    if (!exactFields(item, ITEM_FIELDS) || typeof item.id !== 'string' || !UUID.test(item.id)
        || seen.has(item.id) || !validText(item.title, 120) || !validText(item.body, 2000)
        || !validTime(item.startsAt) || !validTime(item.endsAt)
        || (item.startsAt !== null && item.endsAt !== null && item.endsAt <= item.startsAt)) {
      throw new TypeError('Invalid public display item.');
    }
    seen.add(item.id);
    return { id: item.id, title: item.title, body: item.body, startsAt: item.startsAt, endsAt: item.endsAt };
  });
}
