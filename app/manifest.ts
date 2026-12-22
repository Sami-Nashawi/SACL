import type { MetadataRoute } from "next";

// Lets you "Add to Home Screen" so the app opens full screen, without Safari's address bar.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SACL — Cable Locator",
    short_name: "SACL",
    start_url: "/",
    display: "standalone",
    background_color: "#0d1512",
    theme_color: "#0d1512",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
