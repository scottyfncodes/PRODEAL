import type { PayId } from "./settings";

/** Opens the payment app with the amount filled in. Zelle has no links, so its handle is copied instead. */
export function payLink(id: PayId, handle: string, cents: number, orderNumber: number): string | null {
  const name = handle.trim().replace(/^[@$]/, "");
  const amount = (cents / 100).toFixed(2);
  if (!/^[\w.-]+$/.test(name)) return null;
  switch (id) {
    case "venmo":
      return `https://venmo.com/${encodeURIComponent(name)}?txn=pay&amount=${amount}&note=${encodeURIComponent(`PRODEAL #${orderNumber}`)}`;
    case "cashapp":
      return `https://cash.app/$${encodeURIComponent(name)}/${amount}`;
    case "paypal":
      return `https://paypal.me/${encodeURIComponent(name)}/${amount}`;
    case "zelle":
      return null;
  }
}
