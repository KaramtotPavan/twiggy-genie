import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import type { DietType } from "@prisma/client";
import { prisma } from "../src/server/prisma";
import { hashPassword } from "../src/server/auth";
import { CITIES, getCityInfo } from "../src/server/geo";

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

function inferCategory(name: string, cuisine: string): string {
  const lower = name.toLowerCase();
  if (
    lower.includes("brownie") ||
    lower.includes("jamun") ||
    lower.includes("rasmalai") ||
    lower.includes("custard") ||
    lower.includes("chikki") ||
    cuisine === "Desserts"
  ) {
    return "Dessert";
  }
  if (lower.includes("biryani") || lower.includes("rice")) return "Rice & Biryani";
  if (lower.includes("salad") || lower.includes("khichdi") || lower.includes("sprouts")) {
    return "Healthy";
  }
  if (
    lower.includes("puri") ||
    lower.includes("chaat") ||
    lower.includes("dabeli") ||
    lower.includes("vada pav") ||
    lower.includes("bhaji")
  ) {
    return "Street Food";
  }
  if (
    lower.includes("dosa") ||
    lower.includes("idli") ||
    lower.includes("vada") ||
    lower.includes("upma")
  ) {
    return "South Indian";
  }
  return "Main";
}

function mapDietCategory(vegType: string, jainFriendly: boolean): DietType {
  if (vegType === "veg" && jainFriendly) return "jain";
  if (vegType === "veg") return "veg";
  if (vegType === "egg") return "eggetarian";
  return "nonveg";
}

function resolveDataDir(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "data/twiggy_genie_v1"),
    path.resolve(process.cwd(), "data"),
  ];
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, "restaurants.json")) &&
      fs.existsSync(path.join(dir, "dishes.json"))
    ) {
      return dir;
    }
  }
  return null;
}

function buildFallbackDataset(): { restaurants: RawRestaurant[]; dishes: RawDish[] } {
  const cuisines = [
    "South Indian",
    "North Indian",
    "Chinese",
    "Biryani",
    "Street Food",
    "Desserts",
    "Healthy",
    "Seafood",
  ];
  const restaurants: RawRestaurant[] = [];
  const dishes: RawDish[] = [];

  for (let i = 1; i <= 120; i++) {
    const city = CITIES[(i - 1) % CITIES.length];
    const cuisine = cuisines[(i - 1) % cuisines.length];
    const id = `R${String(i).padStart(3, "0")}`;
    const latOffset = (((i * 7) % 19) - 9) * 0.004;
    const lngOffset = (((i * 11) % 19) - 9) * 0.004;
    restaurants.push({
      id,
      name: `${cuisine.split(" ")[0]} Kitchen ${i}`,
      city: city.canonical,
      cuisine,
      description: `${cuisine} favourites in ${city.canonical}, cooked fresh.`,
      lat: Number((city.lat + latOffset).toFixed(5)),
      lng: Number((city.lng + lngOffset).toFixed(5)),
      rating: Number((3.8 + (i % 11) * 0.1).toFixed(1)),
      open_hours: "10:00-23:00",
      is_open: i % 13 !== 0,
      price_band: ((i - 1) % 4) + 1,
    });

    for (let j = 1; j <= 25; j++) {
      const dishIndex = (i - 1) * 25 + j;
      const vegType: "veg" | "egg" | "nonveg" =
        j % 5 === 0 ? "nonveg" : j % 4 === 0 ? "egg" : "veg";
      const jainFriendly = vegType === "veg" && j % 3 === 1;
      dishes.push({
        id: `D${String(dishIndex).padStart(4, "0")}`,
        restaurant_id: id,
        name: `${cuisine} Special ${j}`,
        veg_type: vegType,
        jain_friendly: jainFriendly,
        spice_level: (j % 5) + 1,
        allergens: j % 7 === 0 ? ["peanut"] : j % 6 === 0 ? ["dairy"] : [],
        price: 110 + ((dishIndex * 17) % 340),
        prep_minutes: 10 + (j % 18),
        rating: Number((3.9 + (j % 10) * 0.1).toFixed(1)),
      });
    }
  }
  return { restaurants, dishes };
}

