export const api = process.env.TEST_API || "http://127.0.0.1:4000",
  web = process.env.TEST_WEB || "http://127.0.0.1:3000";

export async function session(profile) {
  const h = { "content-type": "application/json" };
  const res = await fetch(api + "/api/eval/token", {
    method: "POST",
    headers: h,
    body: JSON.stringify(profile),
  });
  if (!res.ok) throw Error("Token HTTP " + res.status);
  h.authorization = "Bearer " + (await res.json()).token;
  let id;

  async function request(path, body, method = body ? "POST" : "GET") {
    const r = await fetch(api + "/api/" + path, {
      headers: h,
      body: body ? JSON.stringify(body) : undefined,
      method,
    });
    const json = await r.json();
    return { ...json, http: r.status };
  }

  async function turn(text) {
    const start = Date.now();
    const r = await fetch(web + "/api/chat", {
      method: "POST",
      headers: h,
      body: JSON.stringify({
        conversationId: id,
        messages: [
          {
            id: crypto.randomUUID(),
            role: "user",
            parts: [{ type: "text", text }],
          },
        ],
      }),
    });
    if (!r.ok) throw Error("Chat HTTP " + r.status);
    id = r.headers.get("x-twiggy-conversation-id");
    const chunks = (await r.text())
      .split("\n")
      .filter((x) => x.startsWith("data: {"))
      .map((x) => JSON.parse(x.slice(6)));
    const answer = chunks
      .filter((x) => x.type === "text-delta")
      .map((x) => x.delta)
      .join("");
    const calls = chunks
      .filter((x) => x.type === "tool-input-available")
      .map((x) => ({
        name: x.toolName,
        output: chunks.find(
          (c) =>
            c.toolCallId === x.toolCallId && c.type === "tool-output-available"
        )?.output,
      }));
    return {
      answer,
      calls,
      mode: r.headers.get("x-twiggy-agent-mode"),
      latency: Date.now() - start,
    };
  }

  return { request, turn, h };
}
