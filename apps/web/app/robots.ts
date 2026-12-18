import type { MetadataRoute } from "next";
import { PRIVATE_PREFIXES } from "@/lib/private-paths";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [...PRIVATE_PREFIXES],
    },
  };
}
