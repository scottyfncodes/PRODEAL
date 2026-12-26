"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useRef, useTransition } from "react";
import type { Facet, ShopQuery, ShopResult } from "@/lib/catalog";
import { Icon } from "./icons";

type Props = { facets: ShopResult["facets"]; query: ShopQuery };

const SORTS = { top: "Featured", new: "Newest", savings: "Biggest savings", low: "Price, low to high", high: "Price, high to low", name: "Name" };
const BANDS = [["u50", "Under $50"], ["50-150", "$50 to $150"], ["150-300", "$150 to $300"], ["300", "$300 and up"]];

/** The form's answers as an address. Search and sort are kept; the page starts over. */
function useApply() {
  const router = useRouter(), path = usePathname(), now = useSearchParams();
  const [pending, start] = useTransition();
  const go = (p: URLSearchParams) => start(() => router.push(p.size ? `${path}?${p}` : path, { scroll: false }));
  return {
    pending,
    form(form: HTMLFormElement) {
      const p = new URLSearchParams();
      for (const k of ["q", "sort"]) { const v = now.get(k); if (v) p.set(k, v); }
      for (const [k, v] of new FormData(form)) if (v) p.append(k, String(v));
      go(p);
    },
    set(key: string, value: string) {
      const p = new URLSearchParams(now);
      p.delete("page"); p.delete("focus");
      if (value) p.set(key, value); else p.delete(key);
      go(p);
    },
  };
}

function Checks({ name, items, chosen }: { name: string; items: Facet[]; chosen: string[] }) {
  return items.map((f) => (
    <label className="check" key={f.value}>
      <input type="checkbox" name={name} value={f.value} defaultChecked={chosen.includes(f.value)} />
      {f.label}<span className="muted num">{f.count}</span>
    </label>
  ));
}

function Fields({ facets, query }: Props) {
  const group = (title: string, body: React.ReactNode, open: boolean) => (
    <details className="facet" open={open}><summary>{title}<Icon name="down" size={18} /></summary><div>{body}</div></details>
  );
  const has = (list: Facet[], chosen: string[]) => list.some((f) => chosen.includes(f.value));
  return (
    <>
      {facets.fits && group("Made for", <>{[["", "Everyone"], ["men", "Men"], ["women", "Women"]].map(([v, l]) => <label className="check" key={v}><input type="radio" name="fit" value={v} defaultChecked={query.fit === v} />{l}</label>)}</>, true)}
      {facets.activity.length > 0 && group("Activity", <Checks name="category" items={facets.activity} chosen={query.category} />, true)}
      {facets.type.length > 0 && group("Type", <Checks name="category" items={facets.type} chosen={query.category} />, has(facets.type, query.category))}
      {facets.brand.length > 0 && group("Brand", <div className="long"><Checks name="brand" items={facets.brand} chosen={query.brand} /></div>, query.brand.length > 0)}
      {facets.size.length > 0 && group("Size", <div className="swatches long">{facets.size.map((f) => <label className="pill" key={f.value}><input type="checkbox" name="size" value={f.value} defaultChecked={query.size.includes(f.value)} /><span>{f.label}</span></label>)}</div>, query.size.length > 0)}
      {facets.color.length > 0 && group("Color", <Checks name="color" items={facets.color} chosen={query.color} />, query.color.length > 0)}
      {group("Price", <>{[["", "Any price"], ...BANDS].map(([v, l]) => <label className="check" key={v}><input type="radio" name="price" value={v} defaultChecked={query.price === v} />{l}</label>)}</>, query.price !== "")}
      {group("Savings", <>
        {[0, 30, 40, 50].map((v) => <label className="check" key={v}><input type="radio" name="savings" value={v || ""} defaultChecked={query.savings === v} />{v ? `${v}% off or more` : "Any"}</label>)}
        <label className="check"><input type="checkbox" name="confirmed" value="1" defaultChecked={query.confirmed} />Verified prices only</label>
      </>, query.savings > 0 || query.confirmed)}
    </>
  );
}

const keyOf = (q: ShopQuery) => JSON.stringify([q.category, q.brand, q.size, q.color, q.fit, q.price, q.savings, q.confirmed]);

export function FilterPanel(props: Props) {
  const apply = useApply();
  return <form aria-busy={apply.pending} onChange={(e) => apply.form(e.currentTarget)} onSubmit={(e) => { e.preventDefault(); apply.form(e.currentTarget); }}><div key={keyOf(props.query)}><Fields {...props} /></div></form>;
}

export function FilterDialog({ active, ...props }: Props & { active: number }) {
  const dialog = useRef<HTMLDialogElement>(null), form = useRef<HTMLFormElement>(null);
  const apply = useApply();
  const close = () => dialog.current?.close();
  return (
    <>
      <button type="button" className="btn quiet small filter" onClick={() => dialog.current?.showModal()}><Icon name="filter" size={18} />Filter{active > 0 && ` (${active})`}</button>
      <dialog ref={dialog} className="filter-dialog" aria-labelledby="filter-title">
        <div className="dialog-head"><h2 className="h3" id="filter-title">Filter</h2><button type="button" className="icon-btn" aria-label="Close" onClick={close}><Icon name="close" /></button></div>
        <form ref={form} className="dialog-body" id="filters" onSubmit={(e) => { e.preventDefault(); apply.form(e.currentTarget); close(); }}>
          <div key={keyOf(props.query)}><Fields {...props} /></div>
        </form>
        <div className="dialog-foot">
          <button type="button" className="btn quiet" onClick={() => { form.current?.querySelectorAll("input").forEach((i) => { i.checked = i.type === "radio" && i.value === ""; }); }}>Clear</button>
          <button type="submit" form="filters" className="btn">Show results</button>
        </div>
      </dialog>
    </>
  );
}

export function SortSelect({ value }: { value: string }) {
  const apply = useApply();
  return (
    <label><span className="sr">Sort by</span>
      <select key={value} defaultValue={value} onChange={(e) => apply.set("sort", e.target.value === "top" ? "" : e.target.value)}>
        {Object.entries(SORTS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}
