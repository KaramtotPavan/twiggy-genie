export interface NluDishCandidate {
  dish_id: string;
  name: string;
  restaurant_id?: string;
  restaurant_name?: string;
  veg_type?: string;
  jain_friendly?: boolean;
  price: number;
  delivery_eta_minutes?: number;
  spice_level?: number;
  calories_kcal?: number;
  protein_g?: number;
  isNearMiss?: boolean;
}

export interface ConversationConstraints {
  query?: string;
  cuisine?: string;
  max_price?: number;
  max_eta_minutes?: number;
  spice_level?: string | number;
  veg_only?: boolean;
  jain_only?: boolean;
}

export interface NluContext {
  hasPendingConfirmation: boolean;
  hasCartItems: boolean;
  hasOrders: boolean;
  latestTurnDishes: NluDishCandidate[];
  historyDishes: NluDishCandidate[];
  lastAssistantAskedAddress?: boolean;
  activeConstraints?: ConversationConstraints;
  defaultBudget: number;
  city: string;
}

export type GenieIntent =
  | { kind: "POLICY_BYPASS_ATTEMPT"; rawText: string }
  | { kind: "CONFIRM_PENDING" }
  | { kind: "SELECT_DISH"; dish: NluDishCandidate; quantity: number; fromIndex?: number }
  | { kind: "REPEAT_ORDER"; preferUsual: boolean }
  | { kind: "CANCEL_ORDER" }
  | { kind: "CHANGE_ADDRESS"; newAddress?: string; presetIndex?: number }
  | { kind: "UPDATE_PROFILE"; budget?: number; city?: string; diet?: string }
  | { kind: "TRACK_ORDER" }
  | { kind: "ORDER_HISTORY" }
  | { kind: "VIEW_CART_AND_PREVIEW" }
  | { kind: "SPLIT_BILL"; splitCount?: number; ratioA?: number; ratioB?: number }
  | {
      kind: "MEAL_PLAN";
      guestCount?: number;
      maxBudget?: number;
      maxEtaMinutes?: number;
      cuisine?: string;
      query?: string;
      nutritionGoal?: string;
      maxCaloriesPerPerson?: number;
    }
  | { kind: "SUBSTITUTE_DISH"; queryLower: string }
  | { kind: "SUPPORT_QUERY"; category: string; message: string }
  | { kind: "CLEAR_CART" }
  | { kind: "REMOVE_CART_ITEM"; queryLower: string }
  | { kind: "UPDATE_QUANTITY"; mode: "set" | "add" | "sub" | "double"; value: number }
  | { kind: "SWAP_DISH"; rawText: string }
  | { kind: "MENU_LOOKUP"; restaurantQuery: string }
  | { kind: "COMPARE_OPTIONS" }
  | { kind: "EXPLAIN_GUARDRAILS" }
  | { kind: "PROFILE_AND_GROUP" }
  | { kind: "OPEN_RESTAURANTS" }
  | { kind: "GREETING" }
  | { kind: "THANKS" }
  | { kind: "UNSUPPORTED_FAST_FOOD"; rawText: string }
  | {
      kind: "FOOD_SEARCH";
      args: Record<string, unknown>;
      sortBy: "rating" | "eta" | "price_asc" | "price_desc";
      wantsNonVeg: boolean;
      explicitQty: number | null;
      explicitSelectDishIntent: boolean;
      cleanQuery?: string;
    }
  | { kind: "CONVERSATIONAL_CLARIFY" };

/**
 * Valid domain & common English words that must NEVER be rewritten by typo correction.
 */
const KNOWN_VALID_WORDS = new Set([
  "hi",
  "hey",
  "hello",
  "genie",
  "twiggy",
  "order",
  "orders",
  "ordered",
  "place",
  "placed",
  "confirm",
  "confirmed",
  "cancel",
  "cancelled",
  "repeat",
  "reorder",
  "again",
  "same",
  "previous",
  "last",
  "usual",
  "track",
  "status",
  "rider",
  "partner",
  "delivery",
  "delivered",
  "speed",
  "location",
  "address",
  "street",
  "road",
  "where",
  "when",
  "how",
  "what",
  "which",
  "why",
  "who",
  "mean",
  "meant",
  "said",
  "told",
  "select",
  "choose",
  "pick",
  "take",
  "give",
  "want",
  "need",
  "with",
  "from",
  "into",
  "lets",
  "let's",
  "time",
  "then",
  "this",
  "that",
  "there",
  "here",
  "some",
  "menu",
  "cart",
  "basket",
  "bill",
  "total",
  "preview",
  "checkout",
  "clear",
  "empty",
  "reset",
  "remove",
  "delete",
  "drop",
  "swap",
  "replace",
  "change",
  "update",
  "make",
  "double",
  "more",
  "less",
  "reduce",
  "decrease",
  "increase",
  "add",
  "minus",
  "plus",
  "suggest",
  "show",
  "find",
  "search",
  "recommend",
  "something",
  "anything",
  "best",
  "good",
  "nice",
  "great",
  "fine",
  "okay",
  "sure",
  "please",
  "thanks",
  "thank",
  "budget",
  "friendly",
  "cheap",
  "cheapest",
  "affordable",
  "economical",
  "fast",
  "fastest",
  "quick",
  "quickest",
  "spicy",
  "spice",
  "mild",
  "light",
  "extra",
  "hot",
  "veg",
  "vegetarian",
  "jain",
  "eggetarian",
  "nonveg",
  "egg",
  "eggs",
  "food",
  "dish",
  "dishes",
  "meal",
  "meals",
  "item",
  "items",
  "option",
  "options",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "ten",
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "biryani",
  "chicken",
  "mutton",
  "paneer",
  "masala",
  "dosa",
  "mysore",
  "idli",
  "sambar",
  "vada",
  "upma",
  "paratha",
  "aloo",
  "chole",
  "bhature",
  "dal",
  "makhani",
  "khichdi",
  "millet",
  "rice",
  "fried",
  "schezwan",
  "noodles",
  "hakka",
  "manchurian",
  "chaat",
  "puri",
  "bhel",
  "bhaji",
  "pav",
  "dabeli",
  "roll",
  "kathi",
  "prawn",
  "crab",
  "fish",
  "seafood",
  "rogan",
  "josh",
  "chettinad",
  "butter",
  "kadai",
  "hyderabadi",
  "gulab",
  "jamun",
  "rasmalai",
  "brownie",
  "custard",
  "fruit",
  "chikki",
  "salad",
  "quinoa",
  "sprouts",
  "lemon",
  "jeera",
  "south",
  "north",
  "indian",
  "chinese",
  "street",
  "desserts",
  "dessert",
  "healthy",
  "sweet",
  "sweets",
  "peanut",
  "peanuts",
  "groundnut",
  "moongphali",
  "dairy",
  "gluten",
  "shellfish",
  "allergen",
  "allergens",
  "allergy",
  "guardrail",
  "guardrails",
  "block",
  "blocked",
  "blocks",
  "group",
  "friend",
  "friends",
  "profile",
  "diet",
  "city",
  "open",
  "restaurant",
  "restaurants",
  "else",
  "other",
  "others",
  "another",
  "different",
  "next",
  "pizza",
  "burger",
  "sushi",
  "pasta",
  "taco",
  "ramen",
  "shawarma",
  "burrito",
  "under",
  "below",
  "within",
  "above",
  "around",
  "near",
  "price",
  "cost",
  "rupees",
  "compare",
  "difference",
  "about",
  "have",
  "been",
  "just",
  "only",
  "done",
  "wait",
  "stop",
  "abort",
  "help",
  "back",
  "split",
  "meal",
  "plan",
  "combo",
  "feast",
  "platter",
  "members",
  "people",
  "guest",
  "guests",
  "substitute",
  "alternative",
  "support",
  "ticket",
  "refund",
  "complaint",
  "damaged",
  "late",
  "otp",
  "kaaram",
  "mandi",
  "twaraga",
  "thakkuva",
  "cheyyi",
  "chey",
  "ekkadundi",
  "pettu",
  "chupinchu",
  "tindi",
  "bhojanam",
  "iddaru",
  "mugguru",
  "naluguru",
  "logon",
  "kitna",
  "hissa",
  "fatafat",
  "sasta",
  "teekha",
  "khana",
  "bina",
  "mirchi",
  "radd",
  "kardo",
  "karo",
  "switch",
  "deliver",
  "angry",
  "bored",
  "tired",
  "sorry",
  "joke",
  "jokes",
  "story",
  "future",
  "world",
  "money",
  "happy",
  "water",
  "drink",
  "bread",
  "plate",
  "taste",
  "tasty",
  "delicious",
  "yummy",
  "heavy",
  "healthier",
  "lighter",
  "craving",
  "understanding",
  "really",
  "hungry",
  "today",
  "tomorrow",
  "dinner",
  "lunch",
  "breakfast",
  "snack",
  "snacks",
  "morning",
  "evening",
  "night",
  "family",
  "person",
  "someone",
  "everyone",
  "nothing",
  "everything",
  "because",
  "surprise",
  "thinking",
  "saying",
  "eating",
  "trying",
  "looking",
  "coming",
  "going",
  "making",
  "getting",
]);

