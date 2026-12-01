// Shared Node/browser validation for bounded, ordered display data.
export const INFORMATION_TYPES = Object.freeze(['hours', 'rules']);
export const INFORMATION_LIMITS = Object.freeze({ hours: 7, rules: 6, label: 40, hoursText: 80, rule: 120, introduction: 240 });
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
  const field = kind === 'hours' ? 'rows' : 'rules';
  if (!exact(value, [field]) || !Array.isArray(value[field]) || value[field].length < 1
      || value[field].length > INFORMATION_LIMITS[kind]) throw new TypeError(`Provide 1–${INFORMATION_LIMITS[kind]} ${field}.`);
  if (kind === 'rules') return { rules: Array.from(value.rules, (rule) => text(rule, INFORMATION_LIMITS.rule)) };
  return { rows: Array.from(value.rows, (row) => {
    if (!exact(row, ['label', 'hours'])) throw new TypeError('Hours rows require only label and hours text.');
    return { label: text(row.label, INFORMATION_LIMITS.label), hours: text(row.hours, INFORMATION_LIMITS.hoursText) };
  }) };
}
