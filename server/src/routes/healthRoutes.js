import { Router } from "express";
import { getDbHealth } from "../config/db.js";
import { catalogCache } from "../lib/cache.js";
import { geminiBreaker, mcpBreaker } from "../lib/circuitBreaker.js";
import { getMetricsSnapshot } from "../lib/metrics.js";

const router = Router();

router.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "twiggy-genie-api", time: new Date().toISOString() });
});

router.get("/ready", (_req, res) => {
  const db = getDbHealth();
  const ready = db.ok;
  res.status(ready ? 200 : 503).json({ ready, db });
});

router.get("/api/metrics", (_req, res) => {
  res.json(
    getMetricsSnapshot({
      cacheStats: catalogCache.stats(),
      breakers: [geminiBreaker.stats(), mcpBreaker.stats()],
    })
  );
});

export default router;
