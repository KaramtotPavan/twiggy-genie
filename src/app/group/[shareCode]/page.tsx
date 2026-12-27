"use client";

import { restoreAccount, listenForAccountChange } from "../../account/sessionClient";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  ShieldCheck,
  Star,
  Users,
} from "lucide-react";
import { DietBadge } from "@/components/DietBadge";
import type { CartData } from "@/components/types";

function getApiBaseUrl(): string {
  if (process.env.NEXT_PUBLIC_API_URL) return process.env.NEXT_PUBLIC_API_URL;
  if (typeof window !== "undefined") {
    return window.location.port === "3000"
      ? `${window.location.protocol}//${window.location.hostname}:4000`
      : window.location.origin;
  }
  return "http://127.0.0.1:4000";
}

const API_URL = getApiBaseUrl();
const ALLERGENS = [
  "peanut",
  "dairy",
  "tree_nut",
  "gluten",
  "soy",
  "egg",
  "shellfish",
];

interface CatalogDish {
  dish_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  rating?: number;
  image_url?: string;
  delivery_eta_minutes: number;
}

interface CatalogRestaurant {
  restaurant_id: string;
  name: string;
  cuisine: string;
  rating: number;
  image_url?: string;
  matching_dishes: CatalogDish[];
}

export default function GroupOrderPage() {
  const params = useParams<{ shareCode: string }>();
  const shareCode = params.shareCode;

  const [cart, setCart] = useState<CartData | null>(null);
  const [restaurants, setRestaurants] = useState<CatalogRestaurant[]>([]);
  const [guestName, setGuestName] = useState("");
  const [diet, setDiet] = useState<"jain" | "veg" | "eggetarian" | "nonveg">("jain");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [memberBudget, setMemberBudget] = useState<string>("");
  const [joined, setJoined] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [session, setSession] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const unsubscribe = listenForAccountChange();
    const login = () => window.location.replace("/?group=" + encodeURIComponent(shareCode));
    let active = true;
    void restoreAccount(controller.signal).then(async token => {
        if (!active) return;
        if (!token) { login(); return; }
        const res = await fetch(API_URL + "/api/profile", {
          headers: { Authorization: "Bearer " + token }, signal: controller.signal,
        });
        if (res.status === 401) { login(); return; }
        if (!res.ok) throw new Error();
        const { user } = await res.json();
        if (!active) return;
        if (!user || user.isEvalUser) { login(); return; }
        setGuestName(user.name);
        setDiet(user.diet);
        setAllergens(user.allergens);
        setMemberBudget(String(user.budget));
        setSession(token);
      })
      .catch(() => { if (active) setError("Could not load your account. Refresh to retry."); });
    return () => { active = false; controller.abort(); unsubscribe(); };
  }, [shareCode]);

  const loadGroupState = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/group-cart/${encodeURIComponent(shareCode)}`, { headers: { Authorization: "Bearer " + session } });
      const data = (await res.json()) as {
        cart: CartData;
        catalog?: { exact_matches?: CatalogRestaurant[] };
        message?: string;
      };
      if (!res.ok) throw new Error(data.message || "Group order not found");
      setCart(data.cart);
      setRestaurants(data.catalog?.exact_matches ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load group cart");
    }
  }, [shareCode, session]);

  useEffect(() => {
    if (!session) return;
    void loadGroupState();
    const id = setInterval(() => {
      void loadGroupState();
    }, 3000);
    return () => clearInterval(id);
  }, [session, loadGroupState]);

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(
        `${API_URL}/api/group-cart/${encodeURIComponent(shareCode)}/join`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + session },
          body: JSON.stringify({
            guestName,
            diet,
            allergens,
            budget: memberBudget.trim() ? Number(memberBudget) : null,
          }),
        }
      );
      const data = (await res.json()) as {
        cart: CartData;
        catalog?: { exact_matches?: CatalogRestaurant[] };
        message?: string;
      };
      if (!res.ok) throw new Error(data.message || "Failed to join group order");
      setCart(data.cart);
      setRestaurants(data.catalog?.exact_matches ?? []);
      setJoined(true);
      setMessage(
        data.cart.has_group_conflicts
          ? `Joined! Safety envelope locked to ${data.cart.effective_group_constraints.diet}. Existing conflicting items in host cart were flagged.`
          : `Joined! Safety envelope locked to ${data.cart.effective_group_constraints.diet}. Only safe dishes are shown below.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Join failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddDish(dishId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `${API_URL}/api/group-cart/${encodeURIComponent(shareCode)}/items`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + session },
          body: JSON.stringify({
            guestName,
            dish_id: dishId,
            quantity: 1,
          }),
        }
      );
      const data = (await res.json()) as { cart: CartData; message?: string };
      if (!res.ok) throw new Error(data.message || "Could not add item");
      setCart(data.cart);
      setMessage("Added to host's live cart via SSE!");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add dish");
    } finally {
      setBusy(false);
    }
  }

  if (!session) return <main role="status" className="p-8 text-center">{error || "Checking your account…"}</main>;

  const lockedRestaurantId = cart?.restaurant?.restaurant_id ?? null;
  const visibleRestaurants = lockedRestaurantId
    ? restaurants.filter((r) => r.restaurant_id === lockedRestaurantId)
    : restaurants.slice(0, 6);

  return (
    <main className="min-h-screen bg-[#F5F7FF]">
      <div className="bg-gradient-to-r from-[#3730A3] via-[#4F46E5] to-[#0D9488] px-4 py-6 text-white shadow">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/20 px-3 py-1 text-xs font-semibold">
              <Users className="h-3.5 w-3.5" />
              Twiggy Safe Group Order · Code {shareCode}
            </div>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight">
              Join &amp; Add Your Safe Dish
            </h1>
            <p className="mt-1 text-xs text-indigo-100">
              Joining locks the shared cart to the strictest diet &amp; union of all
              allergens—and invalidates stale checkout locks automatically.
            </p>
          </div>
          <div className="hidden rounded-2xl bg-white/15 p-3 sm:block">
            <ShieldCheck className="h-9 w-9 text-white" />
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-5xl px-4 py-6">
        {error && (
          <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        {message && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 p-3 text-xs font-medium text-teal-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{message}</span>
          </div>
        )}

        <div className="grid gap-6 md:grid-cols-12">
          <form
            onSubmit={handleJoin}
            className="space-y-4 rounded-2xl border border-indigo-100 bg-white p-5 text-xs shadow-sm md:col-span-5"
          >
            <div className="text-sm font-bold text-slate-900">
              Your Dietary Profile
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-500">
                Your Name
              </label>
              <input
                value={guestName}
                readOnly
                required
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-500">Diet</label>
              <select
                value={diet}
                onChange={(e) =>
                  setDiet(e.target.value as "jain" | "veg" | "eggetarian" | "nonveg")
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-indigo-600 focus:outline-none"
              >
                <option value="jain">Jain</option>
                <option value="veg">Veg</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-Veg</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-500">
                Personal Budget Cap (₹ optional)
              </label>
              <input
                type="number"
                value={memberBudget}
                onChange={(e) => setMemberBudget(e.target.value)}
                placeholder="e.g. 350"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-indigo-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-500">
                Allergens
              </label>
              <div className="flex flex-wrap gap-1.5">
                {ALLERGENS.map((al) => {
                  const active = allergens.includes(al);
                  return (
                    <button
                      key={al}
                      type="button"
                      onClick={() =>
                        setAllergens((prev) =>
                          active ? prev.filter((x) => x !== al) : [...prev, al]
                        )
                      }
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                        active
                          ? "border-rose-300 bg-rose-50 text-rose-700"
                          : "border-slate-300 bg-slate-50 text-slate-600"
                      }`}
                    >
                      {al}
                    </button>
                  );
                })}
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
            >
              {joined ? "Update My Safety Profile" : "Join Group Order"}
            </button>

            {cart && (
              <div className="space-y-3 rounded-xl border border-indigo-100 bg-[#F5F7FF] p-3 text-[11px]">
                <div>
                  <div className="font-semibold text-slate-900">
                    Active Group Safety Lock:{" "}
                    <span className="rounded-full bg-teal-100 px-2 py-0.5 font-bold uppercase text-teal-800">
                      {cart.effective_group_constraints.diet}
                    </span>
                  </div>
                  <div className="mt-1.5 text-slate-500">
                    Blocked allergens:{" "}
                    <span className="font-medium text-rose-700">
                      {cart.effective_group_constraints.allergens.join(", ") || "none"}
                    </span>
                  </div>
                  {cart.has_group_conflicts && (
                    <div className="mt-2 flex items-center gap-1.5 font-medium text-rose-700">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Host cart has {cart.conflicting_items.length} conflicting
                        item(s) flagged for removal.
                      </span>
                    </div>
                  )}
                </div>

                {cart.group_split && cart.group_split.total_amount > 0 && (
                  <div className="border-t border-indigo-100 pt-2">
                    <div className="mb-1 font-bold text-slate-800">
                      Live Bill Split (Incl. GST) · Equal ≈ ₹
                      {cart.group_split.equal_share_estimate}/person
                    </div>
                    <div className="space-y-1">
                      {cart.group_split.member_shares.map((ms) => (
                        <div
                          key={ms.member}
                          className="flex items-center justify-between rounded bg-white px-2 py-1"
                        >
                          <span className="truncate font-semibold text-slate-700">
                            {ms.display_name}
                          </span>
                          <span
                            className={`font-bold ${
                              ms.over_budget ? "text-rose-700" : "text-teal-700"
                            }`}
                          >
                            ₹{ms.itemized_total}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {cart.items.length > 0 && (
                  <div className="border-t border-indigo-100 pt-2">
                    <div className="mb-1.5 font-bold text-slate-800">
                      Shared Cart Items ({cart.items.length})
                    </div>
                    <div className="space-y-1">
                      {cart.items.map((it) => (
                        <div
                          key={it.item_id}
                          className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1 ${
                            it.conflict_reason
                              ? "bg-rose-100 text-rose-800"
                              : "bg-white text-slate-700"
                          }`}
                        >
                          <span className="min-w-0 truncate">
                            {it.quantity}× {it.name}{" "}
                            <span className="text-slate-400">({it.added_by})</span>
                          </span>
                          <span className="shrink-0 font-bold">₹{it.line_total}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </form>

          <div className="space-y-3 md:col-span-7">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {lockedRestaurantId
                ? `Group-Safe Menu from ${cart?.restaurant?.name}`
                : "Group-Safe Restaurants in Host City"}
            </div>

            {!joined ? (
              <div className="rounded-2xl border border-indigo-200 bg-white p-6 text-center text-xs text-slate-600 shadow-sm">
                <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
                  <Users className="h-5 w-5" />
                </div>
                <div className="text-sm font-bold text-slate-900">
                  Lock Your Dietary Profile First
                </div>
                <p className="mx-auto mt-1 max-w-md text-slate-500">
                  Choose your name, diet, and allergens on the left and click{" "}
                  <strong>Join Group Order</strong> to compute the strictest shared
                  safety rules and load group-safe dishes.
                </p>
              </div>
            ) : visibleRestaurants.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
                No dishes at the selected restaurant satisfy every member&apos;s
                combined diet and allergen rules.
              </div>
            ) : (
              visibleRestaurants.map((rest) => (
                <div
                  key={rest.restaurant_id}
                  className="rounded-2xl border border-indigo-100 bg-white p-4 text-xs shadow-sm"
                >
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      {rest.image_url && (
                        <img
                          src={rest.image_url}
                          alt={rest.name}
                          className="h-12 w-16 rounded-xl object-cover"
                        />
                      )}
                      <div>
                        <div className="text-sm font-bold text-slate-900">
                          {rest.name}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {rest.cuisine}
                        </div>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 font-bold text-teal-700">
                      <Star className="h-3 w-3 fill-teal-600 text-teal-600" />
                      {rest.rating}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {rest.matching_dishes.map((dish) => (
                      <div
                        key={dish.dish_id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-[#F5F7FF]/60 p-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="mb-1 flex items-center gap-2">
                            <DietBadge
                              vegType={dish.veg_type}
                              jainFriendly={dish.jain_friendly}
                            />
                            <span className="font-bold text-slate-900">
                              {dish.name}
                            </span>
                          </div>
                          <div className="text-[11px] font-medium text-slate-600">
                            ₹{dish.price} · ETA {dish.delivery_eta_minutes}m · Spice{" "}
                            {dish.spice_level}/5
                          </div>
                        </div>
                        <div className="relative flex flex-col items-center">
                          {dish.image_url && (
                            <img
                              src={dish.image_url}
                              alt={dish.name}
                              className="h-16 w-20 rounded-xl border border-slate-200 object-cover"
                            />
                          )}
                          <button
                            type="button"
                            disabled={!joined || busy}
                            onClick={() => handleAddDish(dish.dish_id)}
                            className="-mt-3 inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-white px-3 py-1 text-[11px] font-extrabold text-teal-700 shadow hover:bg-teal-50 disabled:opacity-40"
                          >
                            <Plus className="h-3 w-3" />
                            ADD
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
