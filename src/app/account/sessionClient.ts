const path = "/account/session";
const headers = { "X-Twiggy-Session": "1", "Content-Type": "application/json" };
const unavailable = "Twiggy couldn’t reach the ordering service. Please retry in a minute.";
const eventKey = "twiggy_account_changed";

export function listenForAccountChange() {
  function onStorage(e: StorageEvent) {
    if (e.key === eventKey) window.location.reload();
  }
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

function notifyTabs() {
  try { localStorage.setItem(eventKey, String(Date.now())); } catch { /* Cookie already updated. */ }
}

export async function signOut() {
  const res = await fetch(path, { method: "DELETE", headers, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error("Sign-out failed");
  notifyTabs();
}

// Poll only read-only endpoints during a cold start. Never replay a registration,
// checkout, or cart mutation. Abort polling when the page is unmounted.
async function retryRead<T>(read: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal) {
  const end = Date.now() + 150000;
  for (let attempt = 0; Date.now() < end; attempt++) {
    signal?.throwIfAborted();
    try {
      const timeout = AbortSignal.timeout(Math.min(62000, Math.max(1, end - Date.now())));
      return await read(signal ? AbortSignal.any([signal, timeout]) : timeout);
    } catch {
      signal?.throwIfAborted();
      await new Promise(resolve => setTimeout(resolve, Math.min(5000, 1000 * (attempt + 1))));
    }
  }
  throw new Error(unavailable);
}

export function restoreAccount(signal?: AbortSignal) {
  return retryRead(async timeout => {
    const res = await fetch(path, { headers, cache: "no-store", signal: timeout });
    if (!res.ok) throw new Error(unavailable);
    const data = await res.json();
    return typeof data.token === "string" ? data.token as string : null;
  }, signal);
}

export function waitForService(api: string, signal?: AbortSignal) {
  return retryRead(async timeout => {
    const res = await fetch(api + "/api/health", { cache: "no-store", signal: timeout });
    if (!res.ok || (await res.json()).status !== "ok") throw new Error(unavailable);
  }, signal);
}

export async function authenticate(api: string, mode: "login" | "register", credentials: object) {
  // A proxy health check can fail even while the session endpoint works.
  // Sign in immediately. For registration, warm up before the one allowed write.
  if (mode === "register") await waitForService(api);
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(path, {
      method: "POST", redirect: "error", headers, body: JSON.stringify({ mode, credentials }),
      signal: AbortSignal.timeout(62000),
    }).catch(() => null);
    if (!res || res.status >= 500) {
      if (mode === "register") throw new Error("We couldn't verify registration. Try signing in with the same email and password.");
      if (attempt < 2) {
        // Poll only reads during startup. Keep a final direct login attempt
        // even when the health route itself is down.
        const timeout = AbortSignal.timeout(attempt === 0 ? 15000 : 105000);
        await waitForService(api, timeout).catch(() => {});
        continue;
      }
      break;
    }
    if (!res.headers.get("content-type")?.includes("application/json")) throw new Error(unavailable);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.token) {
      if (res.status === 409) throw new Error("This email already has an account. Choose Sign In.");
      if (res.status === 429) throw new Error("Too many attempts. Please wait a minute before trying again.");
      throw new Error(data.message || "Could not sign in. Please check your details.");
    }
    notifyTabs();
    return String(data.token);
  }
  throw new Error(unavailable);
}
