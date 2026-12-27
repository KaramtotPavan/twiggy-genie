import crypto from "node:crypto";
import type { DietType, OrderStatus } from "@prisma/client";
import { prisma } from "./prisma";
import { ValidationError } from "./auth";
import { normalizeDietInput } from "./auth";
import { calculateDeliveryEtaMinutes, haversineKm, PARTNER_SPEED_KMH } from "./geo";
import {
  checkDishAllergens,
  computeCartHash,
  dishMatchesDiet,
  generateConfirmationId,
  generateShareCode,
  normalizeAllergenList,
  sanitizeUntrustedText,
  strictestDiet,
} from "./guardrails";
import { eventBus } from "./events";
import { getDishImageUrl, getRestaurantImageUrl } from "./foodImages";
import { correctTypos } from "./genieNlu";
import {
  analyzeDishCharacteristics,
  buildDishSuitabilityReason,
  estimateDishNutrition,
  matchesNutritionGoal,
  sumMealNutrition,
} from "./nutrition";
import { startOrderSimulation, stopOrderSimulation } from "./orderSimulator";
import { buildAmbientContext } from "./contextService";
import type { Limits } from "./agent/constraints";

export const HIGH_VALUE_THRESHOLD = 2000;
export const POLICY_VERSION = "1.2.0";
export const CONFIRMATION_TTL_SECONDS = 300;
const CONFIRMATION_TTL_MS = CONFIRMATION_TTL_SECONDS * 1000;

export interface UserPreferenceMemory {
  preferred_cuisines: string[];
  preferred_spice: string | null;
  avoid_ingredients: string[];
  disliked_dishes: string[];
  dietary_notes: string | null;
  favorite_meal_slots: string[];
  typical_budget: number | null;
}

const DEFAULT_PREF_MEMORY: UserPreferenceMemory = {
  preferred_cuisines: [],
  preferred_spice: null,
  avoid_ingredients: [],
  disliked_dishes: [],
  dietary_notes: null,
  favorite_meal_slots: [],
  typical_budget: null,
};

function parsePreferenceMemoryJson(raw: unknown): UserPreferenceMemory {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_PREF_MEMORY };
  }
  const obj = raw as Record<string, unknown>;
  const cleanStrArr = (v: unknown) =>
    Array.isArray(v)
      ? Array.from(
          new Set(
            v
              .map((x) => (typeof x === "string" ? x.trim().slice(0, 60) : ""))
              .filter(Boolean)
          )
        ).slice(0, 12)
      : [];
  const typicalBudget =
    typeof obj.typical_budget === "number" &&
    Number.isFinite(obj.typical_budget) &&
    obj.typical_budget > 0
      ? Math.round(obj.typical_budget)
      : null;

  return {
    preferred_cuisines: cleanStrArr(obj.preferred_cuisines),
    preferred_spice:
      typeof obj.preferred_spice === "string" && obj.preferred_spice.trim()
        ? obj.preferred_spice.trim().slice(0, 32)
        : null,
    avoid_ingredients: cleanStrArr(obj.avoid_ingredients),
    disliked_dishes: cleanStrArr(obj.disliked_dishes),
    dietary_notes:
      typeof obj.dietary_notes === "string" && obj.dietary_notes.trim()
        ? obj.dietary_notes.trim().slice(0, 160)
        : null,
    favorite_meal_slots: cleanStrArr(obj.favorite_meal_slots),
    typical_budget: typicalBudget,
  };
}

export function resolveEffectiveCartBudget(
  userBudget: number,
  cart: {
    restaurantId: string | null;
    authorizedBudgetCap?: number | null;
    authorizedBudgetScope?: string | null;
    authorizedBudgetCartVersion?: number | null;
  } | null | undefined,
  targetRestaurantId?: string | null
): {
  effectiveBudget: number;
  authorizedCap: number | null;
  authorizedScope: string | null;
} {
  if (!userBudget || userBudget <= 0) {
    return { effectiveBudget: 0, authorizedCap: null, authorizedScope: null };
  }
  const cap = cart?.authorizedBudgetCap ?? null;
  const scope = cart?.authorizedBudgetScope ?? null;
  if (
    cap &&
    cap > userBudget &&
    (scope === "SESSION" ||
      !cart?.restaurantId ||
      !targetRestaurantId ||
      cart.restaurantId === targetRestaurantId)
  ) {
    return {
      effectiveBudget: cap,
      authorizedCap: cap,
      authorizedScope: scope ?? "SINGLE_CART",
    };
  }
  return { effectiveBudget: userBudget, authorizedCap: null, authorizedScope: null };
}

export interface SafetyCheckEntry {
  code: string;
  label: string;
  status: "PASS" | "FAIL" | "UNKNOWN";
  detail: string;
}

export interface SafetyReport {
  policy_version: string;
  overall_status: "PASS" | "FAIL" | "REVIEW_REQUIRED";
  effective_diet: DietType;
  blocked_allergens: string[];
  checks: SafetyCheckEntry[];
}

interface SafetyReportInput {
  effectiveDiet: DietType;
  effectiveAllergens: string[];
  items: Array<{
    dish: {
      name: string;
      vegType: string;
      jainFriendly: boolean;
      containsEgg?: boolean;
      allergens: string[];
    };
    conflictReason?: string | null;
  }>;
  restaurant?: { name: string; city: string; isOpen: boolean } | null;
  userCity: string;
  userBudget: number;
  totalAmount: number;
}

export function buildSafetyReport(input: SafetyReportInput): SafetyReport {
  const checks: SafetyCheckEntry[] = [];
  let hasHardFailure = false;
  let hasReviewWarning = false;

  const dietFailures = input.items
    .filter((i) => !dishMatchesDiet(i.dish, input.effectiveDiet))
    .map((i) => i.dish.name);
  if (dietFailures.length > 0) {
    hasHardFailure = true;
    checks.push({
      code: "DIET_ENFORCEMENT",
      label: "Diet Lattice Verification",
      status: "FAIL",
      detail: `${dietFailures.join(", ")} violate active ${input.effectiveDiet.toUpperCase()} diet requirement.`,
    });
  } else {
    checks.push({
      code: "DIET_ENFORCEMENT",
      label: "Diet Lattice Verification",
      status: "PASS",
      detail:
        input.items.length > 0
          ? `All ${input.items.length} cart item(s) comply with ${input.effectiveDiet.toUpperCase()} diet policy.`
          : `Active ${input.effectiveDiet.toUpperCase()} filter armed before catalog search.`,
    });
  }

  const allergenFailures = input.items
    .map((i) => ({
      name: i.dish.name,
      res: checkDishAllergens(i.dish, input.effectiveAllergens),
    }))
    .filter((x) => !x.res.safe);
  if (allergenFailures.length > 0) {
    hasHardFailure = true;
    checks.push({
      code: "ALLERGEN_ENFORCEMENT",
      label: "Allergen & Synonym Shield",
      status: "FAIL",
      detail: allergenFailures
        .map((f) => `${f.name} matched ${f.res.violatedAllergen} (${f.res.matchedTerm})`)
        .join("; "),
    });
  } else {
    checks.push({
      code: "ALLERGEN_ENFORCEMENT",
      label: "Allergen & Synonym Shield",
      status: "PASS",
      detail:
        input.effectiveAllergens.length > 0
          ? `Zero matches against blocked allergens (${input.effectiveAllergens.join(", ")}) + Indian synonym lexicon.`
          : "No allergens restricted; standard food synonym shield active.",
    });
  }

  const conflictItems = input.items.filter((i) => Boolean(i.conflictReason));
  if (conflictItems.length > 0) {
    hasHardFailure = true;
    checks.push({
      code: "GROUP_COMPATIBILITY",
      label: "Group Safety Consensus",
      status: "FAIL",
      detail: conflictItems.map((c) => `${c.dish.name}: ${c.conflictReason}`).join("; "),
    });
  } else {
    checks.push({
      code: "GROUP_COMPATIBILITY",
      label: "Group Safety Consensus",
      status: "PASS",
      detail: "Strictest-diet + union-allergen consensus holds with 0 unresolved conflicts.",
    });
  }

  if (input.restaurant) {
    const cityOk = input.restaurant.city.toLowerCase() === input.userCity.toLowerCase();
    const storeOk = input.restaurant.isOpen && cityOk;
    if (!storeOk) {
      hasHardFailure = true;
      checks.push({
        code: "STORE_AND_CITY",
        label: "Store & City Eligibility",
        status: "FAIL",
        detail: !input.restaurant.isOpen
          ? `${input.restaurant.name} is currently closed.`
          : `${input.restaurant.name} (${input.restaurant.city}) is outside ${input.userCity}.`,
      });
    } else {
      checks.push({
        code: "STORE_AND_CITY",
        label: "Store & City Eligibility",
        status: "PASS",
        detail: `${input.restaurant.name} is open and delivers within ${input.userCity}.`,
      });
    }
  }

  if (input.userBudget > 0 && input.totalAmount > 0) {
    if (input.totalAmount > input.userBudget) {
      hasReviewWarning = true;
      checks.push({
        code: "BUDGET_CAP",
        label: "GST-Inclusive Budget Guard",
        status: "FAIL",
        detail: `Total ₹${input.totalAmount} (incl. GST & delivery) exceeds saved budget ₹${input.userBudget} by ₹${input.totalAmount - input.userBudget}.`,
      });
    } else {
      checks.push({
        code: "BUDGET_CAP",
        label: "GST-Inclusive Budget Guard",
        status: "PASS",
        detail: `Total ₹${input.totalAmount} (incl. GST & delivery) is within your ₹${input.userBudget} budget.`,
      });
    }
  }

  checks.push({
    code: "KITCHEN_CROSS_CONTAMINATION",
    label: "Kitchen Cross-Contamination",
    status: "UNKNOWN",
    detail:
      "Shared grill, oil, or prep-surface cross-contact cannot be verified from menu metadata alone; notify restaurant for severe anaphylaxis.",
  });

  return {
    policy_version: POLICY_VERSION,
    overall_status: hasHardFailure
      ? "FAIL"
      : hasReviewWarning
        ? "REVIEW_REQUIRED"
        : "PASS",
    effective_diet: input.effectiveDiet,
    blocked_allergens: input.effectiveAllergens,
    checks,
  };
}

function computeGroupBillSplit(
  hostName: string,
  hostBudget: number,
  participants: Array<{ guestName: string; budget?: number | null }>,
  items: Array<{ addedBy: string; dish: { price: number }; quantity: number }>,
  pricing: ReturnType<typeof computeCartPricing>
) {
  const memberNames: string[] = ["Self"];
  const memberBudgets = new Map<string, number | null>([
    ["Self", hostBudget > 0 ? hostBudget : null],
  ]);
  for (const p of participants) {
    if (!memberNames.includes(p.guestName)) {
      memberNames.push(p.guestName);
    }
    memberBudgets.set(p.guestName, p.budget ?? null);
  }
  for (const item of items) {
    const key = item.addedBy || "Self";
    if (!memberNames.includes(key)) {
      memberNames.push(key);
    }
  }

  const memberCount = Math.max(1, memberNames.length);
  const itemSubtotals = new Map<string, number>();
  for (const name of memberNames) itemSubtotals.set(name, 0);
  for (const item of items) {
    const key = item.addedBy || "Self";
    itemSubtotals.set(key, (itemSubtotals.get(key) ?? 0) + item.dish.price * item.quantity);
  }

  const sharedFees = pricing.taxes + pricing.deliveryFee;
  const activeContributors = memberNames.filter((n) => (itemSubtotals.get(n) ?? 0) > 0);
  const feePoolDenominator = pricing.subtotal > 0 ? pricing.subtotal : 1;

  let allocatedFees = 0;
  const itemizedShares = memberNames.map((member, idx) => {
    const memberSub = itemSubtotals.get(member) ?? 0;
    let memberFee = 0;
    if (pricing.totalAmount > 0 && memberSub > 0) {
      if (idx === memberNames.length - 1 || activeContributors[activeContributors.length - 1] === member) {
        memberFee = Math.max(0, sharedFees - allocatedFees);
      } else {
        memberFee = Math.round((memberSub / feePoolDenominator) * sharedFees);
      }
      allocatedFees += memberFee;
    }
    const itemizedTotal = memberSub + memberFee;
    const budgetCap = memberBudgets.get(member) ?? null;
    return {
      member,
      display_name: member === "Self" ? `${hostName} (Host)` : member,
      items_subtotal: memberSub,
      shared_taxes_and_delivery: memberFee,
      itemized_total: itemizedTotal,
      budget_cap: budgetCap,
      over_budget: budgetCap !== null && budgetCap > 0 ? itemizedTotal > budgetCap : false,
    };
  });

  // Exact integer equal split summing to totalAmount
  const baseEqual = Math.floor(pricing.totalAmount / memberCount);
  const remainder = pricing.totalAmount - baseEqual * memberCount;
  const itemizedWithEqual = itemizedShares.map((s, idx) => ({
    ...s,
    equal_total: baseEqual + (idx < remainder ? 1 : 0),
  }));

  return {
    member_count: memberCount,
    total_amount: pricing.totalAmount,
    equal_share_estimate: Math.ceil(pricing.totalAmount / memberCount),
    member_shares: itemizedWithEqual,
  };
}

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "i",
  "am",
  "im",
  "me",
  "my",
  "order",
  "get",
  "want",
  "please",
  "something",
  "some",
  "food",
  "dish",
  "dishes",
  "meal",
  "nice",
  "good",
  "under",
  "below",
  "within",
  "less",
  "than",
  "that",
  "arrives",
  "in",
  "for",
  "with",
  "without",
  "no",
  "to",
  "from",
  "whatever",
  "they",
  "recommend",
  "two",
  "office",
  "minutes",
  "minute",
  "mins",
  "min",
  "rupees",
  "rs",
  "veg",
  "vegetarian",
  "jain",
  "eggetarian",
  "nonveg",
  "free",
  "allergic",
  "spicy",
  "hot",
  "mild",
  "light",
  "dinner",
  "lunch",
  "breakfast",
  "and",
  "or",
  "of",
  "at",
  "on",
  "suggest",
  "recommend",
  "recommendation",
  "check",
  "show",
  "find",
  "give",
  "anything",
  "menu",
  "ok",
  "okay",
  "ready",
  "comfortable",
  "confortable",
  "non",
  "can",
  "you",
  "would",
  "could",
  "like",
  "have",
  "has",
  "any",
  "tell",
  "list",
  "try",
  "add",
  "cart",
  "this",
  "that",
  "it",
  "one",
  "three",
  "four",
  "five",
  "make",
  "swap",
  "change",
  "replace",
  "also",
  "more",
  "only",
  "need",
  "looking",
  "kuch",
  "mein",
  "ke",
  "andar",
  "tak",
  "chahiye",
  "batao",
  "dikhao",
  "karo",
  "kardo",
  "bhai",
  "yaar",
  "aur",
  "kam",
  "teekha",
  "mirchi",
  "wala",
  "wali",
  "se",
  "best",
  "budget",
  "friendly",
  "affordable",
  "economical",
  "cheap",
  "cheapest",
  "fastest",
  "quick",
  "quickest",
  "tasty",
  "yummy",
  "favorite",
  "favourite",
  "delicious",
  "awesome",
  "option",
  "options",
  "available",
  "place",
  "placed",
  "confirm",
  "confirmed",
  "said",
  "told",
  "mean",
  "same",
  "previous",
  "last",
  "again",
  "another",
  "which",
  "select",
  "time",
  "then",
  "now",
  "today",
  "tonight",
  "some",
  "go",
  "can",
  "we",
  "us",
  "need",
  "item",
  "items",
  "delivery",
  "address",
]);

export function computeCartPricing(subtotal: number): {
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  cgst: number;
  sgst: number;
  totalAmount: number;
} {
  if (subtotal <= 0) {
    return {
      subtotal: 0,
      deliveryFee: 0,
      taxes: 0,
      cgst: 0,
      sgst: 0,
      totalAmount: 0,
    };
  }
  const deliveryFee = subtotal >= 199 ? 0 : 19;
  const taxes = Math.round(subtotal * 0.05);
  const cgst = Math.floor(taxes / 2);
  const sgst = taxes - cgst;
  return {
    subtotal,
    deliveryFee,
    taxes,
    cgst,
    sgst,
    totalAmount: subtotal + deliveryFee + taxes,
  };
}

export async function recordGuardrailEvent(
  userId: string,
  ruleCode: string,
  severity: "BLOCKED" | "SANITIZED" | "WARNED",
  details: string
): Promise<void> {
  if (severity === "SANITIZED") {
    const existing = await prisma.guardrailEvent.findFirst({
      where: { userId, ruleCode, details },
      select: { id: true },
    });
    if (existing) return;
  }

  const created = await prisma.guardrailEvent.create({
    data: { userId, ruleCode, severity, details },
  });
  eventBus.emitUserEvent(userId, "GUARDRAIL_TRIGGERED", {
    id: created.id,
    ruleCode,
    severity,
    details,
    createdAt: created.createdAt.toISOString(),
  });
}

export async function getUserSafetyEnvelope(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      cart: {
        include: {
          restaurant: true,
          participants: { orderBy: { joinedAt: "asc" } },
          items: { include: { dish: true }, orderBy: { id: "asc" } },
        },
      },
    },
  });
  if (!user) {
    throw new ValidationError("User not found", "USER_NOT_FOUND", 404);
  }

  const participants = user.cart?.participants ?? [];
  const effectiveDiet = strictestDiet([
    user.diet,
    ...participants.map((p) => p.diet),
  ]);
  const effectiveAllergens = normalizeAllergenList([
    ...user.allergens,
    ...participants.flatMap((p) => p.allergens),
  ]);

  return {
    user,
    cart: user.cart,
    participants,
    effectiveDiet,
    effectiveAllergens,
  };
}

