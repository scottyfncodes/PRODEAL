import type { Metadata } from "next";
import { retryEmail, samples, saveInbox, savePayments } from "@/app/actions/admin";
import { ActionForm } from "@/components/forms";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { emailConfigured } from "@/lib/email";
import { payMethods } from "@/lib/settings";
import { dayShort, plural } from "@/lib/text";

export const metadata: Metadata = { title: "Settings" };
const HINT = { venmo: "@your-name", zelle: "Email or phone", cashapp: "$yourcashtag", paypal: "PayPal.me name" };

export default async function Settings() {
  const me = await requireAdmin();
  const [methods, inbox, unsent, count] = await Promise.all([
    payMethods(), db.setting.findUnique({ where: { key: "ownerEmail" } }),
    db.emailMessage.findMany({ where: { status: { not: "SENT" } }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, to: true, subject: true, error: true, createdAt: true } }),
    db.product.count({ where: { isSample: true } }),
  ]);
  const saved = new Map((await db.paymentMethod.findMany()).map((m) => [m.id, m]));
  return (
    <>
      <h1>Settings</h1>
      <section className="block" id="payments">
        <h2>How you get paid</h2>
        <p className="muted">Shown to your customer only after you confirm an order. Money goes straight to you, never through here.</p>
        <ActionForm action={savePayments} submit="Save payment details">
          <div>
            {methods.map((m) => (
              <details className="fold" key={m.id} open={m.enabled}>
                <summary>{m.label}<small>{m.enabled ? m.handle : "Off"}</small></summary>
                <div>
                  <label className="check"><input type="checkbox" name={`enabled:${m.id}`} defaultChecked={saved.get(m.id)?.enabled} />Accept {m.label}</label>
                  <label className="field"><span>Your {m.label}</span><input name={`handle:${m.id}`} type="text" maxLength={120} autoCapitalize="none" spellCheck={false} placeholder={HINT[m.id]} defaultValue={m.handle} /></label>
                  <label className="field"><span>Anything they should know</span><input name={`instructions:${m.id}`} type="text" maxLength={300} defaultValue={m.instructions} /></label>
                </div>
              </details>
            ))}
          </div>
        </ActionForm>
      </section>
      <section className="block" id="email">
        <h2>Email</h2>
        <p>{emailConfigured() ? "Connected. Order requests and updates are sent as they happen." : "Not connected yet. Every message is written and kept here, and goes out once sending is set up."}</p>
        <ActionForm action={saveInbox} submit="Save" buttonClass="btn quiet"><label className="field"><span>Where order requests go</span><input name="ownerEmail" type="email" placeholder={me.email} defaultValue={inbox?.value ?? ""} /><small className="hint">Empty means everyone who runs the shop.</small></label></ActionForm>
        {unsent.length > 0 && (
          <div className="form">
            <h3>{unsent.length === 20 ? "The latest 20 not sent" : `${plural(unsent.length, "message")} not sent`}</h3>
            <ul className="rows" role="list">{unsent.map((m) => <li className="row" key={m.id}><strong>{m.subject}</strong><span className="muted small">{m.to}, {dayShort(m.createdAt)}</span>{m.error && <span className="gone small">{m.error}</span>}</li>)}</ul>
            <ActionForm action={retryEmail} submit="Try sending now" busy="Sending" buttonClass="btn quiet" />
          </div>
        )}
      </section>
      <section className="block">
        <h2>Sample catalog</h2>
        <p>{count ? `${plural(count, "made-up product")} from made-up brands, so you can try everything. Take them out before you share the shop.` : "The samples are out. You can bring them back to try something."}</p>
        <ActionForm action={samples.bind(null, !count)} submit={count ? "Remove the samples" : "Add the samples"} busy="One moment" buttonClass="btn quiet" confirm={count ? "Remove every sample product, brand and price? Your real catalog isn't touched." : undefined} />
      </section>
    </>
  );
}
