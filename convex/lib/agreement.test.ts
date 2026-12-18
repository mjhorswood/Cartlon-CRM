import { describe, expect, it } from "vitest";
import {
  agreementFigures,
  earliestLeavingDate,
  isCompanyNumber,
  issueReadiness,
  missingForIssue,
  type AgreementLicence,
} from "./agreement";

const complete: AgreementLicence = {
  companyName: "Hampton Wedlake Ltd",
  companyNumber: "01234567",
  registeredOffice: "1 Example Road, Leatherhead",
  signatoryName: "Andy Wedlake",
  contactEmail: "andy@example.com",
  floor: "1",
  room: "7",
  rentalPence: 65000,
  rentalFrequency: "monthly",
  depositPence: 130000,
  startDate: "2026-12-21",
  feeCommencementDate: "2026-12-21",
  endDate: "2027-12-20",
  noticeWeeks: 8,
};
const site = { name: "Austen House", centreName: "Austen House Business Centre", address: "2 High Street, Great Bookham", landRegistryTitle: "SY667884" };
const settings = {
  licensorName: "Carlton Enterprises Limited",
  licensorCompanyNumber: "02243732",
  licensorRegisteredOffice: "St Martins House Business Centre",
  noticeContacts: "Toby Smith or Alan Smith",
  noticeEmail: "toby@example.com",
};

describe("agreement figures", () => {
  it("adds 20% VAT and suggests a 2-month deposit", () => {
    const f = agreementFigures({ ...complete, wifiPackage: true });
    expect([f.feeNet, f.feeVat, f.feeTotal]).toEqual([65000, 13000, 78000]);
    expect(f.suggestedDeposit).toBe(130000);
    expect(f.wifi).toEqual({ net: 3500, vat: 700, total: 4200 });
  });

  it("no VAT when switched off", () => {
    expect(agreementFigures({ ...complete, chargeVat: false }).feeTotal).toBe(65000);
  });
});

describe("company number", () => {
  it("accepts England & Wales and Scottish formats", () => {
    expect(isCompanyNumber("02243732")).toBe(true);
    expect(isCompanyNumber("sc123456")).toBe(true);
    expect(isCompanyNumber("2243732")).toBe(false);
  });
});

describe("issue readiness", () => {
  it("nothing missing when complete", () => {
    expect(missingForIssue(issueReadiness(complete, site, settings))).toEqual([]);
  });

  it("lists what's missing", () => {
    const missing = missingForIssue(
      issueReadiness({ ...complete, companyNumber: undefined, depositPence: undefined }, { name: "Austen House" }, settings),
    );
    expect(missing).toEqual([
      "Company number",
      "Deposit amount (2 months)",
      "Business centre name",
      "Building address",
      "Land Registry title number",
    ]);
  });

  it("non-monthly fees warn but don't block", () => {
    const items = issueReadiness({ ...complete, rentalFrequency: "quarterly" }, site, settings);
    expect(items.find((i) => i.label === "Fee charged monthly")?.ok).toBe(false);
    expect(missingForIssue(items)).toEqual([]);
  });
});

describe("earliest leaving date", () => {
  it("is 8 weeks after notice", () => {
    expect(earliestLeavingDate("2027-11-01", 8, "2027-12-20")).toBe("2027-12-27");
  });
  it("but never before the end of the agreed term", () => {
    expect(earliestLeavingDate("2027-01-04", 8, "2027-12-20")).toBe("2027-12-20");
  });
});
