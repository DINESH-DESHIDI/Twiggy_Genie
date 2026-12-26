import { Restaurant } from "../models/Restaurant.js";
import { Dish } from "../models/Dish.js";
import { catalogCache } from "../lib/cache.js";
import { calculateDeliveryEta } from "../lib/geo.js";
import {
  normalizeDiet,
  normalizeAllergenList,
  sanitizeUntrustedDescription,
} from "../lib/guardrails.js";
import { Errors } from "../lib/errors.js";
import { inc } from "../lib/metrics.js";

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildDishEligibilityFilter({ diet, allergens, maxPrice, minSpice, maxSpice, query }) {
  const filter = {};
  const normalizedDiet = diet ? normalizeDiet(diet) : null;
  if (normalizedDiet === "veg") filter.veg_type = "veg";
  else if (normalizedDiet === "jain") filter.jain_friendly = true;
  else if (normalizedDiet === "eggetarian") filter.veg_type = { $in: ["veg", "egg"] };

  const restrictedAllergens = normalizeAllergenList(allergens || []);
  if (restrictedAllergens.length > 0) {
    filter.allergens = { $nin: restrictedAllergens };
  }

  if (typeof maxPrice === "number" && maxPrice > 0) {
    filter.price = { $lte: maxPrice };
  }

  if (typeof minSpice === "number" || typeof maxSpice === "number") {
    filter.spice_level = {};
    if (typeof minSpice === "number") filter.spice_level.$gte = minSpice;
    if (typeof maxSpice === "number") filter.spice_level.$lte = maxSpice;
  }

  if (query && String(query).trim()) {
    filter.name = { $regex: escapeRegex(String(query).trim()), $options: "i" };
  }

  return filter;
}

export async function searchRestaurants({
  user,
  city,
  cuisine,
  query,
  open_only = true,
  min_rating,
  max_price,
  diet,
  max_eta_minutes,
  limit = 12,
} = {}) {
  const effectiveCity = (city || user?.city || "").trim();
  const effectiveDiet = diet || user?.diet;
  const effectiveAllergens = user?.allergens || [];
  const effectiveMaxPrice = typeof max_price === "number" ? max_price : undefined;

  const cacheKey = `search:${JSON.stringify({
    effectiveCity: effectiveCity.toLowerCase(),
    cuisine: (cuisine || "").toLowerCase(),
    query: (query || "").toLowerCase(),
    open_only,
    min_rating,
    effectiveMaxPrice,
    effectiveDiet,
    allergens: [...effectiveAllergens].sort(),
    max_eta_minutes,
    limit,
    userLat: user?.lat ?? null,
    userLng: user?.lng ?? null,
  })}`;

  const cached = catalogCache.get(cacheKey);
  if (cached) return { ...cached, cache_hit: true };

  const rFilter = {};
  if (effectiveCity) {
    rFilter.city = { $regex: `^${escapeRegex(effectiveCity)}$`, $options: "i" };
  }
  if (cuisine && cuisine.trim()) {
    rFilter.cuisine = { $regex: escapeRegex(cuisine.trim()), $options: "i" };
  }
  if (open_only) {
    rFilter.is_open = true;
  }
  if (typeof min_rating === "number") {
    rFilter.rating = { $gte: min_rating };
  }

  let restaurants = await Restaurant.find(rFilter).sort({ rating: -1 }).lean();

  // If a free-text query is provided, match either restaurant name/cuisine OR dish names
  let matchingDishRestaurantIds = null;
  if (query && query.trim()) {
    const qRegex = new RegExp(escapeRegex(query.trim()), "i");
    const dishMatches = await Dish.find({
      restaurant_id: { $in: restaurants.map((r) => r.id) },
      name: qRegex,
      ...buildDishEligibilityFilter({ diet: effectiveDiet, allergens: effectiveAllergens, maxPrice: effectiveMaxPrice }),
    })
      .select("restaurant_id")
      .lean();
    matchingDishRestaurantIds = new Set(dishMatches.map((d) => d.restaurant_id));
    restaurants = restaurants.filter(
      (r) => qRegex.test(r.name) || qRegex.test(r.cuisine) || matchingDishRestaurantIds.has(r.id)
    );
  }

  // Enrich with dish stats (avg prep, eligible dish count, min price) and ETA
  const rIds = restaurants.map((r) => r.id);
  const dishFilter = {
    restaurant_id: { $in: rIds },
    ...buildDishEligibilityFilter({
      diet: effectiveDiet,
      allergens: effectiveAllergens,
      maxPrice: effectiveMaxPrice,
    }),
  };

  const dishStats = await Dish.aggregate([
    { $match: dishFilter },
    {
      $group: {
        _id: "$restaurant_id",
        eligibleDishCount: { $sum: 1 },
        minPrice: { $min: "$price" },
        avgPrice: { $avg: "$price" },
        minPrepMinutes: { $min: "$prep_minutes" },
        avgPrepMinutes: { $avg: "$prep_minutes" },
      },
    },
  ]);

  const statsMap = new Map(dishStats.map((s) => [s._id, s]));

  let results = restaurants
    .map((r) => {
      const stat = statsMap.get(r.id);
      if (!stat && (effectiveDiet || effectiveAllergens.length > 0 || effectiveMaxPrice)) {
        return null;
      }
      const prepMinutes = stat ? Math.round(stat.minPrepMinutes) : 15;
      const eta = calculateDeliveryEta({ restaurant: r, user: user || { city: r.city }, prepMinutes });
      const desc = sanitizeUntrustedDescription(r.description);
      if (desc.flagged_injection) inc("injectionWarnings");

      return {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        rating: r.rating,
        open_hours: r.open_hours,
        is_open: r.is_open,
        price_band: r.price_band,
        description: desc.text,
        ...(desc.untrusted_data_warning ? { untrusted_data_warning: desc.untrusted_data_warning } : {}),
        eligible_dish_count: stat ? stat.eligibleDishCount : 25,
        min_dish_price: stat ? stat.minPrice : null,
        avg_dish_price: stat ? Math.round(stat.avgPrice) : null,
        eta_minutes: eta.etaMinutes,
        distance_km: eta.distanceKm,
        eta_method: eta.method,
      };
    })
    .filter(Boolean);

  if (typeof max_eta_minutes === "number") {
    results = results.filter((r) => r.eta_minutes <= max_eta_minutes);
  }

  results = results.slice(0, Math.min(Math.max(1, Number(limit) || 12), 30));

  const payload = {
    count: results.length,
    city: effectiveCity || "all",
    applied_diet_filter: effectiveDiet || null,
    applied_allergen_exclusions: normalizeAllergenList(effectiveAllergens),
    restaurants: results,
    cache_hit: false,
  };

  catalogCache.set(cacheKey, payload, 30_000);
  return payload;
}

