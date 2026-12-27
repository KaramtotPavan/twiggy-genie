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
