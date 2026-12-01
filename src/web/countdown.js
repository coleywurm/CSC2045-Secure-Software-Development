const MAX_TIMESTAMP = 8_640_000_000_000_000;
function timestamp(value) {
  return Number.isSafeInteger(value) && Math.abs(value) <= MAX_TIMESTAMP;
}
export function estimateServerTime(serverNow, anchor, current) {
  if (!timestamp(serverNow) || !Number.isFinite(anchor) || anchor < 0
      || !Number.isFinite(current) || current < anchor) throw new TypeError('Invalid countdown clock.');
  return serverNow + current - anchor;
}
export function formatCountdown(targetAt, estimatedNow) {
  if (!timestamp(targetAt) || !Number.isFinite(estimatedNow)) throw new TypeError('Invalid countdown instant.');
  if (estimatedNow >= targetAt) return 'Countdown complete';
  const seconds = Math.ceil((targetAt - estimatedNow) / 1000);
  const pad = (value) => String(value).padStart(2, '0');
  return `${Math.floor(seconds / 86400)}d ${pad(Math.floor(seconds / 3600) % 24)}h ${pad(Math.floor(seconds / 60) % 60)}m ${pad(seconds % 60)}s`;
}
