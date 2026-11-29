function isTimestamp(value) {
  return Number.isFinite(value) && !Number.isNaN(new Date(value).getTime());
}

/**
 * Checks only a schedule window, not publication state or user authorization.
 * Boundaries/current time are milliseconds since the Unix epoch; null/omitted
 * boundaries are unbounded. Starts are inclusive; ends are exclusive.
 * Invalid windows fail closed rather than displaying uncertain content.
 */
export function isWithinDisplayWindow(window = {}, now = Date.now()) {
  if (window === null || typeof window !== 'object' || Array.isArray(window)) {
    return false;
  }
  if (!isTimestamp(now)) return false;

  const { startsAt = null, endsAt = null } = window;
  if (startsAt !== null && !isTimestamp(startsAt)) return false;
  if (endsAt !== null && !isTimestamp(endsAt)) return false;
  if (startsAt !== null && endsAt !== null && endsAt <= startsAt) return false;

  return (startsAt === null || startsAt <= now)
    && (endsAt === null || now < endsAt);
}
