import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["sharp"],
  images: { formats: ["image/avif", "image/webp"], qualities: [70, 80] },
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  // Where the old shop's addresses lead now.
  redirects: async () => [
    ...["/shop", "/p/:path*", "/collections/:path*", "/brands", "/cart", "/checkout"].map((source) => ({ source, destination: "/", permanent: false })),
    { source: "/saved", destination: "/?saved=1", permanent: false },
    { source: "/orders", destination: "/requests", permanent: false },
    { source: "/orders/:path*", destination: "/requests", permanent: false },
    ...["orders", "requests", "products", "add", "more", "import", "collections", "categories", "sources", "connections"].map((s) => ({ source: `/admin/${s}`, destination: "/admin", permanent: false })),
  ],
  headers: async () => [
    {
      source: "/(.*)",
      headers: [
        { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive, nosnippet, noimageindex" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      ],
    },
    { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    { source: "/(photos|icons)/(.*)", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
  ],
};

export default config;
