"use client";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="wrap page"><div className="empty">
      <h1>That didn&rsquo;t load</h1>
      <p>Your requests are safe. Try once more, and if it keeps happening, mention code {error.digest ?? "unknown"}.</p>
      <button className="btn" onClick={reset}>Try again</button>
    </div></div>
  );
}
