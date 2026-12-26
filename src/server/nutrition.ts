export type NutritionGoal = "high_protein" | "low_calorie" | "high_fiber" | "balanced";

export interface DishNutrition {
  calories_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  nutrition_tags: string[];
}

export function estimateDishNutrition(dish: {
  name: string;
  cuisine?: string | null;
  category?: string | null;
  vegType?: string | null;
}): DishNutrition {
  const lower = `${dish.name} ${dish.cuisine ?? ""} ${dish.category ?? ""}`.toLowerCase();
  const veg = (dish.vegType ?? "veg").toLowerCase();

  let calories = 430;
  let protein = veg === "nonveg" ? 26 : veg === "egg" ? 19 : 14;
  let carbs = 46;
  let fat = 14;
  let fiber = 6;

  if (/\b(salad|quinoa|sprouts|healthy|khichdi|millet)\b/.test(lower)) {
    calories = veg === "nonveg" ? 375 : 325;
    protein = veg === "nonveg" ? 29 : 17;
    carbs = 38;
    fat = 9;
    fiber = 11;
  } else if (/\b(chicken|mutton|grill|tikka|chettinad|rogan)\b/.test(lower)) {
    calories = /\bbiryani\b/.test(lower) ? 560 : 455;
    protein = /\bbiryani\b/.test(lower) ? 28 : 34;
    carbs = /\bbiryani\b/.test(lower) ? 58 : 22;
    fat = 17;
    fiber = 5;
  } else if (/\b(fish|prawn|crab|seafood)\b/.test(lower)) {
    calories = 390;
    protein = 32;
    carbs = 24;
    fat = 14;
    fiber = 4;
  } else if (/\b(egg|omelette)\b/.test(lower)) {
    calories = 365;
    protein = 22;
    carbs = 26;
    fat = 16;
    fiber = 4;
  } else if (/\bpaneer\b/.test(lower)) {
    calories = 495;
    protein = 23;
    carbs = 32;
    fat = 26;
    fiber = 5;
  } else if (/\bbiryani\b/.test(lower)) {
    calories = 520;
    protein = veg === "nonveg" ? 27 : 15;
    carbs = 66;
    fat = 17;
    fiber = 6;
  } else if (/\b(idli|sambar|upma|poha)\b/.test(lower)) {
    calories = 310;
    protein = 11;
    carbs = 52;
    fat = 6;
    fiber = 7;
  } else if (/\b(dosa|uttapam)\b/.test(lower)) {
    calories = 385;
    protein = 12;
    carbs = 56;
    fat = 12;
    fiber = 6;
  } else if (/\b(dal|chole|rajma|paratha|roti)\b/.test(lower)) {
    calories = 450;
    protein = 17;
    carbs = 58;
    fat = 14;
    fiber = 9;
  } else if (/\b(gulab|jamun|rasmalai|brownie|custard|chikki|dessert|sweet|mithai)\b/.test(lower)) {
    calories = 340;
    protein = 7;
    carbs = 48;
    fat = 14;
    fiber = 3;
  }

  let scale = 1;
  if (/\bcombo\b/.test(lower)) scale = 1.28;
  else if (/\blarge\b|\bspecial\b/.test(lower)) scale = 1.15;
  else if (/\bmini\b|\bhalf\b/.test(lower)) scale = 0.72;

  const calories_kcal = Math.round((calories * scale) / 5) * 5;
  const protein_g = Math.round(protein * scale);
  const carbs_g = Math.round(carbs * scale);
  const fat_g = Math.round(fat * scale);
  const fiber_g = Math.round(fiber * scale);

  const tags: string[] = [];
  if (protein_g >= 20) tags.push("High Protein");
  if (calories_kcal <= 400) tags.push("Low Calorie");
  if (fiber_g >= 8) tags.push("Fiber Rich");
  if (tags.length === 0) tags.push("Balanced");

  return {
    calories_kcal,
    protein_g,
    carbs_g,
    fat_g,
    fiber_g,
    nutrition_tags: tags,
  };
}

export function matchesNutritionGoal(
  nutrition: DishNutrition,
  opts: {
    nutrition_goal?: string | null;
    max_calories?: number;
    min_protein_g?: number;
  }
): boolean {
  if (opts.max_calories && nutrition.calories_kcal > opts.max_calories) return false;
  if (opts.min_protein_g && nutrition.protein_g < opts.min_protein_g) return false;
  const goal = (opts.nutrition_goal ?? "").toLowerCase().trim();
  if (goal === "high_protein" && nutrition.protein_g < 18) return false;
  if (goal === "low_calorie" && nutrition.calories_kcal > 420) return false;
  if (goal === "high_fiber" && nutrition.fiber_g < 7) return false;
  return true;
}

export interface DishCharacteristics {
  isFried: boolean;
  isDessertOrSweet: boolean;
  isSteamed: boolean;
  isLight: boolean;
  isCrispyOutsideSoftInside: boolean;
  isComfortHomeStyle: boolean;
  isFilling: boolean;
  traits: string[];
}

