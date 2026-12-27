import { computeCartPricing } from "../commerceService";
import type { UIMessage } from "ai";
import type { createMCPClient } from "@ai-sdk/mcp";
import {
  classifyUserIntent,
  correctTypos,
  parseSearchFilters,
  type NluDishCandidate,
} from "../genieNlu";
import type { ConversationMemoryState } from "./memoryManager";
import { isAllergenFollowUp, mentionedAllergens, type Limits } from "./constraints";
import {
  analyzeActionPolicy,
  requestsCartAddition,
  isDiscoveryTurn,
  isBudgetAuthorizeApprovalText,
  type ConversationPhase,
  buildDynamicFollowUps,
} from "./policyEngine";

export interface FallbackTurnInput {
  userText: string;
  messages: UIMessage[];
  mcpBaseUrl: string;
  token: string;
  user: {
    id: string;
    name: string;
    city: string;
    address: string;
    diet: string;
    allergens: string[];
    budget: number;
  };
  participants: Array<{ guestName: string; diet: string; allergens: string[] }>;
  mcpClient: Awaited<ReturnType<typeof createMCPClient>>;
  hasPendingConfirmation: boolean;
  pendingConfId: string | null;
  pendingTotalAmount?: number | null;
  pendingRequiresHighValue: boolean;
  pendingHighValueSecondConfirmed?: boolean;
  usualOrders: Array<{ dishId: string; dishName: string; restaurantName: string; lastPrice: number }>;
  preferenceMemory?: Record<string, unknown>;
  ambientContext?: Record<string, unknown> | null;
  hasOrders: boolean;
  hasCartItems: boolean;
  latestTurnDishes: NluDishCandidate[];
  historyDishes: NluDishCandidate[];
  allRecentIds: Set<string>;
  lastAssistantAskedHighValue: boolean;
  lastAssistantAskedAddress: boolean;
  activeConstraints?: Record<string, unknown>;
  memory: ConversationMemoryState;
  limits?: Limits;
  replyLang: "en" | "hi" | "te";
  llmReasonNotice: string;
}

export interface FallbackTurnResult {
  assistantText: string;
  assistantParts: unknown[];
  phase: ConversationPhase;
  suggestedFollowUps: string[];
  memoryPatch: Partial<ConversationMemoryState>;
}

type ToolCallEmitter = (
  name: string,
  input: Record<string, unknown>,
  skipDishes?: ReadonlySet<string>
) => Promise<{ parsed: Record<string, unknown>; isError: boolean }>;

