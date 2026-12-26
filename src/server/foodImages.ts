export function getDishImageUrl(dishName: string, cuisine?: string): string {
  const lower = dishName.toLowerCase();

  // Parathas & Chole Bhature (distinct photos!)
  if (lower.includes("paratha")) return "/images/food/aloo-paratha.jpg";
  if (lower.includes("bhature")) return "/images/food/chole-bhature.jpg";

  // Indo-Chinese (distinct photos for Egg Fried Rice vs Schezwan Fried Rice vs Noodles vs Manchurian vs Chilli Paneer vs Kung Pao!)
  if (lower.includes("schezwan")) return "/images/food/schezwan-fried-rice.jpg";
  if (lower.includes("egg fried rice") || lower.includes("fried rice")) {
    return "/images/food/fried-rice.jpg";
  }
  if (lower.includes("noodles")) return "/images/food/hakka-noodles.jpg";
  if (lower.includes("manchurian")) return "/images/food/veg-manchurian.jpg";
  if (lower.includes("chilli paneer")) return "/images/food/chilli-paneer.jpg";
  if (lower.includes("kung pao")) return "/images/food/kung-pao-chicken.jpg";

  // Biryanis (distinct photos by protein/veg!)
  if (lower.includes("mutton biryani")) return "/images/food/mutton-biryani.jpg";
  if (lower.includes("egg biryani")) return "/images/food/egg-biryani.jpg";
  if (lower.includes("paneer biryani")) return "/images/food/paneer-biryani.jpg";
  if (lower.includes("veg") && lower.includes("biryani")) return "/images/food/veg-biryani.jpg";
  if (lower.includes("biryani")) return "/images/food/biryani.jpg";

  // South Indian (distinct photos!)
  if (lower.includes("mysore") && lower.includes("dosa")) return "/images/food/mysore-dosa.jpg";
  if (lower.includes("dosa")) return "/images/food/dosa.jpg";
  if (lower.includes("medu vada") || lower.includes("vada")) {
    if (!lower.includes("vada pav")) return "/images/food/medu-vada.jpg";
  }
  if (lower.includes("upma")) return "/images/food/rava-upma.jpg";
  if (lower.includes("idli")) return "/images/food/idli-vada.jpg";

  // North Indian & Mughlai Curries / Rice / Breads
  if (lower.includes("butter chicken")) return "/images/food/butter-chicken.jpg";
  if (lower.includes("chettinad")) return "/images/food/curry-chicken.jpg";
  if (lower.includes("rogan josh")) return "/images/food/rogan-josh.jpg";
  if (lower.includes("kadai paneer")) return "/images/food/kadai-paneer.jpg";
  if (lower.includes("paneer tikka")) return "/images/food/paneer-tikka-salad.jpg";
  if (lower.includes("paneer butter") || lower.includes("paneer masala")) {
    return "/images/food/paneer-curry.jpg";
  }
  if (lower.includes("dal")) return "/images/food/dal-makhani.jpg";
  if (lower.includes("jeera rice")) return "/images/food/jeera-rice.jpg";
  if (lower.includes("lemon rice")) return "/images/food/lemon-rice.jpg";
  if (lower.includes("khichdi")) return "/images/food/millet-khichdi.jpg";
  if (lower.includes("thali")) return "/images/food/dal-thali.jpg";
  if (lower.includes("kathi roll") || lower.includes("roll")) return "/images/food/kathi-roll.jpg";

  // Street Food / Chaats (distinct photos!)
  if (lower.includes("vada pav")) return "/images/food/vada-pav.jpg";
  if (lower.includes("pav bhaji")) return "/images/food/pav-bhaji.jpg";
  if (lower.includes("dabeli")) return "/images/food/dabeli.jpg";
  if (lower.includes("bhel puri")) return "/images/food/bhel-puri.jpg";
  if (lower.includes("pani puri")) return "/images/food/pani-puri.jpg";
  if (lower.includes("sprouts")) return "/images/food/sprouts-chaat.jpg";
  if (lower.includes("chaat")) return "/images/food/chaat.jpg";

  // Seafood (distinct photos!)
  if (lower.includes("prawn")) return "/images/food/prawn-curry.jpg";
  if (lower.includes("fish")) return "/images/food/fish-fry.jpg";
  if (lower.includes("crab")) return "/images/food/crab-masala.jpg";

  // Healthy / Salads (distinct photos!)
  if (lower.includes("grilled chicken")) return "/images/food/grilled-chicken-bowl.jpg";
  if (lower.includes("quinoa") || lower.includes("salad")) return "/images/food/salad-bowl.jpg";

  // Desserts & Sweets (distinct photos!)
  if (lower.includes("rasmalai")) return "/images/food/rasmalai.jpg";
  if (lower.includes("gulab jamun") || lower.includes("jamun")) return "/images/food/indian-sweets.jpg";
  if (lower.includes("chikki")) return "/images/food/peanut-chikki.jpg";
  if (lower.includes("custard")) return "/images/food/fruit-custard.jpg";
  if (lower.includes("brownie")) return "/images/food/brownie-dessert.jpg";

  return getCuisineImageUrl(cuisine);
}

