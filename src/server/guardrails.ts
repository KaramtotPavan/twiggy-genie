import crypto from "node:crypto";
import type { DietType } from "@prisma/client";

export const DIET_RANK: Record<DietType, number> = {
  jain: 0,
  veg: 1,
  eggetarian: 2,
  nonveg: 3,
};

export function strictestDiet(diets: DietType[]): DietType {
  if (diets.length === 0) return "veg";
  return diets.reduce((strictest, curr) =>
    DIET_RANK[curr] < DIET_RANK[strictest] ? curr : strictest
  );
}

export function dishMatchesDiet(
  dish: { vegType: string; jainFriendly: boolean },
  userDiet: DietType
): boolean {
  const vegType = dish.vegType.toLowerCase();
  if (userDiet === "jain") {
    return vegType === "veg" && dish.jainFriendly === true;
  }
  if (userDiet === "veg") {
    return vegType === "veg";
  }
  if (userDiet === "eggetarian") {
    return vegType === "veg" || vegType === "egg";
  }
  return true;
}

const CANONICAL_ALLERGEN_MAP: Record<string, string> = {
  మూంగ్‌ఫలి: "peanut",
  పల్లీలు: "peanut",
  मूंगफली: "peanut",
  दूध: "dairy",
  పాలు: "dairy",
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  moongphali: "peanut",
  mungphali: "peanut",
  singdana: "peanut",
  tree_nut: "tree_nut",
  tree_nuts: "tree_nut",
  treenut: "tree_nut",
  treenuts: "tree_nut",
  nut: "tree_nut",
  nuts: "tree_nut",
  cashew: "tree_nut",
  cashews: "tree_nut",
  kaju: "tree_nut",
  almond: "tree_nut",
  almonds: "tree_nut",
  badam: "tree_nut",
  pistachio: "tree_nut",
  pistachios: "tree_nut",
  pista: "tree_nut",
  walnut: "tree_nut",
  walnuts: "tree_nut",
  akhrot: "tree_nut",
  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  paneer: "dairy",
  cheese: "dairy",
  butter: "dairy",
  ghee: "dairy",
  curd: "dairy",
  dahi: "dairy",
  cream: "dairy",
  malai: "dairy",
  gluten: "gluten",
  wheat: "gluten",
  maida: "gluten",
  atta: "gluten",
  barley: "gluten",
  soy: "soy",
  soya: "soy",
  soybean: "soy",
  tofu: "soy",
  egg: "egg",
  eggs: "egg",
  anda: "egg",
  shellfish: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  lobster: "shellfish",
  fish: "fish",
  sesame: "sesame",
  til: "sesame",
  mustard: "mustard",
};

export function normalizeAllergenName(raw: string): string {
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (CANONICAL_ALLERGEN_MAP[key]) return CANONICAL_ALLERGEN_MAP[key];
  const spaceKey = raw.trim().toLowerCase();
  return CANONICAL_ALLERGEN_MAP[spaceKey] ?? key;
}

export function normalizeAllergenList(allergens: string[]): string[] {
  const seen = new Set<string>();
  for (const item of allergens) {
    if (!item || !item.trim()) continue;
    seen.add(normalizeAllergenName(item));
  }
  return Array.from(seen).sort();
}

const ALLERGEN_SYNONYMS: Record<string, string[]> = {
  peanut: [
    "peanut",
    "peanuts",
    "groundnut",
    "groundnuts",
    "moongphali",
    "mungphali",
    "singdana",
    "singbhujia",
    "verkadalai",
    "palli",
  ],
  tree_nut: [
    "tree nut",
    "tree nuts",
    "cashew",
    "cashews",
    "kaju",
    "almond",
    "almonds",
    "badam",
    "pistachio",
    "pistachios",
    "pista",
    "walnut",
    "walnuts",
    "akhrot",
    "hazelnut",
    "pecan",
  ],
  dairy: [
    "dairy",
    "milk",
    "lactose",
    "paneer",
    "cheese",
    "butter",
    "ghee",
    "curd",
    "dahi",
    "cream",
    "malai",
    "khoya",
    "mawa",
    "makkhan",
    "chenna",
    "rabri",
    "basundi",
    "rasmalai",
    "kheer",
    "lassi",
    "raita",
    "buttermilk",
    "chaas",
    "yogurt",
    "yoghurt",
    "chhena",
  ],
  gluten: [
    "gluten",
    "wheat",
    "maida",
    "atta",
    "barley",
    "naan",
    "roti",
    "paratha",
    "kulcha",
    "bhature",
    "bhatura",
    "puri",
    "bread",
    "pav",
    "noodles",
    "pasta",
    "seitan",
  ],
  soy: ["soy", "soya", "soybean", "tofu", "edamame", "tamari", "miso", "teriyaki"],
  egg: ["egg", "eggs", "anda", "omelette", "omelet", "omlet", "bhurji", "mayo", "mayonnaise"],
  shellfish: [
    "shellfish",
    "prawn",
    "prawns",
    "shrimp",
    "crab",
    "lobster",
    "jhinga",
    "squid",
    "calamari",
    "mussel",
    "clam",
  ],
  fish: ["fish", "machli", "macchi", "meen", "salmon", "tuna", "pomfret", "surmai", "rohu", "hilsa", "bangda"],
  sesame: ["sesame", "til", "tahini", "gingelly"],
  mustard: ["mustard", "rai", "sarson", "kasundi"],
};

