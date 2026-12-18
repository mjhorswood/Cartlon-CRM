/**
 * Audit log: who did what, to which record, when. Admins can read it.
 * Never put secret values in `metadata`.
 */
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation, query, type MutationCtx } from "./_generated/server";
import { requireAdmin, type Member } from "./access";

export const AUDIT_ACTIONS = [
  "auth.sign_in",
  "member.invite",
  "member.invite_revoke",
  "member.join",
  "member.role_change",
  "member.remove",
  "settings.update",
  "site.create",
  "site.update",
  "licence.create",
  "licence.update",
  "licence.archive",
  "licence.restore",
  "notice.give",
  "notice.withdraw",
  "checklist.start",
  "checklist.task_update",
  "reminder.dismiss",
  "enquiry.create",
  "enquiry.update",
  "enquiry.agreed",
  "enquiry.lost",
  "enquiry.reopen",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const RESOURCE_TYPES = ["member", "invite", "settings", "site", "licence", "checklist", "task", "reminder", "enquiry"] as const;
export type ResourceType = (typeof RESOURCE_TYPES)[number];

export async function writeAudit(
  ctx: MutationCtx,
  entry: {
    actor: Pick<Member, "userId" | "email"> | null;
    action: AuditAction;
    resourceType: ResourceType;
    resourceId?: string;
    summary?: string;
    metadata?: Record<string, string | number | boolean | null>;
  },
) {
  await ctx.db.insert("auditLog", {
    actorUserId: entry.actor?.userId,
    actorEmail: entry.actor?.email ?? "system",
    action: entry.action,
    resourceType: entry.resourceType,
    resourceId: entry.resourceId,
    summary: entry.summary,
    metadata: entry.metadata,
  });
}

/** Called by Better Auth whenever a session starts. */
export const recordSignIn = internalMutation({
  args: { userId: v.string(), ipAddress: v.optional(v.string()) },
  handler: async (ctx, { userId, ipAddress }) => {
    const member = await ctx.db
      .query("members")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    await writeAudit(ctx, {
      actor: { userId, email: member?.email ?? "unknown" },
      action: "auth.sign_in",
      resourceType: "member",
      resourceId: member?._id,
      metadata: ipAddress ? { ip: ipAddress } : undefined,
    });
  },
});

/**
 * Most recent entries first (admin only). Optionally only the entries about
 * one thing, e.g. { resourceType: "site", resourceId: siteId }.
 */
export const list = query({
  args: {
    limit: v.optional(v.number()),
    resourceType: v.optional(v.string()),
    resourceId: v.optional(v.string()),
  },
  handler: async (ctx, { limit, resourceType, resourceId }) => {
    await requireAdmin(ctx);
    const n = Math.min(Math.max(Math.trunc(limit ?? 200), 1), 500);
    if (resourceType) {
      return await ctx.db
        .query("auditLog")
        .withIndex("by_resource", (q) =>
          resourceId === undefined
            ? q.eq("resourceType", resourceType)
            : q.eq("resourceType", resourceType).eq("resourceId", resourceId),
        )
        .order("desc")
        .take(n);
    }
    return await ctx.db.query("auditLog").order("desc").take(n);
  },
});

export type AuditId = Id<"auditLog">;
