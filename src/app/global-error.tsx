"use client";

export default function GlobalError() {
  return (
    <html lang="en"><body style={{ margin: 0, minHeight: "100vh", display: "grid", placeContent: "center", justifyItems: "center", gap: 16, background: "#1d3a2f", color: "#f5f1e8", fontFamily: "Georgia, serif", textAlign: "center", padding: 24 }}>
      <title>PRODEAL</title>
      <p style={{ fontSize: 28, margin: 0 }}>PRODEAL didn&rsquo;t load.</p>
      <a href="/" style={{ color: "inherit" }}>Try again</a>
    </body></html>
  );
}
