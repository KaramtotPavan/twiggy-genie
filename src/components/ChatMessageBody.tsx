"use client";

import React from "react";
import { CheckCircle2, Clock, Plus, ShieldCheck, Sparkles, Star } from "lucide-react";
import { DietBadge } from "./DietBadge";
import type { SafetyReport } from "./types";

interface EmbeddedDishCard {
  dish_id: string;
  name: string;
  restaurant_name: string;
  allergens?: string[];
  veg_type?: string;
  jain_friendly?: boolean;
  price: number;
  estimated_gst?: number;
  estimated_total_with_gst?: number;
  delivery_eta_minutes?: number;
  rating?: number;
  image_url?: string;
  why_recommended?: string;
  badge?: string;
  isNearMiss?: boolean;
  nutrition?: {
    calories_kcal: number;
    protein_g: number;
    nutrition_tags: string[];
  };
}

interface EmbeddedCompareBlock {
  options: Array<{
    dish_id: string;
    name: string;
    restaurant_name?: string;
    price: number;
    delivery_eta_minutes?: number;
    spice_level?: number;
    calories_kcal?: number;
    protein_g?: number;
  }>;
  winners: {
    cheapestId?: string;
    fastestId?: string;
    highestProteinId?: string;
    lowestCalId?: string;
    bestValueId?: string;
  };
}

interface EmbeddedMealPlan {
  best_plan: {
    restaurant_id: string;
    restaurant_name: string;
    cuisine: string;
    delivery_eta_minutes: number;
    per_person_cost: number;
    remaining_budget: number;
    reason: string;
    items: Array<{
      dish_id: string;
      name: string;
      quantity: number;
      unit_price: number;
      line_total: number;
      image_url?: string;
    }>;
    pricing: {
      subtotal: number;
      deliveryFee: number;
      taxes: number;
      totalAmount: number;
    };
    nutrition_summary?: {
      per_person_calories: number;
      per_person_protein_g: number;
    };
  };
  constraints?: { guest_count: number; max_budget: number; effective_diet: string };
  over_budget?: boolean;
}

function renderInline(line: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${idx++}`} className="font-bold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${idx++}`}
          className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-700"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={`${keyPrefix}-i-${idx++}`} className="italic text-slate-700">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }
  return nodes;
}

