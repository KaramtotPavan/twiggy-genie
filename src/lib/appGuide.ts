export const destinations = ["cart","group","orders","profile","support","delivery","voice","help"] as const;
export type Destination = typeof destinations[number];
export type Guide = { destination: Destination; open: boolean; invite: boolean };

export function guidePart(parts: readonly {type:string}[]): Guide | undefined {
  const part = parts.find(p => p.type === "data-appGuide") as {data?: Guide} | undefined;
  if (part?.data && destinations.includes(part.data.destination)) return part.data;
}

export function languageRequest(text:string) {
  if (/\b(?:in english|english lo|english only)\b/i.test(text) && !/telugu/i.test(text)) return "en";
  if (/\b(?:in telugu|telugu lo|telugulo|telugu[ -]english|romanized telugu|telugu please|telugu lone|teluglish)\b|తెలుగులో/i.test(text)) return "te";
  if (/\b(?:in hindi|in hinglish|hindi mein)\b/i.test(text)) return "hi";
}

export function guideIntent(text: string, lastGroup = false): Guide | undefined {
  const t = text.toLowerCase().trim().replace(/[?.!]+$/, "").replace(/\s+/g," ");
  const command = t.replace(/^(?:can you |could you |will you )?(?:please )?/,"").replace(/ (?:for me|please|for my friends)$/,"");
  // A question about the process must never enable public sharing.
  const create = /^(?:create|generate|make|get)(?: me)? (?:a |an |the |my )?(?:group(?: order| ordering)?(?: invite)? (?:link|url)|invite link)$/.test(command) ||
    /^(?:group order |group )?link (?:create|generate) (?:chey|cheyyi|cheyandi|karo)$/.test(command) ||
    (lastGroup && /^(?:create|generate|make) (?:the link|a link|it|link)$/.test(command));
  if (create) return {destination:"group",open:false,invite:true};
  const help = /^(?:how (?:do|can|to|should)|where (?:can|do|is|are|to)|guide me|help me|tell me how|explain|show me how|can you guide)|\b(?:ela|ekkada|kaise|kahan|how to)\b/.test(t);
  const open = /^(?:open|go to|take me to|navigate to|bring up|show me) (?:my |the )?(?:cart|basket|group order|orders|support|profile|settings|food delivery|menu)(?: tab| page)?$/.test(command);
  let destination: Destination | undefined;
  if (/^(?:help|what can you do|how (?:do i|to) use (?:twiggy|genie|this app)|app help)$/.test(t)) destination="help";
  else if (/\b(?:group order(?:ing)?|invite link|group link|invite friends|share (?:my |the )?cart|split (?:the )?bill)\b/.test(t) && (help || open || /link|group order$/.test(t))) destination="group";
  else if (open || help || /^(?:cart|profile|support|orders|voice settings)$/.test(t)) {
    if (/\b(?:cancel|track|orders|order status|delivery status|order history)\b/.test(t)) destination="orders";
    else if (/\b(?:profile|settings|address|location|allergies|allergens|diet|budget|preferences|memory|city)\b/.test(t)) destination="profile";
    else if (/\b(?:support|ticket|refund|complaint|report)\b/.test(t)) destination="support";
    else if (/\b(?:cart|basket|checkout|place (?:an |my |the )?order)\b/.test(t)) destination="cart";
    else if (/\b(?:mic|voice|microphone|language)\b/.test(t)) destination="voice";
    else if (/\b(?:restaurants|menu|food delivery|browse|search)\b/.test(t)) destination="delivery";
  }
  if (destination) return {destination,open,invite:false};
}

export const directions: Record<Destination, [string,string,string]> = {
  cart: ["Open cart","Open **Cart** at the top to check dishes, quantities, fees and the total. Review the preview before confirming.","Paina **Cart** open cheyyandi. Dishes, quantity, fees, total chusaka order confirm cheyyandi."],
  group: ["Group Order","Open **Group Order**, select **Create invite link**, then copy it to your friends. They sign in and add dishes. Only you confirm checkout. You can replace or revoke the link there.","**Group Order** open chesi **Create invite link** nokkandi. Link copy chesi friends ki pampandi. Vaallu sign in ayyi dishes add cheyochu. Final order meeru confirm cheyyali."],
  orders: ["My orders","Open **Orders** and select an order for live tracking. You can cancel before it goes out for delivery.","**Orders** lo mee order select cheste live status kanipistundi. Delivery ki bayaluderaka mundu cancel cheyochu."],
  profile: ["Edit profile","Open **Profile** to edit your address, city, diet, allergies, budget and taste preferences. Save your changes.","**Profile** lo address, city, diet, allergies, budget marchi save cheyyandi."],
  support: ["Open support","Open **Support**, select the relevant order and issue, describe what happened and submit the ticket.","**Support** lo order, issue select chesi details raasi ticket submit cheyyandi."],
  delivery: ["Browse food","In **Food Delivery**, search for a dish or restaurant and open its menu. Tell me your budget and preferences for suggestions.","**Food Delivery** lo dish leda restaurant search chesi menu chudandi. Mee budget chepte options chupistanu."],
  voice: ["Open Genie AI","Choose a language, tap the microphone and speak at your own pace. Tap again to finish, check the words, then press Send. The speaker toggles spoken replies.","Language select chesi mic nokkandi. Matladaka malli mic nokki, text chusi Send cheyyandi. Speaker button tho voice on leda off cheyochu."],
  help: ["App help","I can find meals, review your cart, create a group invite and help track orders. Choose a shortcut or tell me what you need.","Food vetakadam, cart chudadam, group link create cheyyadam, order track cheyyadam lo help chestanu. Meeku em kavali?"]
};
