import mongoose from "mongoose";

const AddressSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true },
    line: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    isDefault: { type: Boolean, default: false },
  },
  { _id: true }
);

const UserSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    name: { type: String, required: true, trim: true, default: "Twiggy User" },
    isEvalUser: { type: Boolean, default: false, index: true },
    diet: {
      type: String,
      enum: ["veg", "nonveg", "jain", "eggetarian"],
      default: "nonveg",
    },
    allergens: {
      type: [String],
      default: [],
    },
    city: { type: String, default: "Bengaluru", trim: true },
    budget: { type: Number, default: 500, min: 0 },
    addressText: { type: String, default: "City Center" },
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    addresses: { type: [AddressSchema], default: [] },
  },
  { timestamps: true }
);

UserSchema.methods.toSafeProfile = function () {
  return {
    id: this._id.toString(),
    email: this.email,
    name: this.name,
    isEvalUser: this.isEvalUser,
    diet: this.diet,
    allergens: this.allergens,
    city: this.city,
    budget: this.budget,
    addressText: this.addressText,
    lat: this.lat,
    lng: this.lng,
    addresses: this.addresses,
    createdAt: this.createdAt,
  };
};

export const User = mongoose.model("User", UserSchema);