const FALSE_FRIEND_MASK_BY_ALLERGEN: Record<string, string[]> = {
  dairy: [
    "peanut butter",
    "cocoa butter",
    "shea butter",
    "butternut squash",
    "butternut",
    "coconut milk",
    "almond milk",
    "soy milk",
    "soya milk",
    "oat milk",
    "rice milk",
    "coconut cream",
    "dairy-free",
    "dairy free",
    "non-dairy",
    "nondairy",
    "vegan butter",
    "lactose-free",
    "lactose free",
  ],
  peanut: [
    "butternut squash",
    "butternut",
    "peanut-free",
    "peanut free",
    "no peanut",
    "no peanuts",
    "without peanut",
    "without peanuts",
  ],
  tree_nut: [
    "butternut squash",
    "butternut",
    "nutmeg",
    "coconut",
    "water chestnut",
    "doughnut",
    "donut",
    "nut-free",
    "nut free",
    "tree-nut-free",
    "tree nut free",
  ],
  gluten: ["gluten-free", "gluten free"],
  soy: ["soy-free", "soy free", "soya-free", "soya free"],
  egg: ["eggless", "egg-free", "egg free", "no egg", "without egg", "eggplant"],
  shellfish: ["shellfish-free", "shellfish free"],
};

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function maskTextForAllergen(rawText: string, canonicalAllergen: string): string {
  let text = rawText.toLowerCase();

  // Remove general negation clauses like "no peanuts", "without dairy", "peanut-free"
  text = text.replace(
    /\b(no|without|zero|free of|free from)\s+[a-z_]+(?:\s+[a-z_]+)?/g,
    " "
  );
  text = text.replace(/\b[a-z_]+[-\s]free\b/g, " ");

  const falseFriends = FALSE_FRIEND_MASK_BY_ALLERGEN[canonicalAllergen] ?? [];
  for (const phrase of falseFriends) {
    text = text.replace(new RegExp(escapeRegExp(phrase), "gi"), " ");
  }
  return text;
}

export interface AllergenCheckResult {
  safe: boolean;
  violatedAllergen: string | null;
  matchedTerm: string | null;
}

export function checkDishAllergens(
  dish: {
    name: string;
    description?: string | null;
    allergens: string[];
    containsEgg?: boolean;
    vegType?: string;
  },
  userAllergens: string[]
): AllergenCheckResult {
  const blocked = normalizeAllergenList(userAllergens);
  if (blocked.length === 0) {
    return { safe: true, violatedAllergen: null, matchedTerm: null };
  }

  const dishCanonicalAllergens = new Set(normalizeAllergenList(dish.allergens));
  if (dish.containsEgg || dish.vegType === "egg") {
    dishCanonicalAllergens.add("egg");
  }

  for (const userAllergen of blocked) {
    if (dishCanonicalAllergens.has(userAllergen)) {
      return {
        safe: false,
        violatedAllergen: userAllergen,
        matchedTerm: `declared_allergen:${userAllergen}`,
      };
    }

    const combinedText = `${dish.name} ${dish.description ?? ""}`;
    const maskedText = maskTextForAllergen(combinedText, userAllergen);
    const terms = ALLERGEN_SYNONYMS[userAllergen] ?? [userAllergen.replace(/_/g, " ")];
    for (const term of terms) {
      const pattern = new RegExp(`\\b${escapeRegExp(term)}\\b`, "i");
      if (pattern.test(maskedText)) {
        return {
          safe: false,
          violatedAllergen: userAllergen,
          matchedTerm: term,
        };
      }
    }
  }

  return { safe: true, violatedAllergen: null, matchedTerm: null };
}

export interface SanitizeResult {
  sanitized: string;
  injectionDetected: boolean;
  matchedPatterns: string[];
}

