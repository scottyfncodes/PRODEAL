"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import { importCatalog, type ImportState } from "@/app/actions/admin";
import { Result } from "../forms";

export function ImportForm({ sources, from = "", start = "brands" }: { sources: { id: string; name: string }[]; from?: string; start?: "brands" | "products" }) {
  const [state, run, pending] = useActionState(importCatalog, {} as ImportState);
  const [kind, setKind] = useState<string>(start);
  const form = useRef<HTMLFormElement>(null);
  const go = (step: string) => {
    if (!form.current?.reportValidity()) return;
    const data = new FormData(form.current);
    data.set("step", step);
    startTransition(() => run(data));
  };
  return (
    <form ref={form} className="form" onSubmit={(e) => { e.preventDefault(); go("preview"); }}>
      <fieldset><legend className="legend offer-legend">What&rsquo;s in the list?</legend><div className="swatches">{[["brands", "Brands"], ["products", "Products"]].map(([v, l]) => <label className="pill" key={v}><input type="radio" name="kind" value={v} checked={kind === v} onChange={() => setKind(v)} /><span>{l}</span></label>)}</div></fieldset>
      <label className="field"><span>Which program is it from?</span>
        <select name="source" required={kind === "brands"} defaultValue={from}><option value="">{kind === "brands" ? "Choose one" : "None, just retail prices"}</option>{sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label className="field"><span>File</span><input name="file" type="file" accept=".csv,.json,.txt,.tsv,text/csv,application/json,text/plain" /><small className="hint">CSV or JSON</small></label>
      <label className="field"><span>Or paste it here</span><textarea name="text" rows={7} spellCheck={false} placeholder={kind === "brands" ? "One brand name per line is enough" : "brand,name,msrp,price"} /></label>
      {kind === "products" && <label className="check"><input type="checkbox" name="publish" />Put new products straight in the shop</label>}
      {state.preview ? (
        <div className="notice preview" role="status">
          <p><strong>{state.preview.rows.toLocaleString("en-US")} {kind} ready.</strong> Nothing is saved yet.</p>
          <p className="small">{state.preview.sample.join("; ")}{state.preview.rows > state.preview.sample.length && "; and more"}</p>
          {state.preview.issues.length > 0 && <ul className="small">{state.preview.issues.map((i, n) => <li key={n}>Row {i.row}: {i.message}</li>)}{state.preview.more > 0 && <li>And {state.preview.more} more like these.</li>}</ul>}
        </div>
      ) : <Result state={state} />}
      <div className="form-foot">
        <button className={state.preview ? "btn quiet" : "btn"} disabled={pending}>{pending ? "Reading" : state.preview ? "Check again" : "Check the list"}</button>
        {state.preview && <button type="button" className="btn" disabled={pending} onClick={() => go("import")}>Import {state.preview.rows.toLocaleString("en-US")}</button>}
      </div>
    </form>
  );
}
