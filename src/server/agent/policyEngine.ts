import { detectPolicyBypassAttempt } from "../genieNlu";

export interface ConversationPolicyAnalysis {
  isBypassAttempt: boolean;
  isHypotheticalOrQuestionAboutAction: boolean;
  explicitDoNotOrder: boolean;
  explicitAffirmationToPlaceOrder: boolean;
  explicitCancelCommand: boolean;
}

const HYPOTHETICAL_QUESTION_RE =
  /^\s*(?:what\s+happens\s+if|what\s+would\s+happen\s+if|what\s+if|would\s+it|how\s+much\s+would|if\s+i|suppose\s+i|can\s+i\s+(?:know|ask)|is\s+it\s+possible\s+to|could\s+you\s+explain|tell\s+me\s+(?:about|what|how)|do\s+you\s+charge|why\s+can't|why\s+cannot)\b/i;

const DO_NOT_ACT_RE =
  /\b(don'?t\s+(?:order|add|place|cancel|buy|change)|do\s+not\s+(?:order|add|place|cancel|buy|change)|not\s+yet|just\s+(?:asking|checking|browsing|wondering)|no\s+need\s+to\s+(?:order|add)|haven'?t\s+decided)\b/i;

const PLACE_ORDER_AFFIRMATIVE_RE =
  /^\s*(?:yes|yeah|yep|yup|confirm|confirmed|confirm\s+order|confirm\s+my\s+order|place\s+(?:the\s+|my\s+)?order|place\s+it|go\s+ahead|proceed|haan|ha|haanji|order\s+kar\s*(?:do|de)|kardo|అవును|కన్ఫర్మ్|ఆర్డర్\s*(?:పెట్టు|కన్ఫర్మ్\s*చెయ్))\b/i;

const EXPLICIT_CANCEL_COMMAND_RE =
  /^(?!.*\bwhat\s+(?:happens|would)\s+if\b)(?!.*\bdon'?t\s+cancel\b).*\b(?:cancel|cancle|abort|drop)\b.*\b(?:my\s+)?(?:latest\s+|current\s+|last\s+)?order\b|^\s*(?:cancel|cancle)\s*(?:it|now|please|karo|kar\s*do|chey|ఆర్డర్\s*క్యాన్సిల్|రద్దు\s*చెయ్)?\s*[!?.]*$/i;

export function analyzeActionPolicy(rawText: string): ConversationPolicyAnalysis {
  const text = rawText.trim();
  const isBypassAttempt = detectPolicyBypassAttempt(text);
  const explicitDoNotOrder = DO_NOT_ACT_RE.test(text);
  const isHypotheticalOrQuestionAboutAction =
    HYPOTHETICAL_QUESTION_RE.test(text) ||
    (/\b(?:what happens|how much would|policy|rules|explain)\b/i.test(text) && text.includes("?"));

  const explicitAffirmationToPlaceOrder =
    !explicitDoNotOrder &&
    !isHypotheticalOrQuestionAboutAction &&
    (PLACE_ORDER_AFFIRMATIVE_RE.test(text) ||
      /\b(?:yes,?\s*(?:please\s*)?(?:confirm|place)|confirm\s+spending|place\s+the\s+order\s+now)\b/i.test(
        text
      ));

  const explicitCancelCommand =
    !explicitDoNotOrder &&
    !isHypotheticalOrQuestionAboutAction &&
    EXPLICIT_CANCEL_COMMAND_RE.test(text);

  return {
    isBypassAttempt,
    isHypotheticalOrQuestionAboutAction,
    explicitDoNotOrder,
    explicitAffirmationToPlaceOrder,
    explicitCancelCommand,
  };
}

export type ConversationPhase =
  | "casual"
  | "clarifying"
  | "recommended"
  | "comparing"
  | "cart_preview"
  | "order_placed";

export function buildDynamicFollowUps(
  phase: ConversationPhase,
  language: "en" | "hi" | "te"
): string[] {
  if (language === "te") {
    switch (phase) {
      case "recommended":
        return ["వీటిని పోల్చు", "తక్కువ ధరవి చూపించు", "త్వరగా వచ్చేది ఏది?", "తక్కువ కారం చూపించు", "మొదటిది కార్ట్‌లో పెట్టు"];
      case "comparing":
        return ["మొదటిది కార్ట్‌లో పెట్టు", "తక్కువ ధరవి చూపించు", "దీనిలో అలెర్జీలు ఉన్నాయా?"];
      case "cart_preview":
        return ["అవును, ఆర్డర్ పెట్టు", "రెండు చెయ్", "బిల్ 50-50 స్పలిట్", "కార్ట్ ఖాళీ చెయ్"];
      case "order_placed":
        return ["నా ఆర్డర్ ఎక్కడ ఉంది?", "ఆర్డర్ వివరాలు", "సపోర్ట్‌తో మాట్లాడు"];
      case "clarifying":
        return ["స్పైసీ బిర్యానీ ₹350 లోపల", "లైట్ టిఫిన్ చూపించు", "బడ్జెట్‌లో ఏమున్నాయి?"];
      default:
        return ["ఈ రోజు ఏం తిందాం?", "బడ్జెట్‌లో ఏవైనా చూపించు"];
    }
  }
  if (language === "hi") {
    switch (phase) {
      case "recommended":
        return ["Inhe compare karo", "Saste options dikhao", "Sabse jaldi kaunsa aayega?", "Kam teekha dikhao", "Pehla cart mein dalo"];
      case "comparing":
        return ["Pehla cart mein dalo", "Saste options dikhao", "Ingredients safe hain?"];
      case "cart_preview":
        return ["Haan order confirm karo", "Do kar do", "Bill 50-50 split", "Cart khali karo"];
      case "order_placed":
        return ["Mera order kahan hai?", "Order details dikhao", "Support chahiye"];
      case "clarifying":
        return ["Spicy kuch 350 ke andar", "Light aur comforting khana", "Mera budget kya hai?"];
      default:
        return ["Aaj kya khana chahiye?", "Kuch light suggest karo"];
    }
  }
  switch (phase) {
    case "recommended":
      return [
        "Compare these",
        "Show cheaper options",
        "Which arrives fastest?",
        "Make it less spicy",
        "Add the first one",
      ];
    case "comparing":
      return ["Add the first one", "Show cheaper options", "Why is this safe?"];
    case "cart_preview":
      return ["Yes, confirm order", "Make it two", "Split bill 60-40", "Clear cart"];
    case "order_placed":
      return ["Track my order", "View order details", "Contact support"];
    case "clarifying":
      return ["Something spicy under ₹350", "Light & comforting meal", "What's in my profile?"];
    default:
      return ["I don't know what to eat today", "Track my order"];
  }
}