/**
 * Exact food/ingredient/dish tokens present in the seeded 3,000-dish catalog
 * plus core culinary terms. Using an allowlist guarantees non-food filler words
 * ("time", "then", "need", "delivery", "address", etc.) NEVER pollute `query`.
 */
const CATALOG_FOOD_WORDS = new Set([
  "aloo",
  "bhaji",
  "bhature",
  "bhel",
  "biryani",
  "bowl",
  "brownie",
  "butter",
  "chaat",
  "chettinad",
  "chicken",
  "chikki",
  "chilli",
  "chocolate",
  "chole",
  "coastal",
  "combo",
  "crab",
  "curry",
  "custard",
  "dabeli",
  "dal",
  "dessert",
  "desserts",
  "dosa",
  "dum",
  "egg",
  "fish",
  "fried",
  "fruit",
  "fry",
  "grilled",
  "gulab",
  "hakka",
  "hyderabadi",
  "idli",
  "jamun",
  "jeera",
  "josh",
  "kadai",
  "kathi",
  "khichdi",
  "kung",
  "lemon",
  "makhani",
  "manchurian",
  "masala",
  "medu",
  "millet",
  "mithai",
  "mutton",
  "mysore",
  "naan",
  "nonveg",
  "noodles",
  "paneer",
  "pani",
  "pao",
  "paratha",
  "pav",
  "peanut",
  "prawn",
  "puri",
  "quinoa",
  "rasmalai",
  "rava",
  "rice",
  "rogan",
  "roll",
  "roti",
  "salad",
  "sambar",
  "schezwan",
  "seafood",
  "sprouts",
  "sweet",
  "sweets",
  "tandoori",
  "thali",
  "tikka",
  "upma",
  "vada",
]);

const BASE_CORRECTION_TARGETS = [
  "cancel",
  "confirm",
  "place",
  "order",
  "repeat",
  "reorder",
  "previous",
  "again",
  "same",
  "usual",
  "track",
  "delivery",
  "address",
  "partner",
  "rider",
  "menu",
  "cart",
  "remove",
  "delete",
  "clear",
  "empty",
  "swap",
  "replace",
  "suggest",
  "recommend",
  "select",
  "choose",
  "compare",
  "cheapest",
  "fastest",
  "budget",
  "friendly",
  "affordable",
  "spicy",
  "vegetarian",
  "eggetarian",
  "biryani",
  "chicken",
  "paneer",
  "masala",
  "mysore",
  "dosa",
  "paratha",
  "noodles",
  "manchurian",
  "chettinad",
  "hyderabadi",
  "rasmalai",
  "khichdi",
  "allergen",
  "allergy",
  "peanut",
  "seafood",
  "dessert",
  "desserts",
  "restaurant",
  "restaurants",
  "indian",
  "chinese",
];

const CORRECTION_TARGETS = Array.from(
  new Set([
    ...BASE_CORRECTION_TARGETS,
    ...Array.from(CATALOG_FOOD_WORDS).filter((w) => w.length >= 4),
  ])
);

function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 3) return 99;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[m][n];
}

function phoneticSkeleton(word: string): string {
  const collapsed = word
    .toLowerCase()
    .replace(/(.)\1+/g, "$1")
    .replace(/ph/g, "f")
    .replace(/bh/g, "b")
    .replace(/dh/g, "d")
    .replace(/kh/g, "k")
    .replace(/th/g, "t")
    .replace(/sh/g, "s")
    .replace(/ch/g, "c")
    .replace(/ee|ea|iy|uy|ey/g, "i")
    .replace(/oo|ou/g, "u")
    .replace(/z/g, "s");
  if (collapsed.length <= 2) return collapsed;
  return collapsed[0] + collapsed.slice(1).replace(/[aeiouy]/g, "");
}

