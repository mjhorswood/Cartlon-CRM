/**
 * What must be filled in before a licence agreement can be issued, based on
 * Carlton's standard "Licence agreement for the supply of office facilities"
 * (Austen House draft, 2026). Pure logic, shared with the frontend and tested.
 */
import { addDays } from "./dates";

export const VAT_RATE = 0.2;
/** Clause 1.1: "2 months deposit". */
export const DEPOSIT_MONTHS = 2;
/** Clause 4.1(c): "not less than eight weeks' notice". */
export const DEFAULT_NOTICE_WEEKS = 8;
/** Clause 1.1: "WIFI £35.00 + £7.00 VAT = £42.00" per month. */
export const WIFI_FEE_PENCE = 3500;

/** Companies House number: 8 digits, or 2 letters + 6 digits (e.g. SC123456). */
export function isCompanyNumber(value: string): boolean {
  return /^([0-9]{8}|[A-Z]{2}[0-9]{6})$/.test(value.trim().toUpperCase());
}

const vat = (net: number, charge: boolean) => (charge ? Math.round(net * VAT_RATE) : 0);

export type AgreementLicence = {
  companyName: string;
  companyNumber?: string;
  registeredOffice?: string;
  signatoryName?: string;
  floor: string;
  room: string;
  rentalPence: number;
  rentalFrequency: string;
  chargeVat?: boolean;
  depositPence?: number;
  wifiPackage?: boolean;
  startDate: string;
  feeCommencementDate?: string;
  endDate: string;
  noticeWeeks?: number;
  contactEmail?: string;
};

export type AgreementSite = {
  name: string;
  centreName?: string;
  address?: string;
  landRegistryTitle?: string;
};

export type AgreementSettings = {
  licensorName?: string;
  licensorCompanyNumber?: string;
  licensorRegisteredOffice?: string;
  noticeContacts?: string;
  noticeEmail?: string;
  noticeFallbackEmail?: string;
};

/** The money figures exactly as the agreement states them. */
export function agreementFigures(
  l: Pick<AgreementLicence, "rentalPence" | "rentalFrequency" | "chargeVat" | "depositPence" | "wifiPackage">,
) {
  const chargeVat = l.chargeVat ?? true;
  const feeNet = l.rentalPence;
  const feeVat = vat(feeNet, chargeVat);
  return {
    feeNet,
    feeVat,
    feeTotal: feeNet + feeVat,
    /** Suggested deposit: 2 months' licence fee, no VAT (checklist step 4). */
    suggestedDeposit: l.rentalFrequency === "monthly" ? feeNet * DEPOSIT_MONTHS : undefined,
    deposit: l.depositPence,
    wifi: l.wifiPackage
      ? { net: WIFI_FEE_PENCE, vat: vat(WIFI_FEE_PENCE, true), total: WIFI_FEE_PENCE + vat(WIFI_FEE_PENCE, true) }
      : undefined,
  };
}

/**
 * Earliest leaving date when the licensee gives notice. The agreement needs
 * at least `noticeWeeks` notice and says notice must not shorten the agreed
 * term, so it is the later of (notice + weeks) and the end date.
 */
export function earliestLeavingDate(noticeDate: string, noticeWeeks: number, endDate: string): string {
  const afterNotice = addDays(noticeDate, noticeWeeks * 7);
  return afterNotice > endDate ? afterNotice : endDate;
}

export type ReadinessItem = {
  group: "Licensee" | "Licence terms" | "Site" | "Licensor (Settings)";
  label: string;
  ok: boolean;
  /** Not required, but worth checking. */
  warning?: boolean;
  hint?: string;
};

/** Everything that must be filled in before the agreement can be issued. */
export function issueReadiness(
  l: AgreementLicence,
  site: AgreementSite | null,
  settings: AgreementSettings,
): ReadinessItem[] {
  const has = (s?: string) => !!s && s.trim().length > 0;
  const items: ReadinessItem[] = [
    // Parties (2)
    { group: "Licensee", label: "Registered company name", ok: has(l.companyName) },
    {
      group: "Licensee",
      label: "Company number",
      ok: !!l.companyNumber && isCompanyNumber(l.companyNumber),
      hint: l.companyNumber && !isCompanyNumber(l.companyNumber) ? "Should be 8 characters, e.g. 01234567 or SC123456" : undefined,
    },
    { group: "Licensee", label: "Registered office address", ok: has(l.registeredOffice) },
    { group: "Licensee", label: "Contact email (to send the agreement to)", ok: has(l.contactEmail) },
    { group: "Licensee", label: "Who signs for the licensee", ok: has(l.signatoryName) },

    // Clause 1.1 definitions and clause 4
    { group: "Licence terms", label: "Office / room number (\"Property: Office xx\")", ok: has(l.room) },
    { group: "Licence terms", label: "Licence fee", ok: l.rentalPence > 0 },
    {
      group: "Licence terms",
      label: "Fee charged monthly",
      ok: l.rentalFrequency === "monthly",
      warning: true,
      hint: "The agreement says the fee is per month, payable monthly in advance",
    },
    { group: "Licence terms", label: "Deposit amount (2 months)", ok: l.depositPence !== undefined && l.depositPence > 0 },
    { group: "Licence terms", label: "Licence start date", ok: has(l.startDate) },
    { group: "Licence terms", label: "Licence fee commencement date", ok: has(l.feeCommencementDate) },
    { group: "Licence terms", label: "End date (clause 4.1(a))", ok: has(l.endDate) },
    { group: "Licence terms", label: "Notice period in weeks (clause 4.1(c))", ok: !!l.noticeWeeks && l.noticeWeeks > 0 },

    // Building definition and notices clause
    { group: "Site", label: "Business centre name", ok: has(site?.centreName) },
    { group: "Site", label: "Building address", ok: has(site?.address) },
    { group: "Site", label: "Land Registry title number", ok: has(site?.landRegistryTitle) },

    // Parties (1) and clause 5.1(a)
    { group: "Licensor (Settings)", label: "Licensor company name", ok: has(settings.licensorName) },
    { group: "Licensor (Settings)", label: "Licensor company number", ok: has(settings.licensorCompanyNumber) },
    { group: "Licensor (Settings)", label: "Licensor registered office", ok: has(settings.licensorRegisteredOffice) },
    { group: "Licensor (Settings)", label: "Notices for the attention of", ok: has(settings.noticeContacts) },
    { group: "Licensor (Settings)", label: "Notices email", ok: has(settings.noticeEmail) },
  ];
  if (l.feeCommencementDate && l.feeCommencementDate < l.startDate) {
    items.push({
      group: "Licence terms",
      label: "Fee commencement date is on or after the start date",
      ok: false,
      warning: true,
      hint: "The fee starts before the licence does. Check this is intended",
    });
  }
  if (l.endDate <= l.startDate) {
    items.push({ group: "Licence terms", label: "End date is after the start date", ok: false });
  }
  return items;
}

/** Labels of required items still missing (warnings don't block issuing). */
export function missingForIssue(items: ReadinessItem[]): string[] {
  return items.filter((i) => !i.ok && !i.warning).map((i) => i.label);
}
