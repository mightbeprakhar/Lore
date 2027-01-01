// Entry dates are plain "2026-01-31" text, never a moment in time, so moving
// to another time zone can't shift an entry to the wrong day.

export type PlainDate = string;

const LATE_NIGHT_ENDS_AT = 4;

export function todayIn(timeZone: string, now = new Date()): PlainDate {
  return wallClock(timeZone, now).date;
}

/** Between midnight and 4 am, most people are still writing about yesterday. */
export function defaultEntryDate(timeZone: string, now = new Date()): PlainDate {
  const { date, hour } = wallClock(timeZone, now);
  return hour < LATE_NIGHT_ENDS_AT ? addDays(date, -1) : date;
}

export function addDays(date: PlainDate, days: number): PlainDate {
  const moment = new Date(`${date}T00:00:00Z`);
  moment.setUTCDate(moment.getUTCDate() + days);
  return moment.toISOString().slice(0, 10);
}

export function formatDate(date: PlainDate): string {
  const moment = new Date(`${date}T00:00:00Z`);
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(moment);
  return `${format({ weekday: "long" })} ${format({ day: "numeric", month: "long", year: "numeric" })}`;
}

export function formatTime(moment: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone }).format(new Date(moment));
}

export function yearsBetween(earlier: PlainDate, later: PlainDate): number {
  return Number(later.slice(0, 4)) - Number(earlier.slice(0, 4));
}

export function formatMoment(moment: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(moment));
}

/** "Today's lore", "Yesterday's lore", or "Lore for Monday 5 January 2026". */
export function loreTitle(date: PlainDate, today: PlainDate): string {
  if (date === today) return "Today's lore";
  if (date === addDays(today, -1)) return "Yesterday's lore";
  return `Lore for ${formatDate(date)}`;
}

export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

export function allTimeZones(): string[] {
  return ["UTC", ...Intl.supportedValuesOf("timeZone").filter((zone) => zone !== "UTC")];
}

function wallClock(timeZone: string, now: Date): { date: PlainDate; hour: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)!.value;
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}
