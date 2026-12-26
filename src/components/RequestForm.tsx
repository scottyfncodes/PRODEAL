"use client";

import { useRef, useState } from "react";
import { sendRequest } from "@/app/actions/gear";
import { parseMoney } from "@/lib/money";
import { dealText, estimate, rangeText } from "@/lib/pricing";
import { safeUrl, sameSite, titleFromUrl } from "@/lib/text";
import { ActionForm } from "./forms";

export interface RequestBrand { id: string; name: string; websiteUrl: string | null; minBps: number | null; maxBps: number | null }

export function RequestForm({ clientKey, brands, brandId, url: shared, product: named }: { clientKey: string; brands: RequestBrand[]; brandId: string; url: string; product: string }) {
  const bySite = (link: string) => { const url = safeUrl(link); return url ? brands.find((b) => b.websiteUrl && sameSite(url, b.websiteUrl))?.id : undefined; };
  const nameIn = (link: string) => { const url = safeUrl(link); return url ? titleFromUrl(url) : ""; };
  // One key for the life of this form: however often it's sent, it makes one request.
  const [key] = useState(clientKey);
  const [brand, setBrand] = useState(brandId || bySite(shared) || (brands.length ? "" : "other"));
  const [product, setProduct] = useState(named || nameIn(shared));
  const [quantity, setQuantity] = useState("1"), [retail, setRetail] = useState("");
  const chose = useRef(Boolean(brandId)), typed = useRef(Boolean(named));

  const onLink = (link: string) => {
    if (!chose.current) { const id = bySite(link); if (id) setBrand(id); }
    if (!typed.current) setProduct(nameIn(link));
  };
  const picked = brands.find((b) => b.id === brand);
  const each = estimate(parseMoney(retail), picked ?? null), count = Math.max(1, Math.min(20, Number(quantity) || 1));

  return (
    <ActionForm action={sendRequest} submit="Send request" busy="Sending">
      <input type="hidden" name="key" value={key} />
      <label className="field"><span>Link to the product</span><input name="url" type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" placeholder="Paste it from the brand’s site" required defaultValue={shared} onChange={(e) => onLink(e.target.value)} /></label>
      <label className="field"><span>Brand</span>
        <select name="brand" required value={brand} onChange={(e) => { chose.current = true; setBrand(e.target.value); }}>
          <option value="" disabled>Choose a brand</option>
          {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          <option value="other">A brand that isn&rsquo;t listed</option>
        </select>
      </label>
      {brand === "other" && <label className="field"><span>Which brand?</span><input name="brandName" type="text" maxLength={80} required autoComplete="off" /></label>}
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
