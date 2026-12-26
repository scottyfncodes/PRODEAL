import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { connections } from "@/lib/connection-status";
import { ago, day, plural } from "@/lib/text";

export const metadata: Metadata = { title: "Connections" };

export default async function Connections() {
  await requireAdmin();
  const [all, host] = await Promise.all([connections(), headers().then((h) => h.get("host") ?? "")]);
  return (
    <>
      <h1>Connections</h1>
      <p className="muted list-note">The North Face updates by itself from its public store. Your three memberships have no link for members, so you paste pages from your own account, and PRODEAL keeps track of what to check again.</p>
      <ul className="rows" role="list">
        {all.map(({ provider: p, source: s, brands, items, due, checkedAt }) => (
          <li key={p.slug}><Link className="row split-row" href={`/admin/connections/${p.slug}`}>
            <span>
              <strong>{s?.name ?? p.name}</strong>{s && !s.active && <span className="muted"> (off)</span>}<br />
              <span className="muted small">{!s ? "Not set up yet" : p.live ? `${plural(items, "item")}. ${checkedAt ? `Checked ${ago(checkedAt)}` : "Not checked yet"}` : `${plural(brands, "brand")}, ${plural(items, "item")}. ${checkedAt ? `Updated ${day(checkedAt)}` : "Nothing brought in yet"}`}</span>
              {due > 0 && <><br /><span className="small gone">{due} to check again</span></>}
            </span>
            <span className="end muted small">{!s ? "Set up" : p.live ? "Live" : "By hand"}</span>
          </Link></li>
        ))}
      </ul>
      <section className="block"><h2>Add from your phone</h2>
        <p>Find an item in your own account, tap Share, then PRODEAL. New items open ready to fill in. Ones on file open at their price.</p>
        <div><details className="fold"><summary>Set it up on iPhone</summary><div>
          <ol className="steps">
            <li>In Shortcuts, tap + and name it PRODEAL.</li>
            <li>Add <strong>URL Encode</strong>. Tap its input and choose Shortcut Input.</li>
            <li>Add <strong>Open URLs</strong>, with this address and then the URL Encoded Text:<br /><code>https://{host}/admin/add?url=</code></li>
            <li>In the shortcut&rsquo;s details, turn on <strong>Show in Share Sheet</strong>.</li>
          </ol>
          <p className="muted small">It opens in Safari, so sign in to PRODEAL there once.</p>
        </div></details>
        <details className="fold"><summary>Set it up on Android</summary><div><p>Open PRODEAL in Chrome and choose Install app. It then shows up when you tap Share.</p></div></details></div>
      </section>
    </>
  );
}
