"use client";

import { useOptimistic, useTransition } from "react";
import { setFavorite } from "@/app/actions/gear";
import { Icon } from "./icons";

export function FavoriteButton({ id, name, on }: { id: string; name: string; on: boolean }) {
  const [, start] = useTransition();
  const [shown, show] = useOptimistic(on);
  return (
    <button type="button" className="save" aria-pressed={shown} aria-label={`Keep ${name} in favorites`} onClick={() => start(async () => { show(!shown); await setFavorite(id, !shown).catch(() => {}); })}>
      <span><Icon name="heart" /></span>
    </button>
  );
}
