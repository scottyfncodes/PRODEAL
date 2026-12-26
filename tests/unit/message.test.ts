import { describe, expect, it } from "vitest";
import { STATUSES } from "@/lib/gear-status";
import { mailLink, smsLink, toOwner, toRequester } from "@/lib/message";

const r = { number: 7, brandName: "North Ridge", product: "Rain Shell & Hood", url: "https://northridge.test/shell?a=1&b=2", size: "M", color: "Moss", quantity: 1, retailCents: 20000, estLowCents: 10000, estHighCents: 14000, notes: "By May", status: "REQUESTED" as const, totalCents: null, carrier: "", trackingNumber: "", trackingUrl: "" };

describe("the message a requester sends", () => {
  it("says everything the owner needs, with a link to the request", () => {
    expect(toOwner(r, "Olive", "https://app.test").body).toBe("Hi Olive, could you check this for me?\n\nNorth Ridge Rain Shell & Hood\nSize M, Moss, Qty 1\nListed at $200.00, maybe $100 to $140 for us\nhttps://northridge.test/shell?a=1&b=2\nNote: By May\n\nRequest #7: https://app.test/admin/requests/7");
  });
  it("leaves out what wasn't given, and doesn't say the brand twice", () => {
    const { body } = toOwner({ ...r, product: "North Ridge Shell", size: "", color: "", retailCents: null, notes: "" }, "Olive", "https://app.test");
    expect(body).toContain("\n\nNorth Ridge Shell\nQty 1\nhttps://");
  });
  it("survives the trip into a phone's messages and mail apps", () => {
    const m = toOwner(r, "Olive", "https://app.test");
    const sms = smsLink("+1 (555) 010-2030", m), mail = mailLink("olive@example.test", m);
    expect(sms.startsWith("sms:+15550102030?&body=Hi%20Olive")).toBe(true);
    expect(decodeURIComponent(sms.split("body=")[1])).toBe(m.body);
    expect(mail.startsWith("mailto:olive@example.test?subject=")).toBe(true);
    expect(decodeURIComponent(mail.split("&body=")[1])).toBe(m.body);
    expect(smsLink("", m).startsWith("sms:?&body=")).toBe(true);
  });
});

it("has words for every status the owner can move to", () => {
  for (const status of STATUSES) {
    const { subject, body } = toRequester({ ...r, status, totalCents: 23500 }, "Walt Tester", "https://app.test");
    expect(subject).toContain("Rain Shell");
    expect(body).toMatch(/^Hi Walt, \S[\s\S]*https:\/\/app\.test\/requests\/7$/);
  }
});
