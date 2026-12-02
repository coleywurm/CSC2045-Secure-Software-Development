import { INFORMATION_TYPES, validateInformationData } from './information-data.js';
export const PAGE_DWELL_MS = 30000;
/** Bounded partition of ONE validated public snapshot; never mutates source data.
 * Context can receive its own page instead of squeezing rows under a long intro. */
export function planContentPages(item, fits) {
  if (!item || typeof item.title !== 'string' || typeof item.body !== 'string' || item.body.length < 1 || item.body.length > 2000
      || typeof fits !== 'function') throw new TypeError('Invalid content page input.');
  const kind = item.contentType;
  if (kind !== undefined && kind !== 'countdown' && !INFORMATION_TYPES.includes(kind)) throw new TypeError('Invalid content type.');
  if (INFORMATION_TYPES.includes(kind)) validateInformationData(kind, item.contentData);
  let probes = 0;
  const measure = (page) => {
    if (++probes > 256) throw new RangeError('Page measurement budget exceeded; use reading layout.');
    const result = fits(page);
    if (typeof result !== 'boolean') throw new TypeError('A boolean fit result is required.');
    return result;
  };
  const field = ['hours', 'rankings'].includes(kind) ? 'rows' : kind === 'rules' ? 'rules' : kind === 'signup' ? 'steps' : kind === 'news-placeholder' ? 'headlines' : null;
  const whole = { item, offset: 0 };
  if (measure(whole)) return [whole];
  if (kind === 'photo-placeholder') throw new RangeError('This page needs a readable scrolling layout.');
  const text = !field;
  const units = text ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(item.body), (part) => part.segment) : item.contentData[field];
  function partition(separateIntro = false) {
    const pages = [];
    const candidate = (start, end) => ({ offset: text ? 0 : start, item: text ? { ...item, body: units.slice(start, end).join('') }
      : { ...item, body: separateIntro ? '' : item.body, contentData: { [field]: units.slice(start, end) } } });
    let start = 0;
    while (start < units.length) {
      let low = start + 1; let high = units.length; let best = start;
      while (low <= high) {
        const end = Math.floor((low + high) / 2);
        if (measure(candidate(start, end))) { best = end; low = end + 1; }
        else high = end - 1;
      }
      if (best === start) throw new RangeError('This page needs a readable scrolling layout.');
      if (text && best < units.length) {
        for (let cut = best; cut > start + (best - start) * .6; cut--) {
          if (/\s$/u.test(units[cut - 1])) { best = cut; break; }
        }
      }
      pages.push(candidate(start, best));
      start = best;
    }
    return pages;
  }
  try { return partition(); }
  catch (error) {
    if (!(error instanceof RangeError) || text) throw error;
    const introduction = { item, offset: 0, introOnly: true };
    if (!measure(introduction)) throw error;
    return [introduction, ...partition(true)];
  }
}
