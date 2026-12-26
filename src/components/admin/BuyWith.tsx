import type { RecipientPolicy } from "@/lib/pricing";

export interface Program { id: string; name: string; recipientPolicy: RecipientPolicy }
const LIMIT = { ALLOWED: "", UNREVIEWED: " (rules not read yet)", MEMBER_ONLY: " (only for you)", GIFTABLE_ONLY: " (giftable items and brand events only)" };

/** How one item will be bought. The server refuses any program that isn't cleared for buying for others. */
export function BuyWith({ id, value, programs, disabled }: { id: string; value: string | null; programs: Program[]; disabled?: boolean }) {
  return (
    <label className="field"><span>Buying with</span>
      <select name={`buy:${id}`} defaultValue={value && (value === "retail" || programs.some((p) => p.id === value)) ? value : ""} disabled={disabled}>
        <option value="">Choose</option>
        {programs.map((p) => <option key={p.id} value={p.id}>{p.name}{LIMIT[p.recipientPolicy]}</option>)}
        <option value="retail">No program, an ordinary purchase</option>
      </select>
    </label>
  );
}