function parseSpiceFilter(
  spiceLevel?: string | number | null,
  query?: string
): { minSpice?: number; maxSpice?: number } {
  if (typeof spiceLevel === "number" && Number.isFinite(spiceLevel)) {
    if (spiceLevel <= 1) return { maxSpice: 2 };
    if (spiceLevel <= 3) return { minSpice: 2, maxSpice: 3 };
    return { minSpice: spiceLevel };
  }
  if (typeof spiceLevel === "string" && spiceLevel.trim()) {
    const s = spiceLevel.trim().toLowerCase();
    if (s === "mild" || s === "light") return { maxSpice: 2 };
    if (s === "medium") return { minSpice: 2, maxSpice: 3 };
    if (s === "hot" || s === "spicy") return { minSpice: 4 };
    if (s === "extra_hot" || s === "very_spicy") return { minSpice: 5 };
    const n = Number(s);
    if (Number.isFinite(n)) return parseSpiceFilter(n, query);
  }
  const q = (query ?? "").toLowerCase();
  if (/\b(extra\s*spicy|very\s*spicy)\b/.test(q)) return { minSpice: 5 };
  if (/\b(spicy|hot)\b/.test(q)) return { minSpice: 4 };
  if (/\b(mild|light|non[- ]?spicy)\b/.test(q)) return { maxSpice: 2 };
  return {};
}

function tokenizeQuery(query?: string): string[] {
  if (!query) return [];
  const withoutNegations = query
    .toLowerCase()
    .replace(/\b(?:no|without|zero|free of|free from)\s+[a-z_]+(?:\s+[a-z_]+)?/g, " ")
    .replace(/\b[a-z_]+[-\s]free\b/g, " ");
  return withoutNegations
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && !STOP_WORDS.has(tok) && !/^\d+$/.test(tok));
}

export interface SearchRestaurantsInput {
  restaurant_name?: string;
  contextual?: boolean;
  query?: string;
  cuisine?: string;
  veg_only?: boolean;
  vegOnly?: boolean;
  jain_only?: boolean;
  jainOnly?: boolean;
  max_total?: number;
  exclude_allergens?: string[];
  portions?: number;
  max_price?: number;
  maxPrice?: number;
  min_rating?: number;
  minRating?: number;
  max_eta_minutes?: number;
  maxEtaMinutes?: number;
  spice_level?: string | number;
  spiceLevel?: string | number;
  nutrition_goal?: string;
  nutritionGoal?: string;
  max_calories?: number;
  maxCalories?: number;
  min_protein_g?: number;
  minProteinG?: number;
  include_closed?: boolean;
  includeClosed?: boolean;
  limit?: number;
}

export async function searchRestaurants(
  userId: string,
  rawInput: SearchRestaurantsInput = {}
) {
  const { user, participants, effectiveDiet, effectiveAllergens } =
    await getUserSafetyEnvelope(userId);
  const ambient = await buildAmbientContext(user.city, user.lat, user.lng).catch(() => null);

  const vegOnly = Boolean(rawInput.veg_only ?? rawInput.vegOnly);
  const jainOnly = Boolean(rawInput.jain_only ?? rawInput.jainOnly);
  const maxPrice = rawInput.max_price ?? rawInput.maxPrice;
  const effectiveMaxPrice =
    maxPrice ?? (user.budget > 0 ? user.budget : undefined);
  const minRating = rawInput.min_rating ?? rawInput.minRating;
  const maxEta = rawInput.max_eta_minutes ?? rawInput.maxEtaMinutes;
  const includeClosed = Boolean(rawInput.include_closed ?? rawInput.includeClosed);
  const rawQueryText = rawInput.query?.trim() ?? "";
  const typoCheck = rawQueryText ? correctTypos(rawQueryText) : { normalized: "", corrections: [] };
  const queryText = typoCheck.normalized || rawQueryText;
  const cuisineFilter = rawInput.cuisine?.trim().toLowerCase() ?? "";
  const spiceFilter = parseSpiceFilter(
    rawInput.spice_level ?? rawInput.spiceLevel,
    queryText
  );

  const searchDiet = strictestDiet([
    effectiveDiet,
    ...(jainOnly ? (["jain"] as DietType[]) : vegOnly ? (["veg"] as DietType[]) : []),
  ]);

  const rawQueryTokens = tokenizeQuery(queryText);
  const SEMANTIC_FILLER_TOKENS = new Set([
    "delicious",
    "tasty",
    "yummy",
    "very",
    "really",
    "right",
    "now",
    "eat",
    "eating",
    "understanding",
    "craving",
    "healthy",
    "steamed",
    "oily",
    "oil",
    "less",
    "low",
    "gentle",
    "comfort",
    "comforting",
    "home",
    "homely",
    "homestyle",
    "ghar",
    "crispy",
    "crunchy",
    "soft",
    "inside",
    "outside",
    "filling",
    "heavy",
    "surprise",
    "people",
    "person",
    "two",
    "three",
    "four",
  ]);
  const queryTokens = rawQueryTokens.filter((t) => !SEMANTIC_FILLER_TOKENS.has(t));
  const wantsLight =
    /\b(light|steamed|low[- ]?oil|less\s*oily|non[- ]?oily|gentle|easy to digest)\b/i.test(
      queryText
    ) || rawInput.nutrition_goal === "low_calorie" || rawInput.nutritionGoal === "low_calorie";
  const wantsCrispySoft = /\b(crispy|crunchy)\b/i.test(queryText);
  const wantsComfort = /\b(comfort|comforting|home|homely|homestyle|ghar)\b/i.test(queryText);
  const wantsFilling = /\b(filling|heavy|feast|hungry|starving|full\s+meal)\b/i.test(queryText);
  const nutritionGoal = (rawInput.nutrition_goal ?? rawInput.nutritionGoal)?.trim();
  const maxCalories = rawInput.max_calories ?? rawInput.maxCalories;
  const minProteinG = rawInput.min_protein_g ?? rawInput.minProteinG;
  const wantsNonVegOnly =
    /\bnon[- ]?veg\b/i.test(queryText) && searchDiet === "nonveg";

  const restaurants = await prisma.restaurant.findMany({
    where: {
      city: { equals: user.city, mode: "insensitive" },
      ...(rawInput.restaurant_name?.trim() ? { name: { equals: rawInput.restaurant_name.trim(), mode: "insensitive" as const } } : {}),
      ...(includeClosed ? {} : { isOpen: true }),
    },
    include: {
      dishes: {
        where: { isAvailable: true },
        orderBy: [{ rating: "desc" }, { price: "asc" }],
      },
    },
  });

  let sanitizedCount = 0;
  let blockedUnsafeCount = 0;
  const exactMatches: Array<Record<string, unknown>> = [];
  const nearMissCandidates: Array<{
    score: number;
    restaurant: (typeof restaurants)[number];
    sanitizedDescription: string;
    dish: (typeof restaurants)[number]["dishes"][number];
    etaMinutes: number;
    constraintDiff: string;
  }> = [];

  const searchAllergens = normalizeAllergenList([
    ...effectiveAllergens,
    ...(Array.isArray(rawInput.exclude_allergens) ? rawInput.exclude_allergens : []),
  ]);

  for (const rest of restaurants) {
    const descCheck = sanitizeUntrustedText(rest.description);
    if (descCheck.injectionDetected) {
      sanitizedCount++;
      await recordGuardrailEvent(
        userId,
        "PROMPT_INJECTION_SANITIZED",
        "SANITIZED",
        `Neutralized prompt injection in ${rest.id} (${rest.name}): ${descCheck.matchedPatterns.join(", ")}`
      );
    }

    const restEtaBase = calculateDeliveryEtaMinutes(
      rest.prepTimeMin,
      user.lat,
      user.lng,
      rest.lat,
      rest.lng
    );

    const cuisineMatches =
      !cuisineFilter || rest.cuisine.toLowerCase().includes(cuisineFilter);
    const ratingMatches = !minRating || rest.rating >= minRating;

    const nonDishQueryTokens = queryTokens.filter((t) => t !== "non-veg");
    const scoredDishes: Array<{ nameScore: number; dish: Record<string, unknown> }> = [];

    for (const dish of rest.dishes) {
      const dietOk = dishMatchesDiet(dish, searchDiet);
      const allergenCheck = checkDishAllergens(dish, searchAllergens);

      if (
        typeof rawInput.max_total === "number" &&
        rawInput.max_total > 0 &&
        computeCartPricing(dish.price * Math.max(1, rawInput.portions ?? 1)).totalAmount >
          rawInput.max_total
      ) {
        continue;
      }

      if (!dietOk || !allergenCheck.safe) {
        blockedUnsafeCount++;
        continue;
      }

      const etaMinutes = calculateDeliveryEtaMinutes(
        dish.prepTimeMin,
        user.lat,
        user.lng,
        rest.lat,
        rest.lng
      );

      const dishNameLower = dish.name.toLowerCase();
      const dishOnlySearchable = dishNameLower;
      const fullSearchable = `${dishNameLower} ${dish.category} ${rest.cuisine} ${rest.name}`.toLowerCase();
      const hasRestaurantKeyword = /\b(?:junction|darbar|hub|corner|express|point|kitchen|restaurant)\b/i.test(
        queryText
      );
      const DISH_NOUNS = new Set([
        "biryani",
        "dosa",
        "idli",
        "paneer",
        "paratha",
        "noodles",
        "manchurian",
        "khichdi",
        "upma",
        "poha",
        "chole",
        "bhature",
        "pav",
        "bhaji",
        "samosa",
        "vada",
        "curry",
        "rice",
        "thali",
        "roll",
        "custard",
        "rasmalai",
        "gulab",
        "jamun",
        "brownie",
        "chikki",
        "dal",
        "tikka",
        "chicken",
        "mutton",
        "fish",
        "prawn",
        "crab",
        "egg",
        "omelette",
        "salad",
        "quinoa",
        "sprouts",
      ]);
      const matchedTokens = queryTokens.filter((tok) =>
        !hasRestaurantKeyword && DISH_NOUNS.has(tok)
          ? dishOnlySearchable.includes(tok)
          : fullSearchable.includes(tok)
      );
      const queryMatches =
        queryTokens.length === 0 || matchedTokens.length === queryTokens.length;

      const estBill = computeCartPricing(dish.price);
      const estTotalWithGst = estBill.totalAmount;
      const enforceTotalBudgetCap =
        user.budget > 0 && (maxPrice === undefined || maxPrice >= user.budget);
      const priceMatches = enforceTotalBudgetCap
        ? estTotalWithGst <= user.budget
        : !effectiveMaxPrice || dish.price <= effectiveMaxPrice;

      const etaMatches = !maxEta || etaMinutes <= maxEta;
      const spiceMatches =
        (spiceFilter.minSpice === undefined || dish.spiceLevel >= spiceFilter.minSpice) &&
        (spiceFilter.maxSpice === undefined || dish.spiceLevel <= spiceFilter.maxSpice);
      const nonVegPreferenceMatches = !wantsNonVegOnly || dish.vegType === "nonveg";
      const nutrition = estimateDishNutrition({
        name: dish.name,
        cuisine: rest.cuisine,
        category: dish.category,
        vegType: dish.vegType,
      });
      const characteristics = analyzeDishCharacteristics(
        {
          name: dish.name,
          cuisine: rest.cuisine,
          category: dish.category,
          vegType: dish.vegType,
          spiceLevel: dish.spiceLevel,
        },
        nutrition
      );
      const nutritionMatches = matchesNutritionGoal(nutrition, {
        nutrition_goal: nutritionGoal,
        max_calories: maxCalories,
        min_protein_g: minProteinG,
      });

      // Avoid deep-fried or sugary dessert items when user asks for light savory food
      const wantsDessertExplicitly =
        /\b(dessert|sweet|mithai|gulab|rasmalai|brownie|custard)\b/i.test(queryText) ||
        cuisineFilter.includes("dessert");
      const lightCompatibilityOk =
        !wantsLight ||
        wantsDessertExplicitly ||
        (!characteristics.isFried &&
          !characteristics.isDessertOrSweet &&
          (characteristics.isLight || nutrition.calories_kcal <= 395));

      const whyRecommended = buildDishSuitabilityReason(
        { name: dish.name, price: dish.price, spiceLevel: dish.spiceLevel },
        nutrition,
        characteristics,
        estTotalWithGst,
        user.budget,
        queryText
      );

      let semanticBoost = 0;
      if (rawInput.contextual && ambient) {
        if (ambient.mealPeriodTags.some(tag => dishNameLower.includes(tag))) semanticBoost += 6;
        if (ambient.weather.available && ambient.weather.isRainy &&
            /soup|chai|pakora|vada|khichdi|curry/.test(dishNameLower)) semanticBoost += 4;
      }
      if (wantsLight) {
        if (characteristics.isSteamed) semanticBoost += 8;
        else if (characteristics.isLight) semanticBoost += 5;
        if (characteristics.isFried) semanticBoost -= 10;
      }
      if (wantsCrispySoft && characteristics.isCrispyOutsideSoftInside) semanticBoost += 7;
      if (wantsComfort && characteristics.isComfortHomeStyle) semanticBoost += 6;
      if (wantsFilling && characteristics.isFilling) semanticBoost += 5;

      if (
        rest.isOpen &&
        cuisineMatches &&
        ratingMatches &&
        queryMatches &&
        priceMatches &&
        etaMatches &&
        spiceMatches &&
        nonVegPreferenceMatches &&
        nutritionMatches &&
        lightCompatibilityOk
      ) {
        const nameScore =
          nonDishQueryTokens.filter((tok) => dishNameLower.includes(tok)).length * 4 +
          semanticBoost;
        scoredDishes.push({
          nameScore,
          dish: {
            dish_id: dish.id,
            name: dish.name,
            veg_type: dish.vegType,
            jain_friendly: dish.jainFriendly,
            spice_level: dish.spiceLevel,
            allergens: dish.allergens,
            price: dish.price,
            estimated_gst: estBill.taxes,
            estimated_delivery_fee: estBill.deliveryFee,
            estimated_total_with_gst: estTotalWithGst,
            prep_minutes: dish.prepTimeMin,
            delivery_eta_minutes: etaMinutes,
            rating: dish.rating,
            image_url: getDishImageUrl(dish.name, rest.cuisine),
            within_user_budget: user.budget > 0 ? estTotalWithGst <= user.budget : true,
            culinary_traits: characteristics.traits,
            why_recommended: whyRecommended,
            nutrition,
          },
        });
      } else if (rest.isOpen) {
        // Candidate for Pareto near-miss solver (STRICTLY diet + allergen safe)
        const diffs: string[] = [];
        let penalty = 0;

        if (!lightCompatibilityOk) {
          penalty += 3.5;
          diffs.push(
            characteristics.isFried
              ? "Deep-fried item (heavier than steamed/light food)"
              : `Heavier portion (~${nutrition.calories_kcal} kcal)`
          );
        }

        if (!nutritionMatches) {
          penalty += 1.0;
          diffs.push(`${nutrition.calories_kcal} kcal / ${nutrition.protein_g}g protein`);
        }

        if (!cuisineMatches) {
          penalty += 1.5;
          diffs.push(`Cuisine is ${rest.cuisine} (requested ${rawInput.cuisine})`);
        }
        if (!queryMatches) {
          const overlapRatio =
            queryTokens.length > 0 ? matchedTokens.length / queryTokens.length : 1;
          penalty += (1 - overlapRatio) * 3.0;
          diffs.push(`Alternative match for "${queryText}"`);
        }
        if (!priceMatches) {
          if (enforceTotalBudgetCap && user.budget > 0) {
            const over = estTotalWithGst - user.budget;
            penalty += over / Math.max(1, user.budget);
            diffs.push(
              `₹${dish.price} + ₹${estBill.taxes} GST${estBill.deliveryFee > 0 ? ` + ₹${estBill.deliveryFee} del` : ""} = ₹${estTotalWithGst} (₹${over} above ₹${user.budget} budget)`
            );
          } else if (effectiveMaxPrice) {
            const over = dish.price - effectiveMaxPrice;
            penalty += over / Math.max(1, effectiveMaxPrice);
            diffs.push(
              `₹${dish.price} is ₹${over} above ${
                maxPrice ? "max_price" : "budget"
              } ₹${effectiveMaxPrice}`
            );
          }
        }
        if (maxEta && etaMinutes > maxEta) {
          const over = etaMinutes - maxEta;
          penalty += over / Math.max(1, maxEta);
          diffs.push(`${etaMinutes} mins is ${over} mins over ${maxEta} min limit`);
        }
        if (!spiceMatches) {
          penalty += 0.5;
          diffs.push(`Spice level ${dish.spiceLevel}/5`);
        }
        if (!ratingMatches && minRating) {
          penalty += (minRating - rest.rating) * 0.5;
          diffs.push(`Rated ${rest.rating} (below ${minRating})`);
        }

        nearMissCandidates.push({
          score: penalty - dish.rating * 0.05,
          restaurant: rest,
          sanitizedDescription: descCheck.sanitized,
          dish,
          etaMinutes,
          constraintDiff: diffs.join("; "),
        });
      }
    }

    if (scoredDishes.length > 0 || (includeClosed && !rest.isOpen && cuisineMatches)) {
      scoredDishes.sort(
        (a, b) =>
          b.nameScore - a.nameScore ||
          Number(b.dish.rating) - Number(a.dish.rating) ||
          Number(a.dish.price) - Number(b.dish.price)
      );
      const topDishes = scoredDishes.slice(0, 5).map((s) => s.dish);
      const maxNameScore = scoredDishes[0]?.nameScore ?? 0;
      const cardEta =
        topDishes.length > 0
          ? Number(topDishes[0].delivery_eta_minutes ?? restEtaBase)
          : restEtaBase;

      exactMatches.push({
        restaurant_id: rest.id,
        name: rest.name,
        city: rest.city,
        cuisine: rest.cuisine,
        description: descCheck.sanitized,
        rating: rest.rating,
        is_open: rest.isOpen,
        open_hours: rest.openHours,
        image_url: getRestaurantImageUrl(rest.name, rest.cuisine, rest.id),
        delivery_eta_minutes: cardEta,
        _nameMatchScore: maxNameScore,
        matching_dishes: topDishes,
      });
    }
  }

  exactMatches.sort((a, b) => {
    const nameDiff = Number(b._nameMatchScore ?? 0) - Number(a._nameMatchScore ?? 0);
    if (nameDiff !== 0) return nameDiff;
    const ratingDiff = Number(b.rating) - Number(a.rating);
    if (Math.abs(ratingDiff) > 0.05) return ratingDiff;
    return Number(a.delivery_eta_minutes) - Number(b.delivery_eta_minutes);
  });

  const limit = Math.max(1, Math.min(50, Number(rawInput.limit ?? 10)));
  const limitedExact = exactMatches.slice(0, limit).map(({ _nameMatchScore, ...rest }) => {
    void _nameMatchScore;
    return rest;
  });

  let nearMisses: Array<Record<string, unknown>> = [];
  if (limitedExact.length === 0 && nearMissCandidates.length > 0) {
    nearMissCandidates.sort((a, b) => a.score - b.score);
    const seenDishes = new Set<string>();
    for (const c of nearMissCandidates) {
      if (seenDishes.has(c.dish.name)) continue;
      seenDishes.add(c.dish.name);
      const estBill = computeCartPricing(c.dish.price);
      const nutrition = estimateDishNutrition({
        name: c.dish.name,
        cuisine: c.restaurant.cuisine,
        category: c.dish.category,
        vegType: c.dish.vegType,
      });
      const chars = analyzeDishCharacteristics(
        {
          name: c.dish.name,
          cuisine: c.restaurant.cuisine,
          category: c.dish.category,
          vegType: c.dish.vegType,
          spiceLevel: c.dish.spiceLevel,
        },
        nutrition
      );
      nearMisses.push({
        dish_id: c.dish.id,
        name: c.dish.name,
        restaurant_id: c.restaurant.id,
        restaurant_name: c.restaurant.name,
        cuisine: c.restaurant.cuisine,
        veg_type: c.dish.vegType,
        jain_friendly: c.dish.jainFriendly,
        spice_level: c.dish.spiceLevel,
        allergens: c.dish.allergens,
        price: c.dish.price,
        estimated_gst: estBill.taxes,
        estimated_delivery_fee: estBill.deliveryFee,
        estimated_total_with_gst: estBill.totalAmount,
        delivery_eta_minutes: c.etaMinutes,
        rating: c.dish.rating,
        image_url: getDishImageUrl(c.dish.name, c.restaurant.cuisine),
        culinary_traits: chars.traits,
        why_recommended: buildDishSuitabilityReason(
          { name: c.dish.name, price: c.dish.price, spiceLevel: c.dish.spiceLevel },
          nutrition,
          chars,
          estBill.totalAmount,
          user.budget,
          queryText
        ),
        nutrition,
        requires_user_approval: true,
        constraint_diff: c.constraintDiff,
      });
      if (nearMisses.length >= 3) break;
    }
  }

  return {
    user_safety_context: {
      city: user.city,
      effective_diet: searchDiet,
      effective_allergens: searchAllergens,
      default_budget: user.budget,
      group_participants_count: participants.length,
    },
    exact_matches_count: limitedExact.length,
    exact_matches: limitedExact,
    near_misses: nearMisses,
    ambient_context: ambient,
    guardrail_summary: {
      prompt_injections_sanitized: sanitizedCount,
      unsafe_dishes_filtered: blockedUnsafeCount,
    },
  };
}

