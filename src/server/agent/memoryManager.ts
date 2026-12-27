import type { UIMessage } from "ai";
import { prisma } from "../prisma";
import type { ConversationConstraints, NluDishCandidate } from "../genieNlu";
import type { Limits } from "./constraints";

export interface ConversationMemoryState {
  topic?: string;
  mood?: string;
  hungerLevel?: string;
  cuisinePreference?: string;
  spicePreference?: string;
  budgetFocus?: number;
  selectedRestaurant?: { id: string; name: string };
  recommendedDishes: NluDishCandidate[];
  historyDishes: NluDishCandidate[];
  lastComparisonIds: string[];
  limits?: Limits;
  pendingAction?: string | null;
  pendingClarification?: string | null;
  activeLanguage: "en" | "hi" | "te";
  userCorrections: string[];
  learnedPreferences: string[];
  activeConstraints?: ConversationConstraints;
}

const DEFAULT_MEMORY: ConversationMemoryState = {
  recommendedDishes: [],
  historyDishes: [],
  lastComparisonIds: [],
  activeLanguage: "en",
  userCorrections: [],
  learnedPreferences: [],
};

function sanitizeMemory(raw: unknown): ConversationMemoryState {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_MEMORY };
  const obj = raw as Record<string, unknown>;
  return {
    topic: typeof obj.topic === "string" ? obj.topic : undefined,
    mood: typeof obj.mood === "string" ? obj.mood : undefined,
    hungerLevel: typeof obj.hungerLevel === "string" ? obj.hungerLevel : undefined,
    cuisinePreference:
      typeof obj.cuisinePreference === "string" ? obj.cuisinePreference : undefined,
    spicePreference: typeof obj.spicePreference === "string" ? obj.spicePreference : undefined,
    budgetFocus: typeof obj.budgetFocus === "number" ? obj.budgetFocus : undefined,
    selectedRestaurant:
      obj.selectedRestaurant &&
      typeof obj.selectedRestaurant === "object" &&
      "name" in obj.selectedRestaurant
        ? (obj.selectedRestaurant as { id: string; name: string })
        : undefined,
    recommendedDishes: Array.isArray(obj.recommendedDishes)
      ? (obj.recommendedDishes as NluDishCandidate[]).slice(0, 8)
      : [],
    historyDishes: Array.isArray(obj.historyDishes)
      ? (obj.historyDishes as NluDishCandidate[]).slice(-20)
      : [],
    lastComparisonIds: Array.isArray(obj.lastComparisonIds)
      ? obj.lastComparisonIds.map(String).slice(0, 6)
      : [],
    limits:
      obj.limits && typeof obj.limits === "object"
        ? (obj.limits as Limits)
        : undefined,
    pendingAction: typeof obj.pendingAction === "string" ? obj.pendingAction : null,
    pendingClarification:
      typeof obj.pendingClarification === "string" ? obj.pendingClarification : null,
    activeLanguage:
      obj.activeLanguage === "hi" || obj.activeLanguage === "te" ? obj.activeLanguage : "en",
    userCorrections: Array.isArray(obj.userCorrections)
      ? obj.userCorrections.map(String).slice(-8)
      : [],
    learnedPreferences: Array.isArray(obj.learnedPreferences)
      ? obj.learnedPreferences.map(String).slice(-10)
      : [],
    activeConstraints:
      obj.activeConstraints && typeof obj.activeConstraints === "object"
        ? (obj.activeConstraints as ConversationConstraints)
        : undefined,
  };
}

// Both messages are inserted in one transaction and can share a timestamp.
// Break ties with the user before the assistant, including when restoring a session.
const turnOrder = [{ createdAt: "asc" as const }, { role: "desc" as const }, { id: "asc" as const }];

export async function listUserConversations(userId: string) {
  const rows = await prisma.conversation.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    take: 25,
    include: {
      messages: {
        orderBy: [{ createdAt: "desc" }, { role: "asc" }, { id: "desc" }],
        take: 1,
        select: { text: true, role: true, createdAt: true },
      },
      _count: { select: { messages: true } },
    },
  });

  return rows.map((c) => ({
    id: c.id,
    title: c.title,
    language: c.language,
    topic: c.topic,
    messageCount: c._count.messages,
    lastMessage: c.messages[0]?.text ?? "",
    updatedAt: c.updatedAt.toISOString(),
  }));
}

