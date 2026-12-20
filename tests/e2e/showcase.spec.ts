import path from "node:path";
import { test, expect, placeOrder } from "../support/e2e";
import { products } from "../support/data";

// Demonstrates Playwright outcomes and metadata as they appear in Observer.
test.describe("Release readiness", {
  tag: "@showcase",
  annotation: { type: "owner", description: "storefront-team" },
}, () => {
  test.skip("gift cards can be redeemed at checkout", async () => {
    // Statically skipped until gift cards ship.
  });

  test.fixme("loyalty points are shown on the profile", {
    annotation: { type: "issue", description: "ACME-201: loyalty programme not implemented" },
  }, async ({ page }) => {
    await page.goto("/profile");
    await expect(page.getByText("Loyalty points")).toBeVisible();
  });

  test("Apple Pay is offered in Safari", async ({ page, browserName }) => {
    test.skip(browserName !== "webkit", "Apple Pay is only available in Safari");
    await page.goto("/checkout");
    await expect(page.getByRole("button", { name: "Apple Pay" })).toBeVisible();
  });

  test("the catalog payload stays within budget", {
    annotation: { type: "budget", description: "products API ≤ 16 KB" },
  }, async ({ api }) => {
    const body = await (await api.get("/api/products")).body();
    test.info().annotations.push({ type: "payload-bytes", description: String(body.length) });
    expect(body.length).toBeLessThanOrEqual(16 * 1024);
  });

  test("product records are complete", async ({ api }) => {
    const { items } = await (await api.get("/api/products")).json();
    for (const product of items) {
      expect.soft(product.sku, `${product.name} SKU`).toMatch(/^ACM-\d{4}$/);
      expect.soft(product.price, `${product.name} price`).toBeGreaterThan(0);
      expect.soft(product.rating, `${product.name} rating`).toBeLessThanOrEqual(5);
      expect.soft(product.description, `${product.name} description`).toContain("warranty");
    }
  });

  test("orders settle eventually", async ({ api }) => {
    const order = await placeOrder(api, [[products.bottle.id, 1]]);
    await expect(async () => {
      const current = await (await api.get(`/api/orders/${order.id}`)).json();
      expect(current.status).toBe("confirmed");
    }).toPass({ intervals: [250, 500], timeout: 5_000 });
  });

  test("a richly reported purchase", { tag: "@steps" }, async ({ page, api, catalog }, testInfo) => {
    await test.step("Browse", async () => {
      await test.step("Open the catalog", () => catalog.goto());
      await test.step("Filter to accessories", async () => {
        await catalog.category.selectOption("Accessories");
        await expect(catalog.cards).toHaveCount(3);
      });
    });

    await test.step.skip("Apply a coupon (feature flag off)", async () => {
      await page.getByLabel("Coupon").fill("SPRING25");
    });

    await test.step("Add to cart", async () => {
      await catalog.addToCart(products.headlamp.name);
      await expect(catalog.cartCount).toHaveText("1");
    }, { timeout: 10_000 });

    await test.step("Capture evidence", async () => {
      const cart = await (await api.get("/api/cart")).json();
      await testInfo.attach("cart.json", { body: JSON.stringify(cart, null, 2), contentType: "application/json" });
      await testInfo.attach("catalog.png", { body: await page.screenshot(), contentType: "image/png" });
      await testInfo.attach("notes.txt", { body: `Cart subtotal: ${cart.subtotal} cents`, contentType: "text/plain" });
    });

    // Attachments of 100 KiB or more are stored in Observer object storage rather than inline.
    await test.step("Archive large artifacts", async () => {
      await testInfo.attach("store-mosaic.png", { path: path.join(__dirname, "../fixtures/spaces-mosaic.png"), contentType: "image/png" });
      const line = "2025-01-01T00:00:00Z INFO storefront request served in 42ms\n";
      await testInfo.attach("storefront.log", { body: line.repeat(Math.ceil(128 * 1024 / line.length)), contentType: "text/plain" });
    });
  });
});
