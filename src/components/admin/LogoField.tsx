"use client";

import { useRef, useState } from "react";
import { logoFromSite, uploadLogo } from "@/app/actions/admin";
import { Logo } from "../Logo";

export function LogoField({ initial, name }: { initial: string | null; name: string }) {
  const [url, setUrl] = useState(initial), [busy, setBusy] = useState(""), [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const get = async (what: string, work: () => Promise<{ url?: string; error?: string }>) => {
    setBusy(what); setError("");
    try {
      const got = await work();
      if (got.url) setUrl(got.url); else setError(got.error ?? "");
    } catch { setError("That didn’t go through. Try again."); }
    setBusy("");
  };
  const typed = (field: string) => box.current?.closest("form")?.querySelector<HTMLInputElement>(`[name=${field}]`)?.value ?? "";
  return (
    <div className="field" ref={box}>
      <span>Logo</span>
      <input type="hidden" name="logoUrl" value={url ?? ""} />
      <div className="logo-field">
        <Logo name={name || "Name"} url={url} eager />
        <div>
          <button type="button" className="btn quiet small" disabled={Boolean(busy)} onClick={() => get("site", () => logoFromSite(typed("websiteUrl"), typed("name")))}>{busy === "site" ? "Looking" : "Get it from their site"}</button>
          <label className="btn quiet small file">{busy === "file" ? "Adding" : "Add a picture"}<input type="file" accept="image/*,.svg" disabled={Boolean(busy)} onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            if (file.size > 3_800_000) { setError("That picture is too large. Try one under 3 MB."); return; }
            const form = new FormData();
            form.set("logo", file);
            get("file", () => uploadLogo(form));
          }} /></label>
          {url && <button type="button" className="text-btn" onClick={() => setUrl(null)}>Use the name instead</button>}
        </div>
      </div>
      {error && <p className="notice bad" role="alert">{error}</p>}
    </div>
  );
}
