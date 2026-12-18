/**
 * Pure date helpers working on ISO calendar dates ("YYYY-MM-DD").
 * Shared by the Convex backend and the React frontend, and unit tested.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function toUtc(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

/** Add (or subtract) whole days from an ISO date. */
export function addDays(iso: string, days: number): string {
  const d = toUtc(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (negative if `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000);
}

/** Today's date in the UK, as an ISO date. */
export function todayInUk(now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export type LicenceStatus = "upcoming" | "active" | "expiring" | "expired";

/** Window (in days) in which a licence is flagged as "expiring". */
export const EXPIRING_WINDOW_DAYS = 60;

export function licenceStatus(
  startDate: string,
  endDate: string,
  today: string,
): LicenceStatus {
  if (today > endDate) return "expired";
  if (today < startDate) return "upcoming";
  if (daysBetween(today, endDate) <= EXPIRING_WINDOW_DAYS) return "expiring";
  return "active";
}

/**
 * Which reminder offsets are due today for a licence.
 * An offset is due once `today` is on/after (endDate - offset) and the
 * licence has not yet ended. Already-created reminders are filtered out by
 * the caller, so a missed day of the cron still catches up.
 */
export function dueReminderOffsets(
  endDate: string,
  reminderDays: number[],
  today: string,
): { daysBefore: number; dueDate: string }[] {
  if (today > endDate) return [];
  return [...new Set(reminderDays)]
    .filter((d) => Number.isInteger(d) && d >= 0)
    .map((daysBefore) => ({ daysBefore, dueDate: addDays(endDate, -daysBefore) }))
    .filter(({ dueDate }) => today >= dueDate)
    .sort((a, b) => b.daysBefore - a.daysBefore);
}

/** Format an ISO date for display in UK style, e.g. "15 Dec 2026". */
export function formatUkDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(toUtc(iso));
}

/** Add calendar months, clamping to the end of shorter months (31 Jan + 1 = 28/29 Feb). */
export function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}
