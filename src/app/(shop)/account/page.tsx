import type { Metadata } from "next";
import Link from "next/link";
import { changePassword, signOut } from "@/app/actions/auth";
import { ActionForm } from "@/components/forms";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Account" };

export default async function Account() {
  const me = await requireUser();
  return (
    <div className="wrap page narrow">
      <div className="page-head"><h1>{me.name}</h1><p className="muted">{me.email}</p></div>
      <nav className="links" aria-label="Account">
        {me.role === "ADMIN" && <Link href="/admin">Dashboard</Link>}
        <Link href="/orders">Orders</Link>
        <Link href="/saved">Saved</Link>
        <Link href="/request">Request an item</Link>
        <Link href="/brands">Brands</Link>
      </nav>
      <section className="block"><h2>Keep PRODEAL on your phone</h2><p>In Safari, tap Share, then Add to Home Screen. It opens like any other app.</p></section>
      <section className="block">
        <h2>Change your password</h2>
        <ActionForm action={changePassword} submit="Change password" buttonClass="btn quiet" resetOnDone>
          <input type="hidden" name="username" autoComplete="username" value={me.email} readOnly />
          <label className="field"><span>Current password</span><input name="current" type="password" autoComplete="current-password" required /></label>
          <label className="field"><span>New password</span><input name="password" type="password" autoComplete="new-password" minLength={10} required /><small className="hint">At least 10 characters.</small></label>
        </ActionForm>
      </section>
      <form className="block" action={signOut}><button className="btn quiet">Sign out</button></form>
    </div>
  );
}
