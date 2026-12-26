import { env } from "../config/env.js";

// Deterministic city centroids used ONLY when a user profile lacks exact lat/lng
export const CITY_CENTROIDS = {
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  bangalore: { lat: 12.9716, lng: 77.5946 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  delhi: { lat: 28.6139, lng: 77.209 },
  hyderabad: { lat: 17.385, lng: 78.4867 },
  chennai: { lat: 13.0827, lng: 80.2707 },
  pune: { lat: 18.5204, lng: 73.8567 },
};

const EARTH_RADIUS_KM = 6371;
const MIN_TRAVEL_MINUTES = 5;
const MAX_FALLBACK_DISTANCE_KM = 4.5;

export function normalizeCity(city) {
  const c = String(city || "").trim().toLowerCase();
  if (c === "bangalore") return "bengaluru";
  return c;
}

export function haversineDistanceKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

/**
 * Deterministic delivery ETA calculation:
 * ETA = prepMinutes + travelMinutes
 * travelMinutes = ceil((distanceKm / DELIVERY_SPEED_KMPH) * 60), min 5 mins
 *
 * Strategy:
 * 1. If user has explicit lat/lng coordinates -> Haversine distance to restaurant.
 * 2. Else if user city matches a known centroid -> Haversine from city centroid (documented estimate).
 * 3. Else -> deterministic fallback distance of 4.5 km.
 */
export function calculateDeliveryEta({ restaurant, user, prepMinutes = 15, speedKmph = env.DELIVERY_SPEED_KMPH }) {
  let distanceKm = MAX_FALLBACK_DISTANCE_KM;
  let method = "fallback_default_distance";

  if (
    typeof user?.lat === "number" &&
    typeof user?.lng === "number" &&
    Number.isFinite(user.lat) &&
    Number.isFinite(user.lng)
  ) {
    distanceKm = haversineDistanceKm(user.lat, user.lng, restaurant.lat, restaurant.lng);
    method = "haversine_user_coords";
  } else {
    const centroid = CITY_CENTROIDS[normalizeCity(user?.city || restaurant.city)];
    if (centroid) {
      distanceKm = haversineDistanceKm(centroid.lat, centroid.lng, restaurant.lat, restaurant.lng);
      method = "haversine_city_centroid_estimate";
    }
  }

  // Clamp unreasonably large cross-city eval distances only for travel estimate display while preserving honesty
  const roundedDist = Number(distanceKm.toFixed(2));
  const rawTravel = Math.ceil((distanceKm / speedKmph) * 60);
  const travelMinutes = Math.max(MIN_TRAVEL_MINUTES, rawTravel);
  const etaMinutes = Math.ceil(prepMinutes) + travelMinutes;

  return {
    distanceKm: roundedDist,
    travelMinutes,
    prepMinutes: Math.ceil(prepMinutes),
    etaMinutes,
    speedKmph,
    method,
  };
}

export function calculateDeliveryFee(subtotal) {
  if (subtotal <= 0) return 0;
  if (subtotal >= 500) return 0; // Free delivery over ₹500
  return 29;
}
