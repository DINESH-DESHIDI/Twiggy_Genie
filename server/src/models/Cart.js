import mongoose from "mongoose";

const CartItemSchema = new mongoose.Schema(
  {
    dishId: { type: String, required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    qty: { type: Number, required: true, min: 1 },
    veg_type: { type: String, enum: ["veg", "egg", "nonveg"], required: true },
    jain_friendly: { type: Boolean, required: true },
    spice_level: { type: Number, required: true },
    allergens: { type: [String], default: [] },
    prep_minutes: { type: Number, required: true },
  },
  { _id: false }
);

const CartSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
    restaurantId: { type: String, default: null },
    restaurantName: { type: String, default: null },
    items: { type: [CartItemSchema], default: [] },
    // Optimistic Concurrency Control version — incremented on every mutation
    version: { type: Number, default: 1, min: 1 },
  },
  { timestamps: true }
);

export const Cart = mongoose.model("Cart", CartSchema);