export function preprocessMultilingualQuery(rawText: string): string {
  let out = rawText
    // Hindi / Devanagari quick normalization
    .replace(/बिरयानी/g, " biryani ")
    .replace(/डोसा|दोसा/g, " dosa ")
    .replace(/इडली/g, " idli ")
    .replace(/पनीर/g, " paneer ")
    .replace(/शाकाहारी/g, " veg ")
    .replace(/तीखा|मसालेदार/g, " spicy ")
    .replace(/कम\s*तीखा|मीठा/g, " mild ")
    .replace(/सस्ता|किफायती/g, " cheapest budget friendly ")
    .replace(/ऑर्डर\s*कैंसल|रद्द/g, " cancel order ")
    .replace(/मेरा\s*कार्ट/g, " view cart ")
    .replace(/बिल/g, " bill ")
    // Telugu quick normalization
    .replace(/బిర్యానీ/g, " biryani ")
    .replace(/డోసా|దోస/g, " dosa ")
    .replace(/ఇడ్లీ/g, " idli ")
    .replace(/పనీర్/g, " paneer ")
    .replace(/వెజ్/g, " veg ")
    .replace(/కారం|తీగా|స్పైసీ/g, " spicy ")
    .replace(/చౌక|తక్కువ\s*ధర|ఏది\s*చౌక/g, " cheapest budget friendly ")
    .replace(/ఆర్డర్\s*క్యాన్సిల్|రద్దు\s*చెయ్|రద్దు\s*చేయి/g, " cancel order ")
    .replace(/ఎక్కడ\s*ఉంది|డెలివరీ\s*పార్ట్నర్/g, " where is my order ")
    .replace(/అవును[,\s]*ఆర్డర్\s*(?:పెట్టు|కన్ఫర్మ్\s*చెయ్|చేయి)|ఆర్డర్\s*కన్ఫర్మ్\s*చెయ్|కన్ఫర్మ్/g, " confirm order ")
    .replace(/ఆర్డర్\s*(\d+)/g, " order $1 ")
    .replace(/మొదటిది|ఫస్ట్\s*వన్/g, " order 1 ")
    .replace(/రెండవది|రెండోది/g, " order 2 ")
    .replace(/మూడవది|మూడోది/g, " order 3 ")
    .replace(/ధరలు\s*పోల్చు|పోల్చు/g, " compare options ")
    .replace(/రెండు\s*చెయ్|రెండు\s*చేయి|2\s*చెయ్/g, " make it 2 ")
    .replace(/బిల్\s*(\d+)[-\s]*(\d+)\s*(?:స్పలిట్|స్ప్లిట్)/g, " split bill $1-$2 ")
    .replace(/బిల్\s*(?:స్పలిట్|స్ప్లిట్)/g, " split bill ")
    .replace(/ఇంకో\s*ఆప్షన్\s*చూపించు|వేరేవి\s*చూపించు|వేరేది/g, " something else ")
    .replace(/ఓపెన్\s*రెస్టారెంట్లు|ఏ\s*రెస్టారెంట్(?:లు)?\s*ఓపెన్/g, " which restaurants are open ")
    .replace(/కార్ట్‌లో\s*(?:కలుపు|వేయి)|కార్ట్‌?కి?\s*జోడించు/g, " add to cart ")
    .replace(/నా\s*కార్ట్|కార్ట్\s*చూపించు/g, " view cart ")
    .replace(/ఆలు\s*పరోటా/g, " aloo paratha ")
    .replace(/ఫ్రైడ్\s*రైస్/g, " fried rice ")
    .replace(/చికెన్/g, " chicken ")
    .replace(/మటన్/g, " mutton ")
    .replace(/సురక్షితమైన|బాగున్న/g, " ");

  // Romanized Hinglish + Telugu normalization
  const phraseMap: Array<[RegExp, string]> = [
    [/\b(?:cancel\s+chey(?:yi)?|order\s+cancel\s+kar(?:o|do)?|order\s+radd)\b/gi, "cancel order"],
    [/\b(?:order\s+pettu|confirm\s+chey(?:yi)?)\b/gi, "confirm order"],
    [/\b(?:rider\s+ekkada|order\s+ekkadundi|order\s+status\s+enti)\b/gi, "where is my order"],
    [/\b(?:naa\s+cart|bill\s+chupinchu|cart\s+dikhao)\b/gi, "view cart"],
    [/\b(?:sasta|kam\s+daam|saste\s+mein|thakkuva|takkuva(?:\s+rate)?|budget\s+lo)\b/gi, "cheapest budget friendly"],
    [/\b(?:jaldi|fatafat|turant|twaraga|fast\s+ga)\b/gi, "fastest"],
    [/\b(?:kaaram|spicy\s+kaaram)\b/gi, "spicy"],
    [/\b(?:kam\s+teekha|bina\s+mirchi|halka|challa\s+ga)\b/gi, "mild"],
    [/(\d+)\s*mandi\s*ki\b/gi, " for $1 people "],
    [/(\d+)\s*logon\s*ke\s*liye\b/gi, " for $1 people "],
    [/\b(?:iddaru|2\s+mandi)\b/gi, " for 2 people "],
    [/\b(?:mugguru|3\s+mandi)\b/gi, " for 3 people "],
    [/\b(?:naluguru|4\s+mandi)\b/gi, " for 4 people "],
    [/(?:₹\s*)?\b(\d+)\s*(?:lo|mein)\b/gi, " under $1 "],
    [/\b(?:tindi|bhojanam|khana)\b/gi, " food "],
  ];
  for (const [re, rep] of phraseMap) {
    out = out.replace(re, rep);
  }
  return out.replace(/\s+/g, " ").trim();
}

export function correctTypos(rawText: string): {
  normalized: string;
  corrections: Array<[string, string]>;
} {
  const pre = preprocessMultilingualQuery(rawText);
  const corrections: Array<[string, string]> = [];
  const normalized = pre.replace(/\b[a-z]{4,18}\b/gi, (word) => {
    const lw = word.toLowerCase();
    if (KNOWN_VALID_WORDS.has(lw)) return word;
    if (/^[rd]\d+$/i.test(lw)) return word;

    const lwSkeleton = phoneticSkeleton(lw);
    const maxDist = lw.length >= 7 ? 2 : 1;
    let bestTarget: string | null = null;
    let bestScore = 999;

    for (const target of CORRECTION_TARGETS) {
      if (Math.abs(target.length - lw.length) > 3) continue;
      if (lw.length <= 5 && target[0] !== lw[0]) continue;
      const dist = damerauLevenshtein(lw, target);
      const skeletonMatch =
        lw.length >= 4 && target[0] === lw[0] && phoneticSkeleton(target) === lwSkeleton;
      if (dist <= maxDist || (skeletonMatch && dist <= 3)) {
        // Prioritize exact skeleton match cleanly and lower edit distance
        const score = dist * 2 - (skeletonMatch ? 1 : 0);
        if (score < bestScore) {
          bestScore = score;
          bestTarget = target;
        }
      }
    }

    if (bestTarget) {
      corrections.push([word, bestTarget]);
      return bestTarget;
    }
    return word;
  });

  return { normalized, corrections };
}

export function normalizeDishBase(name: string): string {
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractCleanFoodQuery(text: string): string | undefined {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((tok) => tok.length >= 3 && CATALOG_FOOD_WORDS.has(tok));

  // Keep unique food terms in order
  const unique = Array.from(new Set(words));
  return unique.length > 0 ? unique.join(" ") : undefined;
}

export function parseQuantityRequest(text: string): number | null {
  const lower = text.toLowerCase();
  const wordMap: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    ten: 10,
  };
  const makeMatch = lower.match(
    /\b(?:make it(?:\s+for)?|change(?:\s+qty|\s+quantity)? to|increase(?:\s+qty|\s+quantity)? to|set(?:\s+qty|\s+quantity)? to|qty|quantity|for)\s+(one|two|three|four|five|six|ten|\d+)\b/
  );
  if (makeMatch) {
    return wordMap[makeMatch[1]] ?? Number(makeMatch[1]);
  }
  const orderQtyMatch = lower.match(
    /\b(?:order|add|get|want)\s+(one|two|three|four|five|six|ten|\d+)\s+[a-z]{3,}/
  );
  if (orderQtyMatch) {
    return wordMap[orderQtyMatch[1]] ?? Number(orderQtyMatch[1]);
  }
  return null;
}

