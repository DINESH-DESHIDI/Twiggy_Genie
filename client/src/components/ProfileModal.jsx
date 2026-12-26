import React, { useState } from "react";
import { X } from "lucide-react";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const ALLERGENS = ["peanut", "dairy", "gluten", "shellfish", "soy", "egg", "tree_nut"];

export default function ProfileModal({ user, onSave, onClose }) {
  const [name, setName] = useState(user?.name || "");
  const [diet, setDiet] = useState(user?.diet || "veg");
  const [city, setCity] = useState(user?.city || "Bengaluru");
  const [budget, setBudget] = useState(user?.budget ?? 500);
  const [addressText, setAddressText] = useState(user?.addressText || "");
  const [allergens, setAllergens] = useState(user?.allergens || []);
  const [saving, setSaving] = useState(false);

  const toggleAllergen = (a) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({ name, diet, city, budget: Number(budget) || 500, addressText, allergens });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Dietary Profile &amp; Preferences</h3>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          <label>
            <span>Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <div className="form-row">
            <label>
              <span>Diet</span>
              <select value={diet} onChange={(e) => setDiet(e.target.value)}>
                <option value="veg">Vegetarian</option>
                <option value="jain">Jain</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="nonveg">Non-Veg</option>
              </select>
            </label>
            <label>
              <span>City</span>
              <select value={city} onChange={(e) => setCity(e.target.value)}>
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            <span>Default Budget (₹)</span>
            <input type="number" min={50} step={50} value={budget} onChange={(e) => setBudget(e.target.value)} />
          </label>
          <label>
            <span>Delivery Address</span>
            <input value={addressText} onChange={(e) => setAddressText(e.target.value)} placeholder="Street, area, landmark" />
          </label>
          <div className="allergen-picker">
            <span>Allergens to strictly block</span>
            <div className="chip-row">
              {ALLERGENS.map((a) => (
                <button
                  key={a}
                  type="button"
                  className={`chip ${allergens.includes(a) ? "selected" : ""}`}
                  onClick={() => toggleAllergen(a)}
                >
                  {a.replace("_", " ")}
                </button>
              ))}
            </div>
          </div>
          <button type="submit" className="btn-primary full" disabled={saving}>
            {saving ? "Saving..." : "Save preferences"}
          </button>
        </form>
      </div>
    </div>
  );
}
