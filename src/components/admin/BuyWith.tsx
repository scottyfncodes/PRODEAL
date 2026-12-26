export interface Program { id: string; name: string }

/** How one item will be bought. It's the owner's choice, and it says which account to use when the day comes. */
export function BuyWith({ id, value, programs, disabled }: { id: string; value: string | null; programs: Program[]; disabled?: boolean }) {
  return (
    <label className="field"><span>Buying with</span>
      <select name={`buy:${id}`} defaultValue={value && (value === "retail" || programs.some((p) => p.id === value)) ? value : ""} disabled={disabled}>
        <option value="">Choose</option>
        {programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        <option value="retail">No program, an ordinary purchase</option>
      </select>
    </label>
  );
}
