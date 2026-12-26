"use client";

import { useId, useState } from "react";
import { offText, type Deal } from "@/lib/pricing";
import { plain } from "@/lib/text";

const AT_MOST = 6;

/** The brand, typed. A few letters bring up the ones in the directory, and any other name is just as welcome. */
export function BrandField<B extends Deal & { id: string; name: string }>({ brands, value, picked, onChange }: { brands: B[]; value: string; picked?: B; onChange: (name: string) => void }) {
  const id = useId(), list = `${id}list`;
  const [open, setOpen] = useState(false), [at, setAt] = useState(-1);
  const word = plain(value);
  const hits = word && !(picked && picked.name === value) ? brands.filter((b) => plain(b.name).includes(word)).sort((a, b) => Number(plain(b.name).startsWith(word)) - Number(plain(a.name).startsWith(word))).slice(0, AT_MOST) : [];
  const shown = open && hits.length > 0;
  const choose = (b: B) => { onChange(b.name); setOpen(false); setAt(-1); };
  return (
    <div className="field">
      <label htmlFor={id}>Brand</label>
      <div className="suggest">
        <input
          id={id} name="brandName" type="text" maxLength={80} required autoComplete="off" autoCorrect="off" spellCheck={false} placeholder="Start typing its name"
          role="combobox" aria-autocomplete="list" aria-expanded={shown} aria-controls={list} aria-activedescendant={shown && at >= 0 ? `${list}${at}` : undefined}
          value={value}
          onChange={(e) => { onChange(e.target.value); setOpen(true); setAt(-1); }}
          onFocus={() => setOpen(true)} onBlur={() => { setOpen(false); setAt(-1); }}
          onKeyDown={(e) => {
            if (!shown) return;
            if (e.key === "ArrowDown") { e.preventDefault(); setAt((at + 1) % hits.length); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setAt(at <= 0 ? hits.length - 1 : at - 1); }
            else if (e.key === "Escape") { e.preventDefault(); setOpen(false); }
            else if (e.key === "Enter") { e.preventDefault(); choose(hits[Math.max(at, 0)]); }
          }}
        />
        <ul id={list} role="listbox" aria-label="Brands" hidden={!shown}>
          {/* Pressing one mustn't take the focus from the field first, or the list closes under the finger. */}
          {hits.map((b, i) => <li key={b.id} id={`${list}${i}`} role="option" aria-selected={i === at} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(b)}><span>{b.name}</span><span className="small">{offText(b)}</span></li>)}
        </ul>
      </div>
      {word && !picked && !shown && <small className="hint">Not in the directory, and that&rsquo;s fine. You can still ask.</small>}
    </div>
  );
}
