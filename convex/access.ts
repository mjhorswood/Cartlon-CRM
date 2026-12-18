/**
 * The member guard. EVERY staff-facing query and mutation starts with
 * requireMember (and requireRole for changes). Screens may hide things, but
 * these checks are what actually protect the data: assume anyone can call
 * any backend function directly.
 */
import { authComponent } from "./auth";
import type { Doc } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { query } from "./_generated/server";
import { fail } from "./lib/errors";

/** Switch on once two-factor sign-in is added (see convex/auth.ts). */
export const REQUIRE_TWO_FACTOR = false;

export type Role = Doc<"members">["role"];

export type Member = {
  memberId: Doc<"members">["_id"];
  userId: string;
  email: string;
  name: string;
  role: Role;
};

type Ctx = QueryCtx | MutationCtx;

/** Who is calling, and are they allowed in? Throws if not. */
export async function requireMember(ctx: Ctx): Promise<Member> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) fail("UNAUTHENTICATED");
  // Checks the session still exists and hasn't expired (sign-out, removal).
  const user = await authComponent.safeGetAuthUser(ctx);
  if (!user) fail("UNAUTHENTICATED");
  const member = await ctx.db
    .query("members")
    .withIndex("by_user", (q) => q.eq("userId", user._id))
    .unique();
  if (!member) fail("UNAUTHORIZED");
  if (REQUIRE_TWO_FACTOR && !user.twoFactorEnabled) fail("TWO_FACTOR_REQUIRED");
  return { memberId: member._id, userId: user._id, email: user.email, name: member.name, role: member.role };
}

/** Throws FORBIDDEN unless the member has one of the roles. */
export function requireRole(member: Member, ...roles: Role[]): void {
  if (!roles.includes(member.role)) fail("FORBIDDEN");
}

/** Shortcut for anything that changes licence data. */
export async function requireEditor(ctx: Ctx): Promise<Member> {
  const m = await requireMember(ctx);
  requireRole(m, "admin", "staff");
  return m;
}

export async function requireAdmin(ctx: Ctx): Promise<Member> {
  const m = await requireMember(ctx);
  requireRole(m, "admin");
  return m;
}

/**
 * Sign-in state for the website, without throwing, so the screens can show
 * the sign-in page or a "no access" message.
 */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return { status: "signed_out" as const };
    const user = await authComponent.safeGetAuthUser(ctx);
    if (!user) return { status: "signed_out" as const };
    const member = await ctx.db
      .query("members")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .unique();
    if (!member) return { status: "no_access" as const, email: user.email };
    return {
      status: "ok" as const,
      email: user.email,
      name: member.name,
      role: member.role,
    };
  },
});
