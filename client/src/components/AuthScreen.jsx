import React, { useState } from "react";
import { Sparkles, ShieldCheck, UtensilsCrossed } from "lucide-react";
import { api, setToken } from "../api.js";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const ALLERGENS = ["peanut", "dairy", "gluten", "shellfish", "soy", "egg", "tree_nut"];

export default function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [diet, setDiet] = useState("veg");
  const [city, setCity] = useState("Bengaluru");
  const [budget, setBudget] = useState(500);
  const [allergens, setAllergens] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const toggleAllergen = (item) => {
    setAllergens((prev) => (prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data =
        mode === "login"
          ? await api.login({ email, password })
          : await api.register({
              email,
              password,
              name: name || undefined,
              diet,
              city,
              budget: Number(budget) || 500,
              allergens,
            });
      setToken(data.token);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemo = async () => {
    setError("");
    setLoading(true);
    try {
      const token = await api.createEvalDemoUser({
        diet: "veg",
        allergens: ["peanut"],
        city: "Bengaluru",
        budget: 500,
      });
      setToken(token);
      const { user } = await api.getMe();
      onAuthenticated(user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-shell">
        <div className="auth-hero">
          <div className="brand-mark large">
            <Sparkles size={24} />
          </div>
          <h1>Twiggy Genie</h1>
          <p className="auth-tagline">Your AI Food Ordering Assistant — powered by MCP & Gemini.</p>
          <div className="auth-highlights">
            <div>
              <ShieldCheck size={18} />
              <span>Hard diet &amp; allergen guardrails enforced in backend</span>
            </div>
            <div>
              <UtensilsCrossed size={18} />
              <span>120 restaurants &amp; 3,000 dishes across 6 Indian cities</span>
            </div>
          </div>
        </div>

        <div className="auth-card">
          <div className="auth-tabs">
            <button
              type="button"
              className={mode === "login" ? "active" : ""}
              onClick={() => setMode("login")}
            >
              Sign in
            </button>
            <button
              type="button"
              className={mode === "register" ? "active" : ""}
              onClick={() => setMode("register")}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="auth-form">
            {mode === "register" && (
              <label>
                <span>Name</span>
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Aarav Sharma" />
              </label>
            )}

            <label>
              <span>Email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </label>

            <label>
              <span>Password</span>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
              />
            </label>

            {mode === "register" && (
              <>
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
                  <input
                    type="number"
                    min={50}
                    step={50}
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                  />
                </label>

                <div className="allergen-picker">
                  <span>Allergens to exclude</span>
                  <div className="chip-row">
                    {ALLERGENS.map((a) => (
                      <button
                        type="button"
                        key={a}
                        className={`chip ${allergens.includes(a) ? "selected" : ""}`}
                        onClick={() => toggleAllergen(a)}
                      >
                        {a.replace("_", " ")}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {error && <div className="error-banner">{error}</div>}

            <button type="submit" className="btn-primary full" disabled={loading}>
              {loading ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}
            </button>

            <div className="auth-divider">or</div>

            <button type="button" className="btn-secondary full" onClick={handleQuickDemo} disabled={loading}>
              Try instant demo (Veg · No Peanut · Bengaluru)
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
