import { describe, expect, it } from "vitest";
import { formatDue, parseTimeAddress } from "../src/time";

const ZONE = "America/New_York";
// A Friday morning, Eastern Standard Time.
const FRIDAY = "2026-12-04T10:15:00-05:00";

type Case = [address: string, now: string, expected: string];

const due: Case[] = [
  // Durations count from arrival.
  ["30min", FRIDAY, "2026-12-04T10:45:00-05:00"],
  ["1hour", FRIDAY, "2026-12-04T11:15:00-05:00"],
  ["2hours", FRIDAY, "2026-12-04T12:15:00-05:00"],
  ["1day", FRIDAY, "2026-12-05T10:15:00-05:00"],
  ["3days", FRIDAY, "2026-12-07T10:15:00-05:00"],
  ["2weeks", FRIDAY, "2026-12-18T10:15:00-05:00"],
  ["1month", FRIDAY, "2027-01-04T10:15:00-05:00"],
  ["365days", FRIDAY, "2027-12-04T10:15:00-05:00"],
  ["12months", FRIDAY, "2027-12-04T10:15:00-05:00"],
  // 365 calendar days across the change to standard time is 365 days and 1 hour.
  ["365days", "2026-03-10T10:00:00-04:00", "2027-03-10T10:00:00-05:00"],
  // Days, with 8:00 AM when no time is given.
  ["tomorrow", FRIDAY, "2026-12-05T08:00:00-05:00"],
  ["tomorrow9am", FRIDAY, "2026-12-05T09:00:00-05:00"],
  ["saturday", FRIDAY, "2026-12-05T08:00:00-05:00"],
  ["monday", FRIDAY, "2026-12-07T08:00:00-05:00"],
  ["thursday", FRIDAY, "2026-12-10T08:00:00-05:00"],
  ["sunday1230pm", FRIDAY, "2026-12-06T12:30:00-05:00"],
  // On a Friday, friday is next week, also when the time today is still ahead.
  ["friday", FRIDAY, "2026-12-11T08:00:00-05:00"],
  ["friday5pm", FRIDAY, "2026-12-11T17:00:00-05:00"],
  // Dates.
  ["dec20", FRIDAY, "2026-12-20T08:00:00-05:00"],
  ["20dec", FRIDAY, "2026-12-20T08:00:00-05:00"],
  ["dec20930am", FRIDAY, "2026-12-20T09:30:00-05:00"],
  ["20dec930am", FRIDAY, "2026-12-20T09:30:00-05:00"],
  ["jan1", FRIDAY, "2027-01-01T08:00:00-05:00"],
  ["1jan5pm", FRIDAY, "2027-01-01T17:00:00-05:00"],
  // A date that has passed this year means next year.
  ["dec4", FRIDAY, "2027-12-04T08:00:00-05:00"],
  ["dec5", "2026-12-05T07:00:00-05:00", "2026-12-05T08:00:00-05:00"],
  ["dec5", "2026-12-05T09:00:00-05:00", "2027-12-05T08:00:00-05:00"],
  // 12am is midnight and 12pm is noon.
  ["dec2012am", FRIDAY, "2026-12-20T00:00:00-05:00"],
  ["dec2012pm", FRIDAY, "2026-12-20T12:00:00-05:00"],
  ["dec201205am", FRIDAY, "2026-12-20T00:05:00-05:00"],
  // The day takes two digits when the rest still reads as a time.
  ["dec111am", FRIDAY, "2026-12-11T01:00:00-05:00"],
  ["dec1210am", FRIDAY, "2026-12-12T10:00:00-05:00"],
  ["dec19am", FRIDAY, "2027-12-01T09:00:00-05:00"],
  ["dec1130am", FRIDAY, "2027-12-01T01:30:00-05:00"],
  ["dec45pm", FRIDAY, "2026-12-04T17:00:00-05:00"],
  // Upper case is the same as lower case.
  ["FRIDAY", FRIDAY, "2026-12-11T08:00:00-05:00"],
  ["Dec20", FRIDAY, "2026-12-20T08:00:00-05:00"],
  // 1month is the same day next month, or the last day of that month.
  ["1month", "2027-01-31T10:00:00-05:00", "2027-02-28T10:00:00-05:00"],
  ["1month", "2028-01-31T10:00:00-05:00", "2028-02-29T10:00:00-05:00"],
  ["1month", "2026-03-31T10:00:00-04:00", "2026-04-30T10:00:00-04:00"],
  // feb29 is the next Feb 29.
  ["feb29", "2027-03-01T09:00:00-05:00", "2028-02-29T08:00:00-05:00"],
  // DST: days, weeks and months keep the clock time. Minutes and hours are exact.
  ["1day", "2026-03-07T10:00:00-05:00", "2026-03-08T10:00:00-04:00"],
  ["1week", "2026-03-07T10:00:00-05:00", "2026-03-14T10:00:00-04:00"],
  ["24hours", "2026-03-07T10:00:00-05:00", "2026-03-08T11:00:00-04:00"],
  ["1day", "2026-10-31T10:00:00-04:00", "2026-11-01T10:00:00-05:00"],
  ["1month", "2026-10-15T10:00:00-04:00", "2026-11-15T10:00:00-05:00"],
  // A time in the spring gap moves forward one hour.
  ["tomorrow230am", "2026-03-07T10:00:00-05:00", "2026-03-08T03:30:00-04:00"],
  // A time that happens twice in the fall means the first one.
  ["tomorrow130am", "2026-10-31T10:00:00-04:00", "2026-11-01T01:30:00-04:00"],
];

const unreadable = [
  "fridya", "", "0min", "0days", "9am", "december20", "dec", "dec0", "dec32", "feb30", "32dec",
  "tomorrow0am", "tomorrow13pm", "tomorrow960am", "tomorrow9", "friday 5pm", "3mins", "-1days", "1.5hours",
];

const tooFar: Case[] = [
  ["400days", FRIDAY, ""],
  ["366days", FRIDAY, ""],
  ["8761hours", FRIDAY, ""],
  ["53weeks", FRIDAY, ""],
  ["13months", FRIDAY, ""],
  ["999999999999999999999999days", FRIDAY, ""],
  ["999999999999999999999999min", FRIDAY, ""],
  // The next Feb 29 is in 2028, more than 365 days away.
  ["feb29", FRIDAY, ""],
  ["feb29", "2027-03-01T07:00:00-05:00", ""],
];

describe("parseTimeAddress", () => {
  it.each(due)("%s at %s is due %s", (address, now, expected) => {
    expect(parseTimeAddress(address, new Date(now), ZONE)).toEqual({ kind: "due", at: new Date(expected) });
  });

  it.each(unreadable)("%j is unreadable", (address) => {
    expect(parseTimeAddress(address, new Date(FRIDAY), ZONE)).toEqual({ kind: "unreadable" });
  });

  it.each(tooFar)("%s at %s is too far", (address, now) => {
    expect(parseTimeAddress(address, new Date(now), ZONE)).toEqual({ kind: "too-far" });
  });
});

describe("formatDue", () => {
  it.each([
    ["2026-12-11T08:00:00-05:00", "Fri Dec 11 at 8:00 AM"],
    ["2026-12-20T00:05:00-05:00", "Sun Dec 20 at 12:05 AM"],
    ["2027-01-01T12:00:00-05:00", "Fri Jan 1 at 12:00 PM"],
    ["2026-07-04T17:30:00-04:00", "Sat Jul 4 at 5:30 PM"],
  ])("%s reads %s", (at, expected) => {
    expect(formatDue(new Date(at), ZONE)).toBe(expected);
  });
});
