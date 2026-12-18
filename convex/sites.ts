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
    centreName: v.optional(v.string()),
    landRegistryTitle: v.optional(v.string()),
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
      centreName: clean(site.centreName),
      landRegistryTitle: clean(site.landRegistryTitle)?.toUpperCase(),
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

/**
 * Carlton's four main sites, with the checklist rules from the
 * "new licensee checklist" sheet. Existing sites (matched by name) only
 * get blank fields filled in; nothing already entered is overwritten.
 */
const CARLTON_SITES = [
  {
    name: "Austen House", code: "AH", centreName: "Austen House Business Centre",
    address: "2 High Street, Great Bookham", landRegistryTitle: "SY667884",
    hasParking: true, doorSignsViaKS: true, frontDoorContactName: "Martin",
  },
  { name: "Chiltern House", code: "CH", hasParking: true, doorSignsViaKS: false, frontDoorContactName: "JBM International" },
  { name: "Dorney House", code: "DH", hasParking: true, doorSignsViaKS: false, frontDoorContactName: "Martin" },
  {
    name: "St Martin's House", code: "SMH", centreName: "St Martins House Business Centre",
    address: "Ockham Road South, East Horsley, Surrey KT24 6RX",
    hasParking: false, doorSignsViaKS: true,
  },
];

export const addCarltonSites = mutation({
  args: {},
  handler: async (ctx) => {
    for (const site of CARLTON_SITES) {
      const existing = await ctx.db
        .query("sites")
        .withIndex("by_name", (q) => q.eq("name", site.name))
        .first();
      if (!existing) {
        await ctx.db.insert("sites", site);
        continue;
      }
      const patch = Object.fromEntries(
        Object.entries(site).filter(([k]) => existing[k as keyof typeof existing] === undefined),
      );
      await ctx.db.patch(existing._id, patch);
    }
  },
});
