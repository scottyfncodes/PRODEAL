import "server-only";
import { db } from "./db";
import { cache } from "react";

export const PAY_LABELS = { venmo: "Venmo", zelle: "Zelle", cashapp: "Cash App", paypal: "PayPal" } as const;
export type PayId = keyof typeof PAY_LABELS;
export const PAY_IDS = Object.keys(PAY_LABELS) as PayId[];

export interface PayMethod {
  id: PayId;
  label: string;
  handle: string;
  instructions: string;
  enabled: boolean;
}

export const payMethods = cache(async (): Promise<PayMethod[]> => {
  const rows = new Map((await db.paymentMethod.findMany()).map((m) => [m.id, m]));
  return PAY_IDS.map((id) => {
    const row = rows.get(id);
    return { id, label: PAY_LABELS[id], handle: row?.handle ?? "", instructions: row?.instructions ?? "", enabled: Boolean(row?.enabled && row.handle) };
  });
});

/** Where order requests go: the address in Settings, or every administrator. */
export async function ownerInbox(): Promise<string[]> {
  const row = await db.setting.findUnique({ where: { key: "ownerEmail" } });
  if (row?.value) return [row.value];
  const admins = await db.user.findMany({ where: { role: "ADMIN", disabledAt: null }, select: { email: true } });
  return admins.map((a) => a.email);
}
