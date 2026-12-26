"use client";

import { useState } from "react";

export function CopyButton({ text, label, children = "Copy" }: { text: string; label: string; children?: string }) {
  const [said, say] = useState("");
  return (
    <button type="button" className="btn quiet small" aria-label={said ? undefined : label} onClick={async () => {
      try { await navigator.clipboard.writeText(text); say("Copied"); } catch { say("Press and hold to copy"); }
      setTimeout(() => say(""), 2500);
    }}><span role="status">{said || children}</span></button>
  );
}
