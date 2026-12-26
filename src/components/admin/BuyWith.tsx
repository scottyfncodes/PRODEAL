import { moneyExact } from "@/lib/money";

export interface Program { id: string; name: string }
/** What an item would cost through a program, the best one first. */
export interface Compared { sourceId: string; cents: number; state: "CONFIRMED" | "ESTIMATED" }

/** How one item will be bought. It's the owner's choice, and it says which account to use when the day comes. */
export function BuyWith({ id, value, programs, prices = [], disabled }: { id: string; value: string | null; programs: Program[]; prices?: Compared[]; disabled?: boolean }) {
  const at = new Map(prices.map((p) => [p.sourceId, p])), rank = (p: Program) => prices.findIndex((c) => c.sourceId === p.id) + 1 || prices.length + 1;
  const label = (p: Program) => { const c = at.get(p.id); return c ? `${p.name}, ${c.state === "CONFIRMED" ? "" : "about "}${moneyExact(c.cents)}${prices.length > 1 && c.cents === prices[0].cents && c.state === prices[0].state ? ", best" : ""}` : p.name; };
  return (
    <label className="field"><span>Buying with</span>
      <select name={`buy:${id}`} defaultValue={value && (value === "retail" || programs.some((p) => p.id === value)) ? value : ""} disabled={disabled}>
        <option value="">Choose</option>
        {[...programs].sort((a, b) => rank(a) - rank(b)).map((p) => <option key={p.id} value={p.id}>{label(p)}</option>)}
        <option value="retail">No program, an ordinary purchase</option>
      </select>
    </label>
  );
}
