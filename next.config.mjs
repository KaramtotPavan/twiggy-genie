/** @type {import('next').NextConfig} */
const backendUrl =
  process.env.MCP_SERVER_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://127.0.0.1:4000";

const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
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
