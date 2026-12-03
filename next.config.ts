import type { NextConfig } from "next";

const supabaseOrigin = (() => {
  try {
    return process.env.NEXT_PUBLIC_SUPABASE_URL
      ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin
      : null;
  } catch {
    return null;
  }
})();
const isProduction = process.env.NODE_ENV === "production";

const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "object-src 'none'",
  "img-src 'self' blob: data:",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  `connect-src 'self'${supabaseOrigin ? ` ${supabaseOrigin}` : ""}`,
  `script-src 'self' 'unsafe-inline'${isProduction ? "" : " 'unsafe-eval'"}`,
  ...(isProduction ? ["upgrade-insecure-requests"] : []),
].join("; ");
const embeddedPdfContentSecurityPolicy = contentSecurityPolicy.replace(
  "frame-ancestors 'none'",
  "frame-ancestors 'self'",
);

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
  ...(isProduction
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]
    : []),
];

const nextConfig: NextConfig = {
  experimental: {
    agentUpgrade: "security",
  },
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        // The authenticated PDF preview is the sole route allowed to render inside an
        // EasySolar frame. Keeping this override exact preserves DENY for every other page.
        source: "/api/v1/admin/datasheets/revisions/:revisionId/preview",
        headers: [
          { key: "Content-Security-Policy", value: embeddedPdfContentSecurityPolicy },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
    ];
  },
  // EasySolar is a single landing page; legacy routes land there. Temporary
  // redirects keep the old pages restorable.
  async redirects() {
    return [
      { source: "/checker", destination: "/#calculator", permanent: false },
      { source: "/equipment", destination: "/", permanent: false },
      { source: "/community-buy/:path*", destination: "/", permanent: false },
      { source: "/solar-value/:path*", destination: "/", permanent: false },
      { source: "/community-buy", destination: "/", permanent: false },
      { source: "/solar-value", destination: "/", permanent: false },
    ];
  },
};

export default nextConfig;
