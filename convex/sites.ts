import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";

export const list = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("sites").withIndex("by_name").collect();
  },
});

export const create = mutation({
  args: { name: v.string(), address: v.optional(v.string()) },
  handler: async (ctx, { name, address }) => {
    const trimmed = name.trim();
    if (!trimmed) throw new ConvexError("Site name is required");
    const existing = await ctx.db
      .query("sites")
      .withIndex("by_name", (q) => q.eq("name", trimmed))
      .first();
    if (existing) return existing._id;
    return await ctx.db.insert("sites", { name: trimmed, address: address?.trim() || undefined });
  },
});
