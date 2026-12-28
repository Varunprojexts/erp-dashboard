// Cloudflare Workers deployment config for @opennextjs/cloudflare.
// Run via `npm run cf:build` / `npm run cf:deploy` (see package.json and
// README.md's Deployment section).
//
// Every signed-in page is rendered per request, so no incremental cache
// (R2/KV) is configured here.
import { defineCloudflareConfig } from '@opennextjs/cloudflare';

export default defineCloudflareConfig();
