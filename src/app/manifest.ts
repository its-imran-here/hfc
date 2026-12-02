import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Home Flavour Catering",
    short_name: "Home Flavour",
    description: "Office lunch catering — one-click daily meals",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#070b0a",
    theme_color: "#070b0a",
    categories: ["food", "business", "productivity"],
    icons: [{ src: "/logo.png", sizes: "500x500", type: "image/png", purpose: "any" }],
  };
}
