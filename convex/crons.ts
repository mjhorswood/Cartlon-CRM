import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Every morning (07:00 UTC = 07:00 GMT / 08:00 BST) raise licence reminders.
crons.daily("licence reminders", { hourUTC: 7, minuteUTC: 0 }, internal.reminders.checkAll);

export default crons;
