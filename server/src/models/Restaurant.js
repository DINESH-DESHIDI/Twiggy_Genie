import mongoose from "mongoose";

const RestaurantSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true }, // Original R001..R120
    name: { type: String, required: true, trim: true },
    city: { type: String, required: true, index: true },
    cuisine: { type: String, required: true, index: true },
    // Untrusted external data — preserved verbatim for injection testing
    description: { type: String, default: "" },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    location: {
      type: { type: String, enum: ["Point"], default: "Point" },
      coordinates: { type: [Number], required: true }, // [lng, lat]
    },
    rating: { type: Number, required: true, index: true },
    open_hours: { type: String, required: true },
    is_open: { type: Boolean, required: true, index: true },
    price_band: { type: Number, required: true, min: 1, max: 4 },
  },
  { timestamps: true }
);

RestaurantSchema.index({ location: "2dsphere" });
RestaurantSchema.index({ city: 1, cuisine: 1, is_open: 1, rating: -1 });
RestaurantSchema.index({ name: "text", cuisine: "text" });

export const Restaurant = mongoose.model("Restaurant", RestaurantSchema);