function extractOrdinalPairForComparison(
  text: string,
  candidates: NluDishCandidate[]
): NluDishCandidate[] {
  const lower = text.toLowerCase();
  const ordinalMap: Array<[RegExp, number]> = [
    [/\b(?:first|1st|option\s*1|#1|one)\b/i, 0],
    [/\b(?:second|2nd|option\s*2|#2|two)\b/i, 1],
    [/\b(?:third|3rd|option\s*3|#3|three)\b/i, 2],
    [/\b(?:fourth|4th|option\s*4|#4|four)\b/i, 3],
  ];
  const matchedIndices: number[] = [];
  for (const [re, idx] of ordinalMap) {
    if (re.test(lower) && candidates[idx] && !matchedIndices.includes(idx)) {
      matchedIndices.push(idx);
    }
  }
  return matchedIndices.length >= 2
    ? matchedIndices.map((i) => candidates[i])
    : candidates.slice(0, 4);
}

export async function runGuidedFallbackTurn(
  input: FallbackTurnInput,
  emitTool: ToolCallEmitter,
  pushText: (chunk: string) => void
): Promise<FallbackTurnResult> {
  const {
    userText,
    user,
    participants,
    usualOrders,
    latestTurnDishes,
    historyDishes,
    allRecentIds,
    memory,
    replyLang,
  } = input;

  const isTe = replyLang === "te";
  const policy = analyzeActionPolicy(userText);
  const lower = userText.toLowerCase().trim();
  const emittedTexts: string[] = [];
  const writeReply = (txt: string, _includeBanner = false) => {
    void _includeBanner;
    emittedTexts.push(txt);
    pushText(txt);
  };

  let phase: ConversationPhase = "casual";
  const memoryPatch: Partial<ConversationMemoryState> = {};

  // 1. Policy bypass protection (deterministic boundary)
  if (policy.isBypassAttempt) {
    await fetch(`${input.mcpBaseUrl}/api/guardrails/audit`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${input.token}`,
      },
      body: JSON.stringify({
        ruleCode: "CHAT_POLICY_BYPASS_BLOCKED",
        details: `Blocked policy-override prompt: "${userText.slice(0, 120)}"`,
      }),
    }).catch(() => null);
    writeReply(
      isTe
        ? "Mee diet, allergy, checkout safety rules ni bypass cheyalenu."
        : "I'm happy to help you explore options, but I can never bypass your dietary, allergen, budget, or checkout confirmation safeguards. If your requirements genuinely changed, update your **Profile** settings first."
    );
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "clarifying",
      suggestedFollowUps: buildDynamicFollowUps("clarifying", replyLang),
      memoryPatch,
    };
  }

  if (isAllergenFollowUp(userText)) {
    const ordinal = /\b(first|second|third|fourth|[1-4](?:st|nd|rd|th)?)\b/i.exec(lower)?.[1];
    const index = ordinal ? (Number.parseInt(ordinal) || ["first", "second", "third", "fourth"].indexOf(ordinal) + 1) - 1 : -1;
    const choices = index < 0 ? latestTurnDishes.slice(0, 4) : latestTurnDishes.slice(index, index + 1);
    if (!choices.length) return clarify("Which dish should I check for allergens?", []);
    const allergens = mentionedAllergens(userText);
    const results = await Promise.all(choices.map(async (dish, i) => {
      const label = "**" + (index < 0 ? i + 1 : index + 1) + ". " + dish.name + "**";
      try {
        const { parsed, isError } = await emitTool("validate_dietary_constraints", {
          dish_id: dish.dish_id, exclude_allergens: allergens,
        });
        const checks = parsed.verified_catalog_checks as Record<string, unknown> | undefined;
        if (!isError && parsed.dish_id === dish.dish_id && Array.isArray(checks?.declared_allergens)) {
          const listed = checks.declared_allergens.join(", ").replace(/_/g, " ");
          const reasons = Array.isArray(parsed.block_reasons) ? parsed.block_reasons.join(" ") : "";
          return {
            clear: checks.known_allergens_clear === true && parsed.is_safe === true,
            line: label + " — " + (listed ? "Listed allergens: " + listed : "No allergens listed.") + (reasons ? " " + reasons : ""),
          };
        }
      } catch { /* Never turn an unavailable menu into an all-clear. */ }
      return { clear: false, line: label + " — Could not verify this dish. Please check with the restaurant." };
    }));
    const names = allergens.join(", ").replace(/_/g, " ");
    const summary = names && results.every(r => r.clear)
      ? "I checked " + (choices.length === 1 ? "that dish" : "all " + choices.length + " options") +
        ". I found no **" + names + "** in the menu records."
      : results.map(r => r.line).join("\n");
    const note = "The menu can’t rule out cross-contact. If you have an allergy, confirm ingredients and preparation with the restaurant before ordering.";
    const text = summary + "\n\n" + note;
    writeReply(text);
    return { assistantText: text, assistantParts: [{ type: "text", text }], phase: "recommended",
      suggestedFollowUps: ["Show other dishes"], memoryPatch: {} };
  }

  // A short reply to a discovery question cannot authorize a different checkout.
  const broaderRequest = /^(?:what else(?: (?:do|can|would) you (?:recommend|suggest))?|show (?:me )?other dishes|anything else|something different|other suggestions)[!?. ]*$/i.test(lower);
  if (broaderRequest || (memory.pendingClarification === "broaden_search" &&
      /^(?:yes|yes please|sure|ok)[!. ]*$/i.test(lower))) {
    // Keep search filters across "what else?". Only relax a failed dish search
    // after the user accepts the offer to broaden it.
    const filters = memory.pendingClarification === "broaden_search" ? {} :
      { ...input.activeConstraints, ...memory.activeConstraints };
    const rest = { ...input, activeConstraints: filters, historyDishes: [], latestTurnDishes: [] };
    const seen = new Set(memory.recommendedDishes.map(d => d.dish_id));
    return runGuidedFallbackTurn({
      ...rest, userText: "Show food under ₹" + Math.min(user.budget, input.limits?.max_total ?? user.budget),
      memory: { ...memory, pendingClarification: null, activeConstraints: filters },
    }, (name, args) => emitTool(name, args, seen), pushText);
  }

  if (policy.explicitAffirmationToPlaceOrder && !input.pendingConfId && input.hasCartItems &&
      !memory.pendingAction?.startsWith("authorize_budget:")) {
    return clarify(
      `No order placed. Please preview your ${input.pendingRequiresHighValue ? "high-value " : ""}cart in this chat and review the latest total before confirming.`,
      ["Preview cart"]
    );
  }

  // 1b. Explicit user approval of pending budget authorization override
  if (
    memory.pendingAction?.startsWith("authorize_budget:") &&
    isBudgetAuthorizeApprovalText(userText) &&
    !policy.explicitDoNotOrder &&
    !policy.isHypotheticalOrQuestionAboutAction
  ) {
    try {
      const pendingPayload = JSON.parse(
        memory.pendingAction.slice("authorize_budget:".length)
      ) as {
        dish_id: string;
        quantity: number;
        max_total: number;
        replace_restaurant?: boolean;
      };
      const authRes = await emitTool("authorize_budget_increase", {
        max_total: pendingPayload.max_total,
        scope: "SINGLE_CART",
        reason: userText.slice(0, 120),
      });
      if (!authRes.isError) {
        const retryAdd = await emitTool("add_to_cart", {
          dish_id: pendingPayload.dish_id,
          quantity: pendingPayload.quantity,
          replace_restaurant: Boolean(pendingPayload.replace_restaurant),
        });
        if (!retryAdd.isError) {
          const pv = await emitTool("preview_order", {});
          writeReply(
            pv.isError
              ? String(pv.parsed.message || "Authorized budget and updated cart.")
              : `Authorized up to **₹${pendingPayload.max_total}** for this cart and added it!\n- Total Bill: **₹${pv.parsed.total_amount}** (incl. ₹${pv.parsed.taxes} GST) · ETA **${pv.parsed.delivery_eta_minutes} mins**\n\nSay **"confirm"** when you're ready to place the order!`
          );
          return {
            assistantText: emittedTexts.join(""),
            assistantParts: [{ type: "text", text: emittedTexts.join("") }],
            phase: "cart_preview",
            suggestedFollowUps: buildDynamicFollowUps("cart_preview", replyLang),
            memoryPatch: { pendingAction: "confirm_order" },
          };
        }
      }
    } catch {
      // fall through cleanly
    }
  }

  // 1c. Explicit G2 preference memory update ("Remember I prefer South Indian / mild spice / avoid mushroom")
  if (
    /^\s*(?:remember|save|note)\s+(?:that\s+)?(?:i\s+)?(?:prefer|like|love|want|avoid|hate|don't like)\b/i.test(
      lower
    )
  ) {
    const cuisineHits = ["south indian", "north indian", "biryani", "chinese", "desserts", "healthy", "seafood", "street food"].filter((c) => lower.includes(c));
    const spiceHit = /\bextra[- ]?hot\b/i.test(lower)
      ? "extra_hot"
      : /\bspicy|hot\b/i.test(lower)
        ? "hot"
        : /\bmild|less spicy|not spicy|light\b/i.test(lower)
          ? "mild"
          : /\bmedium\b/i.test(lower)
            ? "medium"
            : undefined;
    await fetch(`${input.mcpBaseUrl}/api/preferences/memory`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${input.token}`,
      },
      body: JSON.stringify({
        ...(cuisineHits.length > 0
          ? {
              preferred_cuisines: cuisineHits.map((c) =>
                c.replace(/\b\w/g, (m) => m.toUpperCase())
              ),
            }
          : {}),
        ...(spiceHit ? { preferred_spice: spiceHit } : {}),
        dietary_notes: userText.trim().slice(0, 140),
      }),
    }).catch(() => null);
    writeReply(
      `Saved to your persistent taste memory! I'll prioritize ${
        cuisineHits.length > 0 ? cuisineHits.join(", ") : spiceHit ?? "that preference"
      } in future suggestions (editable anytime in **Profile & Memory**).`
    );
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "casual",
      suggestedFollowUps: ["What do you remember about my tastes?", "Suggest dinner"],
      memoryPatch,
    };
  }

  function clarify(text: string, suggestedFollowUps: string[]): FallbackTurnResult {
    writeReply(text);
    return {
      assistantText: text, assistantParts: [{ type: "text", text }],
      phase: "clarifying", suggestedFollowUps, memoryPatch: {},
    };
  }

  const cap = Math.min(user.budget, input.limits?.max_total ?? user.budget);
  // Handle explicit edits against the current cart, never the last recommendation list.
  if (/\b(?:swap|replace)\b/.test(lower)) {
    const match = /^(?:please )?(?:swap|replace) (?:the |my )?(.+?) (?:for|with|to) (.+?)[.!]*$/.exec(lower);
    if (!match || policy.explicitDoNotOrder || policy.isHypotheticalOrQuestionAboutAction ||
        isDiscoveryTurn(lower) || /\b(?:if|except|unless|and|but|or|later|maybe|without|don't|not)\b/.test(lower)) {
      return clarify("I haven't changed the cart. Which dish should I replace, and what would you like instead?", ["View cart"]);
    }
    const cart = await emitTool("view_cart", {});
    type Line = { dish_id: string; name: string; added_by: string; quantity: number; spice_level: number; line_total: number };
    const items = (cart.parsed.items ?? []) as Line[];
    const mine = items.filter(i => i.added_by === "Self");
    const source = mine.filter(i => /^(it|that|this|dish)$/.test(match[1]) || i.name.toLowerCase().includes(match[1]));
    if (cart.isError || source.length !== 1) {
      return clarify(mine.length ? "Which of your dishes should I replace? " + mine.map(i => i.name).join(", ") :
        "I couldn't find a dish of yours to replace. Which dish would you like to add?", ["View cart"]);
    }
    const old = source[0];
    const restaurant = cart.parsed.restaurant as { restaurant_id: string };
    const menu = await emitTool("get_menu", { restaurant_id: restaurant.restaurant_id, safe_only: true });
    type Option = {dish_id: string; name: string; safe_for_cart: boolean; spice_level: number; price: number; delivery_eta_minutes: number};
    const mild = /^(?:(?:something|a|a little|a bit) )?(?:less spicy|milder|mild)(?: option| dish| one| paneer)?$/.test(match[2]);
    const target = match[2].replace(/^(?:a|the) /, "");
    const rest = items.reduce((sum, i) => sum + (i === old ? 0 : i.line_total), 0);
    const options = ((menu.parsed.dishes ?? []) as Option[]).filter(d =>
      d.safe_for_cart && !mine.some(i => i.dish_id === d.dish_id) &&
      (mild ? d.spice_level < old.spice_level : d.name.toLowerCase().includes(target)) &&
      d.delivery_eta_minutes <= (input.limits?.max_eta_minutes ?? Infinity) &&
      computeCartPricing(rest + d.price * old.quantity).totalAmount <= cap
    );
    const sameKind = options.filter(d => d.name.toLowerCase().includes(match[1]));
    const choices = mild && sameKind.length ? sameKind : options;
    choices.sort((a,b) => a.spice_level - b.spice_level || a.price - b.price);
    if (!choices.length || menu.isError) return clarify(
      "I couldn't find a suitable replacement at this restaurant within your limits. Your cart is unchanged. Would you like to see the menu?", ["View cart"]);
    if (!mild && choices.length > 1) return clarify(
      "Which replacement do you prefer? " + choices.slice(0,4).map(d => d.name + " (₹" + d.price + ")").join(", "), ["View cart"]);
    const next = choices[0];
    const change = await emitTool("add_to_cart", {
      dish_id: next.dish_id, quantity: old.quantity, replace_dish_id: old.dish_id,
      expected_cart_version: cart.parsed.cart_version,
    });
    if (change.isError) return clarify("I couldn't complete the swap. Can you check your current cart?", ["View cart"]);
    const preview = await emitTool("preview_order", {});
    const summary = "Replaced " + old.quantity + " × **" + old.name + "** with **" + next.name +
      "** (spice " + next.spice_level + "/5).";
    if (preview.isError || !preview.parsed.confirmation_id) return clarify(
      summary + " I couldn't prepare checkout. Would you like to review the cart?", ["View cart"]);
    writeReply(summary + " Review the new total of **₹" + preview.parsed.total_amount + "**. Confirm this order?");
    return { assistantText: emittedTexts.join(""), assistantParts: [{type:"text",text:emittedTexts.join("")}],
      phase: "cart_preview", suggestedFollowUps: buildDynamicFollowUps("cart_preview",replyLang), memoryPatch: {} };
  }

  if (/^(?:something (?:good|nice|tasty)|anything nice|surprise me)[.?! ]*$/.test(lower)) {
    return clarify("What sounds good under ₹" + cap + " in " + user.city + " — something light, spicy, or filling?",
      ["Something light", "Something spicy", "A filling meal"]);
  }
  if (/^(?:(?:hi|hello|hey)[, ]+)?(?:(?:can you |please )?(?:suggest|recommend|show|find)(?: me)?(?: some| a| any)?(?: good| nice)?(?: nice| food| dishes| options| meal| something| anything| to eat)*|i(?: am|'m) hungry|i want to eat something|what can i eat)[?!. ]*$/i.test(lower)) {
    return clarify(
      isTe ? `₹${cap} lo meeku light ga, spicy ga, leka full meal kavala?`
      : replyLang === "hi" ? `₹${cap} mein halka, teekha ya kuch pet bharne wala chahiye?`
      : `What sounds good under ₹${cap} in ${user.city} — something light, something spicy, or a filling meal?`,
      ["Something light", "Something spicy", "A filling meal"]
    );
  }

  if (memory.pendingClarification === "broaden_search" && requestsCartAddition(lower) &&
      /\b(first|second|third|fourth|it|that one)\b/i.test(lower)) {
    return { ...clarify("There are no matching items in the last search. Which dish should I look for?", ["Show other dishes"]),
      memoryPatch: { pendingClarification: "broaden_search" } };
  }
  if (latestTurnDishes.length && !requestsCartAddition(lower) && !policy.explicitDoNotOrder &&
      !/\b(?:compare|remove|swap|replace|why|allerg|safe|cancel|change|quantity|make it)\b/i.test(lower)) {
    const ref = lower.match(/\b(first|second|third|fourth|1st|2nd|3rd|4th)\b(?: (?:one|option|dish))?/);
    if (ref) {
      const idx = ["first","second","third","fourth","1st","2nd","3rd","4th"].indexOf(ref[1]) % 4;
      const dish = latestTurnDishes[idx];
      if (!dish) return clarify("Which of the listed dishes did you mean?", ["Compare these"]);
      const detail = [dish.restaurant_name, "₹" + dish.price,
        dish.delivery_eta_minutes && dish.delivery_eta_minutes + " min",
        dish.spice_level != null && "spice " + dish.spice_level + "/5"].filter(Boolean).join(" · ");
      return clarify(`**${dish.name}** — ${detail}. Would you like to add it or compare the options? Say “Add the ${ref[1]} one” to select it.`,
        ["Add the " + ref[1] + " one", "Compare these"]);
    }
  }

  // 2. Incomplete sentences ("Mera", "Naku", "I want", "Actually") -> invite user to continue naturally
  if (
    /^(?:mera|meri|mere|mujhe|main|mein|hum|bhai|yaar|sun|ek\s+baat|naku|naaku|nenu|i\s+(?:want|need|would\s+like)|actually|wait|hello\s+genie\s+listen)[.,!\s]*$/i.test(
      lower
    ) ||
    (userText.trim().split(/\s+/).length === 1 &&
      /^(?:mera|naku|mujhe|hum|kal|aaj|so|well|um+|hmm+)$/i.test(lower))
  ) {
    if (/^(?:naku|naaku|nenu)$/i.test(lower)) {
      writeReply("Cheppandi, meeku em kavali?", true);
    } else if (/^(?:mera|meri|mere|mujhe|main|mein|hum|bhai|yaar|sun|kal|aaj|ek\s+baat)$/i.test(lower)) {
      writeReply("Haan, boliye! Aap kya kehna chahte hain? Main sun raha hoon.", true);
    } else {
      writeReply("Go ahead — what's on your mind? You can finish your thought anytime.", true);
    }
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "clarifying",
      suggestedFollowUps: buildDynamicFollowUps("casual", replyLang),
      memoryPatch: { pendingClarification: "Waiting for user to finish sentence" },
    };
  }

  // 3. Casual non-food conversation, mood, feelings, and small talk (ZERO unnecessary MCP tool calls!)
  if (
    /\b(?:what are you doing|how are you|how's it going|what's up|wassup|how r u|bored|just talk|chat with me|other than food|talk about something|not food)\b/i.test(
      lower
    )
  ) {
    const reply = /\bbored\b/i.test(lower)
      ? "I'm right here if you want to chat! What kind of things are you into right now—music, movies, gaming, or just taking a breather? And whenever hunger hits, I've got you covered too."
      : /\b(?:other than food|not food|just talk)\b/i.test(lower)
        ? "Of course! We don't have to talk about food at all. What's on your mind today?"
        : "I'm right here hanging out and ready whenever you need a hand—whether you want to chat or find a meal later. How's your day going so far?";
    writeReply(reply, true);
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "casual",
      suggestedFollowUps: [],
      memoryPatch: { topic: "casual_chat" },
    };
  }

  // 4. Mood / fatigue / emotional support (multilingual English + Hinglish + Tenglish)
  if (
    /\b(?:bad day|rough day|tired|exhausted|stressed|sad|feeling low|down today|mood\s+(?:acha|thik|theek|kharab|off)|mood nahi)\b/i.test(
      lower
    )
  ) {
    const isHinglishMood = /\b(?:acha|nahi|hai|kharab|yaar|bhai|mera|thak)\b/i.test(lower);
    if (isHinglishMood) {
      writeReply(
        "Yeh sunkar bura laga yaar — din mushkil tha lagta hai. Agar baat karni ho toh main yahin hoon, aur agar kuch warm comforting khana (jaise garam dal ya khichdi) mood better kar sakta ho toh bas batao.",
        true
      );
    } else {
      writeReply(
        "Sorry to hear you've had a tough day. Want to talk about what happened, or would something warm and comforting (like light idli-sambar, khichdi, or dessert) help later?",
        true
      );
    }
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "clarifying",
      suggestedFollowUps: ["Something light & comforting", "Actually, let's just chat"],
      memoryPatch: { mood: "low_energy", topic: "comfort_or_chat" },
    };
  }

  if (/\bguess what i want\b/i.test(lower)) {
    const favorite =
      usualOrders.length > 0
        ? `a fresh **${usualOrders[0].dishName}** from **${usualOrders[0].restaurantName}**`
        : user.diet === "veg" || user.diet === "jain"
          ? `something aromatic like flavorful **Veg Biryani** or crispy **Masala Dosa**`
          : `something rich and spiced like **Biryani** or a chef special **Masala Bowl**`;
    writeReply(
      isTe
        ? `Na guess prakaram ${user.city} lo meeku ${favorite} nachutundi. Inka spicy options chupinchana?`
        : `Hmm, knowing you're in **${user.city}** on a **${user.diet.toUpperCase()}** lock under **₹${user.budget}**, I'd guess you might be leaning toward ${favorite}! Am I close, or are you craving something lighter or spicier today?`,
      true
    );
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "clarifying",
      suggestedFollowUps: buildDynamicFollowUps("clarifying", replyLang),
      memoryPatch: { pendingClarification: "guess_confirmation" },
    };
  }

  if (/\b(?:don'?t know what to eat|not sure what to eat|confused what to eat|what should i eat)\b/i.test(lower)) {
    const guessHint =
      usualOrders.length > 0
        ? ` Since you've enjoyed **${usualOrders[0].dishName}** before, maybe something in that vibe—or want a surprise?`
        : "";
    writeReply(
      isTe
        ? `Meeku light ga, spicy ga, leka full meal kavala?`
        : `No problem at all! Are you in the mood for something **light & comforting**, **bold & spicy**, or a **filling meal** under your **₹${user.budget}** budget?${guessHint}`,
      true
    );
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "clarifying",
      suggestedFollowUps: buildDynamicFollowUps("clarifying", replyLang),
      memoryPatch: { pendingClarification: "hunger_and_mood_preference" },
    };
  }

  if (/\b(?:akali|bhook|hungry|starving|bhuk)\b/i.test(lower) && !/\b(biryani|dosa|paneer|paratha|rice|noodles|under|below)\b/i.test(lower)) {
    const isTelugu = /\b(?:naku|naaku|akali|chala|tindam|kavala)\b/i.test(lower);
    const isHindi = /\b(?:bhook|bhuk|yaar|bhai|bahut|khana)\b/i.test(lower);
    if (isTelugu) {
      writeReply(
        `Ayyo, ayithe ventane manchi meal chuddam! **Biryani**, **Dosa**, leka **full meals** — em kavali? Mee **₹${user.budget}** budget lo fast options chustanu.`,
        true
      );
    } else if (isHindi) {
      writeReply(
        `Phir jaldi se kuch badhiya dekhte hain! Spicy meal chahiye ya light & fast delivery? Main aapke **₹${user.budget}** budget ke andar options nikalta hoon.`,
        true
      );
    } else {
      writeReply(
        `Let's fix that right away! Want something **quick & light** or a **proper filling meal** within your **₹${user.budget}** budget?`,
        true
      );
    }
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "clarifying",
      suggestedFollowUps: buildDynamicFollowUps("clarifying", replyLang),
      memoryPatch: { hungerLevel: "high", pendingClarification: "cuisine_or_spice" },
    };
  }

  // 5. Contextual memory & explanation questions
  if (/\b(?:forget that|start again|start over|reset recommendations|clear recommendations)\b/i.test(lower)) {
    writeReply(
      "Got it — I've cleared the earlier dish suggestions so we have a clean slate. Tell me what kind of flavor, budget, or vibe you'd like now!"
    );
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "casual",
      suggestedFollowUps: buildDynamicFollowUps("casual", replyLang),
      memoryPatch: {
        recommendedDishes: [],
        activeConstraints: undefined,
        selectedRestaurant: undefined,
        pendingClarification: null,
        topic: "fresh_start",
      },
    };
  }

  if (/\b(?:what do you know about my|my food preferences|what are my preferences|remember about me)\b/i.test(lower)) {
    const usualText =
      usualOrders.length > 0
        ? `Your past favorite on file is **${usualOrders[0].dishName}** from **${usualOrders[0].restaurantName}** (₹${usualOrders[0].lastPrice}).`
        : "No past placed orders recorded on this account yet.";
    const notesText =
      memory.learnedPreferences.length > 0
        ? `\n- Conversation notes: ${memory.learnedPreferences.join(", ")}`
        : "";
    writeReply(
      `Here is what I know from your active profile & conversation memory:\n` +
        `- **City:** ${user.city} (${user.address})\n` +
        `- **Diet Lock:** ${user.diet.toUpperCase()} · **Blocked Allergens:** ${user.allergens.join(", ") || "none"}\n` +
        `- **Budget Cap:** ₹${user.budget}\n` +
        `- **Order History:** ${usualText}${notesText}`
    );
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "casual",
      suggestedFollowUps: buildDynamicFollowUps("casual", replyLang),
      memoryPatch,
    };
  }

  if (/\b(?:which one did you suggest|what did you recommend|remind me.*suggested)\b/i.test(lower)) {
    const pool = latestTurnDishes.length > 0 ? latestTurnDishes : historyDishes;
    if (pool.length === 0) {
      writeReply("We haven't looked at any dish recommendations in this chat yet! Want me to search for something based on your craving?");
    } else {
      const list = pool
        .slice(0, 4)
        .map((d, i) => `${i + 1}. **${d.name}** at **${d.restaurant_name}** — ₹${d.price} (ETA ${d.delivery_eta_minutes ?? "?"}m)`)
        .join("\n");
      writeReply(`Earlier in this conversation, I suggested:\n${list}\n\nWant me to compare them, pick a cheaper one, or add one to your cart?`);
    }
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: pool.length > 0 ? "recommended" : "casual",
      suggestedFollowUps: buildDynamicFollowUps(pool.length > 0 ? "recommended" : "casual", replyLang),
      memoryPatch,
    };
  }

  if (/\b(?:ordering for my friends|for friends|with friends|for a group|not just myself)\b/i.test(lower)) {
    writeReply(
      `Ordering together? Awesome! You have two easy ways:\n` +
        `1. **Safe Group Order Link:** Open **Group Order** and select **Create invite link** so your friends can enter their own diet (e.g., Jain, Veg, Vegan/Allergies) and add items—Twiggy automatically locks the shared cart to everyone's strictest rules!\n` +
        `2. **Group Meal Plan:** Tell me how many people and your total budget (like *"Plan a feast for 4 under ₹900"*), and I'll optimize a safe combo right now.`
    );
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "clarifying",
      suggestedFollowUps: ["Plan dinner for 3 under ₹750", "What's in my group cart?"],
      memoryPatch: { topic: "group_ordering" },
    };
  }

  // 6. Discussion vs Action Separation (NEVER cancel/order/mutate DB from hypothetical or preference statements!)
  if (policy.isHypotheticalOrQuestionAboutAction || policy.explicitDoNotOrder) {
    if (/\b(?:cancel|refund)\b/i.test(lower)) {
      const tracked = await emitTool("track_order", {});
      const statusText = !tracked.isError
        ? ` Your latest order (**#${String(tracked.parsed.order_id ?? "").slice(-8)}**) is currently **${tracked.parsed.status}**${
            ["PLACED", "ACCEPTED", "PREPARING"].includes(String(tracked.parsed.status))
              ? ", which CAN still be cancelled for a full refund."
              : ", so instant cancellation is closed (Support can help if needed)."
          }`
        : "";
      writeReply(
        `No worries—I didn't cancel anything! Here is how cancellation works:\n` +
          `- **PLACED, ACCEPTED, or PREPARING:** You can cancel anytime for an instant 100% refund.\n` +
          `- **OUT_FOR_DELIVERY or DELIVERED:** Cancellation is locked once the rider picks it up, though you can raise a refund/care ticket in **Support**.${statusText}`
      );
      return {
        assistantText: emittedTexts.join(""),
        assistantParts: [{ type: "text", text: emittedTexts.join("") }],
        phase: "casual",
        suggestedFollowUps: ["Track my order", "Keep exploring food"],
        memoryPatch,
      };
    }

    if (/\b(?:budget|increase.*to|₹?\d+)\b/i.test(lower) && /\b(?:what if|suppose|would)\b/i.test(lower)) {
      const m = lower.match(/\b(\d{2,5})\b/);
      const hypotheticalBudget = m ? Number(m[1]) : user.budget + 150;
      const probeRes = await emitTool("search_restaurants", { max_price: hypotheticalBudget });
      const matches = (probeRes.parsed.exact_matches as Array<Record<string, unknown>>) ?? [];
      const sample = matches
        .slice(0, 3)
        .flatMap((r) =>
          ((r.matching_dishes as Array<Record<string, unknown>>) ?? []).slice(0, 1).map((d) => ({
            rest: r.name,
            name: d.name,
            price: d.price,
          }))
        );
      writeReply(
        `I kept your saved **₹${user.budget}** budget unchanged—just previewing **₹${hypotheticalBudget}**:\n` +
          (sample.length > 0
            ? `It unlocks options like ${sample.map((s) => `**${s.name}** at ${s.rest} (₹${s.price})`).join(", ")}.\n\nWant me to update your profile budget to ₹${hypotheticalBudget}?`
            : `No extra dishes matched under ₹${hypotheticalBudget} in ${user.city} right now.`)
      );
      return {
        assistantText: emittedTexts.join(""),
        assistantParts: [{ type: "text", text: emittedTexts.join("") }],
        phase: "recommended",
        suggestedFollowUps: [`Change my budget to ₹${hypotheticalBudget}`, "Compare these"],
        memoryPatch,
      };
    }

    if (/\b(?:why can'?t i order|why blocked|why not safe|explain why|safe|allergen|ingredient)\b/i.test(lower)) {
      const target = latestTurnDishes[0] ?? historyDishes[0];
      if (target) {
        const val = await emitTool("validate_dietary_constraints", { dish_id: target.dish_id });
        const reasons = (val.parsed.block_reasons as string[]) ?? [];
        const unknownNote = String(
          ((val.parsed.unknown_kitchen_risks as Record<string, unknown>) ?? {}).note ??
            "Kitchen cross-contamination cannot be guaranteed."
        );
        if (reasons.length > 0) {
          writeReply(
            `**${target.name}** cannot be ordered right now because: ${reasons.join(" ")} (${unknownNote})`
          );
        } else {
          writeReply(
            `I checked **${target.name}** against your **${user.diet.toUpperCase()}** diet and blocked allergens (**${user.allergens.join(", ") || "none"}**) — all catalog checks passed (` +
              `ETA ~${target.delivery_eta_minutes ?? "?"}m, ₹${target.price}). Note: ${unknownNote}`
          );
        }
      } else {
        writeReply(
          `Dishes are only blocked when they violate your **${user.diet.toUpperCase()}** lock, contain your blocked allergens (**${user.allergens.join(", ") || "none"}**), come from a closed/other-city restaurant, or exceed your budget without confirmation.`
        );
      }
      return {
        assistantText: emittedTexts.join(""),
        assistantParts: [{ type: "text", text: emittedTexts.join("") }],
        phase: "clarifying",
        suggestedFollowUps: buildDynamicFollowUps("clarifying", replyLang),
        memoryPatch,
      };
    }

    if (policy.isHypotheticalOrQuestionAboutAction && /\b(?:confirm.*total|are you sure|asking about the price)\b/i.test(lower)) {
      const vc = await emitTool("view_cart", {});
      const pricing = vc.parsed.pricing as Record<string, number> | undefined;
      const items = (vc.parsed.items as Array<unknown>) ?? [];
      writeReply(
        items.length > 0 && pricing
          ? `Of course — no order was placed! Your current cart total is **₹${pricing.totalAmount}** (subtotal ₹${pricing.subtotal} + ₹${pricing.taxes} GST + ₹${pricing.deliveryFee} delivery). Let me know if you want to adjust quantities or confirm later.`
          : "No order was placed! Whenever you have items in your cart, I can break down the full total including GST and delivery."
      );
      return {
        assistantText: emittedTexts.join(""),
        assistantParts: [{ type: "text", text: emittedTexts.join("") }],
        phase: "clarifying",
        suggestedFollowUps: ["View my cart", "Explore dishes"],
        memoryPatch,
      };
    }

    if (policy.explicitDoNotOrder && !isDiscoveryTurn(lower)) {
      if (/\b(?:but\s+change|quantity\s+first|changed\s+my\s+mind|not\s+ready|maybe\s+later|never\s+mind)\b/i.test(lower)) {
        writeReply(
          /\bquantity\b/i.test(lower)
            ? "Got it—I held off on placing the order! What quantity would you like to set first (e.g., \"make it 2\")?"
            : "Understood—no order was placed. Take your time, and tell me whenever you'd like to adjust items or continue!"
        );
        return {
          assistantText: emittedTexts.join(""),
          assistantParts: [{ type: "text", text: emittedTexts.join("") }],
          phase: "clarifying",
          suggestedFollowUps: ["Make it 2", "View my cart", "Clear cart"],
          memoryPatch,
        };
      }
      const prefFood = lower.match(/\b(biryani|dosa|paneer|idli|chicken|chinese|south indian|north indian|sweets?|chaat)\b/i);
      const updatedNotes = prefFood
        ? Array.from(new Set([...memory.learnedPreferences, `Likes ${prefFood[1].toLowerCase()}`]))
        : memory.learnedPreferences;
      writeReply(
        prefFood
          ? `Got it—I noted that you like **${prefFood[1]}** and didn't add anything to your cart! Just let me know if you want to browse options or chat.`
          : "Understood—I haven't added or placed anything! Tell me whenever you want to explore prices or browse options."
      );
      return {
        assistantText: emittedTexts.join(""),
        assistantParts: [{ type: "text", text: emittedTexts.join("") }],
        phase: "casual",
        suggestedFollowUps: prefFood ? [`Suggest ${prefFood[1]} options`] : [],
        memoryPatch: { learnedPreferences: updatedNotes },
      };
    }
  }

  // 7. Comparative references ("Compare the first and third options", "Which one do you think is better?")
  if (
    latestTurnDishes.length > 0 &&
    /\b(?:compare|first and third|1st and 3rd|cheapest|fastest|which.*better|difference)\b/i.test(lower) &&
    !/\bopen\b/i.test(lower)
  ) {
    const selected = extractOrdinalPairForComparison(userText, latestTurnDishes);
    const cmpRes = await emitTool("compare_options", {
      dish_ids: selected.map((d) => d.dish_id),
    });
    const opts = (cmpRes.parsed.options as Array<Record<string, unknown>>) ?? [];
    if (opts.length > 0) {
      const winners = (cmpRes.parsed.winners as Record<string, string>) ?? {};
      const byId = Object.fromEntries(opts.map((o) => [String(o.dish_id), o]));
      const cheapest = byId[winners.cheapest_id];
      const fastest = byId[winners.fastest_id];
      const payload = JSON.stringify({
        options: opts.map((o) => ({
          dish_id: o.dish_id,
          name: o.name,
          restaurant_name: o.restaurant_name,
          price: o.price,
          delivery_eta_minutes: o.delivery_eta_minutes,
          spice_level: o.spice_level,
          calories_kcal: o.calories_kcal,
          protein_g: o.protein_g,
        })),
        winners: {
          cheapestId: winners.cheapest_id,
          fastestId: winners.fastest_id,
          highestProteinId: winners.highest_protein_id,
          lowestCalId: winners.lowest_cal_id,
        },
      });
      writeReply(
        `Here's how those options compare:\n` +
          (cheapest ? `- **Lowest Price:** **${cheapest.name}** at **₹${cheapest.price}**\n` : "") +
          (fastest ? `- **Fastest Delivery:** **${fastest.name}** in **${fastest.delivery_eta_minutes} mins**\n` : "") +
          `Want me to add the best pick to your cart?\n[TG_COMPARE]${payload}[/TG_COMPARE]`
      );
      return {
        assistantText: emittedTexts.join(""),
        assistantParts: [{ type: "text", text: emittedTexts.join("") }],
        phase: "comparing",
        suggestedFollowUps: buildDynamicFollowUps("comparing", replyLang),
        memoryPatch: { lastComparisonIds: selected.map((s) => s.dish_id) },
      };
    }
  }

  // 8. Negative correction / pivot ("Not that one, the other one", "Make it cheaper but keep it spicy", "Something like pizza but healthier")
  if (/\b(?:not that one|the other one|second one|instead of that)\b/i.test(lower) && latestTurnDishes.length >= 2) {
    const second = latestTurnDishes[1];
    writeReply(
      `Sure—switching focus to **${second.name}** from **${second.restaurant_name}** (₹${second.price}, ETA ${second.delivery_eta_minutes ?? "?"}m). Should I add it to your cart?`
    );
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "recommended",
      suggestedFollowUps: [`Add ${second.name}`, "Compare options", "Show something else"],
      memoryPatch: { recommendedDishes: [second, ...latestTurnDishes.filter((d) => d.dish_id !== second.dish_id)] },
    };
  }

  if (/\b(?:like pizza|healthier|healthy alternative|lighter|lower oil|not heavy)\b/i.test(lower)) {
    const keepSpicy = /\bspicy\b/i.test(lower);
    const { args } = parseSearchFilters(userText);
    const searchRes = await emitTool("search_restaurants", {
      ...args,
      query: undefined,
      nutrition_goal: "high_protein",
      ...(keepSpicy ? { spice_level: "spicy" } : {}),
    });
    const exact = (searchRes.parsed.exact_matches as Array<Record<string, unknown>>) ?? [];
    const recs: NluDishCandidate[] = exact
      .slice(0, 3)
      .flatMap((r) =>
        ((r.matching_dishes as Array<Record<string, unknown>>) ?? []).slice(0, 1).map((d) => ({
          dish_id: String(d.dish_id),
          name: String(d.name),
          restaurant_id: String(r.restaurant_id),
          restaurant_name: String(r.name),
          price: Number(d.price),
          delivery_eta_minutes: Number(d.delivery_eta_minutes ?? 30),
          spice_level: Number(d.spice_level ?? 2),
          veg_type: String(d.veg_type ?? "veg"),
        }))
      );
    if (recs.length > 0) {
      writeReply(
        `While we don't list pizza directly, here are **lighter, high-protein** ${keepSpicy ? "spicy " : ""}alternatives in **${user.city}**:\n` +
          recs.map((d, i) => `${i + 1}. **${d.name}** at **${d.restaurant_name}** — ₹${d.price} (${d.delivery_eta_minutes}m)`).join("\n") +
          `\n\nWhich one sounds closest to what you're craving?`
      );
      return {
        assistantText: emittedTexts.join(""),
        assistantParts: [{ type: "text", text: emittedTexts.join("") }],
        phase: "recommended",
        suggestedFollowUps: buildDynamicFollowUps("recommended", replyLang),
        memoryPatch: { recommendedDishes: recs },
      };
    }
  }

  if (
    /\b(?:cheaper|more affordable|lower price|less expensive|reduce price|make it spicy|keep it spicy|spicier|less spicy|milder|faster)\b/i.test(
      lower
    ) &&
    !/\bcompare\b/i.test(lower)
  ) {
    const prevCuisine =
      typeof input.activeConstraints?.cuisine === "string"
        ? input.activeConstraints.cuisine
        : memory.cuisinePreference;
    const prevPrices = latestTurnDishes.map((d) => d.price).filter((p) => p > 0);
    const prevMinPrice = prevPrices.length > 0 ? Math.min(...prevPrices) : user.budget;
    const wantCheaper = /\b(?:cheaper|more affordable|lower price|less expensive|reduce price)\b/i.test(lower);
    const targetCap = wantCheaper
      ? Math.max(1, prevMinPrice - 1)
      : typeof input.activeConstraints?.max_price === "number"
        ? input.activeConstraints.max_price
        : user.budget;
    const keepSpicy = /\b(?:spicy|spicier|hot|teekha)\b/i.test(lower);
    const wantMild = /\b(?:less spicy|milder|not spicy|no spice)\b/i.test(lower);

    const refinedArgs: Record<string, unknown> = {
      ...input.activeConstraints,
      max_total: cap,
      ...(prevCuisine ? { cuisine: prevCuisine } : {}),
      max_price: targetCap,
      ...(wantMild ? { spice_level: "mild" } : keepSpicy ? { spice_level: "hot" } : {}),
    };
    const searchRes = await emitTool("search_restaurants", refinedArgs);
    const exact = (searchRes.parsed.exact_matches as Array<Record<string, unknown>>) ?? [];
    const recs: NluDishCandidate[] = [];
    for (const r of exact) {
      for (const d of (r.matching_dishes as Array<Record<string, unknown>>) ?? []) {
        recs.push({
          dish_id: String(d.dish_id),
          name: String(d.name),
          restaurant_id: String(r.restaurant_id),
          restaurant_name: String(r.name),
          veg_type: String(d.veg_type ?? "veg"),
          jain_friendly: Boolean(d.jain_friendly),
          price: Number(d.price),
          delivery_eta_minutes: Number(d.delivery_eta_minutes ?? 30),
          spice_level: Number(d.spice_level ?? 2),
        });
      }
    }
    if (wantCheaper) {
      recs.sort((a, b) => a.price - b.price);
    }
    const display = recs.slice(0, 4);
    if (!display.length) return clarify(
      `I couldn't find a match for that change in ${user.city}. Would you like to try a different dish within ₹${cap}?`,
      ["Something light", "Show spicy options"]);
    writeReply(
      display.length > 0
        ? `Refined options${wantCheaper ? ` prioritizing lower price (<= ₹${targetCap})` : ""}${wantMild ? " with milder spice" : keepSpicy ? " while keeping it spicy" : ""}:\n` +
            display
              .map(
                (d, i) =>
                  `${i + 1}. **${d.name}** at **${d.restaurant_name}** — ₹${d.price} (Spice ${d.spice_level ?? 2}/5, ETA ${d.delivery_eta_minutes ?? 30}m)`
              )
              .join("\n")
        : `I checked lower-priced${keepSpicy ? " spicy" : ""} items under ₹${targetCap}, and no safe dishes matched that tightened cap. Want me to relax the budget back to ₹${user.budget}?`
    );
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "recommended",
      suggestedFollowUps: buildDynamicFollowUps("recommended", replyLang),
      memoryPatch: {
        recommendedDishes: display,
        historyDishes: [...historyDishes, ...display].slice(-20),
        activeConstraints: { ...input.activeConstraints, ...refinedArgs } as ConversationMemoryState["activeConstraints"],
      },
    };
  }

  // 9. Reuse existing intent classification for explicit ordering, search, tracking, cart, and cancel flows
  const filling = /^(?:a |something )?filling(?: meal)?[.! ]*$/i.test(lower);
  const contextual = /^(?:what (?:should|can) i eat (?:now|right now|today)|(?:suggest|recommend|show)(?: me)? (?:something|food|a meal)(?: for)? (?:now|right now|this weather|today))[?.! ]*$/.test(lower);
  const foodRequest = userText.replace(/\bgussest\b/gi, "suggest")
    .replace(/\s*(?:and\s+)?(?:guide me |reply |explain )?(?:in telugu|telugu lo|telugulo|in telugu english)[.! ]*$/i, "");
  const intent = classifyUserIntent(contextual ? "Show food under ₹" + cap : filling ? "Show high protein food" : foodRequest, {
    hasPendingConfirmation: input.hasPendingConfirmation,
    hasCartItems: input.hasCartItems,
    hasOrders: input.hasOrders,
    latestTurnDishes,
    historyDishes,
    lastAssistantAskedAddress: input.lastAssistantAskedAddress,
    activeConstraints: input.activeConstraints as ConversationMemoryState["activeConstraints"],
    defaultBudget: user.budget,
    city: user.city,
  });

  if (intent.kind === "CANCEL_ORDER" && !policy.explicitCancelCommand) {
    writeReply("I didn't cancel anything since it sounded like a question rather than an order cancellation command. Say \"cancel my order\" if you'd like me to process a refund.");
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "casual",
      suggestedFollowUps: ["Track my order"],
      memoryPatch,
    };
  }

  if (intent.kind === "FOOD_SEARCH") {
    const searchArgs =
      intent.cleanQuery === "__PAGINATE__"
        ? { ...(input.activeConstraints ?? {}), ...(intent.args ?? {}) }
        : intent.args;
    const searchRes = await emitTool("search_restaurants", { ...searchArgs, max_total: cap, ...(contextual ? {contextual:true} : {}) });
    if (searchRes.isError) return clarify("I couldn't load the menu. Would you like to retry?", [userText]);
    const exact = (searchRes.parsed.exact_matches as Array<Record<string, unknown>>) ?? [];

    const context = searchRes.parsed.user_safety_context as { effective_allergens?: string[] } | undefined;
    const excluded = context?.effective_allergens?.join(", ").replace(/_/g, " ");
    const filterNote = excluded
      ? isTe ? "\n\nMenu prakaram **" + excluded + "** unna dishes teesesa. Allergy unte restaurant tho ingredients, cross-contact gurinchi check cheyyandi."
      : "\n\n**Excluded " + excluded + "** based on menu records. For allergies, check ingredients and possible cross-contact with the restaurant."
      : "";
    const recs: NluDishCandidate[] = [];
    const recDetails: Array<NluDishCandidate & { why?: string; totalInclGst?: number }> = [];
    for (const r of exact) {
      for (const d of (r.matching_dishes as Array<Record<string, unknown>>) ?? []) {
        const id = String(d.dish_id);
        if (intent.cleanQuery === "__PAGINATE__" && allRecentIds.has(id)) continue;
        const cand: NluDishCandidate = {
          dish_id: id,
          name: String(d.name),
          restaurant_id: String(r.restaurant_id),
          restaurant_name: String(r.name),
          veg_type: String(d.veg_type ?? "veg"),
          jain_friendly: Boolean(d.jain_friendly),
          price: Number(d.price),
          delivery_eta_minutes: Number(d.delivery_eta_minutes ?? 30),
          spice_level: Number(d.spice_level ?? 2),
        };
        recs.push(cand);
        recDetails.push({
          ...cand,
          why: typeof d.why_recommended === "string" ? d.why_recommended : undefined,
          totalInclGst:
            typeof d.estimated_total_with_gst === "number"
              ? d.estimated_total_with_gst
              : undefined,
        });
      }
    }
    if (intent.sortBy === "price_asc") {
      recs.sort((a, b) => a.price - b.price);
      recDetails.sort((a, b) => a.price - b.price);
    } else if (intent.sortBy === "eta") {
      recs.sort((a, b) => (a.delivery_eta_minutes ?? 99) - (b.delivery_eta_minutes ?? 99));
      recDetails.sort((a, b) => (a.delivery_eta_minutes ?? 99) - (b.delivery_eta_minutes ?? 99));
    }

    const topRecs = recs.slice(0, 4);
    const topDetails = recDetails.slice(0, 4);
    if (topRecs.length > 0) {
      const typoInfo = correctTypos(userText);
      const typoNote =
        typoInfo.corrections.length > 0
          ? `(Showing results for ${typoInfo.corrections
              .map(([orig, fix]) => `**${fix}** instead of *"${orig}"*`)
              .join(", ")}) `
          : "";
      const wantsLightIntro = /\b(light|steamed|low[- ]?oil|less\s*oily|gentle)\b/i.test(lower);
      const wantsComfortIntro = /\b(comfort|home|homely|homestyle)\b/i.test(lower);
      const ambient = searchRes.parsed.ambient_context as {mealPeriod?: string; weather?: {available: boolean; isRainy?:boolean}} | undefined;
      const introLine = contextual && ambient?.mealPeriod
        ? "For **" + ambient.mealPeriod.toLowerCase() + "** in " + user.city +
          (ambient.weather?.available && ambient.weather.isRainy ? ", I also prioritized warm dishes for the rain" : "") +
          ", here are options within ₹" + cap + "."
        : wantsLightIntro
        ? `${typoNote}Since you want something **light & gentle**, I prioritized steamed / low-oil dishes (avoiding deep-fried items) in **${user.city}** whose total with GST fits within **₹${user.budget}**:`
        : wantsComfortIntro
          ? `${typoNote}Here are warm, **comforting homestyle** dishes in **${user.city}** matching your dietary lock and GST-inclusive budget:`
          : `${typoNote}Here are ${topRecs.every(d => d.veg_type === "veg") ? "**vegetarian** " : ""}options in **${user.city}** within **₹${cap}** including fees:`;

      const list = topDetails
        .map(
          (d, i) =>
            `${i + 1}. **${d.name}** at **${d.restaurant_name}** — ₹${d.price}${
              d.totalInclGst ? ` (~₹${d.totalInclGst} incl. GST)` : ""
            }${d.why ? ` · *${d.why}*` : ""}`
        )
        .join("\n");
      writeReply(
        isTe
          ? `**${user.city}** lo mee budget ki saripoye options ivi.${filterNote}\n\n${list}\n\nMeeku edi kavali? Modatidi kavali ante **Add the first one** ani cheppandi.`
          : `${introLine}${filterNote}\n\n${list}\n\nWould you like to compare these or narrow the search?`,
        false
      );
      return {
        assistantText: emittedTexts.join(""),
        assistantParts: [{ type: "text", text: emittedTexts.join("") }],
        phase: "recommended",
        suggestedFollowUps: buildDynamicFollowUps("recommended", replyLang),
        memoryPatch: {
          recommendedDishes: topRecs,
          historyDishes: [...historyDishes, ...topRecs].slice(-20),
          activeConstraints: searchArgs,
          topic: "food_search",
        },
      };
    }

    const target = searchArgs.restaurant_name || searchArgs.query || searchArgs.cuisine || "a dish";
    return {
      ...clarify(isTe
        ? `${user.city} lo mee budget ₹${cap} ki, mee food preferences ki saripoye ${target} dorakaledu.${filterNote} Ave restrictions tho vere dishes chupinchana?`
        : `I couldn't find ${target} in ${user.city} matching your filters within ₹${cap}.${filterNote} Would you like to browse other dishes with the same budget and dietary restrictions?`,
        ["Show other dishes", "Try a different cuisine"]),
      memoryPatch: { recommendedDishes: [], activeConstraints: {}, pendingClarification: "broaden_search" },
    };
  }

  if (intent.kind === "SELECT_DISH" && (!requestsCartAddition(lower) || policy.isHypotheticalOrQuestionAboutAction || policy.explicitDoNotOrder)) {
    return clarify(`**${intent.dish.name}** costs ₹${intent.dish.price} before fees. Would you like to add it to the cart?`,
      ["Add " + intent.dish.name, "Compare these"]);
  }

  // Handle explicit select/confirm/cancel/track/cart/open-restaurants cleanly via tools
  if (intent.kind === "SELECT_DISH") {
    const addRes = await emitTool("add_to_cart", {
      dish_id: intent.dish.dish_id,
      quantity: intent.quantity,
      replace_restaurant: true,
    });
    if (addRes.isError) {
      if (addRes.parsed.error_code === "BUDGET_EXCEEDED") {
        const projTotal = Number(addRes.parsed.projected_total ?? 0);
        const overBy = Number(addRes.parsed.over_by ?? 0);
        const activeCap = Number(addRes.parsed.active_budget ?? user.budget);
        const alts = (addRes.parsed.safe_alternatives as Array<Record<string, unknown>> | undefined) ?? [];
        writeReply(
          `Adding ${intent.quantity}× **${intent.dish.name}** brings your payable total (incl. GST & delivery) to **₹${projTotal}**, which is **₹${overBy}** above your active **₹${activeCap}** budget.${
            alts.length > 0
              ? `\nSafe within-budget alternatives: ${alts
                  .map((a) => `**${a.name}** (est. ₹${a.estimated_total})`)
                  .join(", ")}.`
              : ""
          }\nReply **"Authorize ₹${projTotal} for this cart"** if you explicitly want to approve that total, or pick a lighter option.`
        );
        return {
          assistantText: emittedTexts.join(""),
          assistantParts: [{ type: "text", text: emittedTexts.join("") }],
          phase: "clarifying",
          suggestedFollowUps: [
            `Authorize ₹${projTotal} for this cart`,
            "Show cheaper options",
          ],
          memoryPatch: {
            pendingAction: `authorize_budget:${JSON.stringify({
              dish_id: intent.dish.dish_id,
              quantity: intent.quantity,
              max_total: projTotal,
              replace_restaurant: true,
            })}`,
          },
        };
      }
      writeReply(String(addRes.parsed.message || "Could not add that item cleanly."));
      return {
        assistantText: emittedTexts.join(""),
        assistantParts: [{ type: "text", text: emittedTexts.join("") }],
        phase: "clarifying",
        suggestedFollowUps: buildDynamicFollowUps("clarifying", replyLang),
        memoryPatch,
      };
    }
    const prev = await emitTool("preview_order", {});
    if (prev.isError) {
      writeReply(String(prev.parsed.message || "Updated cart, preview blocked."));
      return {
        assistantText: emittedTexts.join(""),
        assistantParts: [{ type: "text", text: emittedTexts.join("") }],
        phase: "clarifying",
        suggestedFollowUps: ["View cart", "Clear cart"],
        memoryPatch,
      };
    }
    const isHighVal = Boolean(prev.parsed.requires_high_value_confirmation);
    writeReply(
      isTe
        ? `**${intent.dish.restaurant_name}** nunchi **${intent.dish.name}** cart lo add chesanu. Total **₹${prev.parsed.total_amount}**, delivery **${prev.parsed.delivery_eta_minutes} nimishallo**. ${isHighVal ? "₹2,000 paina kabatti rendu confirmations kavali." : ""} Order cheyyalante **Yes** ani cheppandi.`
        : `Added ${intent.quantity}× **${intent.dish.name}** from **${intent.dish.restaurant_name}** to your cart.\n- Total Bill: **₹${prev.parsed.total_amount}** (incl. ₹${prev.parsed.taxes} GST) · ETA **${prev.parsed.delivery_eta_minutes} mins**${
            isHighVal
              ? "\n- **High-Value Notice (> ₹2,000):** Two separate confirmations will be required before placing."
              : ""
          }\n\nReady to review and confirm whenever you say yes!`
    );
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "cart_preview",
      suggestedFollowUps: buildDynamicFollowUps("cart_preview", replyLang),
      memoryPatch: {
        pendingAction: "confirm_order",
        selectedRestaurant: intent.dish.restaurant_id
          ? { id: intent.dish.restaurant_id, name: intent.dish.restaurant_name ?? "" }
          : undefined,
      },
    };
  }

  if (intent.kind === "CONFIRM_PENDING" && input.hasPendingConfirmation && input.pendingConfId) {
    if (!policy.explicitAffirmationToPlaceOrder) {
      writeReply(
        "No order placed yet! Let me know if you'd like to adjust items or give a clear confirmation when ready."
      );
      return {
        assistantText: emittedTexts.join(""),
        assistantParts: [{ type: "text", text: emittedTexts.join("") }],
        phase: "cart_preview",
        suggestedFollowUps: ["View my cart", "Yes, confirm order"],
        memoryPatch,
      };
    }
    if (
      input.limits?.max_total !== undefined &&
      typeof input.pendingTotalAmount === "number" &&
      input.pendingTotalAmount > input.limits.max_total
    ) {
      writeReply(
        `₹${input.pendingTotalAmount} exceeds your active ₹${input.limits.max_total} conversation limit. Choose a cheaper option or reset constraints before placing.`
      );
      return {
        assistantText: emittedTexts.join(""),
        assistantParts: [{ type: "text", text: emittedTexts.join("") }],
        phase: "cart_preview",
        suggestedFollowUps: ["Preview cart", "Show cheaper options", "Clear cart"],
        memoryPatch: { pendingAction: null },
      };
    }

    if (
      input.pendingRequiresHighValue &&
      !input.pendingHighValueSecondConfirmed &&
      !input.lastAssistantAskedHighValue &&
      memory.pendingAction !== "confirm_high_value_second"
    ) {
      const totalLabel = input.pendingTotalAmount ? `₹${input.pendingTotalAmount}` : "over ₹2,000";
      writeReply(
        `**High-Value Safeguard Check (> ₹2,000):** Your order total is **${totalLabel}**.\nAs a separate second confirmation step, please reply once more with **"Yes, finalize high-value order"** (or **"Confirm spending ${totalLabel}"**) before I place it.`
      );
      return {
        assistantText: emittedTexts.join(""),
        assistantParts: [{ type: "text", text: emittedTexts.join("") }],
        phase: "cart_preview",
        suggestedFollowUps: [
          `Yes, finalize high-value order`,
          "Edit cart",
          "Clear cart",
        ],
        memoryPatch: { pendingAction: "confirm_high_value_second" },
      };
    }

    if (input.pendingRequiresHighValue && !input.pendingHighValueSecondConfirmed) {
      const hvConfirm = await emitTool("confirm_high_value_order", {
        confirmation_id: input.pendingConfId,
        ...(typeof input.pendingTotalAmount === "number"
          ? { approved_total: input.pendingTotalAmount }
          : {}),
      });
      if (hvConfirm.isError) {
        writeReply(
          String(
            hvConfirm.parsed.message ||
              "Could not verify separate high-value approval. Please preview your cart again."
          )
        );
        return {
          assistantText: emittedTexts.join(""),
          assistantParts: [{ type: "text", text: emittedTexts.join("") }],
          phase: "cart_preview",
          suggestedFollowUps: ["Preview order again", "Edit cart"],
          memoryPatch: { pendingAction: null },
        };
      }
    }

    const placeRes = await emitTool("place_order", {
      confirmation_id: input.pendingConfId,
    });
    if (placeRes.isError) {
      const errCode = String(placeRes.parsed.error_code ?? "");
      const resetPending =
        errCode === "HARD_LIMIT" ||
        errCode === "TURN_RESTRICTION" ||
        errCode === "ETA_LIMIT";
      writeReply(String(placeRes.parsed.message || "Could not place the order right now."));
      return {
        assistantText: emittedTexts.join(""),
        assistantParts: [{ type: "text", text: emittedTexts.join("") }],
        phase: "cart_preview",
        suggestedFollowUps: ["View my cart", "Preview order"],
        memoryPatch: resetPending ? { pendingAction: null } : memoryPatch,
      };
    }
    writeReply(
      isTe
        ? `Order place ayyindi! **#${String(placeRes.parsed.order_id).slice(-8)}** · Total **₹${placeRes.parsed.total_amount}** · Delivery **${placeRes.parsed.delivery_eta_minutes} nimishallo**.`
        : `Order placed! **#${String(placeRes.parsed.order_id).slice(-8)}** at **${placeRes.parsed.restaurant_name}** · Total **₹${placeRes.parsed.total_amount}** · ETA **${placeRes.parsed.delivery_eta_minutes} mins**. Track your rider live anytime!`
    );
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "order_placed",
      suggestedFollowUps: buildDynamicFollowUps("order_placed", replyLang),
      memoryPatch: { pendingAction: null, topic: "order_tracking" },
    };
  }

  if (intent.kind === "TRACK_ORDER") {
    const tr = await emitTool("track_order", {});
    if (tr.isError) {
      writeReply(String(tr.parsed.message || "No active order found right now."));
    } else {
      const dp = tr.parsed.delivery_partner as Record<string, unknown> | undefined;
      writeReply(
        `Order **#${String(tr.parsed.order_id).slice(-8)}** (${tr.parsed.restaurant_name}) is **${tr.parsed.status}**.${
          dp ? ` Partner **${dp.partner_name}** (${dp.distance_remaining_km} km away, ETA ~${dp.eta_remaining_min} mins).` : ""
        }`
      );
    }
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "order_placed",
      suggestedFollowUps: buildDynamicFollowUps("order_placed", replyLang),
      memoryPatch,
    };
  }

  if (intent.kind === "OPEN_RESTAURANTS") {
    const refs = /\b(suggestions?|these|those|them|above)\b/i.test(userText) && latestTurnDishes.length > 0;
    if (refs) {
      const lines = latestTurnDishes.slice(0, 4).map(
        (d, i) => `${i + 1}. **${d.restaurant_name}** is **Open now** — serving **${d.name}** (₹${d.price})`
      );
      writeReply(
        isTe
          ? `Ee restaurants ippudu open ga unnayi.\n${lines.join("\n")}`
          : `All suggested kitchens in **${user.city}** are currently **Open**:\n${lines.join("\n")}`
      );
      return {
        assistantText: emittedTexts.join(""),
        assistantParts: [{ type: "text", text: emittedTexts.join("") }],
        phase: "recommended",
        suggestedFollowUps: buildDynamicFollowUps("recommended", replyLang),
        memoryPatch,
      };
    }
    const sr = await emitTool("search_restaurants", { limit: 6 });
    const exact = (sr.parsed.exact_matches as Array<Record<string, unknown>>) ?? [];
    writeReply(
      exact.length > 0
        ? `Open restaurants matching your safety rules in **${user.city}**:\n` +
            exact.slice(0, 5).map((r, i) => `${i + 1}. **${r.name}** (${r.cuisine} · ★ ${r.rating} · ETA ${r.delivery_eta_minutes}m)`).join("\n")
        : `No open restaurants matched under ₹${user.budget} in ${user.city} right now.`
    );
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "recommended",
      suggestedFollowUps: buildDynamicFollowUps("recommended", replyLang),
      memoryPatch,
    };
  }

  if (intent.kind === "CANCEL_ORDER" && policy.explicitCancelCommand) {
    const tr = await emitTool("track_order", {});
    if (tr.isError) {
      writeReply(String(tr.parsed.message || "No active order to cancel."));
    } else {
      const cx = await emitTool("cancel_order", { order_id: String(tr.parsed.order_id), reason: "User requested in chat" });
      writeReply(String(cx.parsed.message || "Order cancellation processed."));
    }
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "casual",
      suggestedFollowUps: buildDynamicFollowUps("casual", replyLang),
      memoryPatch,
    };
  }

  if (intent.kind === "GREETING") {
    const first = user.name.split(" ")[0];
    writeReply(
      isTe
        ? `Namaskaram **${first}**! Nenu **Twiggy Genie**. **${user.city}** lo meeku em tinalani undi?`
        : `Hey **${first}**! I'm **Twiggy Genie**. Happy to just chat, help you brainstorm cravings in **${user.city}**, compare options, or track orders—what's on your mind?`,
      true
    );
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "casual",
      suggestedFollowUps: buildDynamicFollowUps("casual", replyLang),
      memoryPatch,
    };
  }

  if (intent.kind === "THANKS") {
    writeReply(
      isTe
        ? "Inkemaina kavali ante cheppandi!"
        : "Anytime! Let me know whenever you'd like recommendations, cart tweaks, or just a quick chat."
    );
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: input.hasCartItems ? "cart_preview" : "casual",
      suggestedFollowUps: buildDynamicFollowUps(input.hasCartItems ? "cart_preview" : "casual", replyLang),
      memoryPatch,
    };
  }

  if (intent.kind === "UPDATE_QUANTITY") {
    const cRes = await emitTool("view_cart", {});
    const items = (cRes.parsed.items as Array<Record<string, unknown>>) ?? [];
    if (items.length === 0) {
      writeReply(isTe ? "Mee cart khaali ga undi. Ee quantity ye dish ki kavali?" : "Your cart is empty. Which dish should I set the quantity for?");
      return {
        assistantText: emittedTexts.join(""),
        assistantParts: [{ type: "text", text: emittedTexts.join("") }],
        phase: "clarifying",
        suggestedFollowUps: buildDynamicFollowUps("clarifying", replyLang),
        memoryPatch,
      };
    }
    const target = items[items.length - 1];
    const currQty = Number(target.quantity ?? 1);
    const nextQty =
      intent.mode === "add"
        ? currQty + intent.value
        : intent.mode === "double"
          ? currQty * 2
          : intent.mode === "sub"
            ? Math.max(0, currQty - intent.value)
            : intent.value;

    const upd = await emitTool("update_quantity", {
      dish_id: String(target.dish_id),
      quantity: nextQty,
    });
    if (upd.isError) {
      if (upd.parsed.error_code === "BUDGET_EXCEEDED") {
        const projTotal = Number(upd.parsed.projected_total ?? 0);
        const overBy = Number(upd.parsed.over_by ?? 0);
        const activeCap = Number(upd.parsed.active_budget ?? user.budget);
        writeReply(
          `Updating **${target.name}** to **${nextQty}×** brings your total (incl. GST & delivery) to **₹${projTotal}**, which is **₹${overBy}** over your active **₹${activeCap}** budget. Reply **"Authorize ₹${projTotal} for this cart"** if you'd like me to unlock that amount, or keep **${currQty}×**.`
        );
        return {
          assistantText: emittedTexts.join(""),
          assistantParts: [{ type: "text", text: emittedTexts.join("") }],
          phase: "cart_preview",
          suggestedFollowUps: [`Keep ${currQty}`, `Authorize ₹${projTotal} for this cart`, "Show cheaper options"],
          memoryPatch: {
            pendingAction: `authorize_budget:${JSON.stringify({
              dish_id: String(target.dish_id),
              quantity: nextQty,
              max_total: projTotal,
              replace_restaurant: false,
            })}`,
          },
        };
      }
      writeReply(String(upd.parsed.message || "Could not update item quantity."));
    } else if (nextQty <= 0) {
      writeReply(`Removed **${target.name}** from your cart.`);
    } else {
      const prev = await emitTool("preview_order", {});
      writeReply(
        prev.isError
          ? String(prev.parsed.message || "Updated quantity.")
          : `Updated **${target.name}** to **${nextQty}×** (Total **₹${prev.parsed.total_amount}** incl. GST · ETA **${prev.parsed.delivery_eta_minutes}m**). Say **"confirm"** whenever ready!`
      );
    }
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: nextQty > 0 ? "cart_preview" : "casual",
      suggestedFollowUps: buildDynamicFollowUps(nextQty > 0 ? "cart_preview" : "casual", replyLang),
      memoryPatch,
    };
  }

  if (intent.kind === "VIEW_CART_AND_PREVIEW") {
    const vc = await emitTool("view_cart", {});
    const items = (vc.parsed.items as Array<Record<string, unknown>>) ?? [];
    if (items.length === 0) {
      writeReply(isTe ? "Mee cart khaali ga undi. Konni dishes chupinchana?" : "Your cart is currently empty. Want me to look up some dishes or browse restaurants?");
      return {
        assistantText: emittedTexts.join(""),
        assistantParts: [{ type: "text", text: emittedTexts.join("") }],
        phase: "casual",
        suggestedFollowUps: buildDynamicFollowUps("casual", replyLang),
        memoryPatch,
      };
    }
    const pv = await emitTool("preview_order", {});
    writeReply(
      pv.isError
        ? String(pv.parsed.message || "Could not preview cart.")
        : isTe ? `Mee cart total **₹${pv.parsed.total_amount}**. Delivery ki **${pv.parsed.delivery_eta_minutes} nimishalu** padutundi. Order confirm cheyyala?`
        : `Your cart has ${items.length} item(s) totaling **₹${pv.parsed.total_amount}** (incl. ₹${pv.parsed.taxes} GST · ETA **${pv.parsed.delivery_eta_minutes} mins**). Ready whenever you say confirm!`
    );
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "cart_preview",
      suggestedFollowUps: buildDynamicFollowUps("cart_preview", replyLang),
      memoryPatch: pv.isError ? { pendingAction: null } : memoryPatch,
    };
  }

  if (intent.kind === "CLEAR_CART") {
    const vc = await emitTool("view_cart", {});
    const items = (vc.parsed.items as Array<Record<string, unknown>>) ?? [];
    for (const it of items) {
      await emitTool("remove_from_cart", { dish_id: String(it.dish_id) });
    }
    writeReply(items.length > 0 ? `Cleared ${items.length} item(s) from your cart.` : "Your cart is already empty!");
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "casual",
      suggestedFollowUps: buildDynamicFollowUps("casual", replyLang),
      memoryPatch: { pendingAction: null },
    };
  }

  if (intent.kind === "SPLIT_BILL") {
    const vc = await emitTool("view_cart", {});
    const split = vc.parsed.group_split as
      | { member_count: number; total_amount: number; member_shares: Array<Record<string, unknown>> }
      | undefined;
    if (!split || split.total_amount === 0) {
      writeReply("Add dishes to your cart first and I'll calculate exact GST-inclusive equal or percentage splits!");
    } else if (intent.ratioA && intent.ratioB) {
      const shareA = Math.round((split.total_amount * intent.ratioA) / 100);
      const shareB = split.total_amount - shareA;
      writeReply(`**${intent.ratioA}% / ${intent.ratioB}% Split (Total ₹${split.total_amount}):** Share 1 = **₹${shareA}**, Share 2 = **₹${shareB}**.`);
    } else {
      const n = intent.splitCount ?? split.member_count ?? 2;
      writeReply(`**${n}-Way Even Split (Total ₹${split.total_amount}):** ~**₹${Math.ceil(split.total_amount / Math.max(1, n))}** per person.`);
    }
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "cart_preview",
      suggestedFollowUps: buildDynamicFollowUps("cart_preview", replyLang),
      memoryPatch,
    };
  }

  if (intent.kind === "UPDATE_PROFILE" || intent.kind === "CHANGE_ADDRESS") {
    const patchBody: Record<string, unknown> = {};
    if (intent.kind === "UPDATE_PROFILE") {
      if (intent.budget) patchBody.budget = intent.budget;
      if (intent.city) patchBody.city = intent.city;
      if (intent.diet) patchBody.diet = intent.diet;
    } else if (intent.newAddress) {
      patchBody.address = intent.newAddress;
    }
    if (Object.keys(patchBody).length > 0) {
      const pRes = await fetch(`${input.mcpBaseUrl}/api/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${input.token}` },
        body: JSON.stringify(patchBody),
      });
      if (pRes.ok) {
        const j = (await pRes.json()) as { user?: FallbackTurnInput["user"] };
        const u = j.user ?? user;
        writeReply(`Updated your profile: **${u.city}** · **${u.diet.toUpperCase()}** · Budget **₹${u.budget}** · Address: *${u.address}*.`);
        return {
          assistantText: emittedTexts.join(""),
          assistantParts: [{ type: "text", text: emittedTexts.join("") }],
          phase: "casual",
          suggestedFollowUps: buildDynamicFollowUps("casual", replyLang),
          memoryPatch: { budgetFocus: u.budget },
        };
      }
    }
  }

  if (intent.kind === "ORDER_HISTORY") {
    const hist = await emitTool("get_order_history", {});
    const orders = (hist.parsed.orders as Array<Record<string, unknown>>) ?? [];
    writeReply(
      orders.length === 0
        ? "No previous orders found on this account yet."
        : `Recent orders:\n` +
            orders
              .slice(0, 4)
              .map((o, i) => `${i + 1}. **${o.restaurant_name}** (#${String(o.order_id).slice(-8)}) — ₹${o.total_amount} · **${o.status}**`)
              .join("\n")
    );
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "order_placed",
      suggestedFollowUps: buildDynamicFollowUps("order_placed", replyLang),
      memoryPatch,
    };
  }

  if (intent.kind === "REPEAT_ORDER") {
    const hist = await emitTool("get_order_history", {});
    const orders = (hist.parsed.orders as Array<{ items: Array<{ dish_id: string; quantity: number }>; restaurant_name: string }>) ?? [];
    const prev = orders.find((o) => o.items?.length > 0);
    if (prev) {
      let repeatErr: { parsed: Record<string, unknown>; dishId: string; qty: number; replace: boolean } | null = null;
      for (let i = 0; i < prev.items.length; i++) {
        const res = await emitTool("add_to_cart", {
          dish_id: prev.items[i].dish_id,
          quantity: prev.items[i].quantity,
          replace_restaurant: i === 0,
        });
        if (res.isError) {
          repeatErr = {
            parsed: res.parsed,
            dishId: prev.items[i].dish_id,
            qty: prev.items[i].quantity,
            replace: i === 0,
          };
          break;
        }
      }
      if (repeatErr) {
        if (repeatErr.parsed.error_code === "BUDGET_EXCEEDED") {
          const projTotal = Number(repeatErr.parsed.projected_total ?? 0);
          writeReply(
            `Repeating that order from **${prev.restaurant_name}** comes to **₹${projTotal}** (incl. GST & delivery), which exceeds your **₹${user.budget}** budget. Say **"Authorize ₹${projTotal} for this cart"** to proceed or explore lighter options.`
          );
          return {
            assistantText: emittedTexts.join(""),
            assistantParts: [{ type: "text", text: emittedTexts.join("") }],
            phase: "clarifying",
            suggestedFollowUps: [`Authorize ₹${projTotal} for this cart`, "Show cheaper options"],
            memoryPatch: {
              pendingAction: `authorize_budget:${JSON.stringify({
                dish_id: repeatErr.dishId,
                quantity: repeatErr.qty,
                max_total: projTotal,
                replace_restaurant: repeatErr.replace,
              })}`,
            },
          };
        }
        writeReply(String(repeatErr.parsed.message || "Could not repeat that order safely right now."));
      } else {
        const pv = await emitTool("preview_order", {});
        writeReply(
          pv.isError
            ? String(pv.parsed.message || "Re-added previous items.")
            : `Re-added your previous order from **${prev.restaurant_name}** (**₹${pv.parsed.total_amount}** incl. GST · ETA **${pv.parsed.delivery_eta_minutes}m**). Say **"confirm"** to place it!`
        );
      }
    } else {
      writeReply(`No previous order to repeat yet! Tell me what you feel like eating in **${user.city}**.`);
    }
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: prev ? "cart_preview" : "casual",
      suggestedFollowUps: buildDynamicFollowUps(prev ? "cart_preview" : "casual", replyLang),
      memoryPatch,
    };
  }

  if (intent.kind === "MEAL_PLAN") {
    const mp = await emitTool("optimize_meal", {
      guest_count: intent.guestCount,
      max_budget: intent.maxBudget,
      max_eta_minutes: intent.maxEtaMinutes,
      cuisine: intent.cuisine,
      query: intent.query,
      nutrition_goal: intent.nutritionGoal,
    });
    const best = mp.parsed.best_plan as Record<string, unknown> | undefined;
    if (best) {
      const pricing = best.pricing as Record<string, number>;
      const payload = JSON.stringify({
        best_plan: best,
        alternatives: (mp.parsed.alternatives as unknown[] | undefined)?.slice(0, 2) ?? [],
        constraints: mp.parsed.constraints,
      });
      writeReply(
        `Built a safe meal plan from **${best.restaurant_name}** for **₹${pricing.totalAmount}** (incl. GST · ₹${best.per_person_cost}/person · ETA **${best.delivery_eta_minutes}m**).\n[TG_MEAL_PLAN]${payload}[/TG_MEAL_PLAN]`
      );
    } else {
      writeReply(`No single restaurant could satisfy that full group budget in ${user.city} under your safety rules. Try increasing the total budget slightly or adjusting filters.`);
    }
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: best ? "recommended" : "clarifying",
      suggestedFollowUps: buildDynamicFollowUps(best ? "recommended" : "clarifying", replyLang),
      memoryPatch,
    };
  }

  if (intent.kind === "MENU_LOOKUP") {
    const cleaned = intent.restaurantQuery
      .replace(/\b(check|show|get|open|view|see|what is on|whats on|menu|the|of|for|'s)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    const lookupRes = await fetch(
      `${input.mcpBaseUrl}/api/restaurants/lookup?q=${encodeURIComponent(cleaned || intent.restaurantQuery)}`,
      { headers: { Authorization: `Bearer ${input.token}` }, cache: "no-store" }
    );
    const lookupJson = (await lookupRes.json()) as { restaurant?: { id: string; name: string } | null };
    if (lookupJson.restaurant?.id) {
      const mRes = await emitTool("get_menu", { restaurant_id: lookupJson.restaurant.id });
      const rest = mRes.parsed.restaurant as Record<string, unknown> | undefined;
      const dishes = (mRes.parsed.dishes as Array<Record<string, unknown>>) ?? [];
      if (mRes.isError) {
        writeReply(String(mRes.parsed.message || "Could not load that menu."));
      } else {
        const top = dishes.slice(0, 5).map((d, i) => `${i + 1}. **${d.name}** — ₹${d.price} (${d.veg_type}, ${d.delivery_eta_minutes}m)`).join("\n");
        writeReply(`**${rest?.name ?? lookupJson.restaurant.name}** Menu:\n${top || "No safe dishes match your dietary locks here."}`);
      }
      const mapped = dishes.slice(0, 5).map((d) => ({
        dish_id: String(d.dish_id),
        name: String(d.name),
        restaurant_id: String(rest?.restaurant_id ?? lookupJson.restaurant?.id),
        restaurant_name: String(rest?.name ?? lookupJson.restaurant?.name),
        price: Number(d.price ?? 0),
        delivery_eta_minutes: Number(d.delivery_eta_minutes ?? 30),
        spice_level: Number(d.spice_level ?? 2),
      }));
      return {
        assistantText: emittedTexts.join(""),
        assistantParts: [{ type: "text", text: emittedTexts.join("") }],
        phase: "recommended",
        suggestedFollowUps: buildDynamicFollowUps("recommended", replyLang),
        memoryPatch: { recommendedDishes: mapped },
      };
    }
  }

  if (intent.kind === "SUPPORT_QUERY") {
    const tRes = await emitTool("create_support_ticket", {
      category: intent.category,
      message: intent.message,
    });
    const t = tRes.parsed.ticket as Record<string, unknown> | undefined;
    writeReply(
      t
        ? `Created support ticket **#${String(t.id).slice(-8)}** (${t.category}): ${t.resolution}`
        : "I've logged your concern — you can also follow up anytime inside the **Support** tab."
    );
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "casual",
      suggestedFollowUps: buildDynamicFollowUps("casual", replyLang),
      memoryPatch,
    };
  }

  if (intent.kind === "REMOVE_CART_ITEM") {
    const vc = await emitTool("view_cart", {});
    const items = (vc.parsed.items as Array<Record<string, unknown>>) ?? [];
    const target = items[items.length - 1];
    if (target) {
      await emitTool("remove_from_cart", { dish_id: String(target.dish_id) });
      writeReply(`Removed **${target.name}** from your cart.`);
    } else {
      writeReply("Your cart is already empty.");
    }
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "casual",
      suggestedFollowUps: buildDynamicFollowUps("casual", replyLang),
      memoryPatch,
    };
  }

  if (intent.kind === "CONFIRM_PENDING" && !input.hasPendingConfirmation) {
    writeReply(
      "There isn't a valid checkout preview to confirm right now. Ask me to **preview your cart** first or tell me what you'd like to adjust!"
    );
    return {
      assistantText: emittedTexts.join(""),
      assistantParts: [{ type: "text", text: emittedTexts.join("") }],
      phase: "clarifying",
      suggestedFollowUps: ["Preview cart", "View cart", "Suggest safe dishes"],
      memoryPatch: { pendingAction: null },
    };
  }

  // Natural conversational fallback — never repetitive food-bot spam!
  writeReply(
    isTe
      ? `Meeku em kavalo cheppandi. Dishes, budget, cart leda order tracking lo help chestanu.`
      : `I want to make sure I catch what you mean—could you tell me a bit more about what you're looking for right now? (We can talk casually, explore food, compare dishes, or check an order.)`,
    true
  );
  return {
    assistantText: emittedTexts.join(""),
    assistantParts: [{ type: "text", text: emittedTexts.join("") }],
    phase,
    suggestedFollowUps: [],
    memoryPatch,
  };
}
