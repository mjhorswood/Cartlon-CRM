import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/** How often the rental is charged. */
export const rentalFrequency = v.union(
  v.literal("weekly"),
  v.literal("monthly"),
  v.literal("quarterly"),
  v.literal("annually"),
);

export default defineSchema({
  /**
   * A building / site that Carlton Enterprises manages.
   */
  sites: defineTable({
    name: v.string(),
    address: v.optional(v.string()),
  }).index("by_name", ["name"]),

  /**
   * A licence: the contract between Carlton Enterprises and a client
   * company for a room in one of their sites.
   *
   * Dates are stored as ISO calendar dates ("YYYY-MM-DD") so they are not
   * shifted by time zones.
   */
  licences: defineTable({
    companyName: v.string(),
    siteId: v.id("sites"),
    floor: v.string(), // string so "Ground", "Mezzanine", "B1" all work
    room: v.string(),
    /** Rental amount in pence, to avoid floating-point rounding. */
    rentalPence: v.number(),
    rentalFrequency,
    startDate: v.string(),
    endDate: v.string(),
    /** Days before endDate at which to raise reminders, e.g. [60, 30, 7]. */
    reminderDays: v.array(v.number()),
    contactName: v.optional(v.string()),
    contactEmail: v.optional(v.string()),
    notes: v.optional(v.string()),
    archived: v.boolean(),
  })
    .index("by_endDate", ["archived", "endDate"])
    .index("by_site", ["siteId"])
    .index("by_company", ["companyName"]),

  /**
   * A reminder that a licence is approaching its end date. One is created
   * per (licence, end date, offset) so renewing a licence (changing its
   * end date) produces a fresh set of reminders.
   */
  reminders: defineTable({
    licenceId: v.id("licences"),
    endDate: v.string(),
    daysBefore: v.number(),
    dueDate: v.string(),
    status: v.union(v.literal("open"), v.literal("acknowledged")),
    acknowledgedAt: v.optional(v.number()),
  })
    .index("by_licence", ["licenceId", "endDate", "daysBefore"])
    .index("by_status", ["status", "dueDate"]),
});
