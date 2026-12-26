"use client";

import { useState, type ClipboardEvent } from "react";
import { ActionForm } from "@/components/forms";
import type { FormState } from "@/lib/forms";
import { readPage, type PageItem } from "@/lib/listing";
import { moneyInput } from "@/lib/money";
import { plural } from "@/lib/text";

type Row = PageItem & { url: string };

/** What the page linked each item to, by the words of the link. Read here in the browser, like the text. */
function linksIn(html: string): [string, string][] {
  if (!html) return [];
  return [...new DOMParser().parseFromString(html, "text/html").querySelectorAll("a[href]")].flatMap((a) => {
    const words = (a.textContent ?? "").replace(/\s+/g, " ").trim().toLowerCase(), url = a.getAttribute("href") ?? "";
    return words && /^https?:\/\//i.test(url) ? [[words, url] as [string, string]] : [];
  });
}

/** Many items at once, from a page the owner copied in their own account. The copied page stays in the browser: only the rows they keep are sent. */
export function PastePage({ action, brands, program }: { action: (state: FormState, form: FormData) => Promise<FormState>; brands: string[]; program: string }) {
  const [rows, setRows] = useState<Row[] | null>(null), [round, setRound] = useState(0);
  const [brand, setBrand] = useState("");

  function read(text: string, html: string) {
    const links = linksIn(html);
    setRows(readPage(text, brands).map((i) => ({ ...i, url: links.find(([words]) => words.includes(i.name.toLowerCase()))?.[1] ?? "" })));
    setRound((n) => n + 1);
  }
  function paste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const text = e.clipboardData.getData("text/plain");
    if (!text.trim()) return;
    e.preventDefault();
    e.currentTarget.value = "";
    read(text, e.clipboardData.getData("text/html"));
  }

  if (!rows?.length) {
    return (
      <div className="form">
        <label className="field"><span>Paste the page here</span>
          <textarea rows={4} onPaste={paste} onChange={(e) => { if (e.target.value.length > 40) read(e.target.value, ""); }} placeholder="On the page, Select All and Copy" />
          <small className="hint" role="status">{rows ? "No items with prices in that. Copy a page that lists items, or add this one below." : "The page itself isn’t saved. You choose what is."}</small>
        </label>
      </div>
    );
  }
  const bare = rows.filter((r) => !r.brand).length;
  return (
    <div>
      <p className="small list-note">{plural(rows.length, "item")} found. Look them over, then add the ones you want. <button type="button" className="link" onClick={() => setRows(null)}>Paste another page</button></p>
      <ActionForm key={round} action={action} submit="Add what’s checked" busy="Adding">
        {bare > 0 && <label className="field"><span>Brand for the {bare === 1 ? "one" : bare} without</span><input type="text" list="brands" maxLength={80} autoComplete="off" value={brand} onChange={(e) => setBrand(e.target.value)} /></label>}
        <ul className="paste-rows" role="list">
          {rows.map((r, n) => {
            const whole = r.msrpCents !== null && r.priceCents !== null;
            return (
              <li key={n}>
                <label className="check"><input type="checkbox" name="item" value={n} defaultChecked={whole} /><span className="sr">Add {r.name}</span></label>
                <div>
                  <input type="hidden" name={`url:${n}`} value={r.url} />
                  <input className="paste-name" name={`name:${n}`} type="text" maxLength={160} aria-label="Name" defaultValue={r.name} />
                  <div className="paste-line">
                    <label className="field"><span>Brand</span><input key={r.brand || brand} name={`brand:${n}`} type="text" list="brands" maxLength={80} autoComplete="off" defaultValue={r.brand || brand} /></label>
                    <label className="field"><span>Retail</span><input name={`msrp:${n}`} type="text" inputMode="decimal" defaultValue={moneyInput(r.msrpCents)} placeholder="Needed" /></label>
                    <label className="field"><span>Yours</span><input name={`price:${n}`} type="text" inputMode="decimal" defaultValue={moneyInput(r.priceCents)} placeholder="Needed" /></label>
                  </div>
                  <label className="check small"><input type="checkbox" name={`soldOut:${n}`} defaultChecked={r.soldOut === true} />Sold out{r.soldOut === "maybe" && <span className="gone">Check this one</span>}</label>
                </div>
              </li>
            );
          })}
        </ul>
        <label className="check"><input type="checkbox" name="publish" defaultChecked />Put them in the shop</label>
        <p className="muted small">They&rsquo;re saved as {program}&rsquo;s prices, checked by you today.</p>
      </ActionForm>
    </div>
  );
}
