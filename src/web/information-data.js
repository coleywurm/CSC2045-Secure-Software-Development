// Shared Node/browser validation for bounded, ordered demo display data.
export const INFORMATION_TYPES = Object.freeze(['hours', 'rules', 'rankings', 'signup', 'news-placeholder', 'photo-placeholder']);
export const INFORMATION_LIMITS = Object.freeze({ hours: 7, rules: 6, rankings: 10, signup: 3,
  'news-placeholder': 3, 'photo-placeholder': 0, label: 40, hoursText: 80, rule: 120, team: 40, points: 999999, item: 120, introduction: 240 });
export const INFORMATION_FIELDS = Object.freeze({ hours: 'rows', rules: 'rules', rankings: 'rows', signup: 'steps', 'news-placeholder': 'headlines' });
export const INFORMATION_NAMES = Object.freeze({ hours: 'Lab hours', rules: 'Lab rules', rankings: 'Team rankings', signup: 'Sign-up information',
  'news-placeholder': 'News placeholder', 'photo-placeholder': 'Photo placeholder' });
function exact(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}
function text(value, max) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || value.includes('\u0000')) {
    throw new TypeError(`Structured text must contain 1–${max} characters.`);
  }
  return value.trim();
}
export function validateInformationData(kind, value) {
  if (!INFORMATION_TYPES.includes(kind)) throw new TypeError('Unsupported information type.');
  if (kind === 'photo-placeholder') {
    if (!exact(value, [])) throw new TypeError('Photo placeholder accepts no file, URL or submission fields.');
    return {};
  }
  const field = INFORMATION_FIELDS[kind];
  if (!exact(value, [field]) || !Array.isArray(value[field]) || value[field].length < 1
      || value[field].length > INFORMATION_LIMITS[kind]) throw new TypeError(`Provide 1–${INFORMATION_LIMITS[kind]} ${field}.`);
  if (kind === 'rules' || kind === 'signup' || kind === 'news-placeholder') {
    return { [field]: Array.from(value[field], (entry) => text(entry, INFORMATION_LIMITS.item)) };
  }
  return { rows: Array.from(value.rows, (row) => {
    if (kind === 'hours') {
      if (!exact(row, ['label', 'hours'])) throw new TypeError('Hours rows require only label and hours text.');
      return { label: text(row.label, INFORMATION_LIMITS.label), hours: text(row.hours, INFORMATION_LIMITS.hoursText) };
    }
    if (!exact(row, ['team', 'points']) || !Number.isSafeInteger(row.points) || row.points < 0 || row.points > INFORMATION_LIMITS.points) {
      throw new TypeError('Ranking rows require team and whole points from 0 to 999999.');
    }
    return { team: text(row.team, INFORMATION_LIMITS.team), points: row.points === 0 ? 0 : row.points };
  }) };
}