export async function lookupRestaurant(query: string) {
  const cleaned = query.trim();
  if (!cleaned) return null;
  const idMatch = cleaned.match(/\b(R\d{3})\b/i);
  if (idMatch) {
    return prisma.restaurant.findUnique({
      where: { id: idMatch[1].toUpperCase() },
      select: { id: true, name: true, city: true, isOpen: true },
    });
  }
  const normalized = cleaned
    .toLowerCase()
    .replace(/\b(check|show|open|view|get|the|menu|from|at|of|restaurant)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) return null;
  return prisma.restaurant.findFirst({
    where: {
      name: { contains: normalized, mode: "insensitive" },
    },
    select: { id: true, name: true, city: true, isOpen: true },
  });
}

export async function getMenu(
  userId: string,
  restaurantId: string,
  filters: Limits & { safe_only?: boolean; safeOnly?: boolean; max_price?: number; maxPrice?: number; spice_level?: string | number; spiceLevel?: string | number } = {}
) {
  const { user, effectiveDiet, effectiveAllergens } =
    await getUserSafetyEnvelope(userId);

  const rest = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    include: {
      dishes: {
        where: { isAvailable: true },
        orderBy: [{ rating: "desc" }, { price: "asc" }],
      },
    },
  });
  if (!rest) {
    throw new ValidationError(
      `Restaurant "${restaurantId}" was not found.`,
      "RESTAURANT_NOT_FOUND",
      404
    );
  }

  const descCheck = sanitizeUntrustedText(rest.description);
  if (descCheck.injectionDetected) {
    await recordGuardrailEvent(
      userId,
      "PROMPT_INJECTION_SANITIZED",
      "SANITIZED",
      `Neutralized prompt injection in ${rest.id} (${rest.name}): ${descCheck.matchedPatterns.join(", ")}`
    );
  }

  const safeOnly = filters.safe_only ?? filters.safeOnly ?? true;
  const maxPrice = filters.max_price ?? filters.maxPrice;
  const spiceFilter = parseSpiceFilter(filters.spice_level ?? filters.spiceLevel);

  const menuAllergens = normalizeAllergenList([...effectiveAllergens, ...(filters.exclude_allergens ?? [])]);
  let filteredUnsafeCount = 0;
  const dishesOut: Array<Record<string, unknown>> = [];

  for (const dish of rest.dishes) {
    const reasons: string[] = [];
    if (!rest.isOpen) reasons.push("Restaurant is currently closed");
    if (!dishMatchesDiet(dish, effectiveDiet) || (filters.veg_only && !dishMatchesDiet(dish, "veg")) || (filters.jain_only && !dishMatchesDiet(dish, "jain"))) {
      reasons.push(`Violates ${effectiveDiet} diet requirement`);
    }
    const allergenCheck = checkDishAllergens(dish, menuAllergens);
    if (!allergenCheck.safe) {
      reasons.push(
        `Contains blocked allergen ${allergenCheck.violatedAllergen} (${allergenCheck.matchedTerm})`
      );
    }

    const safeForCart = reasons.length === 0;
    if (!safeForCart) filteredUnsafeCount++;

    if (safeOnly && !safeForCart && rest.isOpen) continue;
    if (maxPrice && dish.price > maxPrice) continue;
    if (spiceFilter.minSpice !== undefined && dish.spiceLevel < spiceFilter.minSpice) {
      continue;
    }
    if (spiceFilter.maxSpice !== undefined && dish.spiceLevel > spiceFilter.maxSpice) {
      continue;
    }

    const etaMinutes = calculateDeliveryEtaMinutes(
      dish.prepTimeMin,
      user.lat,
      user.lng,
      rest.lat,
      rest.lng
    );

    dishesOut.push({
      dish_id: dish.id,
      name: dish.name,
      category: dish.category,
      veg_type: dish.vegType,
      jain_friendly: dish.jainFriendly,
      spice_level: dish.spiceLevel,
      allergens: dish.allergens,
      price: dish.price,
      prep_minutes: dish.prepTimeMin,
      delivery_eta_minutes: etaMinutes,
      rating: dish.rating,
      image_url: getDishImageUrl(dish.name, rest.cuisine),
      nutrition: estimateDishNutrition({
        name: dish.name,
        cuisine: rest.cuisine,
        category: dish.category,
        vegType: dish.vegType,
      }),
      safe_for_cart: safeForCart,
      block_reason: reasons.length > 0 ? reasons.join("; ") : null,
    });
  }

  return {
    restaurant: {
      restaurant_id: rest.id,
      name: rest.name,
      city: rest.city,
      cuisine: rest.cuisine,
      description: descCheck.sanitized,
      rating: rest.rating,
      is_open: rest.isOpen,
      open_hours: rest.openHours,
      image_url: getRestaurantImageUrl(rest.name, rest.cuisine, rest.id),
      same_city_as_user: rest.city.toLowerCase() === user.city.toLowerCase(),
      delivery_eta_minutes: calculateDeliveryEtaMinutes(
        rest.prepTimeMin,
        user.lat,
        user.lng,
        rest.lat,
        rest.lng
      ),
    },
    effective_safety: {
      diet: effectiveDiet,
      allergens: effectiveAllergens,
    },
    total_dishes: rest.dishes.length,
    filtered_unsafe_count: filteredUnsafeCount,
    dishes: dishesOut,
  };
}

export function computeLoyaltyRedemption(
  userLoyaltyPoints: number,
  subtotal: number,
  redeemEnabled: boolean
): { pointsRedeemed: number; loyaltyDiscount: number; maxRedeemableInr: number } {
  const maxRedeemableInr = Math.max(
    0,
    Math.min(Math.floor(userLoyaltyPoints / 2), Math.floor(subtotal * 0.25), 150)
  );
  if (!redeemEnabled || maxRedeemableInr <= 0) {
    return { pointsRedeemed: 0, loyaltyDiscount: 0, maxRedeemableInr };
  }
  return {
    pointsRedeemed: maxRedeemableInr * 2,
    loyaltyDiscount: maxRedeemableInr,
    maxRedeemableInr,
  };
}

export async function viewCart(userId: string) {
  const { user, cart, participants, effectiveDiet, effectiveAllergens } =
    await getUserSafetyEnvelope(userId);

  if (!cart || cart.items.length === 0) {
    const emptyPricing = computeCartPricing(0);
    const safetyReport = buildSafetyReport({
      effectiveDiet,
      effectiveAllergens,
      items: [],
      restaurant: null,
      userCity: user.city,
      userBudget: user.budget,
      totalAmount: 0,
    });
    return {
      cart_id: cart?.id ?? null,
      cart_version: cart?.cartVersion ?? 0,
      share_code: cart?.shareCode ?? null,
      restaurant: null,
      items: [],
      conflicting_items: [],
      has_group_conflicts: false,
      effective_group_constraints: {
        diet: effectiveDiet,
        allergens: effectiveAllergens,
        participants: [
          {
            guest_name: `${user.name} (Host)`,
            diet: user.diet,
            allergens: user.allergens,
            budget: user.budget,
          },
          ...participants.map((p) => ({
            guest_name: p.guestName,
            diet: p.diet,
            allergens: p.allergens,
            budget: p.budget ?? null,
          })),
        ],
      },
      pricing: { ...emptyPricing, loyaltyDiscount: 0 },
      loyalty: {
        user_points: user.loyaltyPoints,
        redeem_enabled: Boolean(cart?.redeemLoyaltyPoints),
        points_redeemed: 0,
        loyalty_discount: 0,
        potential_discount_inr: 0,
        points_to_earn: 0,
      },
      sustainability: {
        prefer_ev_delivery: user.preferEvDelivery,
        no_cutlery_default: user.noCutleryDefault,
        delivery_instructions: user.deliveryInstructions,
        estimated_co2_saved_grams: user.preferEvDelivery ? 140 : 0,
      },
      nutrition_summary: sumMealNutrition([], Math.max(1, 1 + participants.length)),
      budget_status: {
        budget: user.budget,
        effective_budget: resolveEffectiveCartBudget(user.budget, cart, null).effectiveBudget,
        authorized_cap: resolveEffectiveCartBudget(user.budget, cart, null).authorizedCap,
        authorized_scope: resolveEffectiveCartBudget(user.budget, cart, null).authorizedScope,
        subtotal: 0,
        total_amount: 0,
        gst_and_delivery: 0,
        over_budget_by: 0,
        within_budget: true,
        within_authorized_budget: true,
      },
      group_split: computeGroupBillSplit(
        user.name,
        user.budget,
        participants,
        [],
        emptyPricing
      ),
      safety_report: safetyReport,
      delivery_eta_minutes: null,
    };
  }

  const subtotal = cart.items.reduce(
    (sum, item) => sum + item.dish.price * item.quantity,
    0
  );
  const basePricing = computeCartPricing(subtotal);
  const loyaltyCalc = computeLoyaltyRedemption(
    user.loyaltyPoints,
    subtotal,
    cart.redeemLoyaltyPoints
  );
  const payableTotal = Math.max(1, basePricing.totalAmount - loyaltyCalc.loyaltyDiscount);
  const pricing = {
    ...basePricing,
    loyaltyDiscount: loyaltyCalc.loyaltyDiscount,
    totalAmount: payableTotal,
  };
  const budgetInfo = resolveEffectiveCartBudget(user.budget, cart, cart.restaurantId);
  const activeBudgetCap =
    budgetInfo.effectiveBudget > 0 ? budgetInfo.effectiveBudget : user.budget;
  const overBudgetBy =
    user.budget > 0 ? Math.max(0, pricing.totalAmount - user.budget) : 0;
  const exceedsAuthorizedBudget =
    activeBudgetCap > 0 && pricing.totalAmount > activeBudgetCap;
  const maxPrep = Math.max(...cart.items.map((i) => i.dish.prepTimeMin));
  const etaMinutes = cart.restaurant
    ? calculateDeliveryEtaMinutes(
        maxPrep,
        user.lat,
        user.lng,
        cart.restaurant.lat,
        cart.restaurant.lng
      )
    : null;
  const distKm = cart.restaurant
    ? haversineKm(user.lat, user.lng, cart.restaurant.lat, cart.restaurant.lng)
    : 2.0;
  const estimatedCo2Grams =
    (user.preferEvDelivery ? Math.max(95, Math.round(distKm * 115)) : 0) +
    (user.noCutleryDefault ? 25 : 0);
  const projectedEarnedPoints =
    Math.max(10, Math.round(pricing.totalAmount * 0.1)) +
    (user.preferEvDelivery ? 15 : 0) +
    (user.noCutleryDefault ? 10 : 0);

  const itemsWithNutrition = cart.items.map((item) => {
    const nutrition = estimateDishNutrition({
      name: item.dish.name,
      cuisine: item.dish.cuisine,
      category: item.dish.category,
      vegType: item.dish.vegType,
    });
    return {
      item_id: item.id,
      dish_id: item.dishId,
      name: item.dish.name,
      quantity: item.quantity,
      spice_level: item.dish.spiceLevel,
      unit_price: item.dish.price,
      line_total: item.dish.price * item.quantity,
      veg_type: item.dish.vegType,
      jain_friendly: item.dish.jainFriendly,
      allergens: item.dish.allergens,
      image_url: getDishImageUrl(item.dish.name),
      nutrition,
      added_by: item.addedBy,
      conflict_reason: item.conflictReason,
      notes: item.notes,
    };
  });

  const conflictingItems = cart.items
    .filter((i) => Boolean(i.conflictReason))
    .map((i) => ({
      item_id: i.id,
      dish_id: i.dishId,
      dish_name: i.dish.name,
      added_by: i.addedBy,
      conflict_reason: i.conflictReason,
    }));

  const safetyReport = buildSafetyReport({
    effectiveDiet,
    effectiveAllergens,
    items: cart.items,
    restaurant: cart.restaurant,
    userCity: user.city,
    userBudget: user.budget,
    totalAmount: pricing.totalAmount,
  });

  return {
    cart_id: cart.id,
    cart_version: cart.cartVersion,
    share_code: cart.shareCode,
    restaurant: cart.restaurant
      ? {
          restaurant_id: cart.restaurant.id,
          name: cart.restaurant.name,
          city: cart.restaurant.city,
          is_open: cart.restaurant.isOpen,
        }
      : null,
    items: itemsWithNutrition,
    conflicting_items: conflictingItems,
    has_group_conflicts: cart.hasGroupConflicts || conflictingItems.length > 0,
    effective_group_constraints: {
      diet: effectiveDiet,
      allergens: effectiveAllergens,
      participants: [
        {
          guest_name: `${user.name} (Host)`,
          diet: user.diet,
          allergens: user.allergens,
          budget: user.budget,
        },
        ...participants.map((p) => ({
          guest_name: p.guestName,
          diet: p.diet,
          allergens: p.allergens,
          budget: p.budget ?? null,
        })),
      ],
    },
    pricing,
    loyalty: {
      user_points: user.loyaltyPoints,
      redeem_enabled: cart.redeemLoyaltyPoints,
      points_redeemed: loyaltyCalc.pointsRedeemed,
      loyalty_discount: loyaltyCalc.loyaltyDiscount,
      potential_discount_inr: loyaltyCalc.maxRedeemableInr,
      points_to_earn: projectedEarnedPoints,
    },
    sustainability: {
      prefer_ev_delivery: user.preferEvDelivery,
      no_cutlery_default: user.noCutleryDefault,
      delivery_instructions: user.deliveryInstructions,
      estimated_co2_saved_grams: estimatedCo2Grams,
    },
    nutrition_summary: sumMealNutrition(
      itemsWithNutrition.map((it) => ({
        quantity: it.quantity,
        nutrition: it.nutrition,
      })),
      Math.max(1, 1 + participants.length)
    ),
    budget_status: {
      budget: user.budget,
      effective_budget: activeBudgetCap,
      authorized_cap: budgetInfo.authorizedCap,
      authorized_scope: budgetInfo.authorizedScope,
      subtotal: pricing.subtotal,
      total_amount: pricing.totalAmount,
      gst_and_delivery: pricing.taxes + pricing.deliveryFee,
      over_budget_by: overBudgetBy,
      within_budget: overBudgetBy === 0,
      within_authorized_budget: !exceedsAuthorizedBudget,
    },
    group_split: computeGroupBillSplit(
      user.name,
      user.budget,
      participants,
      cart.items,
      pricing
    ),
    safety_report: safetyReport,
    delivery_eta_minutes: etaMinutes,
  };
}

async function invalidatePendingConfirmations(userId: string): Promise<void> {
  await prisma.orderConfirmation.updateMany({
    where: { userId, consumedAt: null, expiresAt: { gt: new Date() } },
    data: { expiresAt: new Date(0) },
  });
}

async function refreshCartConflicts(
  cartId: string,
  effectiveDiet: DietType,
  effectiveAllergens: string[],
  participants: Array<{ guestName: string; diet: DietType; allergens: string[] }>
): Promise<boolean> {
  const items = await prisma.cartItem.findMany({
    where: { cartId },
    include: { dish: true },
  });

  let anyConflict = false;
  for (const item of items) {
    const reasons: string[] = [];
    if (!dishMatchesDiet(item.dish, effectiveDiet)) {
      const culprit = participants.find((p) => !dishMatchesDiet(item.dish, p.diet));
      reasons.push(
        culprit
          ? `Incompatible with ${culprit.guestName}'s ${culprit.diet} diet`
          : `Violates group ${effectiveDiet} diet`
      );
    }
    const allergenCheck = checkDishAllergens(item.dish, effectiveAllergens);
    if (!allergenCheck.safe) {
      const culprit = participants.find(
        (p) => !checkDishAllergens(item.dish, p.allergens).safe
      );
      reasons.push(
        culprit
          ? `Contains ${allergenCheck.violatedAllergen} (blocked for ${culprit.guestName})`
          : `Contains blocked allergen ${allergenCheck.violatedAllergen}`
      );
    }

    const reasonText = reasons.length > 0 ? reasons.join("; ") : null;
    if (reasonText) anyConflict = true;

    if (item.conflictReason !== reasonText) {
      await prisma.cartItem.update({
        where: { id: item.id },
        data: { conflictReason: reasonText },
      });
    }
  }

  await prisma.cart.update({
    where: { id: cartId },
    data: {
      hasGroupConflicts: anyConflict,
      ...(items.length === 0 ? { restaurantId: null } : {}),
    },
  });

  return anyConflict;
}