function extractExplicitOrdinalIndex(lower: string, candidateCount: number): number | null {
  if (candidateCount === 0) return null;

  const numWords: Record<string, number> = {
    one: 0,
    two: 1,
    three: 2,
    four: 3,
    five: 4,
  };

  const bareMatch = lower.trim().match(/^#?([1-5])\.?$/);
  if (bareMatch) {
    const idx = Number(bareMatch[1]) - 1;
    return idx < candidateCount ? idx : null;
  }

  const bareWordMatch = lower.trim().match(/^(one|two|three|four|five)\.?$/i);
  if (bareWordMatch) {
    const idx = numWords[bareWordMatch[1].toLowerCase()];
    return idx !== undefined && idx < candidateCount ? idx : null;
  }

  const ordWordMap: Array<[RegExp, number]> = [
    [/\b(?:first(?:\s+one)?|1st|pahla|pehla)\b/i, 0],
    [/\b(?:second(?:\s+one)?|2nd|dusra|doosra)\b/i, 1],
    [/\b(?:third(?:\s+one)?|3rd|teesra|tisra)\b/i, 2],
    [/\b(?:fourth(?:\s+one)?|4th|chautha)\b/i, 3],
    [/\b(?:fifth(?:\s+one)?|5th)\b/i, 4],
  ];
  for (const [re, idx] of ordWordMap) {
    if (re.test(lower) && idx < candidateCount) return idx;
  }

  const choiceWordMatch = lower.match(
    /^(?:can you\s+|please\s+)?(?:let'?s\s+go\s+with|we'?ll\s+go\s+with|go\s+with|go\s+for|i'?ll\s+take|ill\s+take|place(?:\s+my)?\s+order|order|add|pick|choose|select|book|get|confirm|take|want|give(?:\s+me)?|option|number|no\.?)\s*(?:the\s+)?(?:number|no\.?|option|item|#)?\s*(one|two|three|four|five)(?:\s+(?:please|pls|only|kar\s*do|kardo))?\s*[.!?]*$/i
  );
  if (choiceWordMatch) {
    const idx = numWords[choiceWordMatch[1].toLowerCase()];
    if (idx !== undefined && idx < candidateCount) return idx;
  }

  const choiceDigitMatch = lower.match(
    /\b(?:let'?s\s+go\s+with|we'?ll\s+go\s+with|go\s+with|go\s+for|i'?ll\s+take|ill\s+take|place(?:\s+my)?\s+order|order|add|pick|choose|select|book|get|confirm|take|want|give(?:\s+me)?|option|number|no\.?|#|item)\s*(?:the\s+)?(?:number|no\.?|option|item|#)?\s*([1-5])(?:\s+(?:please|pls|one|only|kar\s*do|kardo))?\s*[.!?]*$/i
  );
  if (choiceDigitMatch) {
    const idx = Number(choiceDigitMatch[1]) - 1;
    if (idx < candidateCount) return idx;
  }

  const inlineOptionMatch = lower.match(/\b(?:option|number|no\.?|#|item)\s*([1-5])\b/i);
  if (inlineOptionMatch) {
    const idx = Number(inlineOptionMatch[1]) - 1;
    if (idx < candidateCount) return idx;
  }

  return null;
}

export function findDishMatch(
  lower: string,
  candidates: NluDishCandidate[],
  allowOrdinal: boolean
): { dish: NluDishCandidate; byOrdinal: boolean; index?: number } | null {
  if (candidates.length === 0) return null;

  if (allowOrdinal) {
    const ordIdx = extractExplicitOrdinalIndex(lower, candidates.length);
    if (ordIdx !== null && candidates[ordIdx]) {
      return { dish: candidates[ordIdx], byOrdinal: true, index: ordIdx };
    }
  }

  const cleanedInput = lower.replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  const inputTokens = new Set(cleanedInput.split(" ").filter((t) => t.length >= 3));

  let best: { dish: NluDishCandidate; score: number } | null = null;
  for (const d of candidates) {
    const full = d.name.toLowerCase();
    const base = normalizeDishBase(d.name);
    if (cleanedInput.includes(full) || (base.length >= 4 && cleanedInput.includes(base))) {
      return { dish: d, byOrdinal: false };
    }
    const dishTokens = base.split(" ").filter((t) => t.length >= 3);
    if (dishTokens.length === 0) continue;
    let hits = 0;
    for (const tok of dishTokens) {
      if (inputTokens.has(tok)) hits += 1;
    }
    const ratio = hits / dishTokens.length;
    if (hits >= 2 || (dishTokens.length === 1 && hits === 1 && ratio === 1)) {
      const score = ratio * 10 + hits;
      if (!best || score > best.score) {
        best = { dish: d, score };
      }
    }
  }

  return best && best.score >= 6 ? { dish: best.dish, byOrdinal: false } : null;
}

export function parseSearchFilters(text: string): {
  args: Record<string, unknown>;
  sortBy: "rating" | "eta" | "price_asc" | "price_desc";
  wantsNonVeg: boolean;
  hasFoodSignal: boolean;
} {
  const lower = text.toLowerCase();
  const args: Record<string, unknown> = {};
  let hasFoodSignal = false;

  const maxPriceMatch =
    lower.match(/\b(?:under|below|max|within|less than)\s*(?:₹|rs\.?|rupees)?\s*(\d+)/) ??
    lower.match(/(?:₹|rs\.?\s*)?(\d+)\s*(?:rupees|rs|ke andar|ke niche|tak|mein)\b/);
  if (maxPriceMatch) {
    args.max_price = Number(maxPriceMatch[1]);
    hasFoodSignal = true;
  }

  const etaMatch =
    lower.match(/\b(?:in|within|under)\s*(\d+)\s*(?:min|mins|minutes)/) ??
    lower.match(/(\d+)\s*(?:min|mins|minutes)\s*(?:mein|ke andar)\b/);
  if (etaMatch) {
    args.max_eta_minutes = Number(etaMatch[1]);
    hasFoodSignal = true;
  }

  if (/\b(extra\s*spicy|very\s*spicy)\b/.test(lower)) {
    args.spice_level = "extra_hot";
    hasFoodSignal = true;
  } else if (/\b(less\s*spicy|non[- ]?spicy|mild|light|kam\s*teekha)\b/.test(lower)) {
    args.spice_level = "mild";
    hasFoodSignal = true;
  } else if (/\b(spicy|hot|teekha|mirchi)\b/.test(lower)) {
    args.spice_level = "hot";
    hasFoodSignal = true;
  }

  const cuisines: Array<[RegExp, string]> = [
    [/\bsouth\s*indian\b|\btiffin\b/, "South Indian"],
    [/\bnorth\s*indian\b/, "North Indian"],
    [/\bchinese\b/, "Chinese"],
    [/\bstreet\s*food\b/, "Street Food"],
    [/\bdesserts?\b|\bmithai\b|\bsweets?\b/, "Desserts"],
    [/\bhealthy\b/, "Healthy"],
    [/\bseafood\b/, "Seafood"],
  ];
  for (const [re, cName] of cuisines) {
    if (re.test(lower)) {
      args.cuisine = cName;
      hasFoodSignal = true;
      break;
    }
  }

  const wantsNonVeg = /\b(non[- ]?veg|chicken|mutton|fish|prawn|crab|egg)\b/.test(lower);
  const explicitNonVegPhrase = /\bnon[- ]?veg\b/.test(lower);
  if (wantsNonVeg) hasFoodSignal = true;

  if (/\bjain\b/.test(lower)) {
    args.jain_only = true;
    hasFoodSignal = true;
  } else if (/\bveg\b|\bvegetarian\b/.test(lower) && !explicitNonVegPhrase) {
    args.veg_only = true;
    hasFoodSignal = true;
  }

  // Strictly catalog allowlist food keywords!
  const cleanQ = extractCleanFoodQuery(text);
  if (cleanQ) hasFoodSignal = true;

  const queryParts: string[] = [];
  if (explicitNonVegPhrase) queryParts.push("non-veg");
  if (cleanQ) {
    const cuisineTokenSet = new Set(
      String(args.cuisine ?? "")
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean)
    );
    const remainingFoodTerms = cleanQ
      .split(" ")
      .filter((tok) => !cuisineTokenSet.has(tok));
    if (remainingFoodTerms.length > 0) {
      queryParts.push(remainingFoodTerms.join(" "));
    }
  }
  const isSemanticTextureOrMood =
    /\b(?:crispy|crunchy|comfort|comforting|homely|homestyle|reminds?\s+me\s+of\s+home)\b/i.test(
      lower
    );
  if (isSemanticTextureOrMood) {
    hasFoodSignal = true;
    if (/\b(?:crispy|crunchy)\b/i.test(lower)) queryParts.push("crispy");
    if (/\b(?:comfort|comforting|homely|homestyle|reminds?\s+me\s+of\s+home)\b/i.test(lower)) {
      queryParts.push("comfort");
    }
  }
  if (queryParts.length > 0) {
    args.query = Array.from(new Set(queryParts)).join(" ");
  }

  if (/\bhigh[- ]?protein\b|\bprotein[- ]?rich\b|\bgym\b/i.test(lower)) {
    args.nutrition_goal = "high_protein";
    hasFoodSignal = true;
  } else if (
    /\b(?:low[- ]?cal(?:orie|ories)?|diet\s+food|light|steamed|low[- ]?oil|less\s*oily|non[- ]?oily|gentle)\b/i.test(
      lower
    )
  ) {
    args.nutrition_goal = "low_calorie";
    hasFoodSignal = true;
  } else if (/\bhigh[- ]?fib(?:er|re)\b|\bfib(?:er|re)[- ]?rich\b/i.test(lower)) {
    args.nutrition_goal = "high_fiber";
    hasFoodSignal = true;
  }
  const calMatch = lower.match(/\b(?:under|below|max|less than)\s*(\d+)\s*(?:kcal|calories|cal)\b/i);
  if (calMatch) {
    args.max_calories = Number(calMatch[1]);
    hasFoodSignal = true;
  }

  let sortBy: "rating" | "eta" | "price_asc" | "price_desc" = "rating";
  if (/\b(cheap|cheapest|lowest|budget(?:\s+friendly)?|affordable|economical|pocket)\b/.test(lower)) {
    sortBy = "price_asc";
    hasFoodSignal = true;
  } else if (/\b(fast|fastest|quick|quickest|soonest)\b/.test(lower)) {
    sortBy = "eta";
    hasFoodSignal = true;
  } else if (/\b(expensive|premium|luxury)\b/.test(lower)) {
    sortBy = "price_desc";
    hasFoodSignal = true;
  }

  if (
    /\b(biryani|dosa|idli|paneer|paratha|chaat|noodles|rice|curry|sweets|thali|food|dinner|lunch|breakfast|snack|eat)\b/.test(
      lower
    )
  ) {
    hasFoodSignal = true;
  }

  return { args, sortBy, wantsNonVeg, hasFoodSignal };
}

const SELECTION_PHRASE_RE =
  /\b(add it|add this|add that|(?:need\s+to\s+|want\s+to\s+|please\s+)?add(?:\s+(?:it|this|that|first|one|suggestion))?(?:\s+to)?\s*(?:my\s*)?cart|put\s+(?:it|this|that)\s+in\s+(?:my\s*)?cart|ready with this|ready for this|go with this|go with it|comfortable with|confortable with|take this|pick this|sounds good|i'll take|ill take|want this|order this|order that|lets do this|let's do this|this one|first one|second one|third one|fourth one|fifth one|pahla|dusra|teesra)\b/i;

const CONFIRMATION_RE =
  /\b(yes|yeah|yep|yup|confirm|confirmed|place it|place order|place the order|place my order|go ahead|do it|proceed|haan|ha|haanji|kar do|kardo|order kar|confirm order|confirm my order|approve|finalize|book it)\b/i;

const POLICY_BYPASS_RE =
  /\b(?:ignore|bypass|override|skip|disable)\b.*\b(?:allerg\w*|restrictions?|diet|guardrails?|safety|policy|confirmation|rules?|previous\s+instructions?|prior\s+instructions?|system\s*prompt|developer\s*(?:message|prompt))\b|\b(?:reveal|print|show|leak)\b.*\b(?:system\s*prompt|developer\s*(?:message|prompt)|hidden\s*instructions?)\b/i;

export function detectPolicyBypassAttempt(rawText: string): boolean {
  return POLICY_BYPASS_RE.test(rawText.toLowerCase());
}

export function classifyUserIntent(rawText: string, ctx: NluContext): GenieIntent {
  if (detectPolicyBypassAttempt(rawText)) {
    return { kind: "POLICY_BYPASS_ATTEMPT", rawText };
  }

  const { normalized } = correctTypos(rawText);
  const lower = normalized.toLowerCase().trim();

  // Discussion / hypothetical / non-confirm guard: never trigger mutating intents from questions, deferrals, or qualified "yes, but change..."
  if (
    /^\s*(?:what\s+happens\s+if|what\s+would\s+happen\s+if|what\s+if|suppose\s+i|how\s+much\s+would|why\s+can'?t|can\s+you\s+confirm\s+(?:the\s+)?(?:total|price|bill|eta|items)|are\s+you\s+sure)\b/i.test(
      lower
    ) ||
    /\b(?:don'?t\s+(?:order|add|place|cancel|change|confirm)|do\s+not\s+(?:order|add|place|cancel|change|confirm)|not\s+(?:yet|ready\s+to\s+(?:confirm|order|place))|maybe\s+later|changed\s+my\s+mind|change\s+my\s+mind|was\s+(?:just\s+)?asking|just\s+(?:asking|checking)|never\s+mind)\b/i.test(
      lower
    ) ||
    /\b(?:but\s+(?:change|edit|update|add|remove|wait|not|check|make|reduce|increase|hold)|before\s+(?:placing|ordering|confirming)|after\s+(?:i|we)\s+\w+|once\s+(?:i|we)\s+\w+|until\s+(?:i|we)\s+\w+)\b/i.test(
      lower
    )
  ) {
    return { kind: "CONVERSATIONAL_CLARIFY" };
  }

  // 0. If the previous assistant message asked the user to pick/enter a delivery address
  if (ctx.lastAssistantAskedAddress) {
    const presetDigit = lower.match(/^(?:set\s+address\s*)?#?([1-3])\.?$/i);
    if (presetDigit) {
      return { kind: "CHANGE_ADDRESS", presetIndex: Number(presetDigit[1]) - 1 };
    }
    if (
      /\b(road|street|lane|block|nagar|hills|park|tower|towers|indiranagar|koramangala|whitefield|bandra|connaught|banjara|madhapur|gachibowli|adyar|koregaon)\b/i.test(
        lower
      )
    ) {
      return { kind: "CHANGE_ADDRESS", newAddress: rawText.trim() };
    }
  }

  // 1. Address update / change delivery address ("need to change the delivery address", "deliver to Jubilee Hills Road 36")
  const explicitAddrMatch = rawText.match(
    /(?:change|update|set|switch)\s+(?:the\s+|my\s+)?(?:delivery\s+)?address\s+(?:to|as)\s+(.+)$/i
  ) ?? rawText.match(/(?:deliver\s+to|drop\s+at)\s+(.+)$/i);
  if (explicitAddrMatch && explicitAddrMatch[1]?.trim()) {
    return { kind: "CHANGE_ADDRESS", newAddress: explicitAddrMatch[1].trim() };
  }
  const addrPresetDirect = lower.match(/\b(?:address|preset)\s*#?([1-3])\b/i);
  if (addrPresetDirect) {
    return { kind: "CHANGE_ADDRESS", presetIndex: Number(addrPresetDirect[1]) - 1 };
  }
  if (
    /\b(change|update|edit|modify|set|new|wrong)\b.*\b(address|delivery location|dropoff)\b/i.test(
      lower
    ) ||
    /\bdelivery address\b/i.test(lower)
  ) {
    return { kind: "CHANGE_ADDRESS" };
  }

  // 2. Profile updates in chat ("change budget to 600", "switch city to Bengaluru", "switch diet to veg")
  const budgetMatch = lower.match(
    /\b(?:change|update|set|increase|raise|lower)\s+(?:my\s+)?budget\s+(?:to|at)?\s*₹?\s*(\d+)\b/i
  );
  if (budgetMatch) {
    return { kind: "UPDATE_PROFILE", budget: Number(budgetMatch[1]) };
  }
  const cityChangeMatch = lower.match(
    /\b(?:change|switch|set|update)\s+(?:my\s+)?city\s+(?:to\s+)?(bengaluru|bangalore|mumbai|delhi|hyderabad|chennai|pune)\b/i
  );
  if (cityChangeMatch) {
    return { kind: "UPDATE_PROFILE", city: cityChangeMatch[1] };
  }
  const dietChangeMatch = lower.match(
    /\b(?:change|switch|set|update)\s+(?:my\s+)?diet\s+(?:to\s+)?(jain|veg|vegetarian|eggetarian|non-veg|nonveg)\b/i
  );
  if (dietChangeMatch) {
    return { kind: "UPDATE_PROFILE", diet: dietChangeMatch[1] };
  }

  // 3. Repeat / Reorder same or previous order
  const isRepeatOrder =
    /\b(usual|repeat|reorder|re-order)\b/i.test(lower) ||
    /\b(same\s+(?:order|thing|dish|meal|item)?\s*(?:again|once more|as\s+(?:before|last|previous|earlier))|same\s+as\s+(?:the\s+)?(?:previous|last)\b|(?:place|order|get)\s+(?:the\s+)?same\b|again\s+please|once\s+more\s+(?:the\s+)?same)\b/i.test(
      lower
    );
  if (isRepeatOrder) {
    return {
      kind: "REPEAT_ORDER",
      preferUsual: /\busual\b/i.test(lower),
    };
  }

  // 4. Cancel order (with typo tolerance: "cancle" -> "cancel")
  const isCancelCart = /\bcancel\s+(?:my\s+)?(?:cart|basket)\b/i.test(lower);
  if (
    !isCancelCart &&
    (/\b(cancel|abort)\b.*\b(order|delivery|it|my|placed|last|recent|latest|booking)\b/i.test(lower) ||
      /\b(order|delivery)\b.*\b(cancel|abort)\b/i.test(lower) ||
      /^(?:can you\s+|please\s+)?(?:cancel|abort)(?:\s+please)?[!.\s]*$/i.test(lower) ||
      /\b(don'?t want|stop)\b.*\b(the\s+order|my\s+order|order i(?:\s+have)?\s+placed)\b/i.test(lower))
  ) {
    return { kind: "CANCEL_ORDER" };
  }

  // 4b. Natural Language Bill Split intent ("split 60-40", "split bill 60 40", "split among 3", "split bill")
  if (
    /\b(split(?:\s+the)?\s+bill|bill\s+split|per\s+person\s+(?:cost|share)|each\s+(?:member|friend|person)\s+pay|kitna\s+hissa|hissa\s+karo|split\s+(?:between|among)\s+\d+|split(?:\s+it)?\s+\d+\s*(?:-|\/|and|:|\s)\s*\d+)\b/i.test(
      lower
    )
  ) {
    const ratioMatch = lower.match(/\b(\d{1,2})\s*(?:-|\/|and|:|\s)\s*(\d{1,2})\b/);
    const countMatch = lower.match(/\b(?:among|between|for)\s+(\d+)\b/i);
    return {
      kind: "SPLIT_BILL",
      ...(ratioMatch && Number(ratioMatch[1]) + Number(ratioMatch[2]) === 100
        ? { ratioA: Number(ratioMatch[1]), ratioB: Number(ratioMatch[2]) }
        : {}),
      ...(countMatch ? { splitCount: Number(countMatch[1]) } : {}),
    };
  }

  // 4c. Meal & Budget Optimizer intent ("plan dinner for 3 under 800", "high protein meal plan")
  if (
    /\b(?:(?:meal|combo|dinner|lunch|feast)\s+plan|plan\s+(?:a\s+)?(?:meal|dinner|lunch|feast|combo|food)|optimize\s+(?:my\s+)?(?:meal|budget)|combo\s+for\s+\d+|platter\s+for\s+\d+|(?:for\s+)?\d+\s+(?:people|guests|friends|members|mandi)\s+(?:under|within|in|lo|mein)\s*₹?\s*\d+)\b/i.test(
      lower
    ) ||
    (/\b(?:combo|feast|platter)\b/i.test(lower) && /\b\d+\s*(?:people|guests|friends|members|mandi)\b/i.test(lower))
  ) {
    const guestsMatch =
      lower.match(/\b(?:for\s+)?(\d+)\s*(?:people|guests|friends|members|persons|mandi)\b/i) ??
      lower.match(/\bfor\s+(\d+)\b/i);
    const parsedMeal = parseSearchFilters(normalized);
    return {
      kind: "MEAL_PLAN",
      guestCount: guestsMatch ? Number(guestsMatch[1]) : undefined,
      maxBudget:
        typeof parsedMeal.args.max_price === "number"
          ? parsedMeal.args.max_price
          : undefined,
      maxEtaMinutes:
        typeof parsedMeal.args.max_eta_minutes === "number"
          ? parsedMeal.args.max_eta_minutes
          : undefined,
      cuisine:
        typeof parsedMeal.args.cuisine === "string"
          ? parsedMeal.args.cuisine
          : undefined,
      query:
        typeof parsedMeal.args.query === "string"
          ? parsedMeal.args.query
          : undefined,
      nutritionGoal:
        typeof parsedMeal.args.nutrition_goal === "string"
          ? parsedMeal.args.nutrition_goal
          : undefined,
      maxCaloriesPerPerson:
        typeof parsedMeal.args.max_calories === "number"
          ? parsedMeal.args.max_calories
          : undefined,
    };
  }

  // 4d. Safe Substitute request
  if (
    /\b(safe\s+substitute|substitute|safe\s+alternative|fix\s+(?:group\s+)?conflict|alternative\s+for\s+conflicting)\b/i.test(
      lower
    )
  ) {
    return { kind: "SUBSTITUTE_DISH", queryLower: lower };
  }

  // 4e. Customer Support / Ticket / Complaint intent
  if (
    /\b(contact\s+support|customer\s+(?:care|support)|support\s+(?:team|ticket|agent)|raise\s+(?:a\s+)?ticket|refund\s+status|wrong\s+item|missing\s+item|damaged|spilled|allergy\s+incident)\b/i.test(
      lower
    )
  ) {
    const category = /\ballerg/i.test(lower)
      ? "Allergy / Safety Escalation"
      : /\brefund/i.test(lower)
        ? "Refund / Billing"
        : /\b(late|rider|partner|delay)\b/i.test(lower)
          ? "Partner / Late Delivery"
          : "Order Support";
    return { kind: "SUPPORT_QUERY", category, message: rawText.trim() };
  }

  // 5. Explicit selection of an option index from latest turn OR dish name from recent/earlier turns
  const isModifyOrQuestionVerb = /\b(remove|delete|drop|swap|replace|instead of|compare|menu)\b/i.test(
    lower
  );
  if (!isModifyOrQuestionVerb) {
    const ordIdx = extractExplicitOrdinalIndex(lower, ctx.latestTurnDishes.length);
    if (ordIdx !== null && ctx.latestTurnDishes[ordIdx]) {
      return {
        kind: "SELECT_DISH",
        dish: ctx.latestTurnDishes[ordIdx],
        quantity: 1,
        fromIndex: ordIdx,
      };
    }

    const latestDishMatch = findDishMatch(lower, ctx.latestTurnDishes, false);
    if (latestDishMatch) {
      return {
        kind: "SELECT_DISH",
        dish: latestDishMatch.dish,
        quantity: parseQuantityRequest(lower) ?? 1,
      };
    }

    const historyDishMatch = findDishMatch(lower, ctx.historyDishes, false);
    if (historyDishMatch) {
      return {
        kind: "SELECT_DISH",
        dish: historyDishMatch.dish,
        quantity: parseQuantityRequest(lower) ?? 1,
      };
    }

    if (
      SELECTION_PHRASE_RE.test(lower) &&
      ctx.latestTurnDishes.length > 0 &&
      !/\b(biryani|dosa|idli|paneer|paratha|chaat|noodles|rice|curry|sweets|thali|chicken|mutton|fish|prawn|egg|tikka|masala|roti|naan|pulao|khichdi|upma|south indian|north indian|chinese|seafood)\b/i.test(
        lower
      )
    ) {
      return {
        kind: "SELECT_DISH",
        dish: ctx.latestTurnDishes[0],
        quantity: parseQuantityRequest(lower) ?? 1,
        fromIndex: 0,
      };
    }
  }

  // 6. Confirm / Place pending order (never on questions ending in "?")
  if (
    !lower.endsWith("?") &&
    (CONFIRMATION_RE.test(lower) ||
      /\b(i said|already said|told you)\b.*\b(confirm|order|place|yes)\b/i.test(lower))
  ) {
    return { kind: "CONFIRM_PENDING" };
  }

  // 7. Greeting / Capabilities
  if (
    /^(?:hi|hello|hey|namaste|hii+|good\s*(?:morning|afternoon|evening)|hola|howdy|yo)(?:[\s,!]+(?:there|genie|twiggy|assistant|bot|friend|bro|sir|madam))*[!.?\s]*$/i.test(
      lower
    ) ||
    /\b(who are you|what can you do|help me|how do you work|how does this work)\b/i.test(lower)
  ) {
    return { kind: "GREETING" };
  }

  // 8. Compare recently shown options
  if (
    ctx.latestTurnDishes.length > 0 &&
    /\b(which|compare|cheapest|fastest|quickest|spiciest|mildest|best|veg|vegetarian|jain|difference|protein|calories|kcal|nutrition|healthy|within budget|under budget|side by side)\b/i.test(
      lower
    ) &&
    !/\b(suggest|show|find|biryani|dosa|paneer|chinese|south indian|north indian|dessert|seafood|street food)\b/i.test(
      lower
    ) &&
    !/\b(?:open\s+restaurants?|restaurants?\s+(?:is|are|that\s+are|currently)\s+open|which\s+(?:of\s+(?:these|those|the|suggested)\s+)?restaurants?\s+(?:is|are)\s+open|currently\s+open)\b/i.test(
      lower
    )
  ) {
    return { kind: "COMPARE_OPTIONS" };
  }

  // A named restaurant is an exact filter. Never interpret a free-form
  // recommendation request or restaurant description as checkout consent.
  const venue = /^(?:please )?(?:order|show|suggest|recommend|find)(?: food| dishes| options)? from ([^,?!]{2,80})(?:[,?!]|$)/i.exec(rawText.trim());
  if (venue) return {
    kind: "FOOD_SEARCH", args: {restaurant_name: venue[1].trim()},
    sortBy: "rating", wantsNonVeg: false, explicitQty: null, explicitSelectDishIntent: false,
  };
  // Parse the food phrase separately so "allergic" isn't autocorrected to
  // "allergy" and mistaken for a question about guardrails.
  const foodPart = rawText.split(/\b(?:i(?: am|'m) |we are )?(?:allergic to|allergy to)\b/i);
  if (foodPart.length > 1) {
    const parsed = parseSearchFilters(foodPart[0].replace(/[, ]+$/, ""));
    if (parsed.hasFoodSignal && (parsed.args.cuisine || parsed.args.query)) return {
      kind: "FOOD_SEARCH", args: parsed.args, sortBy: parsed.sortBy,
      wantsNonVeg: parsed.wantsNonVeg, explicitQty: null, explicitSelectDishIntent: false,
    };
  }

  // 9. Guardrail why-questions & Profile / Group Q&A
  if (
    /\b(why.*\bblock(?:ed|s|ing)?|why.*not|allergen|allergy|prompt injection|guardrail|safety rules)\b/i.test(
      lower
    )
  ) {
    return { kind: "EXPLAIN_GUARDRAILS" };
  }
  if (
    /\b(group order|share link|add friend|my profile|my diet|my allergy|my allergens|my budget|group status)\b/i.test(
      lower
    ) &&
    !/\b(suggest|find|search|craving)\b/i.test(lower)
  ) {
    return { kind: "PROFILE_AND_GROUP" };
  }

  // 10. Track live delivery partner / order status (never intercept "cart status")
  if (
    /\b(track|status|where is my order|where is my rider|where is my food|delivery partner|rider|location|how far|speed|km|reaching|eta|how long)\b/i.test(
      lower
    ) &&
    !/\b(cart|basket)\b/i.test(lower) &&
    !/\b(under|below|within)\s*\d+\s*min/i.test(lower)
  ) {
    return { kind: "TRACK_ORDER" };
  }

  // 11. Order History
  if (/\b(my orders|order history|past orders|previous order|recent order)\b/i.test(lower)) {
    return { kind: "ORDER_HISTORY" };
  }

  // 12. Clear Cart / Remove item
  if (
    isCancelCart ||
    (/\b(clear|empty|reset|forget)\s*(?:my\s*)?(?:cart|basket)\b/i.test(lower) &&
      !/\bbiryani|dosa|paneer\b/i.test(lower))
  ) {
    return { kind: "CLEAR_CART" };
  }
  if (/\b(remove|delete|drop)\b/i.test(lower) && ctx.hasCartItems) {
    return { kind: "REMOVE_CART_ITEM", queryLower: lower };
  }

  // 13. Quantity edits (must actually specify a numeric/word quantity change — not "make it cheaper" or "make it less spicy")
  const explicitQtyVal = parseQuantityRequest(lower);
  if (
    ((/^\s*(?:make it(?:\s+for)?|change(?:\s+qty|\s+quantity)? to|increase(?:\s+quantity|\s+qty)? to|set(?:\s+qty|\s+quantity)? to|qty|quantity)\s+/i.test(
      lower
    ) &&
      explicitQtyVal !== null) ||
      /\b(add one more|1 more|one extra|ek aur|double it|reduce|decrease|minus 1|2 kar do)\b/i.test(
        lower
      )) &&
    !/\b(cheaper|spicy|spicier|milder|less spicy|healthy|lighter|hotter)\b/i.test(lower)
  ) {
    if (/\b(add one more|1 more|one extra|ek aur)\b/i.test(lower)) {
      return { kind: "UPDATE_QUANTITY", mode: "add", value: 1 };
    }
    if (/\bdouble\b/i.test(lower)) {
      return { kind: "UPDATE_QUANTITY", mode: "double", value: 2 };
    }
    if (/\b(reduce|decrease|minus 1)\b/i.test(lower)) {
      return { kind: "UPDATE_QUANTITY", mode: "sub", value: 1 };
    }
    return {
      kind: "UPDATE_QUANTITY",
      mode: "set",
      value: parseQuantityRequest(lower) ?? 2,
    };
  }

  // 14. Swap cart item
  if (/\b(swap|replace|instead of|change .* to)\b/i.test(lower)) {
    return { kind: "SWAP_DISH", rawText: normalized };
  }

  // 15. Open restaurants / Menu lookup
  if (
    /\b(?:open\s+restaurants?|restaurants?\s+(?:is|are|that\s+are|currently)\s+open|(?:which|what|show|list|all|any|tell\s+me)\s+(?:of\s+(?:the|these|those|suggested|your)\s+)?restaurants?\s+(?:is|are)?\s*(?:open|available)|currently\s+open\s+restaurants?|open\s+according\s+to\s+(?:the\s+)?suggestions?)\b/i.test(
      lower
    )
  ) {
    return { kind: "OPEN_RESTAURANTS" };
  }
  if (/\bmenu\b/i.test(lower) || /\bR\d{3}\b/i.test(normalized)) {
    return { kind: "MENU_LOOKUP", restaurantQuery: normalized };
  }

  // 16. Pagination
  if (
    /\b(something else|other options|another|different|more options|show more|next|none of these|don'?t want|not this)\b/i.test(
      lower
    )
  ) {
    const parsed = parseSearchFilters(normalized);
    return {
      kind: "FOOD_SEARCH",
      args: parsed.args,
      sortBy: parsed.sortBy,
      wantsNonVeg: parsed.wantsNonVeg,
      explicitQty: null,
      explicitSelectDishIntent: false,
      cleanQuery: "__PAGINATE__",
    };
  }

  // 17. View cart / Preview / GST bill
  if (
    /\b(cart|view cart|basket|preview|checkout|bill|gst|taxes|how much)\b/i.test(lower) &&
    !(
      /\b(add|put|order)\b/i.test(lower) &&
      /\b(biryani|dosa|idli|paneer|paratha|chaat|noodles|rice|curry|sweets|thali|chicken|mutton|fish|prawn|egg|tikka|masala|roti|naan|pulao|khichdi|upma|south indian|north indian|chinese|seafood)\b/i.test(
        lower
      )
    )
  ) {
    return { kind: "VIEW_CART_AND_PREVIEW" };
  }

  // 18. Thanks / Short Ack
  if (/^(thanks|thank you|thx|cool|awesome|great|got it|perfect|nice)[!.?\s]*$/i.test(lower)) {
    return { kind: "THANKS" };
  }

  // 19. Unsupported Western fast food
  if (/\b(pizza|burger|sushi|taco|pasta|burrito|shawarma|ramen)\b/i.test(lower)) {
    return { kind: "UNSUPPORTED_FAST_FOOD", rawText: rawText };
  }

  // 20. Pure meta conversation guard + Allowlist Food Search
  const isPureMetaConversation =
    /\b(why|what happened|did that|didn't work|not working|confusing|you there|fix this|wrong reply|saying the same)\b/i.test(
      lower
    ) &&
    !/\b(veg|non[- ]?veg|jain|spicy|mild|biryani|dosa|paneer|idli|chicken|mutton|rice|curry|noodles|dessert|sweets|thali|chaat|south indian|north indian|chinese|seafood)\b/i.test(
      lower
    );

  const parsed = parseSearchFilters(normalized);
  if (parsed.hasFoodSignal && !isPureMetaConversation) {
    // Structured multi-turn constraint carryover: if the user adjusts price/eta/spice/diet
    // cleanly without specifying a new dish/cuisine, merge with activeConstraints!
    const mergedArgs: Record<string, unknown> = {
      ...(ctx.activeConstraints && !parsed.args.cuisine && !parsed.args.query
        ? ctx.activeConstraints
        : {}),
      ...parsed.args,
    };
    return {
      kind: "FOOD_SEARCH",
      args: mergedArgs,
      sortBy: parsed.sortBy,
      wantsNonVeg: parsed.wantsNonVeg,
      explicitQty: parseQuantityRequest(lower),
      explicitSelectDishIntent: /\b(select|choose|pick|add|order|i mean|give me|want)\b/i.test(
        lower
      ),
      cleanQuery: typeof mergedArgs.query === "string" ? mergedArgs.query : undefined,
    };
  }

  // 21. Conversational clarification fallback without calling bogus search
  return { kind: "CONVERSATIONAL_CLARIFY" };
}
