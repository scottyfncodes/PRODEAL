import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "PRODEAL",
    short_name: "PRODEAL",
    description: "Premium gear. Insider prices. By HaveAnApp.",
    start_url: "/",
    scope: "/",
    // Android shows PRODEAL in the share sheet. On iPhone a shortcut opens the same address.
    share_target: { action: "/admin/add", method: "GET", params: { title: "title", text: "text", url: "url" } },
    display: "standalone",
    background_color: "#1d3a2f",
    theme_color: "#f5f1e8",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
