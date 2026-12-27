import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Only this same-origin browser endpoint receives the persistent cookie.
// Commerce, chat and MCP still require explicit bearer credentials.
const secure = process.env.NODE_ENV === "production";
const cookie = secure ? "__Secure-twiggy-account" : "twiggy-account";
const backend = process.env.TWIGGY_FRONTEND === "true"
  ? "https://twiggy-genie-ofxv.onrender.com"
  : process.env.MCP_SERVER_URL || "http://127.0.0.1:4000";
const headers = { "Cache-Control": "private, no-store", "Vary": "Cookie" };

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers });
}

function allowed(req: NextRequest) {
  const site = req.headers.get("sec-fetch-site");
  const origin = req.headers.get("origin");
  const host = req.headers.get("host") || req.nextUrl.host;
  const scheme = secure && !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? "https:" : req.nextUrl.protocol;
  return req.headers.get("x-twiggy-session") === "1" &&
    (!site || site === "same-origin") &&
    (!origin || origin === scheme + "//" + host);
}

function session(body: object, token: string, status = 200) {
  const res = reply(body, status);
  res.cookies.set(cookie, token, {
    httpOnly: true, secure, sameSite: "lax", path: "/account/session",
    maxAge: token ? 14 * 86400 : 0,
  });
  return res;
}

export async function DELETE(req: NextRequest) {
  if (!allowed(req)) return reply({}, 403);
  return session({}, "");
}

export async function GET(req: NextRequest) {
  if (!allowed(req)) return reply({}, 403);
  const token = req.cookies.get(cookie)?.value;
  if (!token) return reply({});
  // Validation (including expiration, account type and revocation) must succeed
  // before restoring the bearer in memory. A temporary outage never signs out.
  try {
    const check = await fetch(backend + "/api/profile", {
      headers: { Authorization: "Bearer " + token }, cache: "no-store",
      redirect: "error", signal: AbortSignal.timeout(16000),
    });
    if (check.status === 401) return session({}, "");
    if (check.ok) {
      const { user } = await check.json();
      if (user?.isEvalUser) return session({}, "");
      if (user?.id) return reply({ token });
    }
  } catch { /* retry from the browser */ }
  return reply({}, 503);
}

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({}, 403);
  const input = await req.json().catch(() => null);
  if (!input || !["login", "register"].includes(input.mode)) return reply({}, 400);
  try {
    const res = await fetch(backend + "/api/auth/" + input.mode, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input.credentials), cache: "no-store",
      redirect: "error", signal: AbortSignal.timeout(20000),
    });
    if (!res.headers.get("content-type")?.includes("application/json")) return reply({}, 503);
    const data = await res.json();
    if (!res.ok) return reply({ message: data.message }, res.status);
    if (typeof data.token !== "string" || !data.user?.id || data.user.isEvalUser) return reply({}, 403);
    return session({ token: data.token }, data.token);
  } catch {
    return reply({}, 503);
  }
}
