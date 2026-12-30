import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Parchi: OPD scribe", short_name: "Parchi", description: "Record the visit. Check the slip. Print it.",
    start_url: "/", scope: "/", display: "standalone", background_color: "#F2F5F6", theme_color: "#ffffff",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
