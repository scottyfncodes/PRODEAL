import { useLayoutEffect } from "react";

const OPENED = "opened";

/**
 * Call when something in a long list is opened. The scroll position is kept in the
 * list's own history entry, so it's there however someone comes back: the back link,
 * a swipe, after a reload, or after a change that made the list load again.
 */
export function leave(href: string): void {
  window.history.replaceState({ ...window.history.state, y: window.scrollY }, "");
  sessionStorage.setItem(OPENED, href);
}

/** Puts the list back where it was left. A list opened afresh starts at the top. */
export function useReturn(): void {
  useLayoutEffect(() => {
    const { y, ...state } = window.history.state ?? {};
    if (typeof y !== "number") return;
    window.scrollTo(0, y);
    window.history.replaceState(state, "");
  }, []);
}

/** Whether this page was opened from its list, so going back leads there. */
export const cameFromList = (path: string): boolean => window.history.length > 1 && sessionStorage.getItem(OPENED) === path;
