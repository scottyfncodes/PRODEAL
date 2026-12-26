"use client";

import type { GearStatus } from "@prisma/client";
import { useState } from "react";
import { moveRequest, noteToSelf, quote } from "@/app/actions/admin";
import { FLOW, STATUS_LABEL, STATUSES } from "@/lib/gear-status";
import { moneyExact, moneyInput, parseMoney } from "@/lib/money";
import { quoteTotal } from "@/lib/pricing";
import { ActionForm } from "../forms";

/** The one place a real price is set. Stock has to be checked by hand first. */
export function QuoteForm({ number, quantity, who, programs, start }: {
  number: number; quantity: number; who: string; programs: { id: string; name: string }[];
  start: { program: string; priceCents: number | null; shippingCents: number | null; taxCents: number | null; message: string };
}) {
  const [how, setHow] = useState(start.program);
  const [price, setPrice] = useState(moneyInput(start.priceCents)), [shipping, setShipping] = useState(moneyInput(start.shippingCents)), [tax, setTax] = useState(moneyInput(start.taxCents));
  const cents = parseMoney(price), total = cents ? quoteTotal({ quantity, priceCents: cents, shippingCents: parseMoney(shipping) ?? 0, taxCents: parseMoney(tax) ?? 0 }) : null;
  return (
    <ActionForm action={quote.bind(null, number)} submit={total ? `Quote ${moneyExact(total)}` : "Send quote"} busy="Sending">
      <label className="field"><span>How you&rsquo;ll buy it</span>
        <select name="program" required value={how} onChange={(e) => setHow(e.target.value)}>
          <option value="" disabled>Choose</option>
          {programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          <option value="none">An ordinary purchase</option>
        </select>
      </label>
      <div className="row3">
        <label className="field"><span>{quantity > 1 ? "Price of one" : "Price"}</span><input name="price" type="text" inputMode="decimal" placeholder="$" autoComplete="off" required value={price} onChange={(e) => setPrice(e.target.value)} /></label>
        <label className="field"><span>Shipping</span><input name="shipping" type="text" inputMode="decimal" placeholder="$0" autoComplete="off" value={shipping} onChange={(e) => setShipping(e.target.value)} /></label>
        <label className="field"><span>Tax</span><input name="tax" type="text" inputMode="decimal" placeholder="$0" autoComplete="off" value={tax} onChange={(e) => setTax(e.target.value)} /></label>
      </div>
      <label className="field"><span>A word to {who}, if you like</span><textarea name="message" rows={2} maxLength={1000} defaultValue={start.message} /></label>
      <div key={how}>
        <label className="check"><input type="checkbox" name="inStock" required />It&rsquo;s in stock, in this size and color</label>
      </div>
    </ActionForm>
  );
}

/** Moves a request along, or puts a mistake right. */
export function StatusForm({ number, status, who, quoted, tracking, options }: { number: number; status: GearStatus; who: string; quoted: boolean; tracking: { carrier: string; trackingNumber: string; trackingUrl: string }; options?: GearStatus[] }) {
  const next = FLOW[FLOW.indexOf(status as (typeof FLOW)[number]) + 1];
  const choices = options ?? STATUSES.filter((s) => quoted || s === "REQUESTED" || s === "DECLINED");
  const [to, setTo] = useState<GearStatus>(options?.[0] ?? (status !== "DECLINED" && next && choices.includes(next) ? next : status));
  return (
    <ActionForm action={moveRequest.bind(null, number)} submit={to === "DECLINED" ? "Decline it" : to === status ? "Update" : `Mark ${STATUS_LABEL[to].toLowerCase()}`} buttonClass={to === "DECLINED" ? "btn danger" : "btn"} busy="Saving">
      {choices.length > 1 ? <label className="field"><span>Status</span><select name="status" value={to} onChange={(e) => setTo(e.target.value as GearStatus)}>{choices.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select></label> : <input type="hidden" name="status" value={to} />}
      {to === "PAID" && <label className="field"><span>How they paid, for your records</span><input name="paidVia" type="text" maxLength={120} placeholder="Venmo, check, cash" /></label>}
      {(to === "SHIPPED" || (to === "COMPLETED" && status === "SHIPPED")) && (
        <>
          <div className="row2">
            <label className="field"><span>Carrier</span><input name="carrier" type="text" maxLength={60} defaultValue={tracking.carrier} /></label>
            <label className="field"><span>Tracking number</span><input name="trackingNumber" type="text" maxLength={120} autoCapitalize="characters" defaultValue={tracking.trackingNumber} /></label>
          </div>
          <label className="field"><span>Tracking link</span><input name="trackingUrl" type="text" inputMode="url" autoCapitalize="none" placeholder="https://" defaultValue={tracking.trackingUrl} /></label>
        </>
      )}
      <label className="field"><span>{to === "DECLINED" ? `Why, for ${who} to read` : `A note ${who} will see`}</span><textarea name="note" rows={2} maxLength={1000} /></label>
    </ActionForm>
  );
}

export const NoteForm = ({ number }: { number: number }) => (
  <ActionForm action={noteToSelf.bind(null, number)} submit="Keep note" buttonClass="btn quiet small" resetOnDone><label className="field"><span>A note only you see</span><textarea name="note" rows={2} maxLength={1000} required /></label></ActionForm>
);
