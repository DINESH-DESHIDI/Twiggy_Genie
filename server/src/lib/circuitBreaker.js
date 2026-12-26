// Circuit Breaker + Timeout + Retry with jitter for external calls (Gemini / MCP)
export class CircuitBreaker {
  constructor({ name = "external", failureThreshold = 5, resetTimeoutMs = 30_000 } = {}) {
    this.name = name;
    this.failureThreshold = failureThreshold;
    this.resetTimeoutMs = resetTimeoutMs;
    this.state = "CLOSED"; // CLOSED | OPEN | HALF_OPEN
    this.failures = 0;
    this.lastFailureAt = null;
    this.successes = 0;
  }

  async execute(fn, { timeoutMs = 20_000 } = {}) {
    if (this.state === "OPEN") {
      const elapsed = Date.now() - this.lastFailureAt;
      if (elapsed >= this.resetTimeoutMs) {
        this.state = "HALF_OPEN";
      } else {
        const err = new Error(`Circuit breaker "${this.name}" is OPEN; try again later.`);
        err.statusCode = 503;
        err.code = "CIRCUIT_OPEN";
        throw err;
      }
    }

    try {
      const result = await withTimeout(fn(), timeoutMs, `${this.name} timed out after ${timeoutMs}ms`);
      this.failures = 0;
      this.successes++;
      if (this.state === "HALF_OPEN") this.state = "CLOSED";
      return result;
    } catch (err) {
      this.failures++;
      this.lastFailureAt = Date.now();
      if (this.failures >= this.failureThreshold) {
        this.state = "OPEN";
      }
      throw err;
    }
  }

  stats() {
    return {
      name: this.name,
      state: this.state,
      failures: this.failures,
      successes: this.successes,
      failureThreshold: this.failureThreshold,
    };
  }
}

export async function withTimeout(promise, ms, message = "Operation timed out") {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error(message);
          err.statusCode = 504;
          err.code = "TIMEOUT";
          reject(err);
        }, ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function retryWithBackoff(fn, { retries = 2, baseDelayMs = 300 } = {}) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (i === retries) break;
      const jitter = Math.floor(Math.random() * 150);
      await new Promise((r) => setTimeout(r, baseDelayMs * 2 ** i + jitter));
    }
  }
  throw lastErr;
}

export const geminiBreaker = new CircuitBreaker({ name: "gemini", failureThreshold: 5, resetTimeoutMs: 25_000 });
export const mcpBreaker = new CircuitBreaker({ name: "mcp", failureThreshold: 6, resetTimeoutMs: 15_000 });
