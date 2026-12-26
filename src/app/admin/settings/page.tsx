import type { Metadata } from "next";
import { retryEmail, saveSettings } from "@/app/actions/admin";
import { ActionForm } from "@/components/forms";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { emailConfigured } from "@/lib/email";
import { dayShort, plural } from "@/lib/text";

export const metadata: Metadata = { title: "Settings" };

export default async function Settings() {
  const me = await requireAdmin();
  const [rows, unsent] = await Promise.all([
    db.setting.findMany(),
    db.emailMessage.findMany({ where: { status: { not: "SENT" } }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, to: true, subject: true, error: true, createdAt: true } }),
  ]);
  const saved = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return (
    <>
      <h1>Settings</h1>
      <ActionForm action={saveSettings} submit="Save">
        <label className="field"><span>Your phone number</span><input name="ownerPhone" type="tel" autoComplete="tel" maxLength={30} defaultValue={saved.ownerPhone} /><small className="hint">When someone taps Text after a request, it&rsquo;s addressed to you.</small></label>
        <label className="field"><span>Your email</span><input name="ownerEmail" type="email" autoCapitalize="none" placeholder={me.email} defaultValue={saved.ownerEmail} /><small className="hint">Empty means the one you sign in with.</small></label>
        <label className="field"><span>How to pay you</span><textarea name="payNote" rows={4} maxLength={1000} placeholder={"Venmo @your-name\nOr a check is fine"} defaultValue={saved.payNote} /><small className="hint">Shown only after someone says yes to a price. Money goes straight to you, never through here.</small></label>
      </ActionForm>
      <section className="block after">
        <h2>Automatic email</h2>
        <p>{emailConfigured() ? "On. You and the person asking are emailed at every step." : "Off, and nothing depends on it. Requests are saved here the moment they’re sent, and every step has a text or email ready to send from your own phone."}</p>
        {emailConfigured() && unsent.length > 0 && (
          <div className="form">
            <h3>{unsent.length === 20 ? "The latest 20 not sent" : `${plural(unsent.length, "message")} not sent`}</h3>
            <ul className="rows" role="list">{unsent.map((m) => <li className="row" key={m.id}><strong>{m.subject}</strong><span className="muted small">{m.to}, {dayShort(m.createdAt)}</span>{m.error && <span className="gone small">{m.error}</span>}</li>)}</ul>
            <ActionForm action={retryEmail} submit="Try sending now" busy="Sending" buttonClass="btn quiet" />
          </div>
        )}
      </section>
    </>
  );
}
