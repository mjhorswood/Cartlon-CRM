import { v } from "convex/values";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { requireAdmin, requireMember } from "./access";
import { writeAudit } from "./audit";
import { optionalEmail, optionalText, LIMITS } from "./lib/validation";

export const get = query({
  args: {},
  handler: async (ctx) => {
    await requireMember(ctx);
    const s = await ctx.db.query("settings").first();
    return {
      itContactName: s?.itContactName,
      itContactEmail: s?.itContactEmail,
      headOfficeEmail: s?.headOfficeEmail,
      licensorName: s?.licensorName,
      licensorCompanyNumber: s?.licensorCompanyNumber,
      licensorRegisteredOffice: s?.licensorRegisteredOffice,
      noticeContacts: s?.noticeContacts,
      noticeEmail: s?.noticeEmail,
      noticeFallbackEmail: s?.noticeFallbackEmail,
    };
  },
});

export const update = mutation({
  args: {
    itContactName: v.optional(v.string()),
    itContactEmail: v.optional(v.string()),
    headOfficeEmail: v.optional(v.string()),
    licensorName: v.optional(v.string()),
    licensorCompanyNumber: v.optional(v.string()),
    licensorRegisteredOffice: v.optional(v.string()),
    noticeContacts: v.optional(v.string()),
    noticeEmail: v.optional(v.string()),
    noticeFallbackEmail: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const actor = await requireAdmin(ctx);
    const values = {
      itContactName: optionalText(args.itContactName, "IT contact name"),
      itContactEmail: optionalEmail(args.itContactEmail, "IT contact email"),
      headOfficeEmail: optionalEmail(args.headOfficeEmail, "Head Office email"),
      licensorName: optionalText(args.licensorName, "Licensor name", LIMITS.medium),
      licensorCompanyNumber: optionalText(args.licensorCompanyNumber, "Licensor company number", 20),
      licensorRegisteredOffice: optionalText(args.licensorRegisteredOffice, "Licensor registered office", LIMITS.medium),
      noticeContacts: optionalText(args.noticeContacts, "Notices contact", LIMITS.medium),
      noticeEmail: optionalEmail(args.noticeEmail, "Notices email"),
      noticeFallbackEmail: optionalEmail(args.noticeFallbackEmail, "Backup email"),
    };
    const existing = await ctx.db.query("settings").first();
    if (existing) await ctx.db.patch(existing._id, values);
    else await ctx.db.insert("settings", values);
    await writeAudit(ctx, { actor, action: "settings.update", resourceType: "settings" });
  },
});

/**
 * Fill in the licensor details from the standard agreement, without
 * overwriting anything already entered.
 */
export const applyAgreementDefaults = mutation({
  args: {},
  handler: async (ctx) => {
    const actor = await requireAdmin(ctx);
    await applyAgreementDefaultsFor(ctx, actor);
  },
});

/** Same, from the command line / deploy.sh (admin key only): npx convex run settings:seed */
export const seed = internalMutation({
  args: {},
  handler: async (ctx) => {
    return await applyAgreementDefaultsFor(ctx, null);
  },
});

async function applyAgreementDefaultsFor(ctx: MutationCtx, actor: Parameters<typeof writeAudit>[1]["actor"]) {
  const defaults = {
    licensorName: "Carlton Enterprises Limited",
    licensorCompanyNumber: "02243732",
    licensorRegisteredOffice: "St Martins House Business Centre, Ockham Road South, East Horsley, Surrey KT24 6RX",
    noticeContacts: "Toby Smith or Alan Smith in his absence",
  };
  const existing = await ctx.db.query("settings").first();
  let changed = true;
  if (!existing) {
    await ctx.db.insert("settings", defaults);
  } else {
    const patch = Object.fromEntries(
      Object.entries(defaults).filter(([k]) => !existing[k as keyof typeof defaults]),
    );
    changed = Object.keys(patch).length > 0;
    if (changed) await ctx.db.patch(existing._id, patch);
  }
  // Only log it when something was actually filled in, so re-running deploy.sh stays quiet.
  if (changed) {
    await writeAudit(ctx, { actor, action: "settings.update", resourceType: "settings", summary: "Filled from standard agreement" });
  }
  return { changed };
}