export async function runSeed(): Promise<void> {
  const dataDir = resolveDataDir();
  let restaurants: RawRestaurant[];
  let dishes: RawDish[];

  if (dataDir) {
    console.log(`[seed] Loading official dataset from ${dataDir}`);
    restaurants = JSON.parse(
      fs.readFileSync(path.join(dataDir, "restaurants.json"), "utf-8")
    ) as RawRestaurant[];
    dishes = JSON.parse(
      fs.readFileSync(path.join(dataDir, "dishes.json"), "utf-8")
    ) as RawDish[];
  } else {
    console.log("[seed] ./data not found, generating deterministic fallback dataset");
    const fallback = buildFallbackDataset();
    restaurants = fallback.restaurants;
    dishes = fallback.dishes;
  }

  const dishesByRestaurant = new Map<string, RawDish[]>();
  for (const d of dishes) {
    const arr = dishesByRestaurant.get(d.restaurant_id) ?? [];
    arr.push(d);
    dishesByRestaurant.set(d.restaurant_id, arr);
  }

  const restaurantMap = new Map<string, RawRestaurant>();
  for (const r of restaurants) {
    restaurantMap.set(r.id, r);
  }

  // Clear dependent tables before re-seeding restaurants/dishes deterministically
  await prisma.$transaction([
    prisma.orderItem.deleteMany(),
    prisma.order.deleteMany(),
    prisma.orderConfirmation.deleteMany(),
    prisma.cartItem.deleteMany(),
    prisma.groupParticipant.deleteMany(),
    prisma.cart.deleteMany(),
    prisma.dish.deleteMany(),
    prisma.restaurant.deleteMany(),
  ]);

  const restaurantRecords = restaurants.map((r) => {
    const rDishes = dishesByRestaurant.get(r.id) ?? [];
    const avgPrep =
      rDishes.length > 0
        ? Math.round(
            rDishes.reduce((sum, item) => sum + item.prep_minutes, 0) / rDishes.length
          )
        : 15;
    const isPureVeg =
      rDishes.length > 0 && rDishes.every((item) => item.veg_type === "veg");
    return {
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      cuisines: [r.cuisine],
      description: r.description,
      rating: r.rating,
      openHours: r.open_hours,
      priceBand: r.price_band,
      prepTimeMin: avgPrep,
      isOpen: r.is_open,
      isPureVeg,
      lat: r.lat,
      lng: r.lng,
      address: `${r.name}, ${r.city}`,
    };
  });

  await prisma.restaurant.createMany({ data: restaurantRecords });

  const dishRecords = dishes.map((d) => {
    const parent = restaurantMap.get(d.restaurant_id);
    const cuisine = parent?.cuisine ?? "Indian";
    return {
      id: d.id,
      restaurantId: d.restaurant_id,
      name: d.name,
      description: `${d.name} (${cuisine})`,
      cuisine,
      category: inferCategory(d.name, cuisine),
      vegType: d.veg_type,
      dietCategory: mapDietCategory(d.veg_type, d.jain_friendly),
      isVeg: d.veg_type === "veg",
      jainFriendly: d.jain_friendly,
      containsEgg: d.veg_type === "egg" || d.allergens.includes("egg"),
      spiceLevel: d.spice_level,
      allergens: d.allergens,
      price: d.price,
      prepTimeMin: d.prep_minutes,
      rating: d.rating,
      isAvailable: true,
    };
  });

  const CHUNK_SIZE = 500;
  for (let i = 0; i < dishRecords.length; i += CHUNK_SIZE) {
    await prisma.dish.createMany({
      data: dishRecords.slice(i, i + CHUNK_SIZE),
    });
  }

  // Seed demo user Aarav with 2 past orders for G2 preference memory ("your usual?")
  const blr = getCityInfo("Bengaluru");
  const passwordHash = await hashPassword("twiggy123");
  const demoUser = await prisma.user.upsert({
    where: { email: "aarav@twiggy.in" },
    update: {
      passwordHash,
      name: "Aarav Sharma",
      city: blr.canonical,
      address: blr.defaultAddress,
      lat: blr.lat,
      lng: blr.lng,
      diet: "veg",
      allergens: ["peanut"],
      budget: 500,
      loyaltyPoints: 240,
      preferEvDelivery: true,
      noCutleryDefault: true,
      isEvalUser: false,
    },
    create: {
      email: "aarav@twiggy.in",
      passwordHash,
      name: "Aarav Sharma",
      city: blr.canonical,
      address: blr.defaultAddress,
      lat: blr.lat,
      lng: blr.lng,
      diet: "veg",
      allergens: ["peanut"],
      budget: 500,
      loyaltyPoints: 240,
      preferEvDelivery: true,
      noCutleryDefault: true,
      isEvalUser: false,
    },
  });

  // Find safe open Bengaluru dishes for Aarav's order history
  const safeBlrDishes = await prisma.dish.findMany({
    where: {
      restaurant: { city: "Bengaluru", isOpen: true },
      isVeg: true,
      NOT: { allergens: { has: "peanut" } },
    },
    include: { restaurant: true },
    take: 4,
    orderBy: { id: "asc" },
  });

  if (safeBlrDishes.length >= 2) {
    const first = safeBlrDishes[0];
    const second = safeBlrDishes[1];
    await prisma.order.create({
      data: {
        userId: demoUser.id,
        restaurantId: first.restaurantId,
        confirmationId: "cnf_seed_history_001",
        status: "DELIVERED",
        subtotal: first.price,
        deliveryFee: 25,
        taxes: Math.round(first.price * 0.05),
        totalAmount: first.price + 25 + Math.round(first.price * 0.05),
        etaMinutes: first.prepTimeMin + 8,
        deliveryCity: demoUser.city,
        deliveryAddr: demoUser.address,
        items: {
          create: [
            {
              dishId: first.id,
              dishName: first.name,
              quantity: 1,
              unitPrice: first.price,
              addedBy: "Self",
            },
          ],
        },
      },
    });

    await prisma.order.create({
      data: {
        userId: demoUser.id,
        restaurantId: second.restaurantId,
        confirmationId: "cnf_seed_history_002",
        status: "DELIVERED",
        subtotal: second.price * 2,
        deliveryFee: 25,
        taxes: Math.round(second.price * 2 * 0.05),
        totalAmount: second.price * 2 + 25 + Math.round(second.price * 2 * 0.05),
        etaMinutes: second.prepTimeMin + 8,
        deliveryCity: demoUser.city,
        deliveryAddr: demoUser.address,
        items: {
          create: [
            {
              dishId: second.id,
              dishName: second.name,
              quantity: 2,
              unitPrice: second.price,
              addedBy: "Self",
            },
          ],
        },
      },
    });
  }

  // Seed authentic verified restaurant reviews across top open restaurants
  const reviewSamples = [
    {
      rating: 5,
      comment: "Spot-on spice balance, hot tamper-evident packaging, and zero peanut cross-contact.",
      tags: ["Jain/Allergy Safe", "Hot Packaging"],
    },
    {
      rating: 5,
      comment: "EV rider delivered in under 25 mins cleanly following leave-at-door notes.",
      tags: ["EV Eco Delivery", "Fast 50km/h Delivery"],
    },
  ];
  const topRestaurants = await prisma.restaurant.findMany({
    where: { isOpen: true },
    take: 18,
    orderBy: { rating: "desc" },
  });
  await prisma.restaurantReview.deleteMany({ where: { userId: demoUser.id } });
  if (topRestaurants.length > 0) {
    await prisma.restaurantReview.createMany({
      data: topRestaurants.flatMap((rest, idx) =>
        reviewSamples.map((s, sIdx) => ({
          restaurantId: rest.id,
          userId: demoUser.id,
          userName: sIdx === 0 ? "Aarav Sharma" : ["Priya K.", "Rohan M.", "Ananya S."][idx % 3],
          rating: s.rating,
          comment: `${s.comment} (${rest.name})`,
          tags: s.tags,
        }))
      ),
    });
  }

  console.log(
    `[seed] Seeded ${restaurantRecords.length} restaurants, ${dishRecords.length} dishes, ${topRestaurants.length * 2} reviews, and demo user aarav@twiggy.in`
  );
}

if (require.main === module) {
  runSeed()
    .then(async () => {
      await prisma.$disconnect();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error("[seed] Failed:", err);
      await prisma.$disconnect();
      process.exit(1);
    });
}
