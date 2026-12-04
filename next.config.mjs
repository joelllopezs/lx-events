/** @type {import('next').NextConfig} */
const securityHeaders = [
  // SAMEORIGIN (e não DENY): o recibo é impresso num quadro invisível DO PRÓPRIO sistema.
  // Outros sites continuam proibidos de embutir o PDV (clickjacking).
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  // Sem script-src estrito de propósito (o Next injeta scripts inline); bloqueia o resto dos vetores comuns
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'" },
];

const nextConfig = {
  serverExternalPackages: ["ws"],
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};
export default nextConfig;