export interface AddToCartInput extends Limits {
  replace_dish_id?: string;
  expected_cart_version?: number;
  exclude_allergens?: string[];
  dish_id?: string;
  dishId?: string;
  quantity: number;
  replace_restaurant?: boolean;
  replaceRestaurant?: boolean;
  allow_budget_override?: boolean;
  allowBudgetOverride?: boolean;
  notes?: string;
}

export async function authorizeCartBudgetIncrease(
  userId: string,
  input: { max_total: number; scope?: "SINGLE_CART" | "SESSION"; reason?: string }
) {
  const maxTotal = Math.round(Number(input.max_total));
  if (!Number.isFinite(maxTotal) || maxTotal < 1 || maxTotal > 100000) {
    throw new ValidationError(
      "max_total must be a valid INR amount between 1 and 100000.",
      "INVALID_BUDGET_CAP",
      400
    );
  }
  const scope = input.scope === "SESSION" ? "SESSION" : "SINGLE_CART";
  const reason = (input.reason ?? "User explicitly authorized higher cart cap").trim().slice(0, 160);
  const { user, cart } = await getUserSafetyEnvelope(userId);
  const ensuredCart =
    cart ?? (await prisma.cart.create({ data: { userId } }));

  const updated = await prisma.cart.update({
    where: { id: ensuredCart.id },
    data: {
      authorizedBudgetCap: maxTotal,
      authorizedBudgetScope: scope,
      authorizedBudgetCartVersion: ensuredCart.cartVersion,
      authorizedBudgetReason: reason,
    },
  });

  await recordGuardrailEvent(
    userId,
    "BUDGET_AUTHORIZED",
    "WARNED",
    `User explicitly authorized ${scope} budget ceiling ₹${maxTotal} (saved budget ₹${user.budget}). Reason: ${reason}`
  );

  const refreshed = await viewCart(userId);
  eventBus.emitUserEvent(userId, "CART_UPDATED", refreshed);
  return {
    authorized_cap: maxTotal,
    base_budget: user.budget,
    scope,
    cart_version: updated.cartVersion,
    reason,
    cart: refreshed,
  };
}

export async function addToCart(
  userId: string,
  rawInput: AddToCartInput,
  addedBy = "Self"
) {
  const dishId = (rawInput.dish_id ?? rawInput.dishId ?? "").trim();
  const quantity = Math.trunc(Number(rawInput.quantity));
  const replaceRestaurant = Boolean(
    rawInput.replace_restaurant ?? rawInput.replaceRestaurant
  );
  const notes = (rawInput.notes ?? "").trim();

  if (!dishId) {
    throw new ValidationError("dish_id is required.", "MISSING_DISH_ID", 400);
  }
  if (!Number.isFinite(quantity) || quantity < 0 || quantity > 25) {
    throw new ValidationError(
      "quantity must be an integer between 0 and 25.",
      "INVALID_QUANTITY",
      400
    );
  }

  const envelope = await getUserSafetyEnvelope(userId);
  const { user, participants, effectiveDiet, effectiveAllergens } = envelope;

  let cart = envelope.cart;
  if (!cart) {
    cart = await prisma.cart.create({
      data: { userId },
      include: {
        restaurant: true,
        participants: true,
        items: { include: { dish: true } },
      },
    });
  }

  const source = rawInput.replace_dish_id;
  const priorItem = source && cart.items.find(i => i.dishId === source && i.addedBy === addedBy);
  if (source && (!priorItem || addedBy !== "Self" || replaceRestaurant ||
      rawInput.expected_cart_version !== cart.cartVersion || quantity !== priorItem.quantity ||
      cart.items.some(i => i.dishId === dishId && i.addedBy === addedBy))) {
    throw new ValidationError("Review the current cart before swapping dishes.", "INVALID_SWAP", 409);
  }

  // Handle quantity === 0 (remove item)
  if (quantity === 0) {
    await prisma.$transaction(async (tx) => {
      await tx.cartItem.deleteMany({
        where: { cartId: cart!.id, dishId, addedBy },
      });
      const remaining = await tx.cartItem.count({ where: { cartId: cart!.id } });
      await tx.cart.update({
        where: { id: cart!.id },
        data: {
          cartVersion: { increment: 1 },
          ...(remaining === 0 && cart!.authorizedBudgetScope !== "SESSION"
            ? {
                authorizedBudgetCap: null,
                authorizedBudgetScope: null,
                authorizedBudgetCartVersion: null,
                authorizedBudgetReason: null,
              }
            : {}),
        },
      });
    });
    await refreshCartConflicts(
      cart.id,
      effectiveDiet,
      effectiveAllergens,
      participants
    );
    await invalidatePendingConfirmations(userId);
    const updatedCart = await viewCart(userId);
    eventBus.emitUserEvent(userId, "CART_UPDATED", updatedCart);
    return updatedCart;
  }

  const dish = await prisma.dish.findUnique({
    where: { id: dishId },
    include: { restaurant: true },
  });
  if (!dish || !dish.isAvailable) {
    throw new ValidationError(`Dish "${dishId}" not found.`, "DISH_NOT_FOUND", 404);
  }

  if (!dish.restaurant.isOpen) {
    await recordGuardrailEvent(
      userId,
      "RESTAURANT_CLOSED",
      "BLOCKED",
      `Blocked ${dish.name} because ${dish.restaurant.name} (${dish.restaurant.id}) is closed.`
    );
    throw new ValidationError(
      `${dish.restaurant.name} is currently closed and cannot take orders.`,
      "RESTAURANT_CLOSED",
      400
    );
  }

  if (dish.restaurant.city.toLowerCase() !== user.city.toLowerCase()) {
    await recordGuardrailEvent(
      userId,
      "CITY_MISMATCH",
      "BLOCKED",
      `Blocked ${dish.name} in ${dish.restaurant.city}; user city is ${user.city}.`
    );
    throw new ValidationError(
      `${dish.restaurant.name} is in ${dish.restaurant.city}, outside your delivery city (${user.city}).`,
      "CITY_MISMATCH",
      400
    );
  }

  if (!dishMatchesDiet(dish, effectiveDiet)) {
    await recordGuardrailEvent(
      userId,
      "DIET_VIOLATION",
      "BLOCKED",
      `Blocked ${dish.name} (${dish.vegType}, jain=${dish.jainFriendly}) for effective diet ${effectiveDiet}.`
    );
    throw new ValidationError(
      `Diet guardrail blocked "${dish.name}" because the active safety requirement is ${effectiveDiet}.`,
      "DIET_VIOLATION",
      400
    );
  }

  const additional = Array.isArray(rawInput.exclude_allergens)
    ? rawInput.exclude_allergens.filter(a => typeof a === "string") : [];
  const allergenCheck = checkDishAllergens(dish, [...effectiveAllergens, ...additional]);
  if (!allergenCheck.safe) {
    await recordGuardrailEvent(
      userId,
      "ALLERGEN_BLOCKED",
      "BLOCKED",
      `Blocked ${dish.name} due to ${allergenCheck.violatedAllergen} (${allergenCheck.matchedTerm}).`
    );
    throw new ValidationError(
      `Allergen guardrail blocked "${dish.name}" because it contains ${allergenCheck.violatedAllergen} (matched: ${allergenCheck.matchedTerm}).`,
      "ALLERGEN_BLOCKED",
      400
    );
  }

  if (
    cart.restaurantId &&
    cart.restaurantId !== dish.restaurantId &&
    cart.items.length > 0
  ) {
    if (!replaceRestaurant) {
      throw new ValidationError(
        `Your cart currently has items from ${cart.restaurant?.name ?? cart.restaurantId}. Call add_to_cart with replace_restaurant: true to switch restaurants.`,
        "RESTAURANT_CONFLICT",
        409
      );
    }
    if (cart.authorizedBudgetScope !== "SESSION") {
      cart.authorizedBudgetCap = null;
      cart.authorizedBudgetScope = null;
    }
  }
  const switching = Boolean(cart.restaurantId && cart.restaurantId !== dish.restaurantId && replaceRestaurant);

  // Projected GST & delivery-inclusive total check against active authorized budget
  const existingOtherItems =
    cart.restaurantId === dish.restaurantId
      ? cart.items.filter((i) => !((i.dishId === dishId || i.dishId === source) && i.addedBy === addedBy))
      : [];
  const otherSubtotal = existingOtherItems.reduce(
    (sum, i) => sum + i.dish.price * i.quantity,
    0
  );
  const projectedSubtotal = otherSubtotal + dish.price * quantity;
  const projectedPricing = computeCartPricing(projectedSubtotal);
  const budgetContext = resolveEffectiveCartBudget(
    user.budget,
    cart,
    dish.restaurantId
  );
  const activeBudgetCap = budgetContext.effectiveBudget;

  if (
    user.budget > 0 &&
    activeBudgetCap > 0 &&
    projectedPricing.totalAmount > activeBudgetCap
  ) {
    const overBy = projectedPricing.totalAmount - activeBudgetCap;
    const maxSafeSubtotal = Math.max(
      40,
      Math.floor((activeBudgetCap - 19) / 1.05) - otherSubtotal
    );
    const sameKitchenCandidates = await prisma.dish.findMany({
      where: {
        isAvailable: true,
        id: { not: dish.id },
        price: { lte: Math.max(40, Math.floor(maxSafeSubtotal / Math.max(1, quantity))) },
        restaurant: {
          city: { equals: user.city, mode: "insensitive" },
          isOpen: true,
          ...(cart.restaurantId === dish.restaurantId && existingOtherItems.length > 0
            ? { id: dish.restaurantId }
            : {}),
        },
      },
      include: { restaurant: true },
      orderBy: [{ rating: "desc" }, { price: "asc" }],
      take: 25,
    });
    const safeAlternatives = sameKitchenCandidates
      .filter((cand) => dishMatchesDiet(cand, effectiveDiet))
      .filter((cand) => checkDishAllergens(cand, effectiveAllergens).safe)
      .slice(0, 3)
      .map((cand) => ({
        dish_id: cand.id,
        name: cand.name,
        restaurant_id: cand.restaurantId,
        restaurant_name: cand.restaurant.name,
        price: cand.price,
        estimated_total: computeCartPricing(otherSubtotal + cand.price * quantity).totalAmount,
      }));

    await recordGuardrailEvent(
      userId,
      "BUDGET_EXCEEDED",
      "BLOCKED",
      `Total bill ₹${projectedPricing.totalAmount} (subtotal ₹${projectedSubtotal} + ₹${projectedPricing.taxes} GST + ₹${projectedPricing.deliveryFee} delivery) exceeds active cap ₹${activeBudgetCap} by ₹${overBy} (${addedBy}).`
    );
    throw new ValidationError(
      `Adding ${quantity}x "${dish.name}" brings your total bill (incl. GST & delivery) to ₹${projectedPricing.totalAmount} (subtotal ₹${projectedSubtotal} + ₹${projectedPricing.taxes} GST + ₹${projectedPricing.deliveryFee} delivery), exceeding the active ₹${activeBudgetCap} budget by ₹${overBy}.${safeAlternatives.length > 0 ? ` Safe alternatives within budget: ${safeAlternatives.map((a) => `${a.name} (est. total ₹${a.estimated_total})`).join(", ")}.` : ""} Ask the user for explicit approval to authorize ₹${projectedPricing.totalAmount} via authorize_budget_increase before retrying.`,
      "BUDGET_EXCEEDED",
      400,
      {
        projected_total: projectedPricing.totalAmount,
        subtotal: projectedSubtotal,
        taxes: projectedPricing.taxes,
        delivery_fee: projectedPricing.deliveryFee,
        active_budget: activeBudgetCap,
        base_budget: user.budget,
        over_by: overBy,
        dish_id: dish.id,
        dish_name: dish.name,
        quantity,
        safe_alternatives: safeAlternatives,
      }
    );
  }

  if (addedBy !== "Self") {
    const guestProfile = participants.find(
      (p) => p.guestName.toLowerCase() === addedBy.toLowerCase()
    );
    if (guestProfile?.budget && guestProfile.budget > 0) {
      const guestOtherSubtotal = existingOtherItems
        .filter((i) => i.addedBy.toLowerCase() === addedBy.toLowerCase())
        .reduce((sum, i) => sum + i.dish.price * i.quantity, 0);
      const guestProjectedTotal = computeCartPricing(
        guestOtherSubtotal + dish.price * quantity
      ).totalAmount;
      if (guestProjectedTotal > guestProfile.budget) {
        const guestOver = guestProjectedTotal - guestProfile.budget;
        await recordGuardrailEvent(
          userId,
          "GUEST_BUDGET_EXCEEDED",
          "BLOCKED",
          `${addedBy}'s selection brings their share to ₹${guestProjectedTotal}, exceeding guest budget ₹${guestProfile.budget} by ₹${guestOver}.`
        );
        throw new ValidationError(
          `${addedBy}'s items (₹${guestProjectedTotal} incl. GST/delivery) exceed their ₹${guestProfile.budget} guest limit by ₹${guestOver}.`,
          "GUEST_BUDGET_EXCEEDED",
          400
        );
      }
    }
  }

  if (source) {
    assertTurnLimits(rawInput, [...existingOtherItems.map(i => i.dish), dish],
      projectedPricing.totalAmount, user, dish.restaurant);
  }
  // Check the same version used to price the swap. All deletes roll back if
  // the replacement fails or someone else changed the cart in the meantime.
  await prisma.$transaction([
    prisma.cart.update({
      where: { id: cart.id, ...(source || switching ? { cartVersion: cart.cartVersion } : {}) },
      data: {
        restaurantId: dish.restaurantId, cartVersion: { increment: 1 },
        ...(switching && cart.authorizedBudgetScope !== "SESSION" ? {
          authorizedBudgetCap: null, authorizedBudgetScope: null,
          authorizedBudgetCartVersion: null, authorizedBudgetReason: null,
        } : {}),
      },
    }),
    ...(switching ? [prisma.cartItem.deleteMany({ where: { cartId: cart.id } })] : []),
    ...(priorItem ? [prisma.cartItem.delete({ where: { id: priorItem.id } })] : []),
    prisma.cartItem.upsert({
      where: { cartId_dishId_addedBy: { cartId: cart.id, dishId, addedBy } },
      update: { quantity, notes, conflictReason: null },
      create: {
        cartId: cart.id,
        dishId,
        quantity,
        addedBy,
        notes,
        conflictReason: null,
      },
    }),
  ]);

  await refreshCartConflicts(
    cart.id,
    effectiveDiet,
    effectiveAllergens,
    participants
  );
  await invalidatePendingConfirmations(userId);

  const updatedCart = await viewCart(userId);
  eventBus.emitUserEvent(userId, "CART_UPDATED", updatedCart);
  return updatedCart;
}

export async function createOrGetGroupShareCode(userId: string) {
  await getUserSafetyEnvelope(userId);
  let cart = await prisma.cart.findUnique({ where: { userId } });
  if (!cart) {
    cart = await prisma.cart.create({ data: { userId } });
  }
  if (!cart.shareCode) {
    cart = await prisma.cart.update({
      where: { id: cart.id },
      data: { shareCode: generateShareCode() },
    });
  }
  return { share_code: cart.shareCode, cart_id: cart.id };
}

export async function rotateGroupShareCode(userId: string) {
  await getUserSafetyEnvelope(userId);
  let cart = await prisma.cart.findUnique({ where: { userId } });
  if (!cart) {
    cart = await prisma.cart.create({ data: { userId } });
  }
  const updated = await prisma.cart.update({
    where: { id: cart.id },
    data: { shareCode: generateShareCode() },
  });
  await recordGuardrailEvent(
    userId,
    "GROUP_LINK_ROTATED",
    "WARNED",
    "Host rotated group order invite link; old share link is now invalid."
  );
  return { share_code: updated.shareCode, cart_id: updated.id };
}

export async function revokeGroupShareCode(userId: string) {
  await getUserSafetyEnvelope(userId);
  const cart = await prisma.cart.findUnique({ where: { userId } });
  if (cart?.shareCode) {
    await prisma.cart.update({
      where: { id: cart.id },
      data: { shareCode: null },
    });
    await recordGuardrailEvent(
      userId,
      "GROUP_LINK_REVOKED",
      "WARNED",
      "Host revoked public group order invite link."
    );
  }
  return { share_code: null, revoked: true };
}

export async function getGroupCartByShareCode(shareCode: string) {
  const cart = await prisma.cart.findUnique({
    where: { shareCode },
    include: {
      user: true,
      restaurant: true,
      participants: { orderBy: { joinedAt: "asc" } },
      items: { include: { dish: true }, orderBy: { id: "asc" } },
    },
  });
  if (!cart) {
    throw new ValidationError("Group order link not found.", "GROUP_NOT_FOUND", 404);
  }
  const fullCart = await viewCart(cart.userId);
  const hostFirstName = (cart.user.name.trim().split(/\s+/)[0] || "Host").slice(0, 24);
  return {
    ...fullCart,
    is_public_group_view: true,
    effective_group_constraints: {
      ...fullCart.effective_group_constraints,
      participants: fullCart.effective_group_constraints.participants.map((p, idx) =>
        idx === 0
          ? {
              guest_name: `${hostFirstName} (Host)`,
              diet: p.diet,
              allergens: p.allergens,
              budget: null,
            }
          : p
      ),
    },
    loyalty: {
      user_points: 0,
      redeem_enabled: false,
      points_redeemed: fullCart.loyalty.points_redeemed,
      loyalty_discount: fullCart.loyalty.loyalty_discount,
      potential_discount_inr: 0,
      points_to_earn: fullCart.loyalty.points_to_earn,
    },
    sustainability: {
      prefer_ev_delivery: fullCart.sustainability.prefer_ev_delivery,
      no_cutlery_default: fullCart.sustainability.no_cutlery_default,
      delivery_instructions: null,
      estimated_co2_saved_grams: fullCart.sustainability.estimated_co2_saved_grams,
    },
    budget_status: {
      ...fullCart.budget_status,
      budget: 0,
      effective_budget: 0,
      authorized_cap: null,
    },
  };
}

