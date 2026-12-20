import { test, expect } from "../support/fixtures";
import { chaos } from "../support/chaos";

test.describe("API resilience", { tag: "@api" }, () => {
  test("a polling client rides out intermittent 503s", async ({ request }) => {
    let attempts = 0;
    await expect(async () => {
      attempts += 1;
      const response = await request.get("/api/products", { headers: { "x-simulate-fault": "0.3" } });
      expect(response.status()).toBe(200);
    }).toPass({ intervals: [50, 100, 200], timeout: 10_000 });
    test.info().annotations.push({ type: "attempts", description: String(attempts) });
  });

  test("client timeouts are reported", async ({ request }) => {
    await expect(request.get("/api/health", { headers: { "x-simulate-latency": "2000" }, timeout: 500 })).rejects.toThrow(/Timeout 500ms exceeded/);
  });

  test("latency stays observable", async ({ request }) => {
    const started = Date.now();
    await expect(await request.get("/api/health", { headers: { "x-simulate-latency": "300" } })).toBeOK();
    expect(Date.now() - started).toBeGreaterThanOrEqual(300);
  });

  test("the inventory API answers on the first try", { tag: "@flaky" }, async ({ request }) => {
    const response = await request.get("/api/products", { headers: chaos.faultHeaders("inventory API 503", 0.25) });
    await expect(response).toBeOK();
  });
});
