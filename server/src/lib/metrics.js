// Lightweight in-memory metrics for observability (/api/metrics)
const startedAt = Date.now();
const counters = {
  requestsTotal: 0,
  requestsError: 0,
  ordersPlaced: 0,
  ordersCancelled: 0,
  guardrailDenials: 0,
  allergenDenials: 0,
  dietDenials: 0,
  confirmationDenials: 0,
  mcpToolCalls: 0,
  chatStreams: 0,
  injectionWarnings: 0,
};

const latenciesMs = [];
const MAX_LATENCY_SAMPLES = 500;

export function inc(key, by = 1) {
  counters[key] = (counters[key] || 0) + by;
}

export function recordLatency(ms) {
  latenciesMs.push(ms);
  if (latenciesMs.length > MAX_LATENCY_SAMPLES) latenciesMs.shift();
}

function percentile(arr, p) {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Number(sorted[idx].toFixed(1));
}

export function getMetricsSnapshot({ cacheStats, breakers } = {}) {
  const avg = latenciesMs.length
    ? Number((latenciesMs.reduce((a, b) => a + b, 0) / latenciesMs.length).toFixed(1))
    : 0;

  return {
    uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
    counters: { ...counters },
    latencyMs: {
      avg,
      p50: percentile(latenciesMs, 50),
      p95: percentile(latenciesMs, 95),
      samples: latenciesMs.length,
    },
    cache: cacheStats || null,
    circuitBreakers: breakers || null,
  };
}
