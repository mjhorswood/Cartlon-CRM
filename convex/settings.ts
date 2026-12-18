import { v } from "convex/values";
import { mutation, query } from "./_generated/server";

export const get = query({
  args: {},
  handler: async (ctx) => {
    const s = await ctx.db.query("settings").first();
    return { itContactName: s?.itContactName, itContactEmail: s?.itContactEmail, headOfficeEmail: s?.headOfficeEmail };
  },
});

export const update = mutation({
  args: {
    itContactName: v.optional(v.string()),
    itContactEmail: v.optional(v.string()),
    headOfficeEmail: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const values = Object.fromEntries(Object.entries(args).map(([k, s]) => [k, s?.trim() || undefined]));
    const existing = await ctx.db.query("settings").first();
    if (existing) await ctx.db.patch(existing._id, values);
    else await ctx.db.insert("settings", values);
  },
});
