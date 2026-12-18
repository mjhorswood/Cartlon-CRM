import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { requireAdmin, requireEditor, requireMember } from "./access";
import { writeAudit } from "./audit";
import { fail } from "./lib/errors";
import { optionalEmail, optionalText, requiredText, LIMITS } from "./lib/validation";

export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireMember(ctx);
    return await ctx.db.query("sites").withIndex("by_name").collect();
  },
});

export const create = mutation({
  args: { name: v.string(), address: v.optional(v.string()) },
  handler: async (ctx, { name, address }) => {
    const actor = await requireEditor(ctx);
    const trimmed = requiredText(name, "Site name");
    const existing = await ctx.db
      .query("sites")
      .withIndex("by_name", (q) => q.eq("name", trimmed))
      .first();
    if (existing) return existing._id;
    const id = await ctx.db.insert("sites", { name: trimmed, address: optionalText(address, "Address", LIMITS.medium) });
    await writeAudit(ctx, { actor, action: "site.create", resourceType: "site", resourceId: id, summary: trimmed });
    return id;
  },
});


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
    const actor = await requireAdmin(ctx);
    if (!(await ctx.db.get(id))) fail("NOT_FOUND");
    const name = requiredText(site.name, "Site name");
    await ctx.db.patch(id, {
      hasParking: site.hasParking,
      doorSignsViaKS: site.doorSignsViaKS,
      name,
      code: optionalText(site.code, "Code", 10)?.toUpperCase(),
      address: optionalText(site.address, "Address", LIMITS.medium),
      centreName: optionalText(site.centreName, "Business centre name"),
      landRegistryTitle: optionalText(site.landRegistryTitle, "Land Registry title", 20)?.toUpperCase(),
      frontDoorContactName: optionalText(site.frontDoorContactName, "Front door contact"),
      frontDoorContactEmail: optionalEmail(site.frontDoorContactEmail, "Front door contact email"),
    });
    await writeAudit(ctx, { actor, action: "site.update", resourceType: "site", resourceId: id, summary: name });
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
    const actor = await requireAdmin(ctx);
    await addCarltonSitesFor(ctx, actor);
  },
});

/** Same, from the command line / deploy.sh (admin key only): npx convex run sites:seed */
export const seed = internalMutation({
  args: {},
  handler: async (ctx) => {
    return await addCarltonSitesFor(ctx, null);
  },
});

async function addCarltonSitesFor(ctx: MutationCtx, actor: Parameters<typeof writeAudit>[1]["actor"]) {
  let changed = false;
  for (const site of CARLTON_SITES) {
    const existing = await ctx.db
      .query("sites")
      .withIndex("by_name", (q) => q.eq("name", site.name))
      .first();
    if (!existing) {
      await ctx.db.insert("sites", site);
      changed = true;
      continue;
    }
    const patch = Object.fromEntries(
      Object.entries(site).filter(([k]) => existing[k as keyof typeof existing] === undefined),
    );
    if (Object.keys(patch).length === 0) continue;
    await ctx.db.patch(existing._id, patch);
    changed = true;
  }
  // Only log it when something was actually added, so re-running deploy.sh stays quiet.
  if (changed) {
    await writeAudit(ctx, { actor, action: "site.update", resourceType: "site", summary: "Added / completed Carlton's 4 sites" });
  }
  return { changed };
}