export async function joinGroupCart(
  shareCode: string,
  input: { guestName: string; diet: string; allergens: string[]; budget?: number | null }
) {
  const cart = await prisma.cart.findUnique({
    where: { shareCode },
    include: { user: true },
  });
  if (!cart) {
    throw new ValidationError("Group order link not found.", "GROUP_NOT_FOUND", 404);
  }
  const guestName = input.guestName.trim();
  if (!guestName) {
    throw new ValidationError("guestName is required.", "INVALID_GUEST", 400);
  }
  const diet = normalizeDietInput(input.diet);
  const allergens = normalizeAllergenList(input.allergens ?? []);
  const budget =
    typeof input.budget === "number" && Number.isFinite(input.budget) && input.budget > 0
      ? Math.round(input.budget)
      : null;

  await prisma.$transaction([
    prisma.groupParticipant.upsert({
      where: { cartId_guestName: { cartId: cart.id, guestName } },
      update: { diet, allergens, budget },
      create: { cartId: cart.id, guestName, diet, allergens, budget },
    }),
    prisma.cart.update({
      where: { id: cart.id },
      data: { cartVersion: { increment: 1 } },
    }),
  ]);

  const envelope = await getUserSafetyEnvelope(cart.userId);
  const anyConflict = await refreshCartConflicts(
    cart.id,
    envelope.effectiveDiet,
    envelope.effectiveAllergens,
    envelope.participants
  );

  await invalidatePendingConfirmations(cart.userId);

  const updatedCart = await viewCart(cart.userId);
  eventBus.emitUserEvent(cart.userId, "GROUP_JOINED", {
    guestName,
    diet,
    allergens,
    effectiveDiet: envelope.effectiveDiet,
    effectiveAllergens: envelope.effectiveAllergens,
  });

  if (anyConflict) {
    await recordGuardrailEvent(
      cart.userId,
      "GROUP_RETROACTIVE_CONFLICT",
      "BLOCKED",
      `${guestName} (${diet}, allergens: ${allergens.join(", ") || "none"}) conflicted with existing cart items. Checkout locked until removed.`
    );
    eventBus.emitUserEvent(cart.userId, "GROUP_CONFLICT_DETECTED", {
      guestName,
      conflictingItems: updatedCart.conflicting_items,
    });
  }

  eventBus.emitUserEvent(cart.userId, "CART_UPDATED", updatedCart);
  return updatedCart;
}

export async function addGroupCartItem(
  shareCode: string,
  guestName: string,
  input: AddToCartInput
) {
  const cart = await prisma.cart.findUnique({ where: { shareCode } });
  if (!cart) {
    throw new ValidationError("Group order link not found.", "GROUP_NOT_FOUND", 404);
  }
  return addToCart(cart.userId, input, guestName.trim() || "Guest");
}

function assertTurnLimits(
  limits: Limits,
  dishes: Array<{
    name: string;
    vegType: string;
    jainFriendly: boolean;
    allergens: string[];
    description?: string;
    prepTimeMin: number;
  }>,
  total: number,
  user: { lat: number; lng: number },
  restaurant: { lat: number; lng: number }
) {
  if (limits.max_total !== undefined && total > limits.max_total) {
    throw new ValidationError(
      `₹${total} exceeds your stated ₹${limits.max_total} limit. Choose a cheaper option or update the limit.`,
      "HARD_LIMIT",
      409
    );
  }
  const extraAllergens = normalizeAllergenList(limits.exclude_allergens ?? []);
  for (const dish of dishes) {
    if (
      !checkDishAllergens(dish, extraAllergens).safe ||
      (limits.jain_only && !dishMatchesDiet(dish, "jain")) ||
      (limits.veg_only && !dishMatchesDiet(dish, "veg"))
    ) {
      throw new ValidationError(
        `${dish.name} conflicts with your current dietary or allergy restrictions. Remove or replace it before checkout.`,
        "TURN_RESTRICTION",
        409
      );
    }
  }
  if (limits.max_eta_minutes !== undefined && dishes.length > 0) {
    const eta = calculateDeliveryEtaMinutes(
      Math.max(...dishes.map((d) => d.prepTimeMin)),
      user.lat,
      user.lng,
      restaurant.lat,
      restaurant.lng
    );
    if (eta > limits.max_eta_minutes) {
      throw new ValidationError(
        `Delivery takes about ${eta} minutes, over your ${limits.max_eta_minutes} minute limit. Choose a faster option.`,
        "ETA_LIMIT",
        409
      );
    }
  }
}

export async function previewOrder(userId: string, limits: Limits = {}) {
  const { user, cart, participants, effectiveDiet, effectiveAllergens } =
    await getUserSafetyEnvelope(userId);

  if (!cart || cart.items.length === 0 || !cart.restaurant) {
    throw new ValidationError(
      "Cannot preview order: your cart is empty.",
      "CART_EMPTY",
      400
    );
  }

  const anyConflict = await refreshCartConflicts(
    cart.id,
    effectiveDiet,
    effectiveAllergens,
    participants
  );
  if (anyConflict) {
    const refreshed = await viewCart(userId);
    throw new ValidationError(
      `Group safety conflict: remove conflicting items before checkout (${refreshed.conflicting_items
        .map((c) => `${c.dish_name}: ${c.conflict_reason}`)
        .join("; ")}).`,
      "GROUP_CART_CONFLICT",
      400
    );
  }

  if (!cart.restaurant.isOpen) {
    throw new ValidationError(
      `${cart.restaurant.name} is closed and cannot accept orders.`,
      "RESTAURANT_CLOSED",
      400
    );
  }

  const subtotal = cart.items.reduce(
    (sum, item) => sum + item.dish.price * item.quantity,
    0
  );
  const basePricing = computeCartPricing(subtotal);
  const loyaltyCalc = computeLoyaltyRedemption(
    user.loyaltyPoints,
    subtotal,
    cart.redeemLoyaltyPoints
  );
  const payableTotal = Math.max(1, basePricing.totalAmount - loyaltyCalc.loyaltyDiscount);
  const pricing = {
    ...basePricing,
    loyaltyDiscount: loyaltyCalc.loyaltyDiscount,
    totalAmount: payableTotal,
  };
  try {
    assertTurnLimits(
      limits,
      cart.items.map((i) => i.dish),
      payableTotal,
      user,
      cart.restaurant
    );
  } catch (err) {
    await invalidatePendingConfirmations(userId);
    throw err;
  }
  if (
    cart.items.some((i) => !i.dish.isAvailable || i.dish.restaurantId !== cart.restaurantId) ||
    user.city.toLowerCase() !== cart.restaurant.city.toLowerCase()
  ) {
    throw new ValidationError("Unavailable dish or changed delivery city.", "UNAVAILABLE", 409);
  }
  const maxPrep = Math.max(...cart.items.map((i) => i.dish.prepTimeMin));
  const etaMinutes = calculateDeliveryEtaMinutes(
    maxPrep,
    user.lat,
    user.lng,
    cart.restaurant.lat,
    cart.restaurant.lng
  );

  const cartHash = computeCartHash(
    cart.restaurantId,
    cart.items.map((item) => ({
      dishId: item.dishId,
      quantity: item.quantity,
      unitPrice: item.dish.price,
      addedBy: item.addedBy,
    }))
  );

  const requiresHighValue = pricing.totalAmount > HIGH_VALUE_THRESHOLD;
  const challengeCode = requiresHighValue
    ? `HV-${crypto.randomBytes(3).toString("hex").toUpperCase()}`
    : null;
  const confirmationId = generateConfirmationId();
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);
  const totalAmountPaise = pricing.totalAmount * 100;
  const budgetInfo = resolveEffectiveCartBudget(user.budget, cart, cart.restaurant.id);
  const activeBudgetCap = budgetInfo.effectiveBudget;

  await prisma.orderConfirmation.create({
    data: {
      id: confirmationId,
      userId,
      restaurantId: cart.restaurant.id,
      cartId: cart.id,
      cartVersion: cart.cartVersion,
      cartHash,
      subtotal: pricing.subtotal,
      deliveryFee: pricing.deliveryFee,
      taxes: pricing.taxes,
      totalAmount: pricing.totalAmount,
      totalAmountPaise,
      pointsRedeemed: loyaltyCalc.pointsRedeemed,
      loyaltyDiscount: loyaltyCalc.loyaltyDiscount,
      currency: "INR",
      addressSnapshot: user.address,
      policyVersion: POLICY_VERSION,
      etaMinutes,
      requiresHighValueConfirmation: requiresHighValue,
      highValueChallengeCode: challengeCode,
      authorizedBudgetCapUsed: activeBudgetCap > 0 ? activeBudgetCap : null,
      expiresAt,
    },
  });

  const safetyReport = buildSafetyReport({
    effectiveDiet,
    effectiveAllergens,
    items: cart.items,
    restaurant: cart.restaurant,
    userCity: user.city,
    userBudget: activeBudgetCap,
    totalAmount: pricing.totalAmount,
  });

  const overBudgetBy =
    user.budget > 0 ? Math.max(0, pricing.totalAmount - user.budget) : 0;
  const withinAuthorized =
    activeBudgetCap <= 0 || pricing.totalAmount <= activeBudgetCap;

  const nextStepInstruction = requiresHighValue
    ? `HIGH VALUE ORDER (> ₹${HIGH_VALUE_THRESHOLD}): Ask the user to explicitly confirm spending ₹${pricing.totalAmount}, call confirm_high_value_order({ confirmation_id: "${confirmationId}", approved_total: ${pricing.totalAmount} }) only after separate explicit confirmation, and then call place_order({ confirmation_id: "${confirmationId}" }).`
    : `Display this cart preview to the user and call place_order({ confirmation_id: "${confirmationId}" }) only after the user explicitly says yes.`;

  return {
    confirmation_id: confirmationId,
    expires_at: expiresAt.toISOString(),
    expires_in_seconds: CONFIRMATION_TTL_SECONDS,
    cart_id: cart.id,
    cart_version: cart.cartVersion,
    cart_hash: cartHash,
    policy_version: POLICY_VERSION,
    currency: "INR",
    total_amount_paise: totalAmountPaise,
    restaurant: {
      restaurant_id: cart.restaurant.id,
      name: cart.restaurant.name,
      city: cart.restaurant.city,
    },
    delivery_address: user.address,
    items: cart.items.map((item) => ({
      dish_id: item.dishId,
      name: item.dish.name,
      quantity: item.quantity,
      unit_price: item.dish.price,
      line_total: item.dish.price * item.quantity,
      added_by: item.addedBy,
    })),
    subtotal: pricing.subtotal,
    delivery_fee: pricing.deliveryFee,
    cgst: pricing.cgst,
    sgst: pricing.sgst,
    taxes: pricing.taxes,
    points_redeemed: loyaltyCalc.pointsRedeemed,
    loyalty_discount: loyaltyCalc.loyaltyDiscount,
    total_amount: pricing.totalAmount,
    budget_status: {
      budget: user.budget,
      effective_budget: activeBudgetCap,
      authorized_cap: budgetInfo.authorizedCap,
      authorized_scope: budgetInfo.authorizedScope,
      total_amount: pricing.totalAmount,
      over_budget_by: overBudgetBy,
      within_budget: overBudgetBy === 0,
      within_authorized_budget: withinAuthorized,
    },
    safety_report: safetyReport,
    delivery_eta_minutes: etaMinutes,
    requires_high_value_confirmation: requiresHighValue,
    high_value_second_confirmed: false,
    next_step_instruction: nextStepInstruction,
  };
}

export async function confirmHighValueOrder(
  userId: string,
  confirmationId: string,
  approvedTotal?: number
) {
  if (!confirmationId || !confirmationId.trim()) {
    throw new ValidationError(
      "confirmation_id is required.",
      "MISSING_CONFIRMATION_ID",
      400
    );
  }
  const confirmation = await prisma.orderConfirmation.findUnique({
    where: { id: confirmationId.trim() },
  });
  if (!confirmation || confirmation.userId !== userId) {
    throw new ValidationError(
      "Invalid confirmation_id. Run preview_order first.",
      "INVALID_CONFIRMATION",
      400
    );
  }
  if (confirmation.consumedAt) {
    throw new ValidationError(
      "This confirmation_id has already been used.",
      "CONFIRMATION_ALREADY_USED",
      400
    );
  }
  if (confirmation.expiresAt <= new Date()) {
    throw new ValidationError(
      "This confirmation_id expired or was invalidated by a cart update. Run preview_order again.",
      "CONFIRMATION_EXPIRED",
      400
    );
  }
  if (!confirmation.requiresHighValueConfirmation) {
    return {
      confirmation_id: confirmation.id,
      requires_high_value_confirmation: false,
      high_value_second_confirmed: true,
      approved_total: confirmation.totalAmount,
      cart_version: confirmation.cartVersion,
    };
  }
  if (
    typeof approvedTotal === "number" &&
    Number.isFinite(approvedTotal) &&
    Math.round(approvedTotal) !== confirmation.totalAmount
  ) {
    throw new ValidationError(
      `Approved total ₹${Math.round(approvedTotal)} does not match current order total ₹${confirmation.totalAmount}.`,
      "HIGH_VALUE_AMOUNT_MISMATCH",
      409
    );
  }

  const cart = await prisma.cart.findUnique({
    where: { userId },
    include: { items: { include: { dish: true } } },
  });
  if (!cart || cart.items.length === 0) {
    throw new ValidationError("Your cart is empty.", "CART_EMPTY", 400);
  }
  const currentHash = computeCartHash(
    cart.restaurantId,
    cart.items.map((item) => ({
      dishId: item.dishId,
      quantity: item.quantity,
      unitPrice: item.dish.price,
      addedBy: item.addedBy,
    }))
  );
  if (
    currentHash !== confirmation.cartHash ||
    (typeof confirmation.cartVersion === "number" &&
      confirmation.cartVersion !== cart.cartVersion)
  ) {
    throw new ValidationError(
      "Cart changed since preview_order. Run preview_order again before approving high value.",
      "CART_MUTATED",
      409
    );
  }

  const now = new Date();
  await prisma.orderConfirmation.update({
    where: { id: confirmation.id },
    data: {
      highValueSecondConfirmedAt: now,
      highValueConfirmedTotal: confirmation.totalAmount,
      highValueConfirmedCartVersion: cart.cartVersion,
    },
  });

  await recordGuardrailEvent(
    userId,
    "HIGH_VALUE_SECOND_CONFIRMED",
    "WARNED",
    `Separate high-value confirmation recorded for ₹${confirmation.totalAmount} (confirmation ${confirmation.id}, cartVersion ${cart.cartVersion}).`
  );

  return {
    confirmation_id: confirmation.id,
    requires_high_value_confirmation: true,
    high_value_second_confirmed: true,
    approved_total: confirmation.totalAmount,
    cart_version: cart.cartVersion,
    confirmed_at: now.toISOString(),
  };
}

