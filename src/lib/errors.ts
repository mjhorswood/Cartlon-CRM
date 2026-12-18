import { ConvexError } from "convex/values";

/**
 * A readable message for any error from the backend. Structured errors
 * ({ code, message }) carry a message meant for people; anything else is
 * unexpected, so we show a generic message instead of raw backend text.
 */
export function errorMessage(e: unknown, fallback = "Something went wrong. Please try again."): string {
  if (e instanceof ConvexError) {
    const data = e.data as { code?: string; message?: string } | string;
    if (typeof data === "object" && data?.message) return data.message;
  }
  return fallback;
}

export function errorCode(e: unknown): string | undefined {
  if (e instanceof ConvexError && typeof e.data === "object") return (e.data as { code?: string }).code;
  return undefined;
}
