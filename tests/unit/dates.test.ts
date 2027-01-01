import { describe, expect, test } from "vitest";
import { addDays, defaultEntryDate, loreTitle, todayIn } from "@/lib/dates";

describe("the day an entry is about", () => {
  test("is yesterday between midnight and 4 am, and today from 4 am", () => {
    expect(defaultEntryDate("UTC", new Date("2026-03-01T00:00:00Z"))).toBe("2026-02-28");
    expect(defaultEntryDate("UTC", new Date("2026-03-01T03:59:59Z"))).toBe("2026-02-28");
    expect(defaultEntryDate("UTC", new Date("2026-03-01T04:00:00Z"))).toBe("2026-03-01");
    expect(defaultEntryDate("UTC", new Date("2026-03-01T23:59:59Z"))).toBe("2026-03-01");
  });

  test("uses the person's time zone", () => {
    const moment = new Date("2026-01-05T20:00:00Z");
    expect(todayIn("Asia/Kolkata", moment)).toBe("2026-01-06");
    expect(defaultEntryDate("Asia/Kolkata", moment)).toBe("2026-01-05");
    expect(defaultEntryDate("America/New_York", moment)).toBe("2026-01-05");
  });
});

test("adding days crosses months, years and leap days", () => {
  expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
  expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
});

test("titles name the day", () => {
  expect(loreTitle("2026-01-05", "2026-01-05")).toBe("Today's lore");
  expect(loreTitle("2026-01-04", "2026-01-05")).toBe("Yesterday's lore");
  expect(loreTitle("2026-01-01", "2026-01-05")).toBe("Lore for Thursday 1 January 2026");
});