function extractCardsFromTools(
  toolOutputs: Array<{ toolName: string; output: unknown }>
): {
  dishes: EmbeddedDishCard[];
  safetyReport: SafetyReport | null;
  toolCompareBlock: EmbeddedCompareBlock | null;
} {
  const dishes: EmbeddedDishCard[] = [];
  const seen = new Set<string>();
  let safetyReport: SafetyReport | null = null;
  let toolCompareBlock: EmbeddedCompareBlock | null = null;

  for (const t of toolOutputs) {
    if (!t.output || typeof t.output !== "object") continue;
    let out = t.output as Record<string, unknown>;
    if (Array.isArray(out.content)) {
      const txtEntry = (out.content as Array<Record<string, unknown>>).find(
        (c) => c && c.type === "text" && typeof c.text === "string"
      );
      if (txtEntry && typeof txtEntry.text === "string") {
        try {
          const parsed = JSON.parse(txtEntry.text);
          if (parsed && typeof parsed === "object") {
            out = parsed as Record<string, unknown>;
          }
        } catch {
          // keep original out
        }
      }
    }

    if (out.safety_report && typeof out.safety_report === "object") {
      safetyReport = out.safety_report as SafetyReport;
    }

    if (t.toolName === "compare_options" && Array.isArray(out.options) && out.options.length > 0) {
      const winnersRaw = (out.winners ?? {}) as Record<string, unknown>;
      toolCompareBlock = {
        options: (out.options as Array<Record<string, unknown>>).map((op) => ({
          dish_id: String(op.dish_id ?? ""),
          name: String(op.name ?? ""),
          restaurant_name: String(op.restaurant_name ?? ""),
          price: Number(op.price ?? 0),
          delivery_eta_minutes: Number(op.delivery_eta_minutes ?? 0),
          rating: Number(op.rating ?? 4.5),
          calories_kcal: Number(
            op.calories_kcal ??
              (op.nutrition as Record<string, unknown> | undefined)?.calories_kcal ??
              0
          ),
          protein_g: Number(
            op.protein_g ??
              (op.nutrition as Record<string, unknown> | undefined)?.protein_g ??
              0
          ),
        })),
        winners: {
          cheapestId: String(winnersRaw.cheapest_id ?? ""),
          fastestId: String(winnersRaw.fastest_id ?? ""),
          highestProteinId: String(winnersRaw.highest_protein_id ?? ""),
          bestValueId: String(winnersRaw.best_value_id ?? ""),
        },
      };
    }

    if (t.toolName === "search_dishes" && Array.isArray(out.dishes)) {
      for (const d of out.dishes as Array<Record<string, unknown>>) {
        const id = String(d.dish_id ?? "");
        if (!id || seen.has(id)) continue;
        seen.add(id);
        dishes.push({
          dish_id: id,
          name: String(d.name ?? ""),
          restaurant_name: String(d.restaurant_name ?? ""),
          veg_type: String(d.veg_type ?? "veg"),
          allergens: Array.isArray(d.allergens) ? d.allergens.map(String) : undefined,
          jain_friendly: Boolean(d.jain_friendly),
          price: Number(d.price ?? 0),
          estimated_gst: typeof d.estimated_gst === "number" ? d.estimated_gst : undefined,
          estimated_total_with_gst:
            typeof d.estimated_total_with_gst === "number" ? d.estimated_total_with_gst : undefined,
          delivery_eta_minutes: Number(d.delivery_eta_minutes ?? 0),
          rating: Number(d.rating ?? 4.5),
          image_url: d.image_url ? String(d.image_url) : undefined,
          why_recommended: d.why_recommended ? String(d.why_recommended) : undefined,
          badge: d.within_budget ? "Catalog Safe Match" : "Alternative Match",
          nutrition: d.nutrition as EmbeddedDishCard["nutrition"],
        });
        if (dishes.length >= 4) break;
      }
    }

    if (t.toolName === "search_restaurants") {
      if (Array.isArray(out.exact_matches)) {
        for (const r of out.exact_matches as Array<Record<string, unknown>>) {
          const restName = String(r.name ?? "");
          for (const d of (r.matching_dishes as Array<Record<string, unknown>>) ?? []) {
            const id = String(d.dish_id ?? "");
            if (!id || seen.has(id)) continue;
            seen.add(id);
            const nut = d.nutrition as
              | { calories_kcal: number; protein_g: number; nutrition_tags: string[] }
              | undefined;
            dishes.push({
              dish_id: id,
              name: String(d.name ?? ""),
              restaurant_name: restName,
              veg_type: String(d.veg_type ?? "veg"),
              allergens: Array.isArray(d.allergens) ? d.allergens.map(String) : undefined,
              jain_friendly: Boolean(d.jain_friendly),
              price: Number(d.price ?? 0),
              estimated_gst: typeof d.estimated_gst === "number" ? d.estimated_gst : undefined,
              estimated_total_with_gst:
                typeof d.estimated_total_with_gst === "number" ? d.estimated_total_with_gst : undefined,
              delivery_eta_minutes: Number(d.delivery_eta_minutes ?? 0),
              rating: Number(d.rating ?? r.rating ?? 4.5),
              image_url: d.image_url ? String(d.image_url) : undefined,
              why_recommended: d.why_recommended ? String(d.why_recommended) : undefined,
              badge: d.within_user_budget ? "Exact Safe Match" : "Diet Safe Pick",
              nutrition: nut,
            });
            if (dishes.length >= 4) break;
          }
          if (dishes.length >= 4) break;
        }
      }
      if (dishes.length === 0 && Array.isArray(out.near_misses)) {
        for (const nm of out.near_misses as Array<Record<string, unknown>>) {
          const id = String(nm.dish_id ?? "");
          if (!id || seen.has(id)) continue;
          seen.add(id);
          dishes.push({
            dish_id: id,
            name: String(nm.name ?? ""),
            restaurant_name: String(nm.restaurant_name ?? ""),
            veg_type: String(nm.veg_type ?? "veg"),
            jain_friendly: Boolean(nm.jain_friendly),
            price: Number(nm.price ?? 0),
            delivery_eta_minutes: Number(nm.delivery_eta_minutes ?? 0),
            rating: Number(nm.rating ?? 4.5),
            image_url: nm.image_url ? String(nm.image_url) : undefined,
            badge: String(nm.constraint_diff ?? "Closest Safe Option"),
            isNearMiss: true,
          });
          if (dishes.length >= 3) break;
        }
      }
    }
  }

  return { dishes, safetyReport, toolCompareBlock };
}

