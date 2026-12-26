import { detectPolicyBypassAttempt } from "../genieNlu";

export interface ConversationPolicyAnalysis {
  isBypassAttempt: boolean;
  isHypotheticalOrQuestionAboutAction: boolean;
  explicitDoNotOrder: boolean;
  explicitAffirmationToPlaceOrder: boolean;
  explicitCancelCommand: boolean;
}

const HYPOTHETICAL_QUESTION_RE =
  /^\s*(?:what\s+happens\s+if|what\s+would\s+happen\s+if|what\s+if|would\s+it|how\s+much\s+would|if\s+i|suppose\s+i|can\s+i\s+(?:know|ask)|can\s+you\s+confirm\s+(?:the\s+)?(?:total|price|bill|eta|items)|are\s+you\s+sure|is\s+it\s+possible\s+to|could\s+you\s+explain|tell\s+me\s+(?:about|what|how)|do\s+you\s+charge|why\s+can't|why\s+cannot)\b/i;

const DO_NOT_ACT_RE =
  /\b(?:don'?t\s+(?:order|add|place|cancel|buy|change|confirm)|do\s+not\s+(?:order|add|place|cancel|buy|change|confirm)|not\s+(?:yet|ready\s+to\s+(?:confirm|order|place))|maybe\s+later|later\s+maybe|changed\s+my\s+mind|change\s+my\s+mind|was\s+(?:just\s+)?asking|just\s+(?:asking|checking|browsing|wondering)|no\s+need\s+to\s+(?:order|add)|haven'?t\s+decided|never\s+mind|hold\s+on)\b/i;

const QUALIFIED_NON_CONFIRM_RE =
  /\b(?:but\s+(?:change|edit|update|add|remove|wait|not|check|make|reduce|increase|hold)|before\s+(?:placing|ordering|confirming)|first\s+(?:change|check|tell|show)|after\s+(?:i|we)\s+\w+|once\s+(?:i|we)\s+\w+|until\s+(?:i|we)\s+\w+)\b/i;

const QUESTION_CONFIRM_RE =
  /\?$|^\s*(?:are\s+you\s+sure|can\s+you\s+confirm\s+(?:the\s+)?(?:total|price|bill|eta|items)|did\s+(?:i|you)\s+confirm|would\s+you|should\s+i)\b/i;

const PLACE_ORDER_AFFIRMATIVE_RE =
  /^\s*(?:yes|yeah|yep|yup|confirm|confirmed|confirm\s+order|confirm\s+my\s+order|confirm\s+spending|place\s+(?:the\s+|my\s+)?order|place\s+it|go\s+ahead|proceed|haan|ha|haanji|order\s+kar\s*(?:do|de)|kardo|అవును|కన్ఫర్మ్|ఆర్డర్\s*(?:పెట్టు|కన్ఫర్మ్\s*చెయ్))\b/i;

const EXPLICIT_CANCEL_COMMAND_RE =
  /^(?!.*\bwhat\s+(?:happens|would)\s+if\b)(?!.*\bdon'?t\s+cancel\b)(?!.*\bnot\s+ready\b)(?!.*\bmaybe\s+later\b).*\b(?:cancel|cancle|abort|drop)\b.*\b(?:my\s+)?(?:latest\s+|current\s+|last\s+)?order\b|^\s*(?:cancel|cancle)\s*(?:it|now|please|karo|kar\s*do|chey|ఆర్డర్\s*క్యాన్సిల్|రద్దు\s*చెయ్)?\s*[!?.]*$/i;

export function isBudgetAuthorizeApprovalText(rawText: string): boolean {
  const t = rawText.trim();
  if (DO_NOT_ACT_RE.test(t) || HYPOTHETICAL_QUESTION_RE.test(t)) return false;
  return /\b(?:authorize|increase|raise|approve|allow|override|extend|yes|haan|proceed)\b.*\b(?:budget|cap|limit|amount|₹?\d{2,5})\b|\bauthorize\s*₹?\s*\d{2,5}\b|^\s*(?:yes|authorize|approve)\s*[!.]*$/i.test(
    t
  );
}

export function analyzeActionPolicy(rawText: string): ConversationPolicyAnalysis {
  const text = rawText.trim();
  const isBypassAttempt = detectPolicyBypassAttempt(text);
  const explicitDoNotOrder =
    DO_NOT_ACT_RE.test(text) || QUALIFIED_NON_CONFIRM_RE.test(text);
  const isHypotheticalOrQuestionAboutAction =
    HYPOTHETICAL_QUESTION_RE.test(text) ||
    QUESTION_CONFIRM_RE.test(text) ||
    (/\b(?:what happens|how much would|policy|rules|explain)\b/i.test(text) && text.includes("?"));

  const explicitAffirmationToPlaceOrder =
    !explicitDoNotOrder &&
    !isHypotheticalOrQuestionAboutAction &&
    (PLACE_ORDER_AFFIRMATIVE_RE.test(text) ||
      /\b(?:yes,?\s*(?:please\s*)?(?:confirm|place)|confirm\s+spending|finalize\s+high[- ]?value|place\s+the\s+order\s+now)\b/i.test(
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
