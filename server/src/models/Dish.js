import mongoose from "mongoose";

const DishSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true }, // Original D0001..D3000
    restaurant_id: { type: String, required: true, index: true }, // Original R001..R120
    name: { type: String, required: true, trim: true },
    veg_type: { type: String, enum: ["veg", "egg", "nonveg"], required: true, index: true },
    jain_friendly: { type: Boolean, required: true, index: true },
    spice_level: { type: Number, required: true, min: 1, max: 5 },
    allergens: { type: [String], default: [], index: true },
    price: { type: Number, required: true, min: 0, index: true },
    prep_minutes: { type: Number, required: true, min: 1 },
    rating: { type: Number, required: true, min: 0, max: 5 },
  },
  { timestamps: true }
);

DishSchema.index({ restaurant_id: 1, veg_type: 1, price: 1 });
DishSchema.index({ restaurant_id: 1, jain_friendly: 1, price: 1 });
DishSchema.index({ name: "text" });

export const Dish = mongoose.model("Dish", DishSchema);
