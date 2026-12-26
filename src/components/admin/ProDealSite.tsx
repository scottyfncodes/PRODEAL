import type { Program } from "@prisma/client";
import { Icon } from "../icons";

/** Where the owner buys a brand. Only ever on what the owner sees. */
export const ProDealSite = ({ program: p }: { program: Pick<Program, "name" | "websiteUrl"> }) =>
  p.websiteUrl ? <a className="link out" href={p.websiteUrl} target="_blank" rel="noopener noreferrer">{p.name}<Icon name="out" size={14} /></a> : p.name;
