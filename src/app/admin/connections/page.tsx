import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { after } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { connections } from "@/lib/connection-status";
import { percent } from "@/lib/money";
import { carryOn } from "@/lib/retail-sync";
import { ago, plural } from "@/lib/text";

export const maxDuration = 300;
export const metadata: Metadata = { title: "Connections" };

export default async function Connections() {
  await requireAdmin();
  after(() => carryOn().catch((error: Error) => console.error("Retail lookup:", error.message)));
  const [all, host] = await Promise.all([connections(), headers().then((h) => h.get("host") ?? "")]);
  return (
    <>
      <h1>Connections</h1>
      <p className="muted list-note">The brands come from each program&rsquo;s public list, and their items from public stores. Neither shows what your own account can buy. Your prices are estimates until you confirm them.</p>
      <ul className="rows" role="list">
        {all.map(({ provider: p, source: s, brands, items, waiting, due, checkedAt }) => (
          <li key={p.slug}><Link className="row split-row" href={`/admin/connections/${p.slug}`}>
            <span>
              <strong>{s?.name ?? p.name}</strong>{s && !s.active && <span className="muted"> (off)</span>}<br />
              <span className="muted small">{!s ? "Not set up yet" : `${p.kind === "BRAND" ? "" : `${plural(brands, "brand")}, `}${plural(items, "item")}. ${checkedAt ? `Checked ${ago(checkedAt)}` : "Not checked yet"}`}</span>
              {waiting > 0 && checkedAt && <><br /><span className="muted small">{plural(waiting, "brand")} still to look up</span></>}
              {due > 0 && <><br /><span className="small gone">{due} to check again</span></>}
            </span>
            <span className="end muted small">{!s ? "Set up" : s.defaultBps ? `${percent(s.defaultBps)} off` : "Discount not known"}</span>
          </Link></li>
        ))}
      </ul>
      <section className="block"><h2>Send an exact price from your phone</h2>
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