export function ChatMessageBody({
  text,
  isUser,
  toolOutputs = [],
  onQuickAddDish,
  onApplyMealPlan,
}: {
  text: string;
  isUser?: boolean;
  toolOutputs?: Array<{ toolName: string; output: unknown }>;
  onQuickAddDish?: (dishId: string) => void;
  onApplyMealPlan?: (items: Array<{ dish_id: string; quantity: number }>) => void;
}) {
  if (isUser) {
    return <div className="whitespace-pre-wrap text-sm">{text}</div>;
  }

  let mealPlan: EmbeddedMealPlan | null = null;
  let compareBlock: EmbeddedCompareBlock | null = null;
  let cleanText = text;
  const mealMatch = cleanText.match(/\[TG_MEAL_PLAN\]([\s\S]*?)\[\/TG_MEAL_PLAN\]/);
  if (mealMatch) {
    cleanText = cleanText.replace(mealMatch[0], "").trim();
    try {
      mealPlan = JSON.parse(mealMatch[1]) as EmbeddedMealPlan;
    } catch {
      mealPlan = null;
    }
  }
  const cmpMatch = cleanText.match(/\[TG_COMPARE\]([\s\S]*?)\[\/TG_COMPARE\]/);
  if (cmpMatch) {
    cleanText = cleanText.replace(cmpMatch[0], "").trim();
    try {
      compareBlock = JSON.parse(cmpMatch[1]) as EmbeddedCompareBlock;
    } catch {
      compareBlock = null;
    }
  }

  const { dishes, safetyReport, toolCompareBlock } = extractCardsFromTools(toolOutputs);
  // Collapse only an exact copy of the card data. Keep free-form advice,
  // warnings, different sort orders and the original copyable message intact.
  const lines = cleanText.split(/\r?\n/);
  const cardLines = dishes.map((dish, i) => {
    const total = dish.estimated_total_with_gst;
    const price = total ? ` (~₹${total} incl. GST)` : "";
    const why = dish.why_recommended ? ` · *${dish.why_recommended}*` : "";
    return `${i + 1}. **${dish.name}** at **${dish.restaurant_name}** — ₹${dish.price}${price}${why}`;
  });
  const start = cardLines.length ? lines.indexOf(cardLines[0]) : -1;
  const numbered = !mealPlan && start >= 0 && cardLines.every((line, i) => lines[start + i] === line);
  if (numbered) lines.splice(start, cardLines.length);

  if (!compareBlock && toolCompareBlock) {
    compareBlock = toolCompareBlock;
  }

  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-slate-800">
      <div className="space-y-1.5">
        {lines.map((rawLine, idx) => {
          const line = rawLine.trim();
          if (!line) {
            return <div key={`sp-${idx}`} className="h-1" />;
          }

          const quoteMatch = line.match(/^>\s+(.+)$/);
          if (quoteMatch) {
            return (
              <div
                key={`qt-${idx}`}
                className="rounded-r-lg border-l-2 border-indigo-400 bg-slate-50 px-2.5 py-1.5 text-[11px] italic text-slate-700"
              >
                {renderInline(quoteMatch[1], `qt-${idx}`)}
              </div>
            );
          }

          const bulletMatch = line.match(/^[-•]\s+(.+)$/);
          if (bulletMatch) {
            return (
              <div key={`li-${idx}`} className="flex items-start gap-2 pl-1">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-600" />
                <div className="min-w-0 flex-1">{renderInline(bulletMatch[1], `li-${idx}`)}</div>
              </div>
            );
          }

          const numMatch = line.match(/^(\d+)\.\s+(.+)$/);
          if (numMatch) {
            return (
              <div
                key={`ol-${idx}`}
                className="flex items-start gap-2.5 rounded-xl bg-[#F5F7FF] px-3 py-2"
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-extrabold text-white">
                  {numMatch[1]}
                </span>
                <div className="min-w-0 flex-1">{renderInline(numMatch[2], `ol-${idx}`)}</div>
              </div>
            );
          }

          return <p key={`p-${idx}`}>{renderInline(line, `p-${idx}`)}</p>;
        })}
      </div>

      {/* Interactive Dish Recommendation Cards inside Chat */}
      {dishes.length > 0 && !mealPlan && (
        <div className="dish-picks grid gap-3 pt-1">
          {dishes.map((d, index) => (
            <div
              key={d.dish_id}
              className="dish-pick flex items-center justify-between gap-2.5 rounded-xl border border-indigo-100 bg-[#F5F7FF] p-2.5 text-xs"
            >
              {d.image_url && (
                <img
                  src={d.image_url}
                  alt=""
                  className="h-14 w-16 shrink-0 rounded-lg border border-indigo-100 object-cover"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <DietBadge vegType={d.veg_type ?? "veg"} jainFriendly={d.jain_friendly} />
                  <span className="font-bold text-slate-900">{numbered && `${index + 1}. `}{d.name}</span>
                </div>
                <div className="text-xs text-slate-500">
                  {d.restaurant_name} ·{" "}
                  <span className="inline-flex items-center gap-0.5 text-teal-700 font-semibold">
                    <Star className="h-2.5 w-2.5 fill-teal-600" />
                    {d.rating}
                  </span>{" "}
                  · <Clock className="inline h-2.5 w-2.5" /> {d.delivery_eta_minutes}m
                </div>
                {d.allergens && (
                  <div className="mt-1 text-xs font-medium text-slate-700">
                    {d.allergens.length
                      ? "Listed allergens · " + d.allergens.join(", ").replace(/_/g, " ")
                      : "No allergens listed on menu"}
                  </div>
                )}
                {d.nutrition && (
                  <div className="mt-0.5 truncate text-[10px] font-medium text-teal-700">
                    {d.nutrition.calories_kcal} kcal · {d.nutrition.protein_g}g protein
                  </div>
                )}
                {d.why_recommended ? (
                  <div className="mt-1 text-[11px] font-semibold text-indigo-700">
                    {d.why_recommended.split(" · ").filter(part =>
                      !(d.nutrition && /^~?\d+ kcal$/.test(part)) &&
                      !(d.estimated_total_with_gst && part.startsWith("₹") && part.includes("incl. GST"))
                    ).join(" · ")}
                  </div>
                ) : (
                  d.badge && (
                    <div className="mt-0.5 truncate text-[10px] font-semibold text-indigo-700">
                      {d.badge}
                    </div>
                  )
                )}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className="text-sm font-extrabold text-slate-900">₹{d.price}</span>
                {typeof d.estimated_total_with_gst === "number" && (
                  <span className="text-[9px] font-semibold text-slate-500">
                    ~₹{d.estimated_total_with_gst} incl. GST
                  </span>
                )}
                {onQuickAddDish && (
                  <button
                    type="button"
                    onClick={() => onQuickAddDish(d.dish_id)}
                    className="inline-flex items-center gap-0.5 rounded-lg bg-teal-600 px-2.5 py-1 text-[11px] font-bold text-white shadow-sm hover:bg-teal-700"
                  >
                    <Plus className="h-3 w-3" /> Add
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Interactive AI Recommendation Comparison Matrix */}
      {compareBlock && compareBlock.options.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-indigo-200 bg-[#F5F7FF] p-3 text-xs">
          <div className="mb-2 font-extrabold text-indigo-900">
            Side-by-Side AI Comparison Matrix
          </div>
          <table className="w-full min-w-[420px] text-left text-[11px]">
            <thead>
              <tr className="border-b border-indigo-200 text-slate-500">
                <th className="py-1.5 pr-2">Dish</th>
                <th className="py-1.5 pr-2">Price</th>
                <th className="py-1.5 pr-2">ETA</th>
                <th className="py-1.5 pr-2">Nutrition</th>
                <th className="py-1.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {compareBlock.options.map((op) => (
                <tr key={op.dish_id} className="border-b border-indigo-100/70">
                  <td className="py-1.5 pr-2 font-bold text-slate-900">
                    <div>{op.name}</div>
                    <div className="text-[10px] font-normal text-slate-500">
                      {op.restaurant_name}
                    </div>
                  </td>
                  <td className="py-1.5 pr-2 font-bold">
                    ₹{op.price}{" "}
                    {compareBlock?.winners.cheapestId === op.dish_id && (
                      <span className="rounded bg-teal-100 px-1 text-[9px] text-teal-800">
                        Best ₹
                      </span>
                    )}
                  </td>
                  <td className="py-1.5 pr-2">
                    {op.delivery_eta_minutes}m{" "}
                    {compareBlock?.winners.fastestId === op.dish_id && (
                      <span className="rounded bg-indigo-100 px-1 text-[9px] text-indigo-800">
                        Fastest
                      </span>
                    )}
                  </td>
                  <td className="py-1.5 pr-2 text-teal-800">
                    {op.calories_kcal ? `${op.calories_kcal} kcal` : "—"}
                    {op.protein_g ? ` · ${op.protein_g}g P` : ""}
                  </td>
                  <td className="py-1.5 text-right">
                    {onQuickAddDish && (
                      <button
                        type="button"
                        onClick={() => onQuickAddDish(op.dish_id)}
                        className="rounded-lg bg-teal-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-teal-700"
                      >
                        + Add
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* AI Meal & Budget Optimizer Card */}
      {mealPlan?.best_plan && (
        <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3 text-xs">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-extrabold text-teal-900">
              <Sparkles className="h-4 w-4 text-teal-600" />
              Optimized Meal Plan · {mealPlan.best_plan.restaurant_name}
            </div>
            <span className="rounded-full bg-white px-2.5 py-0.5 font-bold text-teal-800 shadow-sm">
              ₹{mealPlan.best_plan.pricing.totalAmount} total (₹
              {mealPlan.best_plan.per_person_cost}/person)
            </span>
          </div>
          {mealPlan.best_plan.nutrition_summary && (
            <div className="mb-2 text-[11px] font-semibold text-indigo-800">
              Estimated Nutrition: ~{mealPlan.best_plan.nutrition_summary.per_person_calories} kcal &amp;{" "}
              {mealPlan.best_plan.nutrition_summary.per_person_protein_g}g protein per person
            </div>
          )}
          <div className="space-y-1">
            {mealPlan.best_plan.items.map((it) => (
              <div
                key={it.dish_id}
                className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-slate-800"
              >
                <span>
                  {it.quantity}× <strong>{it.name}</strong>
                </span>
                <span className="font-bold">₹{it.line_total}</span>
              </div>
            ))}
          </div>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-teal-800">
              Subtotal ₹{mealPlan.best_plan.pricing.subtotal} + GST ₹
              {mealPlan.best_plan.pricing.taxes} · ETA{" "}
              {mealPlan.best_plan.delivery_eta_minutes}m
            </span>
            {onApplyMealPlan && (
              <button
                type="button"
                onClick={() =>
                  onApplyMealPlan(
                    mealPlan!.best_plan.items.map((i) => ({
                      dish_id: i.dish_id,
                      quantity: i.quantity,
                    }))
                  )
                }
                className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-sm hover:bg-indigo-700"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Add Full Plan to Cart
              </button>
            )}
          </div>
        </div>
      )}

      {/* Catalog Diet & Allergen Guarantee Strip (only shown when validation/safety report exists) */}
      {safetyReport && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-indigo-100 bg-[#F5F7FF] px-3 py-2 text-[11px]">
          <span className="inline-flex items-center gap-1 font-bold text-indigo-800">
            <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
            {safetyReport.overall_status === "PASS"
              ? "Catalog Diet & Allergen Check"
              : "Catalog Safety Warning"}
          </span>
          <span className="rounded-full bg-teal-50 px-2 py-0.5 font-semibold uppercase text-teal-800">
            {safetyReport.effective_diet}
          </span>
          {safetyReport.blocked_allergens.map((a) => (
            <span
              key={a}
              className="rounded-full bg-teal-50 px-2 py-0.5 font-semibold text-teal-800"
            >
              No {a}
            </span>
          ))}
          <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
            Kitchen cross-contamination: unverified
          </span>
        </div>
      )}
    </div>
  );
}
