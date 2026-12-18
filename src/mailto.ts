import type { StepAction } from "../convex/lib/checklists";
import { formatUkDate } from "../convex/lib/dates";

export type MailContext = {
  kind: "move_in" | "move_out";
  licence: { companyName: string; floor: string; room: string; startDate: string; contactName?: string; contactEmail?: string };
  site?: { name: string; frontDoorContactName?: string; frontDoorContactEmail?: string };
  settings: { itContactName?: string; itContactEmail?: string };
  vacateDate?: string;
  /** Phone number recorded on step 9. */
  doorPhone?: string;
};

export type MailAction = { label: string; href?: string; missing?: string };

function mailto(to: string | undefined, subject: string, body: string) {
  return `mailto:${encodeURIComponent(to ?? "")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** A pre-filled email for a checklist step, so staff don't have to write it. */
export function buildMailAction(action: StepAction, c: MailContext): MailAction {
  const { licence: l } = c;
  const siteName = c.site?.name ?? "";
  const where = `${siteName}, floor ${l.floor}, room ${l.room}`;
  const moveIn = formatUkDate(l.startDate);
  const vacate = c.vacateDate ? formatUkDate(c.vacateDate) : "TBC";

  switch (action) {
    case "email_it": {
      const name = c.settings.itContactName ?? "IT";
      if (!c.settings.itContactEmail) return { label: `Email ${name}`, missing: "Add the IT contact email in Settings" };
      return c.kind === "move_in"
        ? {
            label: `Email ${name}`,
            href: mailto(c.settings.itContactEmail, `WiFi set-up – ${l.companyName}, ${where}`,
              `Hi ${name},\n\nPlease set up WiFi for a new licensee:\n\nCompany: ${l.companyName}\nLocation: ${where}\nMove-in date: ${moveIn}\n\nPlease reply with the WiFi codes and ticket number.\n\nThanks`),
          }
        : {
            label: `Email ${name}`,
            href: mailto(c.settings.itContactEmail, `Cancel WiFi – ${l.companyName}, ${where}`,
              `Hi ${name},\n\nPlease cancel the WiFi for this licensee, who is leaving:\n\nCompany: ${l.companyName}\nLocation: ${where}\nLeaving date: ${vacate}\n\nThanks`),
          };
    }
    case "email_front_door": {
      const name = c.site?.frontDoorContactName ?? "front door contact";
      if (!c.site?.frontDoorContactEmail) {
        return { label: `Email ${name}`, missing: "Add this site's front door contact in Settings" };
      }
      return c.kind === "move_in"
        ? {
            label: `Email ${name}`,
            href: mailto(c.site.frontDoorContactEmail, `Front door entry – add ${l.companyName} (${siteName})`,
              `Hi,\n\nPlease add the following licensee to the front door entry system at ${siteName}:\n\nCompany: ${l.companyName}\nRoom: ${l.room} (floor ${l.floor})\nTelephone number: ${c.doorPhone ?? "TBC"}\nFrom: ${moveIn}\n\nThanks`),
          }
        : {
            label: `Email ${name}`,
            href: mailto(c.site.frontDoorContactEmail, `Front door entry – remove ${l.companyName} (${siteName})`,
              `Hi,\n\nPlease remove the following licensee from the front door entry system at ${siteName}:\n\nCompany: ${l.companyName}\nRoom: ${l.room} (floor ${l.floor})\nFrom: ${vacate}\n\nThanks`),
          };
    }
    case "email_licensee": {
      if (!l.contactEmail) return { label: "Email licensee", missing: "Add the licensee's contact email" };
      return {
        label: "Email licensee",
        href: mailto(l.contactEmail, `Welcome to ${siteName}`,
          `Dear ${l.contactName ?? l.companyName},\n\nWelcome to ${siteName}. Please find attached our housekeeping rules, fire procedures and internet log-on instructions.\n\nKind regards`),
      };
    }
  }
}