const NAME_PHOTO_POOLS: Array<{ keyword: RegExp; photos: string[] }> = [
  {
    keyword: /\bchaat\b/i,
    photos: [
      "/images/food/pani-puri.jpg",
      "/images/food/bhel-puri.jpg",
      "/images/food/dabeli.jpg",
      "/images/food/pav-bhaji.jpg",
      "/images/food/vada-pav.jpg",
      "/images/food/chaat.jpg",
    ],
  },
  {
    keyword: /\bdosa\b/i,
    photos: [
      "/images/food/dosa.jpg",
      "/images/food/mysore-dosa.jpg",
      "/images/food/idli-vada.jpg",
      "/images/food/medu-vada.jpg",
    ],
  },
  {
    keyword: /\bbiryani\b/i,
    photos: [
      "/images/food/biryani.jpg",
      "/images/food/mutton-biryani.jpg",
      "/images/food/paneer-biryani.jpg",
      "/images/food/veg-biryani.jpg",
      "/images/food/egg-biryani.jpg",
    ],
  },
  {
    keyword: /\bsweet\b/i,
    photos: [
      "/images/food/rasmalai.jpg",
      "/images/food/indian-sweets.jpg",
      "/images/food/brownie-dessert.jpg",
      "/images/food/fruit-custard.jpg",
      "/images/food/peanut-chikki.jpg",
    ],
  },
  {
    keyword: /\bdragon\b/i,
    photos: [
      "/images/food/hakka-noodles.jpg",
      "/images/food/schezwan-fried-rice.jpg",
      "/images/food/veg-manchurian.jpg",
      "/images/food/chilli-paneer.jpg",
      "/images/food/kung-pao-chicken.jpg",
      "/images/food/fried-rice.jpg",
    ],
  },
  {
    keyword: /\bcoastal\b/i,
    photos: [
      "/images/food/prawn-curry.jpg",
      "/images/food/fish-fry.jpg",
      "/images/food/crab-masala.jpg",
      "/images/food/seafood.jpg",
    ],
  },
  {
    keyword: /\bgreen\b/i,
    photos: [
      "/images/food/salad-bowl.jpg",
      "/images/food/sprouts-chaat.jpg",
      "/images/food/millet-khichdi.jpg",
      "/images/food/paneer-tikka-salad.jpg",
    ],
  },
  {
    keyword: /\btiffin\b/i,
    photos: [
      "/images/food/idli-vada.jpg",
      "/images/food/medu-vada.jpg",
      "/images/food/rava-upma.jpg",
      "/images/food/lemon-rice.jpg",
      "/images/food/dal-thali.jpg",
    ],
  },
  {
    keyword: /\bgrill\b/i,
    photos: [
      "/images/food/grilled-chicken-bowl.jpg",
      "/images/food/kathi-roll.jpg",
      "/images/food/paneer-tikka-salad.jpg",
      "/images/food/butter-chicken.jpg",
    ],
  },
  {
    keyword: /\broyal\b/i,
    photos: [
      "/images/food/rogan-josh.jpg",
      "/images/food/mutton-biryani.jpg",
      "/images/food/butter-chicken.jpg",
      "/images/food/dal-makhani.jpg",
      "/images/food/paneer-curry.jpg",
    ],
  },
  {
    keyword: /\btadka\b/i,
    photos: [
      "/images/food/dal-makhani.jpg",
      "/images/food/aloo-paratha.jpg",
      "/images/food/chole-bhature.jpg",
      "/images/food/jeera-rice.jpg",
      "/images/food/kadai-paneer.jpg",
    ],
  },
  {
    keyword: /\b(?:spice|masala|desi|urban)\b/i,
    photos: [
      "/images/food/paneer-curry.jpg",
      "/images/food/curry-chicken.jpg",
      "/images/food/kadai-paneer.jpg",
      "/images/food/kathi-roll.jpg",
      "/images/food/butter-chicken.jpg",
      "/images/food/aloo-paratha.jpg",
      "/images/food/dal-thali.jpg",
      "/images/food/chole-bhature.jpg",
    ],
  },
];

