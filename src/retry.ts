const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
// Gaps from the first failure. The last try is 24 hours after it.
const TRIES_AFTER_FIRST_FAILURE = [1 * MINUTE, 5 * MINUTE, 15 * MINUTE, 1 * HOUR, 2 * HOUR, 4 * HOUR, 8 * HOUR, 12 * HOUR, 16 * HOUR, 20 * HOUR, 24 * HOUR];

export function nextTry(firstFailureAt: number, failures: number): number | "give-up" {
  const delay = TRIES_AFTER_FIRST_FAILURE[failures - 1];
  return delay === undefined ? "give-up" : firstFailureAt + delay;
}
