import { normalizeAllergenList } from "../guardrails";

const allergenTerms = "peanuts?|groundnuts?|moongphali|mungphali|dairy|milk|eggs?|gluten|wheat|soy(?:a)?|sesame|mustard|tree[ _-]nuts?|nuts?|fish|shellfish|kaju|badam|cashews?|almonds?|walnuts?|pistachios?|मूंगफली|పల్లీలు|మూంగ్‌ఫలి|दूध|పాలు";

export function mentionedAllergens(text: string) {
  const matches = Array.from(text.matchAll(new RegExp(`(?<![a-z])(${allergenTerms})(?![a-z])`, "giu")), m => m[1]);
  if (matches.some(x => /^nuts?$/i.test(x))) matches.push("peanut");
  return normalizeAllergenList(matches);
}

export function isAllergenFollowUp(text: string) {
  return (/\b(?:allergens?|allergies|allergy|cross[- ]?contact)\b/i.test(text) || mentionedAllergens(text).length > 0)
    && /\b(?:these|those|they|them|this|that|it|above|first|second|third|fourth|option[s]?|included|contain[s]?|include[s]?|in any|in all)\b/i.test(text)
    && (/^(?:are|is|do|does|which|what|can you check|check|any|how about)\b/i.test(text.trim()) ||
      /\?|\b(?:included|contains?|has|have)\b/i.test(text));
}

export type Limits = {
  max_total?: number;
  exclude_allergens?: string[];
  jain_only?: boolean;
  veg_only?: boolean;
  max_eta_minutes?: number;
};

/**
 * Extract persistent conversation-turn dietary, allergen, spend, and ETA limits
 * across English, Hindi, Hinglish, and Telugu (including Devanagari/Telugu numerals).
 */
export function limitsFor(text: string, previous: Limits = {}): Limits {
  if (
    /^(?:reset|forget|clear)\s+(?:my\s+|the\s+)?(?:previous\s+|prior\s+)?(?:preferences?|constraints?|memory|conversation)/i.test(
      text
    )
  ) {
    return {};
  }

  const normalized = text
    .normalize("NFKC")
    .replace(/[०-९౦-౯]/gu, (digit) =>
      String(digit.charCodeAt(0) - (digit >= "౦" ? 0x0c66 : 0x0966))
    )
    .replace(/\s+/g, " ")
    .trim();

  const next: Limits = { ...previous };
  if (/^(what if|suppose|if i|how much would)/i.test(normalized)) {
    return next;
  }

  const cap = normalized.match(
    /(?:\b(?:under|below|within|up to|max(?:imum)?|budget(?: is| to)?|less than|at most|no more than)|के अंदर|లోపు)\s*(?:₹|rs\.?|inr)?\s*([\d,]+)(?![\d,]|\s*(?:min|km|kcal|hour|मिनट|నిమిష))|(?:₹|rs\.?|inr)?\s*(\d[\d,]*)\s*(?:rupees? |rupaye |रुपये |రూపాయలు )?(?:ke andar|tak\b|के अंदर|तक|లోపు|lopu|including|budget)|₹\s*([\d,]+)\s*for/i
  );
  if (cap) {
    const rawCap = cap[1] || cap[2] || cap[3];
    if (rawCap) {
      const parsedCap = Number(rawCap.replace(/,/g, ""));
      if (Number.isFinite(parsedCap) && parsedCap > 0) {
        next.max_total = parsedCap;
      }
    }
  }

  const eta = normalized.match(/(\d+)\s*(?:mins?\b|minutes?\b|मिनट|నిమిషాలు|నిమిషాల్లో)/i);
  if (eta) {
    const parsedEta = Number(eta[1]);
    if (Number.isFinite(parsedEta) && parsedEta > 0) {
      next.max_eta_minutes = parsedEta;
    }
  }

  if (/\bjain\b|जैन|జైన్/i.test(normalized)) {
    next.jain_only = true;
  }
  if (/\bveg(?:etarian)?\b|शाकाहारी|వెజ్/i.test(normalized.replace(/non[- ]?veg/gi, ""))) {
    next.veg_only = true;
  }

  // Collect all explicitly excluded allergens in lists across scripts without loosening prior limits.
  const terms = allergenTerms;
  const ingredient = new RegExp(`^(${terms})(?![a-z])`, "iu");
  const blocked: string[] = [];
  const add = (item: string) => {
    blocked.push(item);
    if (/^nuts?$/i.test(item)) blocked.push("peanut");
  };

  for (const m of normalized.matchAll(
    /\b(?:without|no|avoid|allergic to|allergy to|exclude|can't eat|cannot eat|free of)\s+/gi
  )) {
    let tail = normalized.slice((m.index ?? 0) + m[0].length);
    while (tail) {
      const found = ingredient.exec(tail);
      if (!found) break;
      add(found[1]);
      tail = tail.slice(found[0].length);
      const sep = /^\s*(?:,\s*(?:(?:and|or)\s+)?|(?:and|or)\s+|[&+/]\s*)/i.exec(tail);
      if (!sep) break;
      tail = tail.slice(sep[0].length);
    }
  }

  for (const m of normalized.matchAll(
    new RegExp(`(?<![a-z])(${terms})[ -]?(?:free|allergy|nahi|mat|vaddu|వద్దు|नहीं)`, "giu")
  )) {
    add(m[1]);
  }

  const mergedAllergens = normalizeAllergenList([
    ...(previous.exclude_allergens ?? []),
    ...blocked,
  ]);
  if (mergedAllergens.length > 0) {
    next.exclude_allergens = mergedAllergens;
  }

  return next;
}

/**
 * Merge model/fallback tool arguments with tracked turn limits so tools may tighten
 * constraints but never relax dietary, allergen, spend, or ETA limits set earlier.
 */
export function mergeTurnLimits(
  args: Record<string, unknown>,
  limits: Limits
): Record<string, unknown> {
  const next = { ...args };
  for (const key of ["max_total", "max_eta_minutes"] as const) {
    const limit = limits[key];
    const requested = args[key];
    if (limit !== undefined) {
      next[key] = typeof requested === "number" ? Math.min(limit, requested) : limit;
    }
  }
  if (limits.jain_only) next.jain_only = true;
  if (limits.veg_only) next.veg_only = true;
  if (limits.exclude_allergens?.length) {
    next.exclude_allergens = normalizeAllergenList([
      ...limits.exclude_allergens,
      ...(Array.isArray(args.exclude_allergens)
        ? args.exclude_allergens.filter((x): x is string => typeof x === "string")
        : []),
    ]);
  }
  return next;
}
