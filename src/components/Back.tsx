"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { cameFromList } from "@/lib/place";
import { Icon } from "./icons";

/** Back to where you were in the list. Opened from a link instead, it leads to the top of it. */
export function Back({ to, label }: { to: string; label: string }) {
  const router = useRouter(), here = usePathname();
  return (
    <Link className="crumb" href={to} onClick={(e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || !cameFromList(here)) return;
      e.preventDefault();
      router.back();
    }}><Icon name="back" size={18} />{label}</Link>
  );
}
