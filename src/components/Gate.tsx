import Image from "next/image";
import type { ReactNode } from "react";
import { Byline } from "./Byline";
import { Wordmark } from "./Wordmark";

/** The front door: signing in and accepting an invitation. */
export function Gate({ children }: { children: ReactNode }) {
  return (
    <main className="gate">
      <div className="gate-photo">
        <Image src="/photos/treeline.webp" alt="" fill sizes="(min-width: 900px) 58vw, 100vw" quality={80} priority />
        <Wordmark className="mark" />
      </div>
      <div className="gate-form">
        {children}
        <Byline />
      </div>
    </main>
  );
}
