import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getDishImageUrl, getRestaurantImageUrl } from "../src/server/foodImages";

const PUBLIC_DIR = path.resolve(process.cwd(), "public");
const DISHES_JSON = path.resolve(process.cwd(), "data/twiggy_genie_v1/dishes.json");
const RESTAURANTS_JSON = path.resolve(process.cwd(), "data/twiggy_genie_v1/restaurants.json");

describe("Dish & Restaurant Photorealistic Image Mappings", () => {
  it("maps every dish in the dataset to an existing realistic JPG image file", () => {
    const rawDishes = JSON.parse(fs.readFileSync(DISHES_JSON, "utf8")) as Array<{
      name: string;
      cuisine?: string;
    }>;

    const checkedUrls = new Set<string>();
    for (const d of rawDishes) {
      const url = getDishImageUrl(d.name, d.cuisine);
      expect(url.endsWith(".jpg")).toBe(true);
      checkedUrls.add(url);
    }

    for (const url of checkedUrls) {
      const filePath = path.join(PUBLIC_DIR, url.replace(/^\//, ""));
      expect(fs.existsSync(filePath), `Missing image file for ${url}`).toBe(true);
      expect(fs.statSync(filePath).size).toBeGreaterThan(5000);
    }
  });

  it("assigns distinct dish images across easily confused dishes", () => {
    expect(getDishImageUrl("Egg Fried Rice", "Chinese")).not.toBe(
      getDishImageUrl("Schezwan Fried Rice", "Chinese")
    );
    expect(getDishImageUrl("Aloo Paratha", "North Indian")).toBe("/images/food/aloo-paratha.jpg");
    expect(getDishImageUrl("Chole Bhature", "North Indian")).toBe("/images/food/chole-bhature.jpg");

    const biryanis = new Set([
      getDishImageUrl("Hyderabadi Chicken Biryani"),
      getDishImageUrl("Mutton Biryani"),
      getDishImageUrl("Egg Biryani"),
      getDishImageUrl("Paneer Biryani"),
      getDishImageUrl("Veg Dum Biryani"),
    ]);
    expect(biryanis.size).toBe(5);

    const curriesAndChinese = new Set([
      getDishImageUrl("Butter Chicken"),
      getDishImageUrl("Chettinad Chicken"),
      getDishImageUrl("Rogan Josh"),
      getDishImageUrl("Kung Pao Chicken"),
      getDishImageUrl("Paneer Butter Masala"),
      getDishImageUrl("Kadai Paneer"),
      getDishImageUrl("Chilli Paneer"),
    ]);
    expect(curriesAndChinese.size).toBe(7);

    const staples = new Set([
      getDishImageUrl("Dal Makhani"),
      getDishImageUrl("Jeera Rice"),
      getDishImageUrl("Lemon Rice"),
      getDishImageUrl("Millet Khichdi"),
      getDishImageUrl("Veg Thali (Coastal)"),
    ]);
    expect(staples.size).toBe(5);

    const streetFoods = new Set([
      getDishImageUrl("Pav Bhaji"),
      getDishImageUrl("Vada Pav"),
      getDishImageUrl("Pani Puri"),
      getDishImageUrl("Bhel Puri"),
      getDishImageUrl("Dabeli"),
      getDishImageUrl("Sprouts Chaat"),
    ]);
    expect(streetFoods.size).toBe(6);

    const desserts = new Set([
      getDishImageUrl("Gulab Jamun"),
      getDishImageUrl("Rasmalai"),
      getDishImageUrl("Peanut Chikki"),
      getDishImageUrl("Fruit Custard"),
      getDishImageUrl("Chocolate Brownie"),
    ]);
    expect(desserts.size).toBe(5);

    const seafoods = new Set([
      getDishImageUrl("Prawn Curry"),
      getDishImageUrl("Fish Fry"),
      getDishImageUrl("Crab Masala"),
    ]);
    expect(seafoods.size).toBe(3);
  });

  it("matches restaurant photos by restaurant name and rotates across distinct photos", () => {
    const rests = JSON.parse(fs.readFileSync(RESTAURANTS_JSON, "utf8")) as Array<{
      id: string;
      name: string;
      cuisine: string;
    }>;

    const distinctPhotos = new Set(
      rests.map((r) => getRestaurantImageUrl(r.name, r.cuisine, r.id))
    );
    expect(distinctPhotos.size).toBeGreaterThanOrEqual(25);

    for (const url of distinctPhotos) {
      const filePath = path.join(PUBLIC_DIR, url.replace(/^\//, ""));
      expect(fs.existsSync(filePath), `Missing restaurant image ${url}`).toBe(true);
    }

    expect(getRestaurantImageUrl("Chaat Hub 1", "South Indian", "R001")).toMatch(
      /pani-puri|bhel-puri|dabeli|pav-bhaji|vada-pav|chaat/
    );
    expect(getRestaurantImageUrl("Dragon Express 9", "North Indian", "R009")).toMatch(
      /hakka-noodles|schezwan-fried-rice|veg-manchurian|chilli-paneer|kung-pao-chicken|fried-rice/
    );
    expect(getRestaurantImageUrl("Sweet House 6", "Healthy", "R006")).toMatch(
      /rasmalai|indian-sweets|brownie-dessert|fruit-custard|peanut-chikki/
    );
    expect(getRestaurantImageUrl("Dosa Darbar 58", "South Indian", "R058")).toMatch(
      /dosa|mysore-dosa|idli-vada|medu-vada/
    );
  });
});
