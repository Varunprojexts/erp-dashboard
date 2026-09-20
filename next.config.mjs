/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    serverActions: {
      bodySizeLimit: '10mb', // document uploads go straight to Supabase Storage from the browser; this only covers form payloads
    },
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.supabase.co',
      },
    ],
  },
};

export default nextConfig;

// Cloudflare (OpenNext) note: in local dev and on Vercel-style Node hosts,
// this file is all you need. Deploying to Cloudflare Workers via
// `@opennextjs/cloudflare` additionally reads open-next.config.ts at the
// project root (see that file) — it does not change anything here.
