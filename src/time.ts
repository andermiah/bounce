export type Due = { kind: "due"; at: Date } | { kind: "unreadable" } | { kind: "too-far" };

type Clock = { hour: number; minute: number };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MAX_DELAY = 365 * DAY;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const LONGEST_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const DEFAULT_CLOCK: Clock = { hour: 8, minute: 0 };

export function parseTimeAddress(localPart: string, now: Date, timeZone: string): Due {
  const at = dueTime(localPart.toLowerCase(), now.getTime(), timeZone);
  if (at === undefined) return { kind: "unreadable" };
  // The limit counts calendar days in the owner's zone, so a DST change does not push 365days over it.
  // The first check keeps huge values away from Intl, which throws outside the date range.
  if (!(at - now.getTime() <= MAX_DELAY + HOUR) || wallTime(at, timeZone) - wallTime(now.getTime(), timeZone) > MAX_DELAY) return { kind: "too-far" };
  return { kind: "due", at: new Date(at) };
}

export function formatDue(at: Date, timeZone: string): string {
  const wall = new Date(wallTime(at.getTime(), timeZone));
  const hour = wall.getUTCHours();
  const minute = String(wall.getUTCMinutes()).padStart(2, "0");
  return `${title(WEEKDAYS[wall.getUTCDay()])} ${title(MONTHS[wall.getUTCMonth()])} ${wall.getUTCDate()} at ${hour % 12 || 12}:${minute} ${hour < 12 ? "AM" : "PM"}`;
}

function dueTime(text: string, now: number, timeZone: string): number | undefined {
  const duration = /^(\d+)(min|hours?|days?|weeks?|months?)$/.exec(text);
  if (duration) {
    const count = Number(duration[1]);
    return count === 0 ? undefined : afterDuration(count, duration[2].replace(/s$/, ""), now, timeZone);
  }

  const day = /^(tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(.*)$/.exec(text);
  if (day) {
    const clock = parseClock(day[2]);
    if (!clock) return undefined;
    const today = new Date(wallTime(now, timeZone));
    const target = WEEKDAYS.indexOf(day[1]);
    const ahead = day[1] === "tomorrow" ? 1 : (target - today.getUTCDay() + 7) % 7 || 7;
    return toInstant(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + ahead, clock.hour, clock.minute), timeZone);
  }

  const monthFirst = /^([a-z]{3})(\d+(?:am|pm)?)$/.exec(text);
  if (monthFirst) {
    // A day takes two digits when the rest still reads as a time: dec111am is Dec 11 at 1 AM.
    for (const length of [2, 1]) {
      const at = nextDate(monthFirst[1], monthFirst[2].slice(0, length), monthFirst[2].slice(length), now, timeZone);
      if (at !== undefined) return at;
    }
    return undefined;
  }

  const dayFirst = /^(\d{1,2})([a-z]{3})(.*)$/.exec(text);
  if (dayFirst) return nextDate(dayFirst[2], dayFirst[1], dayFirst[3], now, timeZone);

  return undefined;
}

function afterDuration(count: number, unit: string, now: number, timeZone: string): number {
  if (unit === "min") return now + count * MINUTE;
  if (unit === "hour") return now + count * HOUR;
  // Anything this long is too far, and the check keeps huge counts inside the date range.
  const days = unit === "day" ? count : unit === "week" ? 7 * count : 31 * count;
  if (days > 400) return Infinity;
  const wall = wallTime(now, timeZone);
  if (unit !== "month") return toInstant(wall + days * DAY, timeZone);
  const w = new Date(wall);
  const lastDay = new Date(Date.UTC(w.getUTCFullYear(), w.getUTCMonth() + count + 1, 0)).getUTCDate();
  return toInstant(
    Date.UTC(w.getUTCFullYear(), w.getUTCMonth() + count, Math.min(w.getUTCDate(), lastDay), w.getUTCHours(), w.getUTCMinutes(), w.getUTCSeconds(), w.getUTCMilliseconds()),
    timeZone,
  );
}

function nextDate(monthName: string, dayText: string, clockText: string, now: number, timeZone: string): number | undefined {
  const month = MONTHS.indexOf(monthName);
  const day = Number(dayText);
  const clock = parseClock(clockText);
  if (month === -1 || !/^\d+$/.test(dayText) || day < 1 || day > LONGEST_MONTH[month] || !clock) return undefined;
  for (let year = new Date(wallTime(now, timeZone)).getUTCFullYear(); ; year++) {
    if (new Date(Date.UTC(year, month, day)).getUTCMonth() !== month) continue;
    const at = toInstant(Date.UTC(year, month, day, clock.hour, clock.minute), timeZone);
    if (at > now) return at;
  }
}

function parseClock(text: string): Clock | undefined {
  if (text === "") return DEFAULT_CLOCK;
  const match = /^(\d{1,2})(\d{2})?(am|pm)$/.exec(text);
  if (!match) return undefined;
  const hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  if (hour < 1 || hour > 12 || minute > 59) return undefined;
  return { hour: (hour % 12) + (match[3] === "pm" ? 12 : 0), minute };
}

// "Wall time" is the clock reading in the time zone, stored as if it were a UTC timestamp.
function wallTime(instant: number, timeZone: string): number {
  return instant + offset(instant, timeZone);
}

function toInstant(wall: number, timeZone: string): number {
  const candidates = [wall - offset(wall - DAY, timeZone), wall - offset(wall + DAY, timeZone)];
  const real = candidates.filter((instant) => wallTime(instant, timeZone) === wall);
  // Two real instants: the clock fell back, so take the first one.
  // None: the time falls in the gap when the clock springs forward, so the offset from before
  // the gap moves it forward by the size of the gap (2:30 AM becomes 3:30 AM).
  return real.length > 0 ? Math.min(...real) : candidates[0];
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function offset(instant: number, timeZone: string): number {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formatters.set(timeZone, formatter);
  }
  const part = Object.fromEntries(formatter.formatToParts(instant).map((p) => [p.type, Number(p.value)]));
  const wallSeconds = Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second);
  return wallSeconds - Math.floor(instant / 1000) * 1000;
}

function title(word: string): string {
  return word[0].toUpperCase() + word.slice(1, 3);
}