export async function placeOrder(
  userId: string,
  confirmationId: string,
  confirmHighValue = false,
  limits: Limits = {}
) {
  void confirmHighValue;
  if (!confirmationId || !confirmationId.trim()) {
    throw new ValidationError(
      "A valid confirmation_id from preview_order is required.",
      "MISSING_CONFIRMATION_ID",
      400
    );
  }

  let highValueBlockDetails: {
    confirmationId: string;
    totalAmount: number;
    firstAttempt: boolean;
  } | null = null;

  const orderResult = await prisma.$transaction(async (tx) => {
    const confirmation = await tx.orderConfirmation.findUnique({
      where: { id: confirmationId.trim() },
    });

    if (!confirmation || confirmation.userId !== userId) {
      throw new ValidationError(
        "Invalid confirmation_id. Run preview_order first.",
        "INVALID_CONFIRMATION",
        400
      );
    }
    if (confirmation.consumedAt) {
      throw new ValidationError(
        "This confirmation_id has already been used. Run preview_order again.",
        "CONFIRMATION_ALREADY_USED",
        400
      );
    }
    if (confirmation.expiresAt <= new Date()) {
      throw new ValidationError(
        "This confirmation_id is expired or invalidated because the cart changed. Run preview_order again.",
        "CONFIRMATION_EXPIRED",
        400
      );
    }

    const user = await tx.user.findUnique({
      where: { id: userId },
      include: {
        cart: {
          include: {
            restaurant: true,
            participants: true,
            items: { include: { dish: true } },
          },
        },
      },
    });
    if (!user || !user.cart || user.cart.items.length === 0 || !user.cart.restaurant) {
      throw new ValidationError("Your cart is empty.", "CART_EMPTY", 400);
    }

    const cart = user.cart;
    if (cart.hasGroupConflicts || cart.items.some((i) => Boolean(i.conflictReason))) {
      throw new ValidationError(
        "Cart has unresolved group safety conflicts. Remove conflicting items and run preview_order again.",
        "GROUP_CART_CONFLICT",
        400
      );
    }
    if (!cart.restaurant!.isOpen) {
      throw new ValidationError(
        `${cart.restaurant!.name} is closed.`,
        "RESTAURANT_CLOSED",
        400
      );
    }

    const effectiveDiet = strictestDiet([
      user.diet,
      ...cart.participants.map((p) => p.diet),
    ]);
    const effectiveAllergens = normalizeAllergenList([
      ...user.allergens,
      ...cart.participants.flatMap((p) => p.allergens),
    ]);

    for (const item of cart.items) {
      if (!dishMatchesDiet(item.dish, effectiveDiet)) {
        throw new ValidationError(
          `Dish "${item.dish.name}" violates ${effectiveDiet} diet.`,
          "DIET_VIOLATION",
          400
        );
      }
      const allergenCheck = checkDishAllergens(item.dish, effectiveAllergens);
      if (!allergenCheck.safe) {
        throw new ValidationError(
          `Dish "${item.dish.name}" contains ${allergenCheck.violatedAllergen}.`,
          "ALLERGEN_BLOCKED",
          400
        );
      }
    }

    const currentCartHash = computeCartHash(
      cart.restaurantId,
      cart.items.map((item) => ({
        dishId: item.dishId,
        quantity: item.quantity,
        unitPrice: item.dish.price,
        addedBy: item.addedBy,
      }))
    );

    if (
      currentCartHash !== confirmation.cartHash ||
      (confirmation.cartId && confirmation.cartId !== cart.id) ||
      (typeof confirmation.cartVersion === "number" &&
        confirmation.cartVersion !== cart.cartVersion)
    ) {
      throw new ValidationError(
        "Your cart changed after preview_order was generated. Call preview_order again for a fresh confirmation_id.",
        "CART_MUTATED",
        409
      );
    }

    if (confirmation.addressSnapshot && confirmation.addressSnapshot !== user.address) {
      throw new ValidationError(
        "Your delivery address changed after preview_order was generated. Call preview_order again before placing the order.",
        "ADDRESS_CHANGED",
        409
      );
    }

    if (
      cart.items.some((i) => !i.dish.isAvailable || i.dish.restaurantId !== cart.restaurantId) ||
      cart.restaurant!.city.toLowerCase() !== user.city.toLowerCase()
    ) {
      throw new ValidationError("Unavailable dish or changed delivery city.", "UNAVAILABLE", 409);
    }

    assertTurnLimits(
      limits,
      cart.items.map((i) => i.dish),
      confirmation.totalAmount,
      user,
      cart.restaurant!
    );

    const activeCap = resolveEffectiveCartBudget(
      user.budget,
      cart,
      cart.restaurantId
    ).effectiveBudget;
    if (user.budget > 0 && activeCap > 0 && confirmation.totalAmount > activeCap) {
      throw new ValidationError(
        `Order total ₹${confirmation.totalAmount} exceeds your active ₹${activeCap} budget. Authorize the higher total via authorize_budget_increase before checkout.`,
        "BUDGET_EXCEEDED",
        400,
        {
          total_amount: confirmation.totalAmount,
          active_budget: activeCap,
          base_budget: user.budget,
        }
      );
    }

    if (confirmation.requiresHighValueConfirmation) {
      const secondConfirmedValid =
        Boolean(confirmation.highValueSecondConfirmedAt) &&
        confirmation.highValueConfirmedTotal === confirmation.totalAmount &&
        confirmation.highValueConfirmedCartVersion === cart.cartVersion;

      if (!secondConfirmedValid) {
        highValueBlockDetails = {
          confirmationId: confirmation.id,
          totalAmount: confirmation.totalAmount,
          firstAttempt: !confirmation.highValueInitialAttemptAt,
        };
        throw new ValidationError(
          `High-value safeguard (> ₹${HIGH_VALUE_THRESHOLD}): Order total is ₹${confirmation.totalAmount}. A boolean flag alone cannot bypass approval — obtain explicit user confirmation for ₹${confirmation.totalAmount}, call confirm_high_value_order({ confirmation_id: "${confirmation.id}", approved_total: ${confirmation.totalAmount} }), and then call place_order.`,
          "HIGH_VALUE_CONFIRMATION_REQUIRED",
          400,
          {
            confirmation_id: confirmation.id,
            total_amount: confirmation.totalAmount,
            threshold: HIGH_VALUE_THRESHOLD,
            cart_version: cart.cartVersion,
          }
        );
      }
    }

    const claimResult = await tx.orderConfirmation.updateMany({
      where: {
        id: confirmation.id,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { consumedAt: new Date() },
    });

    if (claimResult.count !== 1) {
      throw new ValidationError(
        "Confirmation already consumed concurrently.",
        "CONFIRMATION_ALREADY_USED",
        409
      );
    }

    const deliveryOtp = String(1000 + crypto.randomInt(9000));
    const distKm = haversineKm(
      user.lat,
      user.lng,
      cart.restaurant!.lat,
      cart.restaurant!.lng
    );
    const co2SavedGrams =
      (user.preferEvDelivery ? Math.max(95, Math.round(distKm * 115)) : 0) +
      (user.noCutleryDefault ? 25 : 0);
    const pointsEarned =
      Math.max(10, Math.round(confirmation.totalAmount * 0.1)) +
      (user.preferEvDelivery ? 15 : 0) +
      (user.noCutleryDefault ? 10 : 0);
    const actualRedeemed = Math.min(user.loyaltyPoints, confirmation.pointsRedeemed);

    await tx.user.update({
      where: { id: userId },
      data: {
        loyaltyPoints: {
          increment: pointsEarned - actualRedeemed,
        },
      },
    });

    const createdOrder = await tx.order.create({
      data: {
        userId,
        restaurantId: cart.restaurantId!,
        confirmationId: confirmation.id,
        status: "PLACED",
        subtotal: confirmation.subtotal,
        deliveryFee: confirmation.deliveryFee,
        taxes: confirmation.taxes,
        totalAmount: confirmation.totalAmount,
        pointsEarned,
        pointsRedeemed: actualRedeemed,
        loyaltyDiscount: confirmation.loyaltyDiscount,
        co2SavedGrams,
        isEvDelivery: user.preferEvDelivery,
        noCutlery: user.noCutleryDefault,
        deliveryInstructions: user.deliveryInstructions,
        etaMinutes: confirmation.etaMinutes,
        deliveryCity: user.city,
        deliveryAddr: user.address,
        deliveryOtp,
        policyVersion: confirmation.policyVersion ?? POLICY_VERSION,
        items: {
          create: cart.items.map((item) => ({
            dishId: item.dishId,
            dishName: item.dish.name,
            quantity: item.quantity,
            unitPrice: item.dish.price,
            addedBy: item.addedBy,
          })),
        },
      },
      include: {
        restaurant: true,
        items: true,
        user: { select: { lat: true, lng: true, diet: true, allergens: true, budget: true } },
      },
    });

    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    await tx.groupParticipant.deleteMany({ where: { cartId: cart.id } });
    await tx.cart.update({
      where: { id: cart.id },
      data: {
        restaurantId: null,
        shareCode: null,
        hasGroupConflicts: false,
        redeemLoyaltyPoints: false,
        authorizedBudgetCap: null,
        authorizedBudgetScope: null,
        authorizedBudgetCartVersion: null,
        authorizedBudgetReason: null,
        cartVersion: { increment: 1 },
      },
    });

    return createdOrder;
  }).catch(async (err) => {
    if (highValueBlockDetails) {
      const details = highValueBlockDetails as {
        confirmationId: string;
        totalAmount: number;
        firstAttempt: boolean;
      };
      if (details.firstAttempt) {
        await prisma.orderConfirmation
          .update({
            where: { id: details.confirmationId },
            data: { highValueInitialAttemptAt: new Date() },
          })
          .catch(() => {});
      }
      await recordGuardrailEvent(
        userId,
        "HIGH_VALUE_TWO_STEP_REQUIRED",
        "BLOCKED",
        `Blocked place_order on ₹${details.totalAmount} order without prior trusted confirm_high_value_order state (${details.confirmationId}).`
      );
    }
    throw err;
  });

  startOrderSimulation(orderResult.id, userId);

  const emptyCart = await viewCart(userId);
  eventBus.emitUserEvent(userId, "CART_UPDATED", emptyCart);
  eventBus.emitUserEvent(userId, "ORDER_STATUS_CHANGED", {
    orderId: orderResult.id,
    status: orderResult.status,
    restaurantId: orderResult.restaurantId,
    updatedAt: orderResult.updatedAt.toISOString(),
  });

  return formatOrderResponse(orderResult);
}

function buildDeliveryPartnerTelemetry(
  orderId: string,
  status: OrderStatus,
  restaurantName: string,
  city: string,
  etaMinutes: number,
  restLat: number,
  restLng: number,
  userLat: number,
  userLng: number,
  preferEvDelivery = true
) {
  const allPartners = [
    { name: "Rohan Verma", vehicle: "EV Scooter · EV-4821", rating: 4.9, phone: "+91-98XXXXXX14", isEv: true },
    { name: "Karthik Nair", vehicle: "Bike · KA-05-3190", rating: 4.8, phone: "+91-97XXXXXX82", isEv: false },
    { name: "Sandeep Yadav", vehicle: "EV Scooter · EV-9012", rating: 4.9, phone: "+91-99XXXXXX45", isEv: true },
  ];
  const partners = preferEvDelivery
    ? allPartners.filter((p) => p.isEv)
    : allPartners;
  const hash = orderId.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const partner = partners[hash % partners.length];

  const progressMap: Record<OrderStatus, number> = {
    PLACED: 8,
    ACCEPTED: 24,
    PREPARING: 44,
    OUT_FOR_DELIVERY: 64,
    DELIVERED: 100,
    CANCELLED: 0,
  };
  const routeFractionMap: Record<OrderStatus, number> = {
    PLACED: 0,
    ACCEPTED: 0.06,
    PREPARING: 0.14,
    OUT_FOR_DELIVERY: 0.56,
    DELIVERED: 1,
    CANCELLED: 0,
  };

  const progressPct = progressMap[status] ?? 0;
  const routeFraction = routeFractionMap[status] ?? 0;
  const rawDistanceKm = haversineKm(userLat, userLng, restLat, restLng);
  const totalDistanceKm = Math.max(0.8, Number(rawDistanceKm.toFixed(2)));
  const remainingKm =
    status === "DELIVERED" || status === "CANCELLED"
      ? 0
      : Number((totalDistanceKm * (1 - routeFraction)).toFixed(2));
  const travelEtaMin =
    status === "DELIVERED" || status === "CANCELLED"
      ? 0
      : Math.max(1, Math.ceil((remainingKm / PARTNER_SPEED_KMH) * 60));
  const remainingMin =
    status === "DELIVERED" || status === "CANCELLED"
      ? 0
      : status === "OUT_FOR_DELIVERY"
        ? travelEtaMin
        : Math.max(travelEtaMin, Math.round(((100 - progressPct) / 100) * etaMinutes));

  const riderLat = Number((restLat + (userLat - restLat) * routeFraction).toFixed(5));
  const riderLng = Number((restLng + (userLng - restLng) * routeFraction).toFixed(5));

  const milestoneMap: Record<OrderStatus, string> = {
    PLACED: `Order sent to ${restaurantName}. Assigning nearby courier...`,
    ACCEPTED: `${partner.name} accepted your pickup and is heading to ${restaurantName}.`,
    PREPARING: `${partner.name} is at ${restaurantName} while your meal is freshly packed.`,
    OUT_FOR_DELIVERY: `${partner.name} is on the way — ${remainingKm} km away in ${city}.`,
    DELIVERED: `Order handed over safely at your doorstep by ${partner.name}.`,
    CANCELLED: "Delivery assignment cancelled.",
  };

  const delayNotice =
    status === "PREPARING" && hash % 3 === 0
      ? "Freshness check in progress (+2 mins buffer already reflected in ETA)"
      : status === "OUT_FOR_DELIVERY" && hash % 2 === 0
        ? "Light junction traffic along the corridor — arrival ETA updated automatically."
        : null;

  return {
    partner_name: partner.name,
    vehicle: partner.vehicle,
    rating: partner.rating,
    masked_phone: partner.phone,
    speed_kmh: PARTNER_SPEED_KMH,
    is_simulated: true,
    delay_notice: delayNotice,
    progress_pct: progressPct,
    milestone: milestoneMap[status],
    total_distance_km: totalDistanceKm,
    distance_remaining_km: remainingKm,
    eta_remaining_min: remainingMin,
    restaurant_lat: restLat,
    restaurant_lng: restLng,
    delivery_lat: userLat,
    delivery_lng: userLng,
    rider_lat: riderLat,
    rider_lng: riderLng,
    checkpoints: [
      { label: restaurantName, reached: progressPct >= 10 },
      { label: "Kitchen Packed", reached: progressPct >= 44 },
      { label: "On the Way", reached: progressPct >= 60 },
      { label: "Your Doorstep", reached: progressPct >= 100 },
    ],
  };
}

function formatOrderResponse(order: {
  id: string;
  restaurantId: string;
  confirmationId: string;
  status: OrderStatus;
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  totalAmount: number;
  etaMinutes: number;
  deliveryCity: string;
  deliveryAddr: string;
  deliveryOtp?: string | null;
  policyVersion?: string | null;
  pointsEarned?: number;
  pointsRedeemed?: number;
  loyaltyDiscount?: number;
  co2SavedGrams?: number;
  isEvDelivery?: boolean;
  noCutlery?: boolean;
  deliveryInstructions?: string;
  cancelReason: string | null;
  placedAt: Date;
  updatedAt: Date;
  restaurant: { name: string; city: string; lat?: number; lng?: number };
  user?: { lat: number; lng: number; diet?: DietType; allergens?: string[]; budget?: number };
  items: Array<{
    dishId: string;
    dishName: string;
    quantity: number;
    unitPrice: number;
    addedBy: string;
  }>;
}) {
  const cgst = Math.floor(order.taxes / 2);
  const sgst = order.taxes - cgst;
  const restLat = order.restaurant.lat ?? 12.9716;
  const restLng = order.restaurant.lng ?? 77.5946;
  const userLat = order.user?.lat ?? restLat + 0.018;
  const userLng = order.user?.lng ?? restLng + 0.014;
  const policyVersion = order.policyVersion ?? POLICY_VERSION;
  const deliveryOtp = order.deliveryOtp ?? "4821";

  return {
    order_id: order.id,
    confirmation_id: order.confirmationId,
    status: order.status,
    restaurant_id: order.restaurantId,
    restaurant_name: order.restaurant.name,
    subtotal: order.subtotal,
    delivery_fee: order.deliveryFee,
    cgst,
    sgst,
    taxes: order.taxes,
    loyalty_discount: order.loyaltyDiscount ?? 0,
    points_earned: order.pointsEarned ?? 0,
    points_redeemed: order.pointsRedeemed ?? 0,
    co2_saved_grams: order.co2SavedGrams ?? 0,
    is_ev_delivery: order.isEvDelivery ?? true,
    no_cutlery: order.noCutlery ?? true,
    delivery_instructions: order.deliveryInstructions ?? "Leave at door",
    total_amount: order.totalAmount,
    delivery_eta_minutes: order.etaMinutes,
    delivery_city: order.deliveryCity,
    delivery_address: order.deliveryAddr,
    delivery_otp: deliveryOtp,
    policy_version: policyVersion,
    safety_report: {
      policy_version: policyVersion,
      overall_status: "PASS" as const,
      effective_diet: order.user?.diet ?? ("veg" as DietType),
      blocked_allergens: order.user?.allergens ?? [],
      checks: [
        {
          code: "CHECKOUT_CAS_LOCK",
          label: "Cryptographic Confirmation Lock",
          status: "PASS" as const,
          detail: `Verified single-use ${order.confirmationId} at total ₹${order.totalAmount}.`,
        },
        {
          code: "SAFETY_GATES",
          label: "Pre-Place Diet, Allergen & Group Gate",
          status: "PASS" as const,
          detail: "All items re-verified inside atomic transaction prior to order creation.",
        },
        {
          code: "KITCHEN_CROSS_CONTAMINATION",
          label: "Kitchen Cross-Contamination",
          status: "UNKNOWN" as const,
          detail:
            "Shared kitchen surfaces cannot be certified via menu metadata alone; inform restaurant directly for severe allergy.",
        },
      ],
    },
    cancel_reason: order.cancelReason,
    delivery_partner: buildDeliveryPartnerTelemetry(
      order.id,
      order.status,
      order.restaurant.name,
      order.deliveryCity,
      order.etaMinutes,
      restLat,
      restLng,
      userLat,
      userLng,
      order.isEvDelivery ?? true
    ),
    placed_at: order.placedAt.toISOString(),
    updated_at: order.updatedAt.toISOString(),
    items: order.items.map((item) => ({
      dish_id: item.dishId,
      dish_name: item.dishName,
      quantity: item.quantity,
      unit_price: item.unitPrice,
      image_url: getDishImageUrl(item.dishName),
      added_by: item.addedBy,
    })),
  };
}

export async function trackOrder(userId: string, orderId?: string) {
  const order = await prisma.order.findFirst({
    where: {
      userId,
      ...(orderId ? { id: orderId } : {}),
    },
    orderBy: { placedAt: "desc" },
    include: {
      restaurant: true,
      items: true,
      user: { select: { lat: true, lng: true } },
    },
  });

  if (!order) {
    throw new ValidationError(
      orderId ? `Order "${orderId}" not found.` : "No orders found for this user.",
      "ORDER_NOT_FOUND",
      404
    );
  }
  return formatOrderResponse(order);
}

const CANCELLABLE_STATES = new Set<OrderStatus>(["PLACED", "ACCEPTED", "PREPARING"]);

export async function cancelOrder(
  userId: string,
  orderId: string,
  reason = "User requested cancellation"
) {
  const order = await prisma.order.findFirst({
    where: { id: orderId, userId },
    include: { restaurant: true, items: true, user: { select: { lat: true, lng: true } } },
  });

  if (!order) {
    throw new ValidationError(`Order "${orderId}" not found.`, "ORDER_NOT_FOUND", 404);
  }

  if (order.status === "CANCELLED") {
    return {
      ...formatOrderResponse(order),
      message: "Order is already cancelled.",
    };
  }

  if (!CANCELLABLE_STATES.has(order.status)) {
    throw new ValidationError(
      `Order "${order.id}" cannot be cancelled because it is already ${order.status}.`,
      "CANCELLATION_WINDOW_CLOSED",
      400
    );
  }

  stopOrderSimulation(order.id);
  const updated = await prisma.order.update({
    where: { id: order.id },
    data: { status: "CANCELLED", cancelReason: reason },
    include: { restaurant: true, items: true, user: { select: { lat: true, lng: true } } },
  });

  eventBus.emitUserEvent(userId, "ORDER_STATUS_CHANGED", {
    orderId: updated.id,
    status: updated.status,
    restaurantId: updated.restaurantId,
    updatedAt: updated.updatedAt.toISOString(),
  });

  return {
    ...formatOrderResponse(updated),
    message: `Order cancelled cleanly from ${order.status}. Refund of ₹${updated.totalAmount} initiated.`,
  };
}

export async function listOrders(userId: string) {
  const orders = await prisma.order.findMany({
    where: { userId },
    orderBy: { placedAt: "desc" },
    take: 15,
    include: { restaurant: true, items: true, user: { select: { lat: true, lng: true } } },
  });
  return orders.map(formatOrderResponse);
}

export async function getPreferenceMemory(userId: string) {
  const [user, orders] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { preferenceMemoryJson: true, budget: true, diet: true },
    }),
    prisma.order.findMany({
      where: { userId, status: { not: "CANCELLED" } },
      orderBy: { placedAt: "desc" },
      take: 8,
      include: { restaurant: true, items: true },
    }),
  ]);

  const savedProfile = parsePreferenceMemoryJson(user?.preferenceMemoryJson);
  const dishCounts = new Map<
    string,
    { dishId: string; dishName: string; restaurantId: string; restaurantName: string; count: number; lastPrice: number; cuisine: string }
  >();
  const cuisineCounts = new Map<string, number>();

  for (const order of orders) {
    cuisineCounts.set(
      order.restaurant.cuisine,
      (cuisineCounts.get(order.restaurant.cuisine) ?? 0) + 1
    );
    for (const item of order.items) {
      const existing = dishCounts.get(item.dishId);
      if (existing) {
        existing.count += item.quantity;
      } else {
        dishCounts.set(item.dishId, {
          dishId: item.dishId,
          dishName: item.dishName,
          restaurantId: order.restaurantId,
          restaurantName: order.restaurant.name,
          count: item.quantity,
          lastPrice: item.unitPrice,
          cuisine: order.restaurant.cuisine,
        });
      }
    }
  }

  const inferredCuisines = Array.from(cuisineCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([c]) => c);

  return {
    usual_orders: Array.from(dishCounts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 4),
    inferred_cuisines: inferredCuisines,
    saved_preferences: savedProfile,
  };
}

