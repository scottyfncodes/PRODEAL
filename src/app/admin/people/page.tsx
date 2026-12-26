import type { Metadata } from "next";
import { setAccess } from "@/app/actions/admin";
import { InviteForm, NewLink } from "@/components/admin/People";
import { ActionForm } from "@/components/forms";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { emailConfigured } from "@/lib/email";
import { dayShort } from "@/lib/text";

export const metadata: Metadata = { title: "People" };

export default async function People() {
  const me = await requireAdmin();
  const people = await db.user.findMany({ orderBy: [{ role: "asc" }, { createdAt: "asc" }] });
  return (
    <>
      <h1>People</h1>
      <div>
        {people.map((p) => (
          <details className="fold" key={p.id}>
            <summary>{p.name}<small>{p.disabledAt ? "Access off" : !p.passwordHash ? "Invited" : p.lastSeenAt ? `Here ${dayShort(p.lastSeenAt)}` : "Joined"}{p.role === "ADMIN" && ", runs the shop"}</small></summary>
            <div>
              <p>{p.email}</p>
              {!p.disabledAt && <NewLink userId={p.id} />}
              {p.id !== me.id && <ActionForm action={setAccess.bind(null, p.id, Boolean(p.disabledAt))} submit={p.disabledAt ? "Turn access back on" : "Turn off access"} confirm={p.disabledAt ? undefined : `Turn off access for ${p.name}? They'll be signed out right away.`} buttonClass={`text-btn ${p.disabledAt ? "" : "danger-text"}`} />}
            </div>
          </details>
        ))}
      </div>
      <section className="block invite"><h2>Invite someone</h2><InviteForm emailOn={emailConfigured()} /></section>
    </>
  );
}
