"use client";

import { useRef, useState } from "react";
import { sendRequest } from "@/app/actions/gear";
import { parseMoney } from "@/lib/money";
import { dealText, estimate, rangeText } from "@/lib/pricing";
import { brandKey, hostOf, safeUrl, sameSite, titleFromUrl } from "@/lib/text";
import { BrandField } from "./BrandField";
import { ActionForm } from "./forms";
import { Icon } from "./icons";

export interface RequestBrand { id: string; name: string; websiteUrl: string | null; minBps: number | null; maxBps: number | null }

export function RequestForm({ clientKey, brands, brand: asked, url: shared, product: named }: { clientKey: string; brands: RequestBrand[]; brand: string; url: string; product: string }) {
  const bySite = (link: string) => { const url = safeUrl(link); return url ? brands.find((b) => b.websiteUrl && sameSite(url, b.websiteUrl))?.name : undefined; };
  const nameIn = (link: string) => { const url = safeUrl(link); return url ? titleFromUrl(url) : ""; };
  // One key for the life of this form: however often it's sent, it makes one request.
  const [key] = useState(clientKey);
  const [brand, setBrand] = useState(asked || bySite(shared) || "");
  const [product, setProduct] = useState(named || nameIn(shared));
  const [link, setLink] = useState(shared), [quantity, setQuantity] = useState("1"), [retail, setRetail] = useState("");
  const chose = useRef(Boolean(asked)), typed = useRef(Boolean(named));

  const onLink = (link: string) => {
    setLink(link);
    if (!chose.current) { const name = bySite(link); if (name) setBrand(name); }
    if (!typed.current) setProduct(nameIn(link));
  };
  const picked = brandKey(brand) ? brands.find((b) => brandKey(b.name) === brandKey(brand)) : undefined;
  // A brand with no site to link to, or one that isn't listed, can be asked for in words.
  const site = picked?.websiteUrl;
  const each = estimate(parseMoney(retail), picked ?? null), count = Math.max(1, Math.min(20, Number(quantity) || 1));

  return (
    <ActionForm action={sendRequest} submit="Send request" busy="Sending">
      <input type="hidden" name="key" value={key} />
      <label className="field"><span>Link to the product</span><input name="url" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" placeholder={picked && !site ? "If you have one" : "Paste it from the brand’s site"} required={Boolean(site)} value={link} onChange={(e) => onLink(e.target.value)} /></label>
      {site && !link && <p className="find-it small">Still looking? <a className="link out" href={site} target="_blank" rel="noopener noreferrer">Browse {hostOf(site)}<Icon name="out" size={14} /></a></p>}
      <BrandField brands={brands} value={brand} picked={picked} onChange={(name) => { chose.current = name !== ""; setBrand(name); }} />
      <label className="field"><span>Product name</span><input name="product" type="text" maxLength={160} required autoComplete="off" value={product} onChange={(e) => { typed.current = e.target.value !== ""; setProduct(e.target.value); }} /></label>
      <div className="row2">
        <label className="field"><span>Size</span><input name="size" type="text" maxLength={60} autoComplete="off" placeholder="If it has one" /></label>
        <label className="field"><span>Color</span><input name="color" type="text" maxLength={60} autoComplete="off" placeholder="If it has one" /></label>
      </div>
      <div className="row2">
        <label className="field"><span>Quantity</span><input name="quantity" type="number" inputMode="numeric" min={1} max={20} step={1} required value={quantity} onChange={(e) => setQuantity(e.target.value)} /></label>
        <label className="field"><span>Listed price, each</span><input name="retail" type="text" inputMode="decimal" placeholder="$" autoComplete="off" value={retail} onChange={(e) => setRetail(e.target.value)} /></label>
      </div>
      <div className="estimate" aria-live="polite">
        {each && picked ? (
          <>
            <p className="now">About {rangeText(each.lowCents * count, each.highCents * count)}</p>
            <p className="muted small">An estimate{count > 1 ? ` for ${count}` : ""}, from {picked.name}&rsquo;s usual {dealText(picked)} off. You&rsquo;ll get the real price before anything is ordered.</p>
          </>
        ) : (
          <p className="muted small">{picked?.minBps ? `${picked.name} is usually ${dealText(picked)} off. Add the listed price to see an estimate.` : "You’ll get the real price before anything is ordered."}</p>
        )}
      </div>
      <label className="field"><span>Notes, if any</span><textarea name="notes" rows={3} maxLength={1000} placeholder="A second choice, or when you need it" /></label>
    </ActionForm>
  );
}
