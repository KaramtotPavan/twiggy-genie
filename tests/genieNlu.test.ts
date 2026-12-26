import { describe, expect, it } from "vitest";
import { classifyUserIntent, correctTypos, type NluDishCandidate } from "../src/server/genieNlu";

const SAMPLE_TURN_DISHES: NluDishCandidate[] = [
  {
    dish_id: "D001",
    name: "Idli Sambar (Large)",
    restaurant_name: "Dosa Darbar 58",
    price: 272,
    delivery_eta_minutes: 35,
    veg_type: "veg",
  },
  {
    dish_id: "D002",
    name: "Mysore Masala Dosa (Special)",
    restaurant_name: "Dosa Darbar 58",
    price: 341,
    delivery_eta_minutes: 40,
    veg_type: "veg",
  },
  {
    dish_id: "D003",
    name: "Rava Upma",
    restaurant_name: "Dosa Darbar 58",
    price: 409,
    delivery_eta_minutes: 35,
    veg_type: "veg",
  },
];

const BASE_CTX = {
  hasPendingConfirmation: false,
  hasCartItems: false,
  hasOrders: true,
  latestTurnDishes: SAMPLE_TURN_DISHES,
  historyDishes: SAMPLE_TURN_DISHES,
  defaultBudget: 500,
  city: "Hyderabad",
};

