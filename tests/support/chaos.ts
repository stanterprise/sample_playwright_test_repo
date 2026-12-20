import { test } from "@playwright/test";

/**
 * Random fault injection for the demo data set. Every attempt rolls again, so
 * retries usually recover @flaky tests while @unstable tests fail outright.
 * CHAOS=off disables injection; CHAOS_RATE scales every probability.
 */
export const chaos = {
  enabled: process.env.CHAOS !== "off",
  rate: Number(process.env.CHAOS_RATE ?? "1"),

  roll(fault: string, probability: number): boolean {
    if (!this.enabled) return false;
    const p = Math.min(1, Math.max(0, probability * this.rate));
    const hit = Math.random() < p;
    if (hit) test.info().annotations.push({ type: "chaos", description: `${fault} (p=${p.toFixed(2)})` });
    return hit;
  },

  /** Request headers that make the Acme API fail with a 503 when the roll hits. */
  faultHeaders(fault: string, probability: number): Record<string, string> {
    return this.roll(fault, probability) ? { "x-simulate-fault": "1" } : {};
  },
};
