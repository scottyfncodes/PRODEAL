"use client";

import { useState, type ReactNode } from "react";

/** A swipeable strip with a plain "2 / 4" count. */
export function Gallery({ count, children }: { count: number; children: ReactNode }) {
  const [at, setAt] = useState(1);
  return (
    <div className="gallery">
      <ul
        role="list" aria-label="Photos" tabIndex={count > 1 ? 0 : undefined}
        onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth) + 1)}
      >
        {children}
      </ul>
      {count > 1 && <span className="dots" aria-hidden="true">{at} / {count}</span>}
    </div>
  );
}
