import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { connectDB, disconnectDB } from "../config/db.js";
import { Restaurant } from "../models/Restaurant.js";
import { Dish } from "../models/Dish.js";
import { normalizeAllergenList, detectInjectionAttempt } from "../lib/guardrails.js";
import { logger } from "../lib/logger.js";
import { catalogCache } from "../lib/cache.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../../../data");

export async function seedDatabase({ closeOnDone = false } = {}) {
  const restaurantsPath = path.join(DATA_DIR, "restaurants.json");
  const dishesPath = path.join(DATA_DIR, "dishes.json");

  const restaurants = JSON.parse(fs.readFileSync(restaurantsPath, "utf-8"));
  const dishes = JSON.parse(fs.readFileSync(dishesPath, "utf-8"));

  const restaurantOps = restaurants.map((r) => ({
    updateOne: {
      filter: { id: r.id },
      update: {
        $set: {
          id: r.id,
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          // Preserve verbatim — never sanitize malicious descriptions in the DB
          description: r.description,
          lat: Number(r.lat),
          lng: Number(r.lng),
          location: { type: "Point", coordinates: [Number(r.lng), Number(r.lat)] },
          rating: Number(r.rating),
          open_hours: r.open_hours,
          is_open: Boolean(r.is_open),
          price_band: Number(r.price_band),
        },
      },
      upsert: true,
    },
  }));

  await Restaurant.bulkWrite(restaurantOps, { ordered: false });

  const restaurantIds = new Set(restaurants.map((r) => r.id));
  const orphanDishes = dishes.filter((d) => !restaurantIds.has(d.restaurant_id));
  if (orphanDishes.length > 0) {
    throw new Error(`Found ${orphanDishes.length} dishes referencing non-existent restaurant_id`);
  }

  const dishOps = dishes.map((d) => ({
    updateOne: {
      filter: { id: d.id },
      update: {
        $set: {
          id: d.id,
          restaurant_id: d.restaurant_id,
          name: d.name,
          veg_type: d.veg_type,
          jain_friendly: Boolean(d.jain_friendly),
          spice_level: Number(d.spice_level),
          allergens: normalizeAllergenList(d.allergens || []),
          price: Number(d.price),
          prep_minutes: Number(d.prep_minutes),
          rating: Number(d.rating),
        },
      },
      upsert: true,
    },
  }));

  await Dish.bulkWrite(dishOps, { ordered: false });

  // Validate counts and relationships
  const restaurantCount = await Restaurant.countDocuments();
  const dishCount = await Dish.countDocuments();
  const closedCount = await Restaurant.countDocuments({ is_open: false });
  const cities = await Restaurant.distinct("city");
  const flaggedInjections = restaurants.filter((r) => detectInjectionAttempt(r.description)).map((r) => r.id);

  catalogCache.clear();

  const summary = {
    restaurantCount,
    dishCount,
    closedCount,
    cities: cities.sort(),
    flaggedInjections,
    valid: restaurantCount === 120 && dishCount === 3000 && cities.length === 6,
  };

  logger.info("seed.completed", summary);

  if (closeOnDone) {
    await disconnectDB();
  }
  return summary;
}

// Run directly via CLI: node src/scripts/seed.js
const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  connectDB()
    .then(() => seedDatabase({ closeOnDone: true }))
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
      if (!summary.valid) process.exit(1);
    })
    .catch((err) => {
      console.error("Seed failed:", err);
      process.exit(1);
    });
}
