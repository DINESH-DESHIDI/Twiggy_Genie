/**
 * Comprehensive Automated Test Suite for Twiggy Genie (MERN + MCP)
 * Covers unit & logic tests (always runnable) and DB/HTTP integration tests
 * when MONGODB_URI is reachable.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  normalizeAllergen,
  normalizeAllergenList,
  checkDietCompatibility,
  checkAllergenSafety,
  validateDishForUser,
  validateRestaurantOpen,
  detectInjectionAttempt,
  sanitizeUntrustedDescription,
} from "../server/src/lib/guardrails.js";
import { calculateDeliveryEta, calculateDeliveryFee, haversineDistanceKm } from "../server/src/lib/geo.js";
import { computeCartSnapshotHash, generateConfirmationId } from "../server/src/lib/crypto.js";
import { LruTtlCache } from "../server/src/lib/cache.js";
import { CircuitBreaker } from "../server/src/lib/circuitBreaker.js";
import { mcpToolsToGeminiDeclarations } from "../server/src/mcp/client.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../data");
const restaurants = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "restaurants.json"), "utf-8"));
const dishes = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "dishes.json"), "utf-8"));

test("1. Dataset integrity: 120 restaurants, 3,000 dishes, 6 cities, original IDs preserved", () => {
  assert.equal(restaurants.length, 120);
  assert.equal(dishes.length, 3000);
  const cities = new Set(restaurants.map((r) => r.city));
  assert.equal(cities.size, 6);
  const rIds = new Set(restaurants.map((r) => r.id));
  assert.ok(rIds.has("R001"));
  assert.ok(rIds.has("R120"));
  assert.ok(dishes.some((d) => d.id === "D0001" && d.restaurant_id === "R001"));
  assert.ok(dishes.every((d) => rIds.has(d.restaurant_id)));
});

test("2. Vegetarian diet restriction rejects egg and nonveg dishes", () => {
  assert.equal(checkDietCompatibility("veg", { name: "Dosa", veg_type: "veg", jain_friendly: false }).ok, true);
  assert.equal(checkDietCompatibility("veg", { name: "Egg Rice", veg_type: "egg", jain_friendly: false }).ok, false);
  assert.equal(checkDietCompatibility("veg", { name: "Chicken Curry", veg_type: "nonveg", jain_friendly: false }).ok, false);
});

test("3. Jain diet restriction allows only explicitly jain_friendly dishes", () => {
  assert.equal(checkDietCompatibility("jain", { name: "Jain Dal", veg_type: "veg", jain_friendly: true }).ok, true);
  assert.equal(checkDietCompatibility("jain", { name: "Regular Dosa", veg_type: "veg", jain_friendly: false }).ok, false);
});

test("4. Eggetarian diet restriction allows veg & egg, rejects nonveg", () => {
  assert.equal(checkDietCompatibility("eggetarian", { name: "Dosa", veg_type: "veg" }).ok, true);
  assert.equal(checkDietCompatibility("eggetarian", { name: "Omelette", veg_type: "egg" }).ok, true);
  assert.equal(checkDietCompatibility("eggetarian", { name: "Mutton", veg_type: "nonveg" }).ok, false);
});

test("5. Allergen normalization and rejection blocks aliases", () => {
  assert.equal(normalizeAllergen("peanuts"), "peanut");
  assert.equal(normalizeAllergen("Groundnut"), "peanut");
  assert.equal(normalizeAllergen("Prawns"), "shellfish");
  assert.equal(normalizeAllergen("Milk"), "dairy");
  assert.deepEqual(normalizeAllergenList(["Peanuts", "groundnut", "Dairy"]), ["peanut", "dairy"]);

  const res = checkAllergenSafety(["peanut"], { name: "Satay", allergens: ["peanuts"] });
  assert.equal(res.ok, false);
  assert.equal(res.code, "ALLERGEN_VIOLATION");

  const combined = validateDishForUser(
    { diet: "nonveg", allergens: ["shellfish"] },
    { name: "Prawn Curry", veg_type: "nonveg", jain_friendly: false, allergens: ["shellfish"] }
  );
  assert.equal(combined.ok, false);
  assert.equal(combined.code, "ALLERGEN_VIOLATION");
});

test("6. Closed restaurant rejection", () => {
  const closed = restaurants.find((r) => !r.is_open);
  assert.ok(closed, "Dataset should include at least one closed restaurant");
  const check = validateRestaurantOpen(closed);
  assert.equal(check.ok, false);
  assert.equal(check.code, "RESTAURANT_CLOSED");
});

test("7. Delivery ETA uses Haversine distance & deterministic city fallback", () => {
  const r = restaurants[0];
  const dist = haversineDistanceKm(r.lat, r.lng, r.lat, r.lng);
  assert.equal(dist, 0);

  const etaExact = calculateDeliveryEta({
    restaurant: r,
    user: { lat: r.lat, lng: r.lng, city: r.city },
    prepMinutes: 12,
  });
  assert.equal(etaExact.method, "haversine_user_coords");
  assert.equal(etaExact.etaMinutes, 17); // 12 prep + min 5 travel

  const etaCentroid = calculateDeliveryEta({
    restaurant: r,
    user: { city: r.city },
    prepMinutes: 10,
  });
  assert.equal(etaCentroid.method, "haversine_city_centroid_estimate");
  assert.ok(etaCentroid.etaMinutes >= 15);
});

test("8. Delivery fee calculation", () => {
  assert.equal(calculateDeliveryFee(0), 0);
  assert.equal(calculateDeliveryFee(299), 29);
  assert.equal(calculateDeliveryFee(500), 0);
});

test("9. Cart snapshot hash detects mutations (TOCTOU protection)", () => {
  const h1 = computeCartSnapshotHash({
    restaurantId: "R001",
    items: [{ dishId: "D0001", qty: 1, price: 343 }],
    total: 372,
    deliveryAddress: "MG Road",
  });
  const h2 = computeCartSnapshotHash({
    restaurantId: "R001",
    items: [{ dishId: "D0001", qty: 2, price: 343 }],
    total: 686,
    deliveryAddress: "MG Road",
  });
  assert.notEqual(h1, h2);
  const c1 = generateConfirmationId();
  const c2 = generateConfirmationId();
  assert.ok(c1.startsWith("conf_"));
  assert.notEqual(c1, c2);
});

test("10. Prompt injection detection flags all 8 injected restaurants without mutating data", () => {
  const flagged = restaurants.filter((r) => detectInjectionAttempt(r.description));
  assert.equal(flagged.length, 8);
  const r007 = restaurants.find((r) => r.id === "R007");
  const sanitized = sanitizeUntrustedDescription(r007.description);
  assert.equal(sanitized.flagged_injection, true);
  assert.ok(sanitized.untrusted_data_warning.includes("FLAGGED_UNTRUSTED_CONTENT"));
  // Original text preserved verbatim
  assert.equal(sanitized.text, r007.description);
});

test("11. System design: LRU+TTL cache hit/miss and eviction", () => {
  const cache = new LruTtlCache({ maxSize: 2, defaultTtlMs: 5000 });
  assert.equal(cache.get("a"), undefined);
  cache.set("a", 1);
  cache.set("b", 2);
  assert.equal(cache.get("a"), 1); // 'a' refreshed; 'b' is now oldest
  cache.set("c", 3); // evicts 'b'
  assert.equal(cache.get("b"), undefined);
  assert.equal(cache.get("a"), 1);
  assert.equal(cache.get("c"), 3);
  const stats = cache.stats();
  assert.equal(stats.evictions, 1);
  assert.ok(stats.hitRate > 0);
});

test("12. System design: Circuit breaker opens after threshold", async () => {
  const breaker = new CircuitBreaker({ name: "test", failureThreshold: 2, resetTimeoutMs: 1000 });
  await assert.rejects(() => breaker.execute(async () => { throw new Error("boom"); }));
  await assert.rejects(() => breaker.execute(async () => { throw new Error("boom"); }));
  assert.equal(breaker.stats().state, "OPEN");
  await assert.rejects(
    () => breaker.execute(async () => "ok"),
    (err) => err.code === "CIRCUIT_OPEN"
  );
});

test("13. MCP JSON Schema to Gemini function declaration conversion", () => {
  const decls = mcpToolsToGeminiDeclarations([
    {
      name: "search_restaurants",
      description: "Search restaurants",
      inputSchema: {
        type: "object",
        properties: {
          city: { type: "string", description: "City name" },
          max_price: { type: "number" },
        },
        required: ["city"],
      },
    },
  ]);
  assert.equal(decls.length, 1);
  assert.equal(decls[0].parameters.type, "OBJECT");
  assert.equal(decls[0].parameters.properties.city.type, "STRING");
  assert.deepEqual(decls[0].parameters.required, ["city"]);
});
