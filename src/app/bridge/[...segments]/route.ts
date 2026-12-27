// Vercel serves only the UI. The fixed upstream owns all application data,
// credentials, streaming chat and MCP sessions. Do not forward browser cookies.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function forward(req: Request, context: {params: Promise<{segments: string[]}>}) {
  if (process.env.TWIGGY_FRONTEND !== "true") return new Response(null, {status:404});
  const {segments} = await context.params;
  if (!(segments[0] === "api" || (segments.length === 1 && segments[0] === "mcp")) ||
      segments.some(s => !s || s === "." || s === ".." || /[\\/]/.test(s))) {
    return new Response(null, {status:404});
  }
  const url = new URL("https://twiggy-genie-ofxv.onrender.com");
  url.pathname = "/" + segments.map(encodeURIComponent).join("/");
  url.search = new URL(req.url).search;
  const headers = new Headers();
  for (const key of ["accept", "authorization", "x-conversation-id", "x-chat-lang", "content-type", "mcp-session-id", "mcp-protocol-version", "last-event-id"]) {
    const value = req.headers.get(key);
    if (value) headers.set(key,value);
  }
  const init: RequestInit & {duplex?: "half"} = {
    method: req.method, headers, cache:"no-store", redirect:"manual", signal:req.signal
  };
  if (req.body && !["GET","HEAD"].includes(req.method)) {
    init.body = req.body;
    init.duplex = "half";
  }
  let response: Response;
  try {
    response = await fetch(url,init);
    // Retry one transient cold-start failure for reads only. Replaying a chat,
    // registration or payment request could duplicate its effects.
    if (["GET","HEAD"].includes(req.method) && [502,503,504].includes(response.status) &&
        !req.signal.aborted && !response.headers.has("retry-after")) {
      await response.body?.cancel().catch(() => {});
      await new Promise(resolve => setTimeout(resolve, 1000));
      response = await fetch(url,init);
    }
  } catch {
    return Response.json({error:"The ordering service is unavailable. Check your cart before retrying."},{status:502});
  }
  const output = new Headers({"cache-control":"private, no-store, no-transform","x-accel-buffering":"no"});
  response.headers.forEach((value,key) => {
    if (["content-type","mcp-session-id","mcp-protocol-version","www-authenticate","retry-after"].includes(key) ||
        /^x-(twiggy-|vercel-ai-|ratelimit-)/.test(key)) output.set(key,value);
  });
  return new Response(response.body, {status:response.status,headers:output});
}

export {forward as GET, forward as HEAD, forward as POST, forward as PUT, forward as PATCH, forward as DELETE};
