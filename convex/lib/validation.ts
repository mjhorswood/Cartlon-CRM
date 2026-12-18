/**
 * Server-side input validation. Never trust the browser's checks.
 * (Convex validators already check types and that ids belong to the right
 * table; these add lengths, formats and ranges.)
 */
import { fail } from "./errors";

export const MIN_PASSWORD_LENGTH = 12;
export const LIMITS = { short: 120, medium: 300, long: 5000 } as const;

/** Trimmed text, required, at most `max` characters. */
export function requiredText(value: string, label: string, max: number = LIMITS.short): string {
  const t = value.trim();
  if (!t) fail("VALIDATION", `${label} is required`);
  if (t.length > max) fail("VALIDATION", `${label} must be ${max} characters or fewer`);
  return t;
}

/** Trimmed optional text (empty → undefined), at most `max` characters. */
export function optionalText(value: string | undefined, label: string, max: number = LIMITS.short) {
  const t = value?.trim();
  if (!t) return undefined;
  if (t.length > max) fail("VALIDATION", `${label} must be ${max} characters or fewer`);
  return t;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normaliseEmail(value: string): string {
  const e = value.trim().toLowerCase();
  if (!EMAIL.test(e) || e.length > 254) fail("VALIDATION", "Enter a valid email address");
  return e;
}

export function optionalEmail(value: string | undefined, label: string) {
  const t = value?.trim();
  if (!t) return undefined;
  if (!EMAIL.test(t) || t.length > 254) fail("VALIDATION", `${label} is not a valid email address`);
  return t;
}

/** Money in pence: whole number, 0 to £10m. */
export function pence(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 0 || value > 1_000_000_000) {
    fail("VALIDATION", `${label} must be an amount between £0 and £10,000,000`);
  }
  return value;
}
