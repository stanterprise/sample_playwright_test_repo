import { test, expect, placeOrder } from "../../support/e2e";
import { chaos } from "../../support/chaos";
import { products } from "../../support/data";

// No retries: when a fault is rolled these tests fail outright, like a genuinely broken check.
test.describe("Known unstable checks", {
  tag: "@unstable",
  annotation: { type: "chaos", description: "Random faults without retries" },
}, () => {
  test.describe.configure({ retries: 0 });

  test("recommendations are personalised", async ({ page }) => {
    if (chaos.roll("recommendations service 500", 0.15)) {
      await page.route("**/api/recommendations", route => route.fulfill({ status: 500, json: { error: "model unavailable" } }));
    }
    await page.goto("/products");
    await expect(page.getByRole("list", { name: "Recommendations" }).getByRole("listitem")).toHaveCount(3);
  });

  test("order report export finishes quickly", async ({ page, api }) => {
    await placeOrder(api, [[products.headlamp.id, 1]]);
    if (chaos.roll("report export slower than 5 s", 0.1)) {
      await page.route("**/api/reports/orders.csv", route =>
        route.continue({ headers: { ...route.request().headers(), "x-simulate-latency": "8000" } }));
    }
    await page.goto("/orders");
    const download = page.waitForEvent("download", { timeout: 5_000 });
    await page.getByRole("link", { name: "Export CSV" }).click();
    expect((await download).suggestedFilename()).toMatch(/\.csv$/);
  });

  test("search answers within the latency budget", async ({ page, catalog }) => {
    if (chaos.roll("search latency spike", 0.1)) {
      await page.route(/\/api\/products\?/, route =>
        route.continue({ headers: { ...route.request().headers(), "x-simulate-latency": "2500" } }));
    }
    await catalog.goto();
    const started = Date.now();
    const response = page.waitForResponse(r => new URL(r.url()).searchParams.get("q") === "tent");
    await catalog.searchFor("tent");
    await response;
    expect(Date.now() - started, "search round trip in ms").toBeLessThan(1_500);
  });

  test("partial refund canary", {
    annotation: { type: "issue", description: "ACME-142: partial refunds drop the cents" },
  }, async ({ api }) => {
    test.fail(true, "ACME-142 is still open");
    // Occasionally the canary refunds a whole-dollar amount, which the bug does not
    // affect, so the expected failure turns into an unexpected pass.
    const amount = chaos.roll("canary picked a whole-dollar amount", 0.1) ? 1000 : 1050;
    const order = await placeOrder(api, [[products.headlamp.id, 1]]);
    const refund = await (await api.post(`/api/orders/${order.id}/refunds`, { data: { amount, reason: "Canary" } })).json();
    expect(refund.refunded).toBe(amount);
  });
});
