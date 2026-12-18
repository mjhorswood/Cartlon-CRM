/**
 * Staff accounts: invite-only. An admin creates an invite (a single-use
 * link, valid 7 days, stored only as a hash); the person opens it, sets a
 * password, and becomes a member with the invite's role.
 */
import { v } from "convex/values";
import { components } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requireAdmin, type Member } from "./access";
import { writeAudit } from "./audit";
import { fail } from "./lib/errors";
import { randomToken, sha256Hex } from "./lib/tokens";
import { normaliseEmail, requiredText } from "./lib/validation";
import { role as roleValidator } from "./schema";

const INVITE_DAYS = 7;

function siteUrl(): string {
  const url = process.env.SITE_URL;
  if (!url) fail("VALIDATION", "SITE_URL is not set on the Convex deployment");
  return url.replace(/\/$/, "");
}

/** A usable invite for this token, or null (same answer whatever the reason). */
async function validInvite(ctx: QueryCtx, token: string) {
  if (token.length < 20 || token.length > 100) return null;
  const tokenHash = await sha256Hex(token);
  const invite = await ctx.db
    .query("invites")
    .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
    .unique();
  if (!invite || invite.usedAt || invite.revokedAt || invite.expiresAt < Date.now()) return null;
  return invite;
}

async function issueInvite(ctx: MutationCtx, email: string, role: Doc<"invites">["role"], actor: Member | null) {
  // One live invite per address.
  const existing = await ctx.db
    .query("invites")
    .withIndex("by_email", (q) => q.eq("email", email))
    .collect();
  for (const i of existing) {
    if (!i.usedAt && !i.revokedAt) await ctx.db.patch(i._id, { revokedAt: Date.now() });
  }
  const token = randomToken();
  const expiresAt = Date.now() + INVITE_DAYS * 86_400_000;
  const id = await ctx.db.insert("invites", {
    email,
    role,
    tokenHash: await sha256Hex(token),
    expiresAt,
    createdBy: actor?.email ?? "system",
  });
  await writeAudit(ctx, {
    actor,
    action: "member.invite",
    resourceType: "invite",
    resourceId: id,
    summary: `Invited ${email} as ${role}`,
  });
  // The link uses a #fragment so the token never reaches server logs.
  return { url: `${siteUrl()}/#invite=${token}`, expiresAt };
}

/** Admin: invite someone. The link is returned once and never stored. */
export const createInvite = mutation({
  args: { email: v.string(), role: roleValidator },
  handler: async (ctx, args) => {
    const actor = await requireAdmin(ctx);
    const email = normaliseEmail(args.email);
    const member = await ctx.db
      .query("members")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (member) fail("CONFLICT", "That person already has an account");
    return await issueInvite(ctx, email, args.role, actor);
  },
});

/**
 * First admin only: run from the command line on the server,
 *   npx convex run members:bootstrapInvite '{"email":"you@example.com"}'
 * Refuses once any member exists.
 */
export const bootstrapInvite = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    if (await ctx.db.query("members").first()) fail("FORBIDDEN", "Members already exist: invite people from the app");
    return await issueInvite(ctx, normaliseEmail(args.email), "admin", null);
  },
});

/** For the invite page (signed out): who is this invite for? */
export const lookupInvite = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const invite = await validInvite(ctx, token);
    return invite ? { email: invite.email, role: invite.role } : null;
  },
});

/** Used by the sign-up hook in auth.ts. */
export const checkInvite = internalQuery({
  args: { token: v.string(), email: v.string() },
  handler: async (ctx, { token, email }) => {
    const invite = await validInvite(ctx, token);
    return !!invite && invite.email === email.trim().toLowerCase();
  },
});

