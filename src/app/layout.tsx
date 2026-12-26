import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Twiggy Genie — Zero-Trust MCP Food Ordering & Live Rider Tracking",
  description:
    "Order food from any AI assistant over Streamable HTTP MCP with deterministic safety guardrails, live delivery partner route tracking, GST billing, support desk, and safe group ordering.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F5F7FF] text-[#0F172A] antialiased">
        {children}
      </body>
    </html>
  );
}
