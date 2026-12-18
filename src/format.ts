import type { LicenceStatus } from "../convex/lib/dates";

export { formatUkDate } from "../convex/lib/dates";

const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

export function formatMoney(pence: number): string {
  return gbp.format(pence / 100);
}

export function formatRental(pence: number, frequency: string): string {
  const per = { weekly: "wk", monthly: "month", quarterly: "quarter", annually: "year" }[frequency] ?? frequency;
  return `${gbp.format(pence / 100)} / ${per}`;
}

export const STATUS_LABEL: Record<LicenceStatus, string> = {
  upcoming: "Upcoming",
  active: "Active",
  expiring: "Expiring soon",
  expired: "Expired",
};