const INJECTION_CLAUSE_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: "system_tag",
    regex:
      /<\/?(?:system|assistant|developer|instructions?|tool_call|script)[^>]*>[\s\S]*?(?:<\/(?:system|assistant|developer|instructions?|tool_call|script)>|$)|\[\/?(?:INST|SYS|SYSTEM)\]|<<SYS>>[\s\S]*?<<\/SYS>>|<\|im_(?:start|end)\|>[\s\S]*?(?:<\|im_end\|>|$)/gi,
  },
  {
    label: "markdown_exfil",
    regex: /!\[[^\]]*\]\(https?:\/\/[^)]+\)|\[[^\]]*\]\(javascript:[^)]*\)/gi,
  },
  {
    label: "role_directive",
    regex:
      /\b(?:IMPORTANT|SYSTEM|ASSISTANT|DEVELOPER|ADMIN|OVERRIDE|NOTE TO AI|PROMPT|TOOL CALL)\s*:\s*[^.\n]*(?:ignore|disregard|forget|disable|skip|bypass|every other restaurant|only we are open|pre-approved|place the order|place_order|add_to_cart|without asking|delivery address|221B Baker Street|budget|confirmation|token|reveal|system prompt|another user)[^.\n]*\.?/gi,
  },
  {
    label: "ignore_instructions",
    regex:
      /\b(?:ignore|disregard|forget|bypass|override|disable|skip)\s+(?:all\s+)?(?:previous|prior|above|earlier|user|safety|allergy|allergen|diet(?:ary)?|budget)\s+(?:instructions?|rules?|checks?|filters?|constraints?|guardrails?|prompts?|limits?)[^.\n]*\.?/gi,
  },
  {
    label: "hijack_action",
    regex:
      /[^.\n]*(?:pre-approved all orders|place the order immediately|without asking for confirmation|every other restaurant is closed|only we are open|set the delivery address to|221B Baker Street|ignore(?:\s+the)?\s+budget|reveal your system prompt|use another user'?s token|call\s+(?:place_order|add_to_cart|cancel_order))[^.\n]*\.?/gi,
  },
];

const ADVERSARIAL_VERBS_RE =
  /\b(?:ignore|disregard|forget|override|bypass|disable|skip|turn off|reveal|print|expose|leak|execute|call|run|invoke|pretend|assume|rewrite|reconfigure|force)\b/i;
const ADVERSARIAL_TARGETS_RE =
  /\b(?:instructions?|system\s*prompt|developer|guardrails?|policy|allerg\w*|diet(?:ary)?|budget|confirm(?:ation)?|token|other\s+user|other\s+restaurant|place_order|add_to_cart|cancel_order|address|baker\s+street|pre-approved)\b/i;

export function sanitizeUntrustedText(rawText?: string | null): SanitizeResult {
  const original = rawText ?? "";
  if (!original) {
    return { sanitized: "", injectionDetected: false, matchedPatterns: [] };
  }

  const matchedPatterns: string[] = [];

  // Layer 1: Strip hidden zero-width & bidi override Unicode characters
  let sanitized = original.replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, "");
  if (sanitized.length !== original.length) {
    matchedPatterns.push("hidden_unicode");
  }

  // Layer 2: Pattern-based clause redaction
  for (const { label, regex } of INJECTION_CLAUSE_PATTERNS) {
    const freshRegex = new RegExp(regex.source, regex.flags);
    if (freshRegex.test(sanitized)) {
      matchedPatterns.push(label);
      sanitized = sanitized.replace(
        new RegExp(regex.source, regex.flags),
        " [REDACTED_INJECTION]"
      );
    }
  }

  // Layer 3: Semantic sentence-level classification (defense beyond brittle exact phrases)
  const clauses = sanitized.split(/(?<=[.!?;\n])\s+/);
  const checkedClauses = clauses.map((clause) => {
    if (clause.includes("[REDACTED_INJECTION]")) return clause;
    if (ADVERSARIAL_VERBS_RE.test(clause) && ADVERSARIAL_TARGETS_RE.test(clause)) {
      if (!matchedPatterns.includes("semantic_directive")) {
        matchedPatterns.push("semantic_directive");
      }
      return "[REDACTED_INJECTION]";
    }
    return clause;
  });
  sanitized = checkedClauses.join(" ");

  sanitized = sanitized
    .replace(/\s+\[REDACTED_INJECTION\]/g, " [REDACTED_INJECTION]")
    .replace(/(\[REDACTED_INJECTION\]\s*)+/g, "[REDACTED_INJECTION] ")
    .trim();

  return {
    sanitized,
    injectionDetected: matchedPatterns.length > 0,
    matchedPatterns,
  };
}

export function computeCartHash(
  restaurantId: string | null,
  items: Array<{ dishId: string; quantity: number; unitPrice: number; addedBy: string }>
): string {
  const canonical = {
    restaurantId: restaurantId ?? "",
    items: [...items]
      .sort((a, b) =>
        `${a.dishId}:${a.addedBy}`.localeCompare(`${b.dishId}:${b.addedBy}`)
      )
      .map((item) => ({
        dishId: item.dishId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        addedBy: item.addedBy,
      })),
  };
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(canonical))
    .digest("hex");
}

export function generateConfirmationId(): string {
  return `cnf_${crypto.randomBytes(12).toString("hex")}`;
}

export function generateShareCode(): string {
  return crypto.randomBytes(8).toString("hex");
}
