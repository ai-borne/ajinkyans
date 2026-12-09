import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/onboarding",
        "/waiting",
        "/archive",
        "/batch",
        "/photo",
        "/upload",
        "/directory",
        "/me",
        "/admin",
        "/review",
        "/notifications",
        "/enter",
        "/api/",
        "/g",
        "/glance",
      ],
    },
  };
}