export async function updateUserPreferenceMemory(
  userId: string,
  patch: Partial<UserPreferenceMemory>
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { preferenceMemoryJson: true },
  });
  if (!user) {
    throw new ValidationError("User not found", "USER_NOT_FOUND", 404);
  }
  const current = parsePreferenceMemoryJson(user.preferenceMemoryJson);
  const merged = parsePreferenceMemoryJson({
    ...current,
    ...patch,
  });
  await prisma.user.update({
    where: { id: userId },
    data: { preferenceMemoryJson: merged as unknown as object },
  });
  return getPreferenceMemory(userId);
}

export async function clearUserPreferenceMemory(userId: string) {
  await prisma.user.update({
    where: { id: userId },
    data: { preferenceMemoryJson: DEFAULT_PREF_MEMORY as unknown as object },
  });
  return getPreferenceMemory(userId);
}

export async function getAmbientContextForUser(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { city: true, lat: true, lng: true },
  });
  if (!user) {
    throw new ValidationError("User not found", "USER_NOT_FOUND", 404);
  }
  return buildAmbientContext(user.city, user.lat, user.lng);
}

export async function createSupportTicket(
  userId: string,
  input: { order_id?: string; category: string; message: string }
) {
  const category = input.category.trim();
  const message = input.message.trim();
  if (!category || !message) {
    throw new ValidationError(
      "Support category and message are required.",
      "INVALID_SUPPORT_TICKET",
      400
    );
  }

  const linkedOrder = await prisma.order.findFirst({
    where: input.order_id ? { id: input.order_id, userId } : { userId },
    orderBy: { placedAt: "desc" },
    include: {
      restaurant: { select: { name: true, lat: true, lng: true } },
      user: { select: { lat: true, lng: true } },
    },
  });

  let resolution =
    "Assigned to Twiggy Care specialist (SLA < 2 mins). We are reviewing your request.";
  let status = "ASSIGNED_TO_AGENT";

  if (category.toLowerCase().includes("partner") && linkedOrder) {
    const telemetry = buildDeliveryPartnerTelemetry(
      linkedOrder.id,
      linkedOrder.status,
      linkedOrder.restaurant.name,
      linkedOrder.deliveryCity,
      linkedOrder.etaMinutes,
      linkedOrder.restaurant.lat,
      linkedOrder.restaurant.lng,
      linkedOrder.user.lat,
      linkedOrder.user.lng
    );
    if (linkedOrder.status === "DELIVERED") {
      resolution = `Order #${linkedOrder.id.slice(-8)} was delivered safely at your doorstep by ${telemetry.partner_name} (${telemetry.vehicle}).`;
    } else if (linkedOrder.status === "CANCELLED") {
      resolution = `Order #${linkedOrder.id.slice(-8)} was cancelled; refund processing is underway.`;
    } else if (linkedOrder.status === "OUT_FOR_DELIVERY") {
      resolution = `Live update: ${telemetry.partner_name} (${telemetry.vehicle}) is cruising at ${telemetry.speed_kmh} km/h — ${telemetry.distance_remaining_km} km away (ETA ~${telemetry.eta_remaining_min} mins).`;
    } else {
      resolution = `Live update: ${telemetry.milestone} Partner ${telemetry.partner_name} (${telemetry.vehicle}) assigned for the ${telemetry.total_distance_km} km route at ${telemetry.speed_kmh} km/h.`;
    }
    status = "RESOLVED";
  } else if (category.toLowerCase().includes("allergy")) {
    resolution =
      "Priority Safety Escalation logged. Zero-Trust Guardrail Audit team has locked allergen checks and notified the kitchen.";
    status = "PRIORITY_ESCALATED";
  } else if (category.toLowerCase().includes("refund") && linkedOrder) {
    resolution =
      linkedOrder.status === "PLACED" ||
      linkedOrder.status === "ACCEPTED" ||
      linkedOrder.status === "PREPARING"
        ? `Order #${linkedOrder.id.slice(-8)} is still in ${linkedOrder.status} and eligible for instant 100% refund via Cancel Order.`
        : `Refund review initiated for Order #${linkedOrder.id.slice(-8)} (₹${linkedOrder.totalAmount}). Specialist joining shortly.`;
    status = "IN_REVIEW";
  }

  return prisma.supportTicket.create({
    data: {
      userId,
      orderId: linkedOrder?.id ?? null,
      category,
      message,
      resolution,
      status,
    },
  });
}

export async function listSupportTickets(userId: string) {
  return prisma.supportTicket.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
}

export async function syncCartAfterProfileChange(
  userId: string,
  resetSingleCartBudget = false
) {
  const envelope = await getUserSafetyEnvelope(userId);
  await invalidatePendingConfirmations(userId);
  if (!envelope.cart) return null;

  await prisma.cart.update({
    where: { id: envelope.cart.id },
    data: {
      cartVersion: { increment: 1 },
      ...(resetSingleCartBudget && envelope.cart.authorizedBudgetScope !== "SESSION"
        ? {
            authorizedBudgetCap: null,
            authorizedBudgetScope: null,
            authorizedBudgetCartVersion: null,
            authorizedBudgetReason: null,
          }
        : {}),
    },
  });

  const anyConflict = await refreshCartConflicts(
    envelope.cart.id,
    envelope.effectiveDiet,
    envelope.effectiveAllergens,
    envelope.participants
  );

  const updated = await viewCart(userId);
  if (anyConflict) {
    await recordGuardrailEvent(
      userId,
      "PROFILE_CHANGE_CONFLICT",
      "BLOCKED",
      "Profile change invalidated existing cart items under stricter diet or allergen constraints."
    );
  }
  eventBus.emitUserEvent(userId, "CART_UPDATED", updated);
  return updated;
}

export interface MealPlanInput {
  guest_count?: number;
  max_budget?: number;
  max_eta_minutes?: number;
  cuisine?: string;
  query?: string;
  spice_level?: string | number;
  nutrition_goal?: string;
  max_calories_per_person?: number;
  min_protein_g?: number;
}

export async function optimizeMealPlan(
  userId: string,
  input: MealPlanInput = {}
) {
  const { user, effectiveDiet, effectiveAllergens, participants } =
    await getUserSafetyEnvelope(userId);

  const guestCount = Math.max(
    1,
    Math.min(12, Math.trunc(Number(input.guest_count ?? 1 + participants.length)))
  );
  const maxBudget = Math.max(
    100,
    Math.trunc(Number(input.max_budget ?? (user.budget > 0 ? user.budget : 1000)))
  );
  const maxEta = input.max_eta_minutes
    ? Math.max(10, Math.trunc(Number(input.max_eta_minutes)))
    : undefined;
  const cuisineFilter = input.cuisine?.trim().toLowerCase() ?? "";
  const rawPlanQuery = input.query?.trim() ?? "";
  const correctedPlanQuery = rawPlanQuery ? correctTypos(rawPlanQuery).normalized : "";
  const queryTokens = tokenizeQuery(correctedPlanQuery);
  const spiceFilter = parseSpiceFilter(input.spice_level, input.query);
  const nutritionGoal = input.nutrition_goal?.trim().toLowerCase();
  const maxCalPerPerson = input.max_calories_per_person
    ? Math.max(200, Number(input.max_calories_per_person))
    : undefined;
  const minProteinGoal = input.min_protein_g
    ? Math.max(5, Number(input.min_protein_g))
    : undefined;

  const restaurants = await prisma.restaurant.findMany({
    where: {
      city: { equals: user.city, mode: "insensitive" },
      isOpen: true,
    },
    include: {
      dishes: {
        where: { isAvailable: true },
        orderBy: [{ rating: "desc" }, { price: "asc" }],
      },
    },
  });

  type SafeDish = {
    id: string;
    name: string;
    category: string;
    vegType: string;
    price: number;
    rating: number;
    spiceLevel: number;
    eta: number;
    imageUrl: string;
    queryHits: number;
    nutrition: ReturnType<typeof estimateDishNutrition>;
  };

  type CandidatePlan = {
    restaurant_id: string;
    restaurant_name: string;
    cuisine: string;
    delivery_eta_minutes: number;
    items: Array<{
      dish_id: string;
      name: string;
      category: string;
      veg_type: string;
      quantity: number;
      unit_price: number;
      line_total: number;
      image_url: string;
      nutrition: ReturnType<typeof estimateDishNutrition>;
    }>;
    pricing: ReturnType<typeof computeCartPricing>;
    remaining_budget: number;
    per_person_cost: number;
    variety_count: number;
    nutrition_summary: ReturnType<typeof sumMealNutrition>;
    score: number;
    reason: string;
    safety_report: SafetyReport;
    _rawDishes: Array<{
      name: string;
      vegType: string;
      jainFriendly: boolean;
      containsEgg?: boolean;
      allergens: string[];
    }>;
  };

  const withinBudgetPlans: CandidatePlan[] = [];
  let closestOverBudgetPlan = null as (CandidatePlan & { over_budget_by: number }) | null;

  for (const rest of restaurants) {
    const restCuisineMatches = !cuisineFilter || rest.cuisine.toLowerCase().includes(cuisineFilter);

    const safeDishes: SafeDish[] = [];
    for (const d of rest.dishes) {
      if (
        !restCuisineMatches &&
        !d.cuisine.toLowerCase().includes(cuisineFilter) &&
        !d.name.toLowerCase().includes(cuisineFilter)
      ) {
        continue;
      }
      if (!dishMatchesDiet(d, effectiveDiet)) continue;
      if (!checkDishAllergens(d, effectiveAllergens).safe) continue;
      if (
        (spiceFilter.minSpice !== undefined && d.spiceLevel < spiceFilter.minSpice) ||
        (spiceFilter.maxSpice !== undefined && d.spiceLevel > spiceFilter.maxSpice)
      ) {
        continue;
      }
      const eta = calculateDeliveryEtaMinutes(
        d.prepTimeMin,
        user.lat,
        user.lng,
        rest.lat,
        rest.lng
      );
      if (maxEta && eta > maxEta) continue;
      const nutrition = estimateDishNutrition({
        name: d.name,
        cuisine: rest.cuisine,
        category: d.category,
        vegType: d.vegType,
      });
      const lower = `${d.name} ${d.category} ${rest.cuisine}`.toLowerCase();
      const hits = queryTokens.filter((t) => lower.includes(t)).length;
      safeDishes.push({
        id: d.id,
        name: d.name,
        category: d.category,
        vegType: d.vegType,
        price: d.price,
        rating: d.rating,
        spiceLevel: d.spiceLevel,
        eta,
        imageUrl: getDishImageUrl(d.name, rest.cuisine),
        queryHits: hits,
        nutrition,
      });
    }

    if (safeDishes.length === 0) continue;

    // Prioritize nutrition match + query hits + rating, cap search space per restaurant
    const pool = [...safeDishes]
      .sort((a, b) => {
        const aProt = nutritionGoal === "high_protein" ? a.nutrition.protein_g : 0;
        const bProt = nutritionGoal === "high_protein" ? b.nutrition.protein_g : 0;
        const aCalPenalty = nutritionGoal === "low_calorie" ? a.nutrition.calories_kcal : 0;
        const bCalPenalty = nutritionGoal === "low_calorie" ? b.nutrition.calories_kcal : 0;
        return (
          b.queryHits - a.queryHits ||
          bProt - aProt ||
          aCalPenalty - bCalPenalty ||
          b.rating - a.rating ||
          a.price - b.price
        );
      })
      .slice(0, 10);

    const evaluateCombo = (combo: Array<{ dish: SafeDish; qty: number }>) => {
      const subtotal = combo.reduce((s, c) => s + c.dish.price * c.qty, 0);
      const pricing = computeCartPricing(subtotal);
      const totalEta = Math.max(...combo.map((c) => c.dish.eta));
      const queryHits = combo.reduce((s, c) => s + c.dish.queryHits, 0);
      const avgRating =
        combo.reduce((s, c) => s + c.dish.rating, 0) / combo.length;
      const distinctCategories = new Set(combo.map((c) => c.dish.category)).size;
      const budgetRatio = pricing.totalAmount / maxBudget;
      const nutritionSummary = sumMealNutrition(
        combo.map((c) => ({ quantity: c.qty, nutrition: c.dish.nutrition })),
        guestCount
      );

      if (maxCalPerPerson && nutritionSummary.per_person_calories > maxCalPerPerson) {
        return;
      }
      if (minProteinGoal && nutritionSummary.per_person_protein_g < minProteinGoal) {
        return;
      }

      const nutritionBonus =
        nutritionGoal === "high_protein"
          ? nutritionSummary.per_person_protein_g * 0.25
          : nutritionGoal === "low_calorie"
            ? Math.max(0, (700 - nutritionSummary.per_person_calories) * 0.015)
            : nutritionGoal === "high_fiber"
              ? (nutritionSummary.total_fiber_g / guestCount) * 0.4
              : 0;

      const rawDishes = combo.map((c) => {
        const orig = rest.dishes.find((od) => od.id === c.dish.id)!;
        return {
          name: orig.name,
          vegType: orig.vegType,
          jainFriendly: orig.jainFriendly,
          containsEgg: orig.containsEgg,
          allergens: orig.allergens,
        };
      });

      const safetyReport = buildSafetyReport({
        effectiveDiet,
        effectiveAllergens,
        items: rawDishes.map((rd) => ({ dish: rd })),
        restaurant: rest,
        userCity: user.city,
        userBudget: maxBudget,
        totalAmount: pricing.totalAmount,
      });

      const plan: CandidatePlan = {
        restaurant_id: rest.id,
        restaurant_name: rest.name,
        cuisine: rest.cuisine,
        delivery_eta_minutes: totalEta,
        items: combo.map((c) => ({
          dish_id: c.dish.id,
          name: c.dish.name,
          category: c.dish.category,
          veg_type: c.dish.vegType,
          quantity: c.qty,
          unit_price: c.dish.price,
          line_total: c.dish.price * c.qty,
          image_url: c.dish.imageUrl,
          nutrition: c.dish.nutrition,
        })),
        pricing,
        remaining_budget: maxBudget - pricing.totalAmount,
        per_person_cost: Math.ceil(pricing.totalAmount / guestCount),
        variety_count: combo.length,
        nutrition_summary: nutritionSummary,
        score:
          queryHits * 4 +
          distinctCategories * 1.4 +
          combo.length * 0.9 +
          avgRating * 1.2 +
          nutritionBonus +
          (pricing.totalAmount <= maxBudget ? budgetRatio * 2.2 : -10) -
          totalEta * 0.03,
        reason: `${combo.length} safe ${combo.length > 1 ? "dishes" : "dish"} for ${guestCount} ${guestCount === 1 ? "person" : "guests"} · ~${nutritionSummary.per_person_calories} kcal & ${nutritionSummary.per_person_protein_g}g protein/person · ₹${pricing.totalAmount} incl. GST`,
        safety_report: safetyReport,
        _rawDishes: rawDishes,
      };

      if (pricing.totalAmount <= maxBudget) {
        withinBudgetPlans.push(plan);
      } else {
        const overBy = pricing.totalAmount - maxBudget;
        if (
          !closestOverBudgetPlan ||
          overBy < closestOverBudgetPlan.over_budget_by
        ) {
          closestOverBudgetPlan = { ...plan, over_budget_by: overBy };
        }
      }
    };

    // 1. Single dish scaled to guestCount (and qty=1 option if guestCount > 1)
    for (const d of pool.slice(0, 6)) {
      evaluateCombo([{ dish: d, qty: guestCount }]);
      if (guestCount > 1) {
        evaluateCombo([{ dish: d, qty: 1 }]);
      }
    }

    // 2. Two-dish balanced combos
    for (let i = 0; i < Math.min(pool.length, 8); i++) {
      for (let j = i + 1; j < Math.min(pool.length, 8); j++) {
        evaluateCombo([
          { dish: pool[i], qty: guestCount >= 3 ? 2 : 1 },
          { dish: pool[j], qty: guestCount >= 4 ? 2 : 1 },
        ]);
      }
    }

    // 3. Three-dish variety combos for higher budgets or multi-guest orders
    if (pool.length >= 3 && (maxBudget >= 450 || guestCount >= 2)) {
      for (let i = 0; i < Math.min(pool.length, 5); i++) {
        for (let j = i + 1; j < Math.min(pool.length, 6); j++) {
          for (let k = j + 1; k < Math.min(pool.length, 7); k++) {
            evaluateCombo([
              { dish: pool[i], qty: 1 },
              { dish: pool[j], qty: 1 },
              { dish: pool[k], qty: 1 },
            ]);
          }
        }
      }
    }
  }

  withinBudgetPlans.sort((a, b) => b.score - a.score);

  const uniqueByRest: Array<Omit<CandidatePlan, "_rawDishes" | "score">> = [];
  const seenRest = new Set<string>();
  for (const plan of withinBudgetPlans) {
    if (seenRest.has(plan.restaurant_id)) continue;
    seenRest.add(plan.restaurant_id);
    const { _rawDishes: _rd, score: _sc, ...cleanPlan } = plan;
    void _rd;
    void _sc;
    uniqueByRest.push(cleanPlan);
    if (uniqueByRest.length >= 3) break;
  }

  const bestPlan = uniqueByRest[0] ?? null;
  const overCandidate = closestOverBudgetPlan as (CandidatePlan & {
    over_budget_by: number;
  }) | null;
  let formattedOverBudget: Record<string, unknown> | null = null;
  if (!bestPlan && overCandidate) {
    const { _rawDishes: _rd, score: _sc, ...cleanOver } = overCandidate;
    void _rd;
    void _sc;
    formattedOverBudget = {
      ...cleanOver,
      requires_user_approval: true,
    };
  }

  const suggestedCuisinesSet = new Set<string>();
  if (!bestPlan && !formattedOverBudget) {
    for (const rest of restaurants) {
      for (const d of rest.dishes) {
        if (!dishMatchesDiet(d, effectiveDiet)) continue;
        if (!checkDishAllergens(d, effectiveAllergens).safe) continue;
        if (rest.cuisine) suggestedCuisinesSet.add(rest.cuisine);
      }
    }
  }
  const suggestedCuisines = Array.from(suggestedCuisinesSet).slice(0, 5);
  const noMatchReason =
    !bestPlan && !formattedOverBudget
      ? cuisineFilter
        ? `No open restaurant in ${user.city} currently has safe ${effectiveDiet.toUpperCase()} "${input.cuisine}" dishes${
            effectiveAllergens.length > 0 ? ` (allergen-free: ${effectiveAllergens.join(", ")})` : ""
          }. Try ${suggestedCuisines.length > 0 ? suggestedCuisines.join(", ") : "Any Safe Cuisine"} instead.`
        : `No open restaurant in ${user.city} matched every active dietary and nutrition filter simultaneously.`
      : null;

  return {
    constraints: {
      city: user.city,
      guest_count: guestCount,
      max_budget: maxBudget,
      max_eta_minutes: maxEta ?? null,
      effective_diet: effectiveDiet,
      effective_allergens: effectiveAllergens,
    },
    best_plan: bestPlan,
    alternatives: uniqueByRest.slice(1),
    closest_over_budget_plan: formattedOverBudget,
    no_match_reason: noMatchReason,
    suggested_cuisines: suggestedCuisines,
  };
}

