import { describe, expect, it } from "vitest";
import { guideIntent, languageRequest } from "../src/lib/appGuide";
import { combineSpeech, rankVoices, speechText } from "../src/lib/voice";

describe("Genie app shortcuts and dictation", () => {
  it("distinguishes instruction requests from link creation and navigation", () => {
    expect(guideIntent("How do I generate a group order link?")).toEqual({destination:"group",invite:false,open:false});
    expect(guideIntent("Can you create a group order link for me?")?.invite).toBe(true);
    expect(guideIntent("Create it", true)?.invite).toBe(true);
    expect(guideIntent("Create it")).toBeUndefined();
    expect(guideIntent("How do I check my cart?")?.open).toBe(false);
    expect(guideIntent("Open my cart")?.open).toBe(true);
    expect(guideIntent("Show me my orders")?.destination).toBe("orders");
    expect(guideIntent("How can I change my address?")?.destination).toBe("profile");
    expect(guideIntent("How do I raise a ticket?")?.destination).toBe("support");
    expect(guideIntent("Group order link ela create cheyali?")?.invite).toBe(false);
  });
  it("never shares on a negated, hypothetical or qualified prompt", () => {
    for (const msg of ["Don't create a group order link","What if I create a group order link?", "Create a group order link after I confirm", "Yes, but not yet", "Could you explain how to generate an invite link?"]) {
      expect(guideIntent(msg,true)?.invite).not.toBe(true);
    }
  });
  it("preserves consecutive phrases and the original draft without repetition", () => {
    const first = {0:{transcript:"  masala dosa "}};
    const last = {0:{transcript:"without peanuts"}};
    expect(combineSpeech("I want", [first,last])).toBe("I want masala dosa without peanuts");
    expect(combineSpeech("I want masala dosa",[last])).toBe("I want masala dosa without peanuts");
  });
  it("prefers natural Indian voices and keeps invite URLs out of speech", () => {
    const voices = [{lang:"en-US",name:"US"},{lang:"en-IN",name:"Default"},{lang:"en_IN",name:"Natural India"}] as SpeechSynthesisVoice[];
    expect(rankVoices(voices,"en-IN")[0].name).toBe("Natural India");
    expect(speechText("**Biryani** · ETA 20 mins https://demo.test/group/private")).not.toMatch(/private|\*|ETA/);
    expect(languageRequest("gussest some biryani and guide me in telugu")).toBe("te");
  });
});