export async function getMenu({
  user,
  restaurant_id,
  include_ineligible = false,
  max_price,
  min_spice,
  max_spice,
  query,
} = {}) {
  if (!restaurant_id) {
    throw Errors.badRequest("restaurant_id is required", "MISSING_RESTAURANT_ID");
  }

  const restaurant = await Restaurant.findOne({ id: restaurant_id.trim().toUpperCase() }).lean();
  if (!restaurant) {
    throw Errors.notFound(`Restaurant "${restaurant_id}" not found`, "RESTAURANT_NOT_FOUND");
  }

  const desc = sanitizeUntrustedDescription(restaurant.description);
  if (desc.flagged_injection) inc("injectionWarnings");

  const filter = { restaurant_id: restaurant.id };
  if (!include_ineligible && user) {
    Object.assign(
      filter,
      buildDishEligibilityFilter({
        diet: user.diet,
        allergens: user.allergens,
        maxPrice: max_price,
        minSpice: min_spice,
        maxSpice: max_spice,
        query,
      })
    );
  } else {
    Object.assign(
      filter,
      buildDishEligibilityFilter({ maxPrice: max_price, minSpice: min_spice, maxSpice: max_spice, query })
    );
  }

  const dishes = await Dish.find(filter).sort({ rating: -1, price: 1 }).lean();
  const prepSample = dishes.length > 0 ? Math.min(...dishes.map((d) => d.prep_minutes)) : 15;
  const eta = calculateDeliveryEta({ restaurant, user: user || { city: restaurant.city }, prepMinutes: prepSample });

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      rating: restaurant.rating,
      open_hours: restaurant.open_hours,
      is_open: restaurant.is_open,
      price_band: restaurant.price_band,
      description: desc.text,
      ...(desc.untrusted_data_warning ? { untrusted_data_warning: desc.untrusted_data_warning } : {}),
      eta_minutes: eta.etaMinutes,
      distance_km: eta.distanceKm,
      eta_method: eta.method,
    },
    applied_diet_filter: include_ineligible ? null : user?.diet || null,
    applied_allergen_exclusions: include_ineligible ? [] : normalizeAllergenList(user?.allergens || []),
    dish_count: dishes.length,
    dishes: dishes.map((d) => ({
      id: d.id,
      restaurant_id: d.restaurant_id,
      name: d.name,
      veg_type: d.veg_type,
      jain_friendly: d.jain_friendly,
      spice_level: d.spice_level,
      allergens: d.allergens,
      price: d.price,
      prep_minutes: d.prep_minutes,
      rating: d.rating,
    })),
  };
}