/** Called by Better Auth after the account is created. */
export const acceptInvite = internalMutation({
  args: { token: v.string(), userId: v.string(), email: v.string(), name: v.string() },
  handler: async (ctx, args) => {
    const invite = await validInvite(ctx, args.token);
    if (!invite || invite.email !== args.email.toLowerCase()) return;
    await ctx.db.patch(invite._id, { usedAt: Date.now() });
    const memberId = await ctx.db.insert("members", {
      userId: args.userId,
      email: invite.email,
      name: args.name.trim().slice(0, 120) || invite.email,
      role: invite.role,
    });
    await writeAudit(ctx, {
      actor: { userId: args.userId, email: invite.email },
      action: "member.join",
      resourceType: "member",
      resourceId: memberId,
      summary: `Joined as ${invite.role}`,
    });
  },
});

/** Admin: members and pending invites (never tokens). */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireAdmin(ctx);
    const members = await ctx.db.query("members").collect();
    const now = Date.now();
    const invites = (await ctx.db.query("invites").collect())
      .filter((i) => !i.usedAt && !i.revokedAt && i.expiresAt > now)
      .map(({ _id, email, role, expiresAt, createdBy }) => ({ _id, email, role, expiresAt, createdBy }));
    return {
      members: members.map((m) => ({ ...m, isMe: m._id === me.memberId })),
      invites,
    };
  },
});

export const revokeInvite = mutation({
  args: { id: v.id("invites") },
  handler: async (ctx, { id }) => {
    const actor = await requireAdmin(ctx);
    const invite = await ctx.db.get(id);
    if (!invite) fail("NOT_FOUND");
    await ctx.db.patch(id, { revokedAt: Date.now() });
    await writeAudit(ctx, { actor, action: "member.invite_revoke", resourceType: "invite", resourceId: id, summary: invite.email });
  },
});

async function adminCount(ctx: QueryCtx) {
  return (await ctx.db.query("members").collect()).filter((m) => m.role === "admin").length;
}

export const setRole = mutation({
  args: { id: v.id("members"), role: roleValidator },
  handler: async (ctx, { id, role }) => {
    const actor = await requireAdmin(ctx);
    const member = await ctx.db.get(id);
    if (!member) fail("NOT_FOUND");
    if (member.role === role) return;
    if (member.role === "admin" && (await adminCount(ctx)) <= 1) fail("CONFLICT", "There must be at least one admin");
    await ctx.db.patch(id, { role });
    await writeAudit(ctx, {
      actor,
      action: "member.role_change",
      resourceType: "member",
      resourceId: id,
      summary: `${member.email}: ${member.role} → ${role}`,
    });
  },
});

/**
 * Admin: remove someone. Deletes their membership, sessions and login, so
 * they're signed out at once and can be re-invited later (e.g. to reset a
 * forgotten password).
 */
export const remove = mutation({
  args: { id: v.id("members") },
  handler: async (ctx, { id }) => {
    const actor = await requireAdmin(ctx);
    const member = await ctx.db.get(id);
    if (!member) fail("NOT_FOUND");
    if (member._id === actor.memberId) fail("CONFLICT", "You can't remove yourself");
    if (member.role === "admin" && (await adminCount(ctx)) <= 1) fail("CONFLICT", "There must be at least one admin");

    await ctx.db.delete(id);
    for (const model of ["session", "account"] as const) {
      let cursor: string | null = null;
      do {
        const res: { continueCursor: string; isDone: boolean } = await ctx.runMutation(
          components.betterAuth.adapter.deleteMany,
          {
            input: { model, where: [{ field: "userId", value: member.userId }] },
            paginationOpts: { cursor, numItems: 100 },
          } as never,
        );
        cursor = res.isDone ? null : res.continueCursor;
      } while (cursor);
    }
    await ctx.runMutation(components.betterAuth.adapter.deleteOne, {
      input: { model: "user", where: [{ field: "_id", value: member.userId }] },
    } as never);
    await writeAudit(ctx, { actor, action: "member.remove", resourceType: "member", resourceId: id, summary: member.email });
  },
});

/** For deploy.sh (admin key only): is there anyone who can sign in yet? */
export const hasMembers = internalQuery({
  args: {},
  handler: async (ctx) => (await ctx.db.query("members").first()) !== null,
});
