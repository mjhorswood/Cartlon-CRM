import { ConvexError } from "convex/values";

/** Structured error codes. Screens turn these into readable messages. */
export type ErrorCode =
  | "UNAUTHENTICATED"
  | "UNAUTHORIZED"
  | "TWO_FACTOR_REQUIRED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION"
  | "CONFLICT";

export type AppErrorData = { code: ErrorCode; message: string };

const DEFAULT_MESSAGES: Record<ErrorCode, string> = {
  UNAUTHENTICATED: "Please sign in",
  UNAUTHORIZED: "Your account doesn't have access to this CRM",
  TWO_FACTOR_REQUIRED: "Set up two-factor authentication to continue",
  FORBIDDEN: "You don't have permission to do that",
  NOT_FOUND: "Not found",
  VALIDATION: "Please check the details entered",
  CONFLICT: "That conflicts with an existing record",
};

/** The one way backend functions throw errors the user may see. */
export function fail(code: ErrorCode, message?: string): never {
  throw new ConvexError<AppErrorData>({ code, message: message ?? DEFAULT_MESSAGES[code] });
}
