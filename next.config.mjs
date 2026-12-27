const backendUrl =
  process.env.MCP_SERVER_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://127.0.0.1:4000";

const frontend = process.env.VERCEL === "1" || process.env.TWIGGY_FRONTEND === "true";

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    TWIGGY_FRONTEND: String(frontend),
    ...(frontend ? { NEXT_PUBLIC_HOSTED: "true", NEXT_PUBLIC_API_URL: "" } : {}),
  },
  reactStrictMode: true,
  // The team alias requires a Vercel session. Keep customer sign-ins on
  // the public origin, where the account cookie can be restored next time.
  async redirects() {
    return ["/", "/group/:code"].map(source => ({
      source,
      has: [{ type: "host", value: "twiggy-genie-hack-0f8a\\.vercel\\.app" }],
      destination: "https://twiggy-genie-nine-peach.vercel.app" + source,
      permanent: false,
    }));
  },
  async rewrites() {
    if (frontend) return {
      beforeFiles: [
        {source: "/api/:path*", destination: "/bridge/api/:path*"},
        {source: "/mcp", destination: "/bridge/mcp"},
      ],
      afterFiles: [],
      fallback: [],
    };
    return [
      {
        source: "/mcp",
        destination: `${backendUrl}/mcp`,
      },
      {
        source: "/api/eval/:path*",
        destination: `${backendUrl}/api/eval/:path*`,
      },
    ];
  },
};

export default nextConfig;