describe("Genie NLU Typo Tolerance & Diverse Phrasing", () => {
  it("corrects common user misspellings without corrupting valid food words", () => {
    expect(correctTypos("cancle order").normalized).toBe("cancel order");
    expect(correctTypos("confrim my biriyani").normalized).toBe("confirm my biryani");
    expect(correctTypos("chiken fried rice").normalized).toBe("chicken fried rice");
    expect(correctTypos("nice jeera rice").normalized).toBe("nice jeera rice");
    expect(correctTypos("suggest Biruyane under 350").normalized).toBe("suggest biryani under 350");
    expect(correctTypos("panner biruyane and dhosha").normalized).toBe("paneer biryani and dosa");
    expect(correctTypos("idlee mashala").normalized).toBe("idli masala");
  });

  it("handles natural option selection phrases across diverse wording", () => {
    for (const phrase of [
      "let's go with 2",
      "go with option 2",
      "ill take 2",
      "place order 2",
      "second one please",
      "dusra wala",
    ]) {
      const intent = classifyUserIntent(phrase, BASE_CTX);
      expect(intent.kind).toBe("SELECT_DISH");
      if (intent.kind === "SELECT_DISH") {
        expect(intent.dish.dish_id).toBe("D002");
      }
    }
  });

  it("recovers dish selections from earlier turns even after chat drifted", () => {
    const driftedCtx = {
      ...BASE_CTX,
      latestTurnDishes: [
        {
          dish_id: "D999",
          name: "Millet Khichdi",
          restaurant_name: "Biryani Hub 70",
          price: 338,
        },
      ],
      historyDishes: [
        {
          dish_id: "D999",
          name: "Millet Khichdi",
          restaurant_name: "Biryani Hub 70",
          price: 338,
        },
        ...SAMPLE_TURN_DISHES,
      ],
    };

    const intent = classifyUserIntent("i mean select mysore masala dosa", driftedCtx);
    expect(intent.kind).toBe("SELECT_DISH");
    if (intent.kind === "SELECT_DISH") {
      expect(intent.dish.name).toBe("Mysore Masala Dosa (Special)");
    }
  });

  it("recognizes repeat / same-as-previous order variations", () => {
    for (const phrase of [
      "place the same order again",
      "place the same as the previous one",
      "repeat my last order",
      "reorder please",
      "order the usual",
    ]) {
      const intent = classifyUserIntent(phrase, BASE_CTX);
      expect(intent.kind).toBe("REPEAT_ORDER");
    }
  });

  it("recognizes cancel intents including typos and conversational phrasing", () => {
    for (const phrase of [
      "cancle order",
      "cancle the order i have place",
      "cancel my order please",
      "abort delivery",
    ]) {
      const intent = classifyUserIntent(phrase, BASE_CTX);
      expect(intent.kind).toBe("CANCEL_ORDER");
    }
  });

  it("strips filler words from natural search queries and never searches meta sentences", () => {
    const search = classifyUserIntent("Suggest best biriyani i budget friendly", BASE_CTX);
    expect(search.kind).toBe("FOOD_SEARCH");
    if (search.kind === "FOOD_SEARCH") {
      expect(search.cleanQuery).toBe("biryani");
      expect(search.sortBy).toBe("price_asc");
    }

    const meta = classifyUserIntent("wait why did that happen?", {
      ...BASE_CTX,
      latestTurnDishes: [],
      historyDishes: [],
    });
    expect(meta.kind).toBe("CONVERSATIONAL_CLARIFY");
  });

  it("never leaks temporal/conversational words into search_restaurants and handles address/profile updates", () => {
    const north = classifyUserIntent("can we go this time with some north indian items", BASE_CTX);
    expect(north.kind).toBe("FOOD_SEARCH");
    if (north.kind === "FOOD_SEARCH") {
      expect(north.args.cuisine).toBe("North Indian");
      expect(north.args.query).toBeUndefined();
    }

    const biryani = classifyUserIntent("then lets go with the biryani", BASE_CTX);
    expect(biryani.kind).toBe("FOOD_SEARCH");
    if (biryani.kind === "FOOD_SEARCH") {
      expect(biryani.args.query).toBe("biryani");
    }

    const pace = classifyUserIntent("pace order", { ...BASE_CTX, hasPendingConfirmation: true });
    expect(pace.kind).toBe("CONFIRM_PENDING");

    const askAddr = classifyUserIntent("need to change the delivery address", BASE_CTX);
    expect(askAddr.kind).toBe("CHANGE_ADDRESS");

    const setAddr = classifyUserIntent("change the delivery address to Jubilee Hills Road 36", BASE_CTX);
    expect(setAddr.kind).toBe("CHANGE_ADDRESS");
    if (setAddr.kind === "CHANGE_ADDRESS") {
      expect(setAddr.newAddress).toBe("Jubilee Hills Road 36");
    }

    const pickAddr = classifyUserIntent("2", { ...BASE_CTX, lastAssistantAskedAddress: true });
    expect(pickAddr.kind).toBe("CHANGE_ADDRESS");
    if (pickAddr.kind === "CHANGE_ADDRESS") {
      expect(pickAddr.presetIndex).toBe(1);
    }

    const budgetUp = classifyUserIntent("change my budget to 600", BASE_CTX);
    expect(budgetUp.kind).toBe("UPDATE_PROFILE");
    if (budgetUp.kind === "UPDATE_PROFILE") {
      expect(budgetUp.budget).toBe(600);
    }

    const openSuggested = classifyUserIntent(
      "which restaurant are open according to the suggestions",
      { ...BASE_CTX, latestTurnDishes: SAMPLE_TURN_DISHES }
    );
    expect(openSuggested.kind).toBe("OPEN_RESTAURANTS");

    const openSingular = classifyUserIntent("which restaurant is open", BASE_CTX);
    expect(openSingular.kind).toBe("OPEN_RESTAURANTS");

    const addSuggested = classifyUserIntent("need to add to cart", {
      ...BASE_CTX,
      latestTurnDishes: SAMPLE_TURN_DISHES,
    });
    expect(addSuggested.kind).toBe("SELECT_DISH");

    const addSpecificDish = classifyUserIntent("add paneer biryani to cart", {
      ...BASE_CTX,
      latestTurnDishes: SAMPLE_TURN_DISHES,
    });
    expect(addSpecificDish.kind).toBe("FOOD_SEARCH");
    if (addSpecificDish.kind === "FOOD_SEARCH") {
      expect(addSpecificDish.explicitSelectDishIntent).toBe(true);
      expect(addSpecificDish.args.query).toContain("biryani");
    }

    const teluguOpen = classifyUserIntent("ఏ రెస్టారెంట్ ఓపెన్ లో ఉంది?", BASE_CTX);
    expect(teluguOpen.kind).toBe("OPEN_RESTAURANTS");

    const teluguSelect = classifyUserIntent("ఆర్డర్ 1", {
      ...BASE_CTX,
      latestTurnDishes: SAMPLE_TURN_DISHES,
    });
    expect(teluguSelect.kind).toBe("SELECT_DISH");

    const teluguConfirm = classifyUserIntent("అవును, ఆర్డర్ కన్ఫర్మ్ చెయ్", {
      ...BASE_CTX,
      hasPendingConfirmation: true,
    });
    expect(teluguConfirm.kind).toBe("CONFIRM_PENDING");
  });
});
