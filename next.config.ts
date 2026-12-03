import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  images: {
    localPatterns: [
      { pathname: "/uploads/*.{jpg,jpeg,png,webp}", search: "" },
      { pathname: "/demo/*.{jpg,jpeg,png,webp}", search: "" },
    ],
    maximumDiskCacheSize: 100 * 1024 * 1024,
  },
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "www\\.pineappleshop\\.ir" }],
        destination: "https://pineappleshop.ir/:path*",
        permanent: true,
      },
    ];
  },
  async headers() {
    const paths = ["/cart", "/checkout", "/login", "/account", "/orders/:path*", "/admin/:path*", "/payment/:path*"];
    return paths.map(source => ({ source, headers: [{ key: "X-Robots-Tag", value: "noindex" }] }));
  },
  devIndicators: false,
  agentRules: false,
  turbopack: { root: process.cwd() },
  outputFileTracingExcludes: { "/*": ["./data/**"] },
};
export default config;