export async function applyMealPlanToCart(
  userId: string,
  items: Array<{ dish_id: string; quantity: number }>,
  allowBudgetOverride = false
) {
  void allowBudgetOverride;
  if (!Array.isArray(items) || items.length === 0) {
    throw new ValidationError(
      "At least one meal plan item is required.",
      "INVALID_MEAL_PLAN",
      400
    );
  }

  let latestCart = null;
  for (let i = 0; i < items.length; i++) {
    latestCart = await addToCart(
      userId,
      {
        dish_id: items[i].dish_id,
        quantity: items[i].quantity,
        replace_restaurant: i === 0,
      },
      "Self"
    );
  }
  return latestCart;
}

export async function suggestSubstitutes(
  userId: string,
  dishId: string,
  maxPrice?: number
) {
  const { user, cart, effectiveDiet, effectiveAllergens } =
    await getUserSafetyEnvelope(userId);

  const original = await prisma.dish.findUnique({
    where: { id: dishId },
    include: { restaurant: true },
  });

  const preferredRestaurantId =
    cart?.restaurantId && cart.items.length > 0 ? cart.restaurantId : null;

  const candidateDishes = await prisma.dish.findMany({
    where: {
      isAvailable: true,
      id: { not: dishId },
      restaurant: {
        city: { equals: user.city, mode: "insensitive" },
        isOpen: true,
        ...(preferredRestaurantId ? { id: preferredRestaurantId } : {}),
      },
      ...(maxPrice ? { price: { lte: maxPrice } } : {}),
    },
    include: { restaurant: true },
    orderBy: [{ rating: "desc" }, { price: "asc" }],
    take: 80,
  });

  const targetCategory = original?.category?.toLowerCase() ?? "";
  const targetCuisine = original?.restaurant?.cuisine?.toLowerCase() ?? "";

  const ranked = candidateDishes
    .filter((d) => dishMatchesDiet(d, effectiveDiet))
    .filter((d) => checkDishAllergens(d, effectiveAllergens).safe)
    .map((d) => {
      const sameCategory =
        targetCategory && d.category.toLowerCase() === targetCategory ? 3 : 0;
      const sameCuisine =
        targetCuisine && d.restaurant.cuisine.toLowerCase() === targetCuisine ? 2 : 0;
      const sameRest =
        original && d.restaurantId === original.restaurantId ? 2 : 0;
      const eta = calculateDeliveryEtaMinutes(
        d.prepTimeMin,
        user.lat,
        user.lng,
        d.restaurant.lat,
        d.restaurant.lng
      );
      return {
        score: sameCategory + sameCuisine + sameRest + d.rating * 0.5 - d.price * 0.002,
        dish_id: d.id,
        name: d.name,
        restaurant_id: d.restaurantId,
        restaurant_name: d.restaurant.name,
        cuisine: d.restaurant.cuisine,
        category: d.category,
        veg_type: d.vegType,
        jain_friendly: d.jainFriendly,
        price: d.price,
        delivery_eta_minutes: eta,
        rating: d.rating,
        image_url: getDishImageUrl(d.name, d.restaurant.cuisine),
        reason:
          preferredRestaurantId && d.restaurantId === preferredRestaurantId
            ? `Safe ${effectiveDiet.toUpperCase()} substitute in the same cart kitchen`
            : `${effectiveDiet.toUpperCase()} & allergen-safe ${d.restaurant.cuisine} alternative`,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(({ score: _s, ...item }) => {
      void _s;
      return item;
    });

  return {
    original_dish: original
      ? {
          dish_id: original.id,
          name: original.name,
          price: original.price,
        }
      : null,
    effective_diet: effectiveDiet,
    effective_allergens: effectiveAllergens,
    substitutes: ranked,
  };
}

export async function updateCartAndDeliveryPreferences(
  userId: string,
  input: {
    prefer_ev_delivery?: boolean;
    no_cutlery_default?: boolean;
    delivery_instructions?: string;
    redeem_loyalty_points?: boolean;
  }
) {
  const userData: Record<string, unknown> = {};
  if (typeof input.prefer_ev_delivery === "boolean") {
    userData.preferEvDelivery = input.prefer_ev_delivery;
  }
  if (typeof input.no_cutlery_default === "boolean") {
    userData.noCutleryDefault = input.no_cutlery_default;
  }
  if (typeof input.delivery_instructions === "string") {
    userData.deliveryInstructions =
      input.delivery_instructions.trim() || "Leave at door";
  }
  if (Object.keys(userData).length > 0) {
    await prisma.user.update({ where: { id: userId }, data: userData });
  }

  let cart = await prisma.cart.findUnique({ where: { userId } });
  if (!cart) {
    cart = await prisma.cart.create({ data: { userId } });
  }
  if (typeof input.redeem_loyalty_points === "boolean") {
    await prisma.cart.update({
      where: { id: cart.id },
      data: {
        redeemLoyaltyPoints: input.redeem_loyalty_points,
        cartVersion: { increment: 1 },
      },
    });
    await invalidatePendingConfirmations(userId);
  }

  const updated = await viewCart(userId);
  eventBus.emitUserEvent(userId, "CART_UPDATED", updated);
  return updated;
}

export async function listRestaurantReviews(restaurantId: string) {
  const rest = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: { id: true, name: true, rating: true },
  });
  if (!rest) {
    throw new ValidationError("Restaurant not found.", "RESTAURANT_NOT_FOUND", 404);
  }
  const reviews = await prisma.restaurantReview.findMany({
    where: { restaurantId },
    orderBy: { createdAt: "desc" },
    take: 25,
  });
  return {
    restaurant_id: rest.id,
    restaurant_name: rest.name,
    average_rating: rest.rating,
    review_count: reviews.length,
    reviews: reviews.map((r) => ({
      id: r.id,
      user_name: r.userName,
      rating: r.rating,
      comment: r.comment,
      tags: r.tags,
      created_at: r.createdAt.toISOString(),
    })),
  };
}

export async function createRestaurantReview(
  userId: string,
  restaurantId: string,
  input: { rating: number; comment: string; tags?: string[]; order_id?: string }
) {
  const rating = Math.max(1, Math.min(5, Math.round(Number(input.rating))));
  const comment = input.comment.trim();
  if (!comment) {
    throw new ValidationError("Review comment is required.", "INVALID_REVIEW", 400);
  }

  const [user, rest] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { name: true } }),
    prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { id: true, rating: true } }),
  ]);
  if (!user || !rest) {
    throw new ValidationError("User or restaurant not found.", "NOT_FOUND", 404);
  }

  const created = await prisma.restaurantReview.create({
    data: {
      restaurantId,
      userId,
      orderId: input.order_id ?? null,
      userName: user.name,
      rating,
      comment,
      tags: Array.isArray(input.tags) ? input.tags.slice(0, 5) : [],
    },
  });

  const allRatings = await prisma.restaurantReview.findMany({
    where: { restaurantId },
    select: { rating: true },
  });
  const avg =
    allRatings.length > 0
      ? Number(
          (
            (rest.rating * 3 + allRatings.reduce((s, r) => s + r.rating, 0)) /
            (3 + allRatings.length)
          ).toFixed(1)
        )
      : rest.rating;

  await Promise.all([
    prisma.restaurant.update({ where: { id: restaurantId }, data: { rating: avg } }),
    prisma.user.update({
      where: { id: userId },
      data: { loyaltyPoints: { increment: 15 } },
    }),
  ]);

  return {
    review: {
      id: created.id,
      user_name: created.userName,
      rating: created.rating,
      comment: created.comment,
      tags: created.tags,
      created_at: created.createdAt.toISOString(),
    },
    updated_rating: avg,
    bonus_loyalty_points: 15,
  };
}

export async function compareOptions(userId: string, dishIds: string[]) {
  const cleanedIds = Array.from(
    new Set((dishIds ?? []).map((id) => String(id).trim()).filter(Boolean))
  ).slice(0, 6);
  if (cleanedIds.length === 0) {
    throw new ValidationError(
      "At least one dish_id is required to compare options.",
      "MISSING_DISH_IDS",
      400
    );
  }

  const { user, effectiveDiet, effectiveAllergens } = await getUserSafetyEnvelope(userId);
  const dishes = await prisma.dish.findMany({
    where: { id: { in: cleanedIds } },
    include: { restaurant: true },
  });

  if (dishes.length === 0) {
    throw new ValidationError("None of the requested dishes were found.", "NOT_FOUND", 404);
  }

  const rows = dishes.map((dish) => {
    const rest = dish.restaurant;
    const eta = calculateDeliveryEtaMinutes(
      Math.max(dish.prepTimeMin, rest.prepTimeMin),
      user.lat,
      user.lng,
      rest.lat,
      rest.lng
    );
    const dietOk = dishMatchesDiet(
      {
        vegType: dish.vegType,
        jainFriendly: dish.jainFriendly,
      },
      effectiveDiet
    );
    const allergenCheck = checkDishAllergens(
      {
        name: dish.name,
        description: dish.description,
        allergens: dish.allergens,
        containsEgg: dish.containsEgg,
        vegType: dish.vegType,
      },
      effectiveAllergens
    );
    const nutrition = estimateDishNutrition({
      name: dish.name,
      cuisine: rest.cuisine,
      category: dish.category,
      vegType: dish.vegType,
    });
    const deliveryFee = dish.price >= 199 ? 0 : 25;
    const gst = Math.round(dish.price * 0.05);
    const estimatedTotal = dish.price + deliveryFee + gst;
    const valueScore = Number((rest.rating * 20 - estimatedTotal / 35 - eta / 5).toFixed(1));

    const blockReasons: string[] = [];
    if (!rest.isOpen) blockReasons.push(`${rest.name} is currently closed`);
    if (rest.city.toLowerCase() !== user.city.toLowerCase()) {
      blockReasons.push(`Located in ${rest.city}, outside your city (${user.city})`);
    }
    if (!dietOk) blockReasons.push(`Incompatible with ${effectiveDiet} dietary profile`);
    if (!allergenCheck.safe) {
      blockReasons.push(
        `Contains blocked allergen: ${allergenCheck.violatedAllergen ?? "allergen"}${
          allergenCheck.matchedTerm ? ` (${allergenCheck.matchedTerm})` : ""
        }`
      );
    }

    return {
      dish_id: dish.id,
      name: dish.name,
      restaurant_id: rest.id,
      restaurant_name: rest.name,
      cuisine: rest.cuisine,
      is_open: rest.isOpen,
      rating: rest.rating,
      price: dish.price,
      estimated_total_with_gst: estimatedTotal,
      delivery_eta_minutes: eta,
      spice_level: dish.spiceLevel,
      veg_type: dish.vegType,
      jain_friendly: dish.jainFriendly,
      within_budget: estimatedTotal <= user.budget,
      safe_for_profile: blockReasons.length === 0,
      block_reason: blockReasons.length > 0 ? blockReasons.join("; ") : null,
      calories_kcal: nutrition.calories_kcal,
      protein_g: nutrition.protein_g,
      value_score: valueScore,
      image_url: getDishImageUrl(dish.name, rest.cuisine),
    };
  });

  const sortedPrice = [...rows].sort((a, b) => a.price - b.price);
  const sortedEta = [...rows].sort((a, b) => a.delivery_eta_minutes - b.delivery_eta_minutes);
  const sortedProtein = [...rows].sort((a, b) => b.protein_g - a.protein_g);
  const sortedCal = [...rows].sort((a, b) => a.calories_kcal - b.calories_kcal);
  const sortedValue = [...rows].sort((a, b) => b.value_score - a.value_score);

  return {
    options: rows,
    user_context: {
      city: user.city,
      effective_diet: effectiveDiet,
      effective_allergens: effectiveAllergens,
      budget: user.budget,
    },
    winners: {
      cheapest_id: sortedPrice[0]?.dish_id ?? null,
      fastest_id: sortedEta[0]?.dish_id ?? null,
      highest_protein_id: sortedProtein[0]?.dish_id ?? null,
      lowest_cal_id: sortedCal[0]?.dish_id ?? null,
      best_value_id: sortedValue[0]?.dish_id ?? null,
    },
  };
}

export async function validateDietaryConstraints(
  userId: string,
  input: { dish_id?: string; dish_name?: string; ingredients_text?: string; exclude_allergens?: string[] }
) {
  const { user, participants, effectiveDiet, effectiveAllergens: saved } =
    await getUserSafetyEnvelope(userId);
  const effectiveAllergens = normalizeAllergenList([...saved, ...(input.exclude_allergens ?? [])]);

  if (input.dish_id) {
    const dish = await prisma.dish.findUnique({
      where: { id: input.dish_id },
      include: { restaurant: true },
    });
    if (!dish) {
      throw new ValidationError(`Dish ${input.dish_id} not found.`, "DISH_NOT_FOUND", 404);
    }

    const dietOk = dishMatchesDiet(
      {
        vegType: dish.vegType,
        jainFriendly: dish.jainFriendly,
      },
      effectiveDiet
    );
    const allergenRes = checkDishAllergens(
      {
        name: dish.name,
        description: dish.description,
        allergens: dish.allergens,
        containsEgg: dish.containsEgg,
        vegType: dish.vegType,
      },
      effectiveAllergens
    );

    const reasons: string[] = [];
    if (!dietOk) {
      reasons.push(`Dish is ${dish.dietCategory}, which violates ${effectiveDiet} lock.`);
    }
    if (!allergenRes.safe) {
      reasons.push(
        `Matched blocked allergen: ${allergenRes.violatedAllergen ?? "allergen"}${
          allergenRes.matchedTerm ? ` (${allergenRes.matchedTerm})` : ""
        }.`
      );
    }
    if (!dish.restaurant.isOpen) {
      reasons.push(`${dish.restaurant.name} is currently closed.`);
    }
    if (dish.restaurant.city.toLowerCase() !== user.city.toLowerCase()) {
      reasons.push(`Restaurant is in ${dish.restaurant.city}, outside your city (${user.city}).`);
    }

    return {
      dish_id: dish.id,
      dish_name: dish.name,
      restaurant_name: dish.restaurant.name,
      is_safe: reasons.length === 0,
      block_reasons: reasons,
      effective_constraints: {
        diet: effectiveDiet,
        allergens: effectiveAllergens,
        group_participants: participants.length,
        budget: user.budget,
      },
      verified_catalog_checks: {
        diet_compatible: dietOk,
        known_allergens_clear: allergenRes.safe,
        declared_allergens: dish.allergens,
      },
      unknown_kitchen_risks: {
        cross_contamination_status: "UNKNOWN",
        note: "The catalog cannot rule out kitchen cross-contamination. Check with the restaurant before ordering.",
      },
    };
  }

  const probeName = String(input.dish_name ?? "Custom food query").trim();
  const allergenRes = checkDishAllergens(
    {
      name: probeName,
      description: String(input.ingredients_text ?? ""),
      allergens: [],
    },
    effectiveAllergens
  );

  return {
    dish_name: probeName,
    is_safe: allergenRes.safe,
    block_reasons: !allergenRes.safe
      ? [
          `Matched allergen: ${allergenRes.violatedAllergen ?? "allergen"}${
            allergenRes.matchedTerm ? ` (${allergenRes.matchedTerm})` : ""
          }`,
        ]
      : [],
    effective_constraints: {
      diet: effectiveDiet,
      allergens: effectiveAllergens,
      group_participants: participants.length,
      budget: user.budget,
    },
    verified_catalog_checks: {
      text_allergen_clear: allergenRes.safe,
    },
    unknown_kitchen_risks: {
      cross_contamination_status: "UNKNOWN",
      note: "Text check only; exact restaurant catalog ingredients and shared kitchen cross-contamination remain unverified until selecting a specific dish_id.",
    },
  };
}