export async function createUserConversation(
  userId: string,
  title = "New Conversation",
  language: "en" | "hi" | "te" = "en"
) {
  const created = await prisma.conversation.create({
    data: {
      userId,
      title: title.slice(0, 80) || "New Conversation",
      language,
      memoryJson: { ...DEFAULT_MEMORY, activeLanguage: language } as unknown as object,
    },
  });
  return {
    id: created.id,
    title: created.title,
    language: created.language as "en" | "hi" | "te",
    topic: created.topic,
    memory: sanitizeMemory(created.memoryJson),
    messages: [],
  };
}

export async function getUserConversationWithMessages(
  userId: string,
  conversationId: string
) {
  const conv = await prisma.conversation.findFirst({
    where: { id: conversationId, userId },
    include: {
      messages: { orderBy: turnOrder, take: 80 },
    },
  });
  if (!conv) return null;

  return {
    id: conv.id,
    title: conv.title,
    language: conv.language as "en" | "hi" | "te",
    topic: conv.topic,
    memory: sanitizeMemory(conv.memoryJson),
    messages: conv.messages.map((m) => ({
      id: m.id,
      role: m.role as "user" | "assistant",
      text: m.text,
      parts: m.partsJson ?? [{ type: "text", text: m.text }],
      mode: m.mode,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

export async function ensureConversationForUser(
  userId: string,
  conversationId?: string | null,
  language: "en" | "hi" | "te" = "en",
  initialUserText?: string
) {
  if (conversationId) {
    const existing = await prisma.conversation.findFirst({
      where: { id: conversationId, userId },
      include: { messages: { orderBy: turnOrder, take: 60 } },
    });
    if (existing) {
      return {
        id: existing.id,
        title: existing.title,
        language: existing.language as "en" | "hi" | "te",
        topic: existing.topic,
        memory: sanitizeMemory(existing.memoryJson),
        storedMessages: existing.messages,
      };
    }
  }

  const titleFromText = (initialUserText || "New Conversation")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 48);
  const created = await prisma.conversation.create({
    data: {
      userId,
      title: titleFromText || "New Conversation",
      language,
      memoryJson: { ...DEFAULT_MEMORY, activeLanguage: language } as unknown as object,
    },
    include: { messages: true },
  });

  return {
    id: created.id,
    title: created.title,
    language: created.language as "en" | "hi" | "te",
    topic: created.topic,
    memory: sanitizeMemory(created.memoryJson),
    storedMessages: created.messages,
  };
}

export async function deleteUserConversation(userId: string, conversationId: string) {
  const deleted = await prisma.conversation.deleteMany({
    where: { id: conversationId, userId },
  });
  return { deleted: deleted.count > 0 };
}

export async function persistConversationTurn(input: {
  conversationId: string;
  userId: string;
  userText: string;
  assistantText: string;
  assistantParts?: unknown;
  mode: "llm" | "fallback";
  language: "en" | "hi" | "te";
  memoryPatch: Partial<ConversationMemoryState>;
}) {
  const conv = await prisma.conversation.findFirst({
    where: { id: input.conversationId, userId: input.userId },
  });
  if (!conv) return;

  const prev = sanitizeMemory(conv.memoryJson);
  const nextMemory: ConversationMemoryState = {
    ...prev,
    ...input.memoryPatch,
    activeLanguage: input.language,
    recommendedDishes:
      input.memoryPatch.recommendedDishes !== undefined
        ? input.memoryPatch.recommendedDishes.slice(0, 8)
        : prev.recommendedDishes,
    historyDishes:
      input.memoryPatch.historyDishes !== undefined
        ? input.memoryPatch.historyDishes.slice(-20)
        : prev.historyDishes,
    lastComparisonIds:
      input.memoryPatch.lastComparisonIds !== undefined
        ? input.memoryPatch.lastComparisonIds.slice(0, 6)
        : prev.lastComparisonIds,
    userCorrections:
      input.memoryPatch.userCorrections !== undefined
        ? input.memoryPatch.userCorrections.slice(-8)
        : prev.userCorrections,
    learnedPreferences:
      input.memoryPatch.learnedPreferences !== undefined
        ? input.memoryPatch.learnedPreferences.slice(-10)
        : prev.learnedPreferences,
  };

  const shouldUpdateTitle =
    conv.title === "New Conversation" && input.userText.trim().length > 0;

  await prisma.$transaction([
    prisma.conversationMessage.create({
      data: {
        conversationId: conv.id,
        role: "user",
        text: input.userText,
        partsJson: [{ type: "text", text: input.userText }] as unknown as object,
        mode: input.mode,
      },
    }),
    prisma.conversationMessage.create({
      data: {
        conversationId: conv.id,
        role: "assistant",
        text: input.assistantText,
        partsJson: (input.assistantParts ?? [
          { type: "text", text: input.assistantText },
        ]) as unknown as object,
        mode: input.mode,
      },
    }),
    prisma.conversation.update({
      where: { id: conv.id },
      data: {
        language: input.language,
        topic: nextMemory.topic ?? conv.topic,
        title: shouldUpdateTitle ? input.userText.trim().slice(0, 48) : conv.title,
        memoryJson: nextMemory as unknown as object,
      },
    }),
  ]);
}

export function extractUserText(msg?: UIMessage): string {
  if (!msg) return "";
  if (Array.isArray(msg.parts)) {
    return msg.parts
      .filter((p): p is { type: "text"; text: string } => p.type === "text")
      .map((p) => p.text)
      .join(" ")
      .trim();
  }
  return "";
}

export function extractSuggestedHistory(
  messages: UIMessage[],
  persistedMemory?: ConversationMemoryState
): {
  latestTurnDishes: NluDishCandidate[];
  historyDishes: NluDishCandidate[];
  allRecentIds: Set<string>;
  lastAssistantAskedHighValue: boolean;
  lastAssistantAskedAddress: boolean;
  activeConstraints?: ConversationConstraints;
} {
  const latestTurnDishes: NluDishCandidate[] = [];
  const historyDishes: NluDishCandidate[] = [];
  const allRecentIds = new Set<string>();
  let lastAssistantAskedHighValue = false;
  let lastAssistantAskedAddress = false;
  let activeConstraints: ConversationConstraints | undefined;
  let checkedLastText = false;

  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (msg.role !== "assistant" || !Array.isArray(msg.parts)) continue;
    const turnDishes: NluDishCandidate[] = [];
    let msgText = "";

    for (const part of msg.parts) {
      if (!part || typeof part !== "object") continue;

      if (
        !activeConstraints &&
        "toolName" in part &&
        (part.toolName === "search_restaurants" || part.toolName === "search_dishes") &&
        "input" in part &&
        part.input &&
        typeof part.input === "object"
      ) {
        const inp = part.input as Record<string, unknown>;
        activeConstraints = {
          ...(typeof inp.query === "string" ? { query: inp.query } : {}),
          ...(typeof inp.cuisine === "string" ? { cuisine: inp.cuisine } : {}),
          ...(typeof inp.max_price === "number" ? { max_price: inp.max_price } : {}),
          ...(typeof inp.max_eta_minutes === "number"
            ? { max_eta_minutes: inp.max_eta_minutes }
            : {}),
          ...(inp.max_price !== undefined ? { max_price: Number(inp.max_price) } : {}),
          ...(inp.max_eta_minutes !== undefined
            ? { max_eta_minutes: Number(inp.max_eta_minutes) }
            : {}),
          ...(inp.spice_level !== undefined
            ? { spice_level: inp.spice_level as string | number }
            : {}),
          ...(inp.veg_only ? { veg_only: true } : {}),
          ...(inp.jain_only ? { jain_only: true } : {}),
        };
      }

      if (part.type === "text" && typeof part.text === "string") {
        msgText += `${part.text}\n`;
        if (!checkedLastText) {
          checkedLastText = true;
          if (/high-value\s+safeguard\s+check|separate\s+(?:additional|second)\s+confirmation|yes,\s*finalize\s+high-value\s+order/i.test(part.text)) {
            lastAssistantAskedHighValue = true;
          }
          if (/which delivery address/i.test(part.text)) {
            lastAssistantAskedAddress = true;
          }
        }
      }

      if (!("output" in part)) continue;
      let rawOut = part.output as Record<string, unknown> | undefined;
      if (rawOut && typeof rawOut === "object" && Array.isArray(rawOut.content)) {
        const textPart = (rawOut.content as Array<Record<string, unknown>>).find(
          (c) => c && c.type === "text" && typeof c.text === "string"
        );
        if (textPart && typeof textPart.text === "string") {
          try {
            const parsed = JSON.parse(textPart.text);
            if (parsed && typeof parsed === "object") {
              rawOut = parsed as Record<string, unknown>;
            }
          } catch {
            // keep rawOut
          }
        }
      }
      const out = rawOut;
      if (!out || typeof out !== "object") continue;

      if (Array.isArray(out.exact_matches)) {
        for (const rest of out.exact_matches as Array<Record<string, unknown>>) {
          const restName = String(rest.name ?? "");
          const restId = String(rest.restaurant_id ?? "");
          const dishes = Array.isArray(rest.matching_dishes)
            ? (rest.matching_dishes as Array<Record<string, unknown>>)
            : [];
          for (const d of dishes) {
            const id = String(d.dish_id ?? "");
            if (id && !allRecentIds.has(id)) {
              allRecentIds.add(id);
              const nut = d.nutrition as Record<string, unknown> | undefined;
              const candidate: NluDishCandidate = {
                dish_id: id,
                name: String(d.name ?? ""),
                restaurant_id: restId,
                restaurant_name: restName,
                veg_type: d.veg_type ? String(d.veg_type) : undefined,
                jain_friendly: Boolean(d.jain_friendly),
                price: Number(d.price ?? 0),
                delivery_eta_minutes: Number(d.delivery_eta_minutes ?? 0),
                spice_level: Number(d.spice_level ?? 0),
                calories_kcal: nut ? Number(nut.calories_kcal ?? 0) : undefined,
                protein_g: nut ? Number(nut.protein_g ?? 0) : undefined,
              };
              turnDishes.push(candidate);
              historyDishes.push(candidate);
            }
          }
        }
      }

      if (Array.isArray(out.near_misses)) {
        for (const nm of out.near_misses as Array<Record<string, unknown>>) {
          const id = String(nm.dish_id ?? "");
          if (id && !allRecentIds.has(id)) {
            allRecentIds.add(id);
            const candidate: NluDishCandidate = {
              dish_id: id,
              name: String(nm.name ?? ""),
              restaurant_id: String(nm.restaurant_id ?? ""),
              restaurant_name: String(nm.restaurant_name ?? ""),
              veg_type: nm.veg_type ? String(nm.veg_type) : undefined,
              jain_friendly: Boolean(nm.jain_friendly),
              price: Number(nm.price ?? 0),
              delivery_eta_minutes: Number(nm.delivery_eta_minutes ?? 0),
              spice_level: Number(nm.spice_level ?? 0),
              isNearMiss: true,
            };
            turnDishes.push(candidate);
            historyDishes.push(candidate);
          }
        }
      }

      if (Array.isArray(out.dishes) && tOutputHasRestaurant(out)) {
        const rest = (out.restaurant as Record<string, unknown>) ?? {};
        const restName = String(rest.name ?? "");
        const restId = String(rest.restaurant_id ?? "");
        for (const d of out.dishes as Array<Record<string, unknown>>) {
          const id = String(d.dish_id ?? "");
          if (id && !allRecentIds.has(id) && d.safe_for_cart !== false) {
            allRecentIds.add(id);
            const candidate: NluDishCandidate = {
              dish_id: id,
              name: String(d.name ?? ""),
              restaurant_id: String(d.restaurant_id ?? restId),
              restaurant_name: String(d.restaurant_name ?? restName),
              veg_type: d.veg_type ? String(d.veg_type) : undefined,
              jain_friendly: Boolean(d.jain_friendly),
              price: Number(d.price ?? 0),
              delivery_eta_minutes: Number(d.delivery_eta_minutes ?? 0),
              spice_level: Number(d.spice_level ?? 0),
            };
            turnDishes.push(candidate);
            historyDishes.push(candidate);
          }
        }
      }
    }

    if (latestTurnDishes.length === 0 && turnDishes.length > 0) {
      const displayedMatches = [
        ...msgText.matchAll(
          /^\s*\d+\.\s+\*\*([^*]+)\*\*(?:\s+(?:at|—)\s+\*\*([^*]+)\*\*)?\s+[—·]\s+₹(\d+)/gm
        ),
      ];
      if (displayedMatches.length > 0) {
        const usedIds = new Set<string>();
        for (const m of displayedMatches) {
          const dName = m[1].trim().toLowerCase();
          const rName = m[2]?.trim().toLowerCase();
          const price = Number(m[3]);
          const match = turnDishes.find(
            (td) =>
              !usedIds.has(td.dish_id) &&
              td.name.toLowerCase() === dName &&
              (!rName || (td.restaurant_name ?? "").toLowerCase() === rName) &&
              td.price === price
          );
          if (match) {
            usedIds.add(match.dish_id);
            latestTurnDishes.push(match);
          }
        }
      }
      if (latestTurnDishes.length === 0) {
        latestTurnDishes.push(...turnDishes.slice(0, 5));
      }
    }
  }

  // Hydrate persisted DB memory when page refreshed or client sent condensed history
  if (latestTurnDishes.length === 0 && persistedMemory?.recommendedDishes?.length) {
    latestTurnDishes.push(...persistedMemory.recommendedDishes);
  }
  if (historyDishes.length === 0 && persistedMemory?.historyDishes?.length) {
    historyDishes.push(...persistedMemory.historyDishes);
  }
  if (!activeConstraints && persistedMemory?.activeConstraints) {
    activeConstraints = persistedMemory.activeConstraints;
  }

  return {
    latestTurnDishes,
    historyDishes,
    allRecentIds,
    lastAssistantAskedHighValue,
    lastAssistantAskedAddress,
    activeConstraints,
  };
}

function tOutputHasRestaurant(out: Record<string, unknown>): boolean {
  return Boolean(out.restaurant || Array.isArray(out.dishes));
}

export function buildMemoryPromptBlock(
  memory: ConversationMemoryState,
  latestTurnDishes: NluDishCandidate[]
): string {
  const recLines = latestTurnDishes
    .slice(0, 5)
    .map(
      (d, idx) =>
        `  [${idx + 1}] dish_id=${d.dish_id} | "${d.name}" at "${d.restaurant_name}" | ₹${d.price} | ETA ${d.delivery_eta_minutes ?? "?"}m | spice=${d.spice_level ?? "?"}/5 | veg_type=${d.veg_type ?? "?"}`
    )
    .join("\n");

  const parts: string[] = [
    `- Active language preference: ${memory.activeLanguage}`,
    memory.topic ? `- Current topic: ${memory.topic}` : "",
    memory.mood ? `- User mood noted: ${memory.mood}` : "",
    memory.cuisinePreference ? `- Cuisine preference in thread: ${memory.cuisinePreference}` : "",
    memory.spicePreference ? `- Spice preference: ${memory.spicePreference}` : "",
    memory.selectedRestaurant
      ? `- Selected restaurant in thread: ${memory.selectedRestaurant.name} (${memory.selectedRestaurant.id})`
      : "",
    memory.pendingClarification
      ? `- Pending clarification asked: ${memory.pendingClarification}`
      : "",
    memory.learnedPreferences.length > 0
      ? `- Learned conversational notes: ${memory.learnedPreferences.join("; ")}`
      : "",
    recLines
      ? `- Most recent recommended options (use exact dish_id when user refers to 1st/2nd/that/cheaper/compare):\n${recLines}`
      : "- No dishes recommended yet in this thread.",
  ].filter(Boolean);

  return parts.join("\n");
}