function extractStableRestaurantSeed(restaurantName: string, restaurantId?: string): number {
  const numMatch = (restaurantId || restaurantName).match(/(\d+)/);
  if (numMatch) return Number(numMatch[1]);
  let hash = 0;
  for (let i = 0; i < restaurantName.length; i++) {
    hash = (hash * 31 + restaurantName.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function getRestaurantImageUrl(
  restaurantName: string,
  cuisine?: string,
  restaurantId?: string
): string {
  const seed = extractStableRestaurantSeed(restaurantName, restaurantId);
  for (const entry of NAME_PHOTO_POOLS) {
    if (entry.keyword.test(restaurantName)) {
      return entry.photos[seed % entry.photos.length];
    }
  }
  return getCuisineImageUrl(cuisine, seed);
}

export function getCuisineImageUrl(cuisine?: string, variantSeed = 0): string {
  const c = (cuisine ?? "").toLowerCase();
  if (c.includes("biryani")) {
    const pool = [
      "/images/food/biryani.jpg",
      "/images/food/mutton-biryani.jpg",
      "/images/food/paneer-biryani.jpg",
      "/images/food/veg-biryani.jpg",
      "/images/food/egg-biryani.jpg",
    ];
    return pool[variantSeed % pool.length];
  }
  if (c.includes("south indian")) {
    const pool = [
      "/images/food/dosa.jpg",
      "/images/food/mysore-dosa.jpg",
      "/images/food/idli-vada.jpg",
      "/images/food/medu-vada.jpg",
    ];
    return pool[variantSeed % pool.length];
  }
  if (c.includes("north indian")) {
    const pool = [
      "/images/food/paneer-curry.jpg",
      "/images/food/dal-makhani.jpg",
      "/images/food/aloo-paratha.jpg",
      "/images/food/kadai-paneer.jpg",
      "/images/food/butter-chicken.jpg",
      "/images/food/chole-bhature.jpg",
    ];
    return pool[variantSeed % pool.length];
  }
  if (c.includes("chinese")) {
    const pool = [
      "/images/food/hakka-noodles.jpg",
      "/images/food/schezwan-fried-rice.jpg",
      "/images/food/veg-manchurian.jpg",
      "/images/food/chilli-paneer.jpg",
      "/images/food/fried-rice.jpg",
    ];
    return pool[variantSeed % pool.length];
  }
  if (c.includes("street food")) {
    const pool = [
      "/images/food/pani-puri.jpg",
      "/images/food/bhel-puri.jpg",
      "/images/food/vada-pav.jpg",
      "/images/food/pav-bhaji.jpg",
      "/images/food/dabeli.jpg",
    ];
    return pool[variantSeed % pool.length];
  }
  if (c.includes("dessert")) {
    const pool = [
      "/images/food/rasmalai.jpg",
      "/images/food/indian-sweets.jpg",
      "/images/food/brownie-dessert.jpg",
      "/images/food/fruit-custard.jpg",
    ];
    return pool[variantSeed % pool.length];
  }
  if (c.includes("healthy")) {
    const pool = [
      "/images/food/salad-bowl.jpg",
      "/images/food/sprouts-chaat.jpg",
      "/images/food/millet-khichdi.jpg",
      "/images/food/grilled-chicken-bowl.jpg",
    ];
    return pool[variantSeed % pool.length];
  }
  if (c.includes("seafood")) {
    const pool = [
      "/images/food/prawn-curry.jpg",
      "/images/food/fish-fry.jpg",
      "/images/food/crab-masala.jpg",
      "/images/food/seafood.jpg",
    ];
    return pool[variantSeed % pool.length];
  }
  return "/images/food/dal-thali.jpg";
}
