// Cloudflare Workers deployment config for @opennextjs/cloudflare.
// Run via `npm run cf:build` / `npm run cf:deploy` (see package.json and
// README.md's Deployment section).
//
// This is @opennextjs/cloudflare's own default template for the version
// actually installed here (0.3.9). The `defineCloudflareConfig` helper
// used by newer versions of this package doesn't exist in 0.3.9 — that
// version expects a plain exported config object instead, which is what
// this file now uses. This project doesn't need any customization beyond
// the defaults (no extra incremental static regeneration or image-cache
// behavior), so nothing here has been changed from the package's own
// template other than this comment.
import cache from "@opennextjs/cloudflare/kvCache";

const config = {
  default: {
    override: {
      wrapper: "cloudflare-node",
      converter: "edge",
      incrementalCache: async () => cache,
      tagCache: "dummy",
      queue: "dummy",
    },
  },

  middleware: {
    external: true,
    override: {
      wrapper: "cloudflare-edge",
      converter: "edge",
      proxyExternalRequest: "fetch",
    },
  },

  dangerous: {
    enableCacheInterception: false,
  },
};

export default config;
