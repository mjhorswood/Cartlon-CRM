import { v } from "convex/values";
import { mutation, query } from "./_generated/server";

export const get = query({
  args: {},
  handler: async (ctx) => {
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
    const values = Object.fromEntries(Object.entries(args).map(([k, s]) => [k, s?.trim() || undefined]));
    const existing = await ctx.db.query("settings").first();
    if (existing) await ctx.db.patch(existing._id, values);
    else await ctx.db.insert("settings", values);
  },
});

/**
 * Fill in the licensor details from the standard agreement, without
 * overwriting anything already entered.
 */
export const applyAgreementDefaults = mutation({
  args: {},
  handler: async (ctx) => {
    const defaults = {
      licensorName: "Carlton Enterprises Limited",
      licensorCompanyNumber: "02243732",
      licensorRegisteredOffice: "St Martins House Business Centre, Ockham Road South, East Horsley, Surrey KT24 6RX",
      noticeContacts: "Toby Smith or Alan Smith in his absence",
    };
    const existing = await ctx.db.query("settings").first();
    if (!existing) return void (await ctx.db.insert("settings", defaults));
    const patch = Object.fromEntries(
      Object.entries(defaults).filter(([k]) => !existing[k as keyof typeof defaults]),
    );
    await ctx.db.patch(existing._id, patch);
  },
});
