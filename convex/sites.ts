import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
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

const clean = (s?: string) => s?.trim() || undefined;

export const update = mutation({
  args: {
    id: v.id("sites"),
    name: v.string(),
    code: v.optional(v.string()),
    address: v.optional(v.string()),
    hasParking: v.boolean(),
    doorSignsViaKS: v.boolean(),
    frontDoorContactName: v.optional(v.string()),
    frontDoorContactEmail: v.optional(v.string()),
  },
  handler: async (ctx, { id, ...site }) => {
    if (!site.name.trim()) throw new ConvexError("Site name is required");
    await ctx.db.patch(id, {
      ...site,
      name: site.name.trim(),
      code: clean(site.code)?.toUpperCase(),
      address: clean(site.address),
      frontDoorContactName: clean(site.frontDoorContactName),
      frontDoorContactEmail: clean(site.frontDoorContactEmail),
    });
    // Parking / door-sign steps may now apply (or not) to open checklists.
    const licences = await ctx.db
      .query("licences")
      .withIndex("by_site", (q) => q.eq("siteId", id))
      .collect();
    for (const l of licences) {
      if (!l.archived) await ctx.scheduler.runAfter(0, internal.checklists.resync, { licenceId: l._id });
    }
  },
});
