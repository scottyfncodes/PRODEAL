"use client";

import { useOptimistic, useTransition } from "react";
import { setSaved } from "@/app/actions/shop";
import { Icon } from "./icons";

export function SaveButton({ productId, name, saved }: { productId: string; name: string; saved: boolean }) {
  const [on, setOn] = useOptimistic(saved);
  const [, start] = useTransition();
  return (
    <button
      type="button"
      className="save"
      aria-pressed={on}
      aria-label={`Save ${name}`}
      onClick={() => start(async () => { setOn(!on); await setSaved(productId, !on); })}
    >
      <span><Icon name="heart" /></span>
    </button>
  );
}
