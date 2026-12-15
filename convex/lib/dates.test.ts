import { describe, expect, it } from "vitest";
import {
  addDays,
  daysBetween,
  dueReminderOffsets,
  isIsoDate,
  licenceStatus,
  todayInUk,
} from "./dates";

describe("date helpers", () => {
  it("validates ISO dates", () => {
    expect(isIsoDate("2026-02-28")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("28/02/2026")).toBe(false);
  });

  it("adds days across month and year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -60)).toBe("2026-12-31");
  });

  it("counts days between dates", () => {
    expect(daysBetween("2026-01-01", "2026-03-02")).toBe(60);
    expect(daysBetween("2026-03-02", "2026-01-01")).toBe(-60);
  });

  it("uses the UK date, not UTC, late in the evening during BST", () => {
    // 23:30 UTC on 30 June is 00:30 on 1 July in London.
    expect(todayInUk(new Date("2026-06-30T23:30:00Z"))).toBe("2026-07-01");
  });
});

describe("licenceStatus", () => {
  it("classifies licences", () => {
    expect(licenceStatus("2027-01-01", "2028-01-01", "2026-12-15")).toBe("upcoming");
    expect(licenceStatus("2026-01-01", "2027-12-31", "2026-12-15")).toBe("active");
    expect(licenceStatus("2026-01-01", "2027-02-13", "2026-12-15")).toBe("expiring");
    expect(licenceStatus("2026-01-01", "2026-12-14", "2026-12-15")).toBe("expired");
  });
});

describe("dueReminderOffsets", () => {
  const end = "2027-02-13"; // 60 days after 2026-12-15

  it("nothing due before the first reminder", () => {
    expect(dueReminderOffsets(end, [60, 30], "2026-12-14")).toEqual([]);
  });

  it("the 2 month (60 day) reminder is due 60 days before", () => {
    expect(dueReminderOffsets(end, [60, 30], "2026-12-15")).toEqual([
      { daysBefore: 60, dueDate: "2026-12-15" },
    ]);
  });

  it("catches up on several offsets if the check was missed", () => {
    expect(dueReminderOffsets(end, [7, 60, 30, 30], "2027-02-10").map((r) => r.daysBefore))
      .toEqual([60, 30, 7]);
  });

  it("nothing once the licence has ended", () => {
    expect(dueReminderOffsets(end, [60], "2027-02-14")).toEqual([]);
  });
});
