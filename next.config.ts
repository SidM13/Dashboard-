import type { NextConfig } from "next";

/** Builds plain files for GitHub Pages. The folder name of the site, such as /Dashboard-, comes from NEXT_PUBLIC_BASE_PATH. */
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
if (basePath && !/^\/[\w.-]+$/.test(basePath)) throw new Error("NEXT_PUBLIC_BASE_PATH must look like /Dashboard- with no slash at the end");
// The sample sign-in only ever works on this computer.
if (process.env.NEXT_PUBLIC_GOOGLE_STAND_IN && !/^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.NEXT_PUBLIC_GOOGLE_STAND_IN)) throw new Error("NEXT_PUBLIC_GOOGLE_STAND_IN must be an address on this computer");

const nextConfig: NextConfig = {
  output: "export",
  // Each page becomes a folder with an index.html, so opening or refreshing any address works on GitHub Pages.
  trailingSlash: true,
  basePath,
  // Always defined, so the sample sign-in and sample people are left out of a normal build altogether.
  env: { NEXT_PUBLIC_GOOGLE_STAND_IN: process.env.NEXT_PUBLIC_GOOGLE_STAND_IN ?? "", NEXT_PUBLIC_DEMO: process.env.NEXT_PUBLIC_DEMO === "yes" ? "yes" : "" },
  images: { unoptimized: true },
  devIndicators: false,
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
