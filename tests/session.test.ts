import { afterEach, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST, DELETE } from "../src/app/account/session/route";
import { authenticate } from "../src/app/account/sessionClient";

afterEach(() => vi.unstubAllGlobals());
const request = (origin = "http://localhost:3000") => new NextRequest("http://localhost:3000/account/session", {
  headers: { origin, "x-twiggy-session": "1", cookie: "twiggy-account=saved" },
  method: "POST", body: JSON.stringify({mode:"login",credentials:{}}),
});

test("persist a successful sign-in, validate on restore and expire on logout", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({user:{id:"user"},token:"saved"})));
  const login = await POST(request());
  expect(login.headers.get("set-cookie")).toMatch(/Max-Age=1209600.*HttpOnly/i);
  expect(await (await GET(request())).json()).toEqual({token:"saved"});
  expect((await DELETE(request())).headers.get("set-cookie")).toContain("Max-Age=0");
  expect((await POST(request("https://other.example"))).status).toBe(403);
});
test("retain sessions during outages and clear rejected credentials", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(null,{status:502}))
    .mockResolvedValueOnce(new Response(null,{status:401})));
  const down = await GET(request());
  expect(down.status).toBe(503);
  expect(down.headers.has("set-cookie")).toBe(false);
  expect((await GET(request())).headers.get("set-cookie")).toContain("Max-Age=0");
});
test("never repeat ambiguous account creation", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({status:"ok"}))
    .mockResolvedValueOnce(new Response(null,{status:502}));
  vi.stubGlobal("fetch",fetcher);
  await expect(authenticate("", "register", {})).rejects.toThrow(/verify registration/);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test("a broken health route cannot block a working sign-in", async () => {
  const fetcher = vi.fn(async (url: string) => url === "/account/session"
    ? Response.json({token:"saved"}) : new Response(null,{status:502}));
  vi.stubGlobal("fetch",fetcher);
  await expect(authenticate("", "login", {})).resolves.toBe("saved");
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test("a cold login recovers after the service wakes", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(new Response(null,{status:503}))
    .mockResolvedValueOnce(Response.json({status:"ok"}))
    .mockResolvedValueOnce(Response.json({token:"saved"}));
  vi.stubGlobal("fetch",fetcher);
  await expect(authenticate("", "login", {})).resolves.toBe("saved");
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual(["/account/session","/api/health","/account/session"]);
});

test("do not repeat a rejected password", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({message:"Invalid email or password."},{status:401}));
  vi.stubGlobal("fetch",fetcher);
  await expect(authenticate("", "login", {})).rejects.toThrow("Invalid email or password");
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test("hosted chat forwards the selected conversation and language without cookies", async () => {
  const {POST: forward} = await import("../src/app/bridge/[...segments]/route");
  vi.stubEnv("TWIGGY_FRONTEND","true");
  try {
    vi.stubGlobal("fetch",vi.fn(async (_, init:RequestInit) => {
      const headers = new Headers(init.headers);
      expect(headers.get("x-conversation-id")).toBe("current-chat");
      expect(headers.get("x-chat-lang")).toBe("te");
      expect(headers.has("cookie")).toBe(false);
      return new Response("ok");
    }));
    const req = new Request("https://example.test/api/chat", {method:"POST", headers:{
      "x-conversation-id":"current-chat","x-chat-lang":"te",cookie:"private=1",
    }});
    expect((await forward(req,{params:Promise.resolve({segments:["api","chat"]})})).status).toBe(200);
  } finally { vi.unstubAllEnvs(); }
});

test("a 50-second service startup fits inside the sign-in and restore timeouts", async () => {
  const waits: number[] = [];
  const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(ms => {
    waits.push(ms);
    return new AbortController().signal;
  });
  try {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({user:{id:"user"},token:"saved"})));
    await authenticate("", "login", {});
    await POST(request());
    await GET(request());
    expect(waits.length).toBeGreaterThanOrEqual(3);
    expect(Math.min(...waits)).toBeGreaterThan(50000);
    expect(waits[0]).toBeGreaterThan(waits[1]);
  } finally { timeout.mockRestore(); }
});