export function analyzeDishCharacteristics(
  dish: {
    name: string;
    cuisine?: string | null;
    category?: string | null;
    vegType?: string | null;
    spiceLevel?: number;
  },
  nutrition: DishNutrition
): DishCharacteristics {
  const lower = `${dish.name} ${dish.cuisine ?? ""} ${dish.category ?? ""}`.toLowerCase();

  const isDessertOrSweet =
    /\b(gulab|jamun|rasmalai|jalebi|brownie|custard|chikki|kheer|halwa|laddu|barfi|cake|ice\s*cream|pastry|dessert|sweet|mithai)\b/.test(
      lower
    );
  const isFried =
    /\b(medu\s*vada|vada|pakora|bhaji|bhatura|bhature|poori|puri|samosa|kachori|fries|french\s*fries|manchurian|chilli|crispy\s+corn|cutlet|tikki|spring\s*roll|gulab|jamun|jalebi)\b/.test(
      lower
    );
  const isSteamed =
    !isFried &&
    !isDessertOrSweet &&
    /\b(idli|poha|upma|khichdi|momos?|dhokla|appam|steamed|puttu)\b/.test(lower);
  const isLight =
    !isFried &&
    !isDessertOrSweet &&
    (isSteamed ||
      /\b(sambar|rasam|salad|quinoa|sprouts|daliya|soup|curd\s*rice|lemon\s*rice|uttapam|healthy|bowl)\b/.test(
        lower
      ) ||
      (nutrition.calories_kcal <= 360 && nutrition.fat_g <= 10));
  const isCrispyOutsideSoftInside =
    /\b(medu\s*vada|vada|dosa|masala\s*dosa|uttapam|samosa|cutlet|tikki|pakora|bhaji|crispy)\b/.test(
      lower
    );
  const isComfortHomeStyle =
    /\b(khichdi|dal|tadka|curd\s*rice|idli|sambar|rajma|chole|kadhi|poha|upma|thali|roti|paratha)\b/.test(
      lower
    );
  const isFilling =
    /\b(biryani|thali|combo|large|paratha|platter|bowl|rice|meal)\b/.test(lower) ||
    nutrition.calories_kcal >= 450;

  const traits: string[] = [];
  if (isSteamed) traits.push("Steamed");
  if (isLight) traits.push("Light & Low-Oil");
  if (isFried) traits.push("Deep-Fried");
  if (isCrispyOutsideSoftInside) traits.push("Crisp Outside / Soft Inside");
  if (isComfortHomeStyle) traits.push("Comfort / Home-Style");
  if (isFilling) traits.push("Filling Meal");
  if (nutrition.protein_g >= 20) traits.push("High Protein");
  if (traits.length === 0) traits.push("Balanced");

  return {
    isFried,
    isDessertOrSweet,
    isSteamed,
    isLight,
    isCrispyOutsideSoftInside,
    isComfortHomeStyle,
    isFilling,
    traits,
  };
}

export function buildDishSuitabilityReason(
  dish: {
    name: string;
    price: number;
    spiceLevel: number;
  },
  nutrition: DishNutrition,
  chars: DishCharacteristics,
  estimatedTotalWithGst: number,
  userBudget: number,
  queryContext?: string
): string {
  const q = (queryContext ?? "").toLowerCase();
  const parts: string[] = [];

  if (/\b(light|steamed|low[- ]?oil|less\s*oily|gentle)\b/.test(q)) {
    if (chars.isSteamed) {
      parts.push("Steamed & low-oil");
    } else if (chars.isLight) {
      parts.push("Light & easy to digest");
    } else if (chars.isFried) {
      parts.push("Deep-fried (heavier than steamed options)");
    }
  } else if (/\b(crispy|crunchy)\b/.test(q) && chars.isCrispyOutsideSoftInside) {
    parts.push("Crisp exterior with soft interior");
  } else if (/\b(comfort|home|homely|homestyle|ghar)\b/.test(q) && chars.isComfortHomeStyle) {
    parts.push("Warm home-style comfort dish");
  } else if (/\b(protein|gym|workout|healthy)\b/.test(q) && nutrition.protein_g >= 18) {
    parts.push(`Rich in protein (${nutrition.protein_g}g)`);
  } else if (chars.traits.length > 0) {
    parts.push(chars.traits.slice(0, 2).join(" · "));
  }

  parts.push(`~${nutrition.calories_kcal} kcal`);
  if (dish.spiceLevel <= 1) parts.push("Mild spice");
  else if (dish.spiceLevel >= 4) parts.push(`Bold spice (${dish.spiceLevel}/5)`);

  if (userBudget > 0 && estimatedTotalWithGst <= userBudget) {
    parts.push(`₹${estimatedTotalWithGst} est. incl. GST (within ₹${userBudget} cap)`);
  } else if (userBudget > 0) {
    parts.push(`₹${estimatedTotalWithGst} incl. GST`);
  }

  return parts.join(" · ");
}

export function sumMealNutrition(
  items: Array<{
    quantity: number;
    nutrition: DishNutrition;
  }>,
  guestCount = 1
) {
  let total_calories_kcal = 0;
  let total_protein_g = 0;
  let total_carbs_g = 0;
  let total_fat_g = 0;
  let total_fiber_g = 0;

  for (const it of items) {
    total_calories_kcal += it.nutrition.calories_kcal * it.quantity;
    total_protein_g += it.nutrition.protein_g * it.quantity;
    total_carbs_g += it.nutrition.carbs_g * it.quantity;
    total_fat_g += it.nutrition.fat_g * it.quantity;
    total_fiber_g += it.nutrition.fiber_g * it.quantity;
  }

  return {
    total_calories_kcal,
    total_protein_g,
    total_carbs_g,
    total_fat_g,
    total_fiber_g,
    per_person_calories: Math.round(total_calories_kcal / Math.max(1, guestCount)),
    per_person_protein_g: Math.round(total_protein_g / Math.max(1, guestCount)),
  };
}
