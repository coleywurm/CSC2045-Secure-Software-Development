import { INFORMATION_TYPES, INFORMATION_LIMITS, validateInformationData } from './information-data.js';
// Public JSON validation and conservative schedule clock; no staff views, storage or HTML.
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
/** Server time is sampled during a request: receipt time lies within [sample, sample + RTT].
 * Keep the known upper bound advancing across responses, including delayed/older samples.
 * Uncertainty overlapping a schedule boundary refuses display; it never guesses from Date.now.
 */
export class DisplayEligibilityClock {
  #anchor = null;
  #lastMonotonic = 0;
  observe(serverNow, started, received) {
    if (serverNow === null || !validTime(serverNow) || !Number.isFinite(started) || started < 0
        || !Number.isFinite(received) || received < started) throw new TypeError('Invalid display clock sample.');
    const previous = this.#anchor === null ? null : this.bounds(received);
    const latest = Math.max(serverNow + Math.ceil(received - started), previous?.latest ?? -Infinity);
    if (!Number.isFinite(latest)) throw new TypeError('Invalid display clock interval.');
    this.#anchor = { serverNow, latest, monotonic: received };
    this.#lastMonotonic = received;
  }
  bounds(monotonic) {
    if (this.#anchor === null || !Number.isFinite(monotonic) || monotonic < this.#lastMonotonic) {
      throw new TypeError('Display clock unavailable or moved backward.');
    }
    const elapsed = monotonic - this.#anchor.monotonic;
    const earliest = this.#anchor.serverNow + Math.floor(elapsed);
    const latest = this.#anchor.latest + Math.ceil(elapsed);
    if (!Number.isFinite(earliest) || !Number.isFinite(latest)) throw new TypeError('Invalid display clock interval.');
    this.#lastMonotonic = monotonic;
    return { earliest, latest };
  }
  filter(items, monotonic) {
    if (!Array.isArray(items) || items.length > 100) throw new TypeError('Invalid bounded display list.');
    const { earliest, latest } = this.bounds(monotonic);
    return items.filter((item) => {
      if (!item || !validTime(item.startsAt) || !validTime(item.endsAt)
          || (item.startsAt !== null && item.endsAt !== null && item.endsAt <= item.startsAt)) {
        throw new TypeError('Invalid display schedule.');
      }
      return (item.startsAt === null || item.startsAt <= earliest) && (item.endsAt === null || latest < item.endsAt);
    });
  }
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
