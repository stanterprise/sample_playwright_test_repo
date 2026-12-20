import { test, expect, addToCart, expectOk } from "../../support/e2e";
import { chaos } from "../../support/chaos";
import { buildAddress, cards, products } from "../../support/data";

// Faults are rolled on every attempt, so retries usually turn these into "flaky" results.
test.describe("Storefront under turbulence", {
  tag: "@flaky",
  annotation: { type: "chaos", description: "Random faults; retries normally recover" },
}, () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("the catalog loads while the API is slow", async ({ page, catalog }) => {
    if (chaos.roll("catalog API slower than the assertion timeout", 0.3)) {
      await page.route(/\/api\/products(\?|$)/, async route => {
        await new Promise(resolve => setTimeout(resolve, 7_000));
        await route.continue().catch(() => {});
      });
    }
    await catalog.goto();
    await expect(catalog.resultCount).toHaveText("12 products");
  });

  test("checkout survives payment gateway hiccups", async ({ page, api, checkout }) => {
    await addToCart(api, products.headlamp.id);
    if (chaos.roll("payment gateway 503", 0.25)) {
      await page.route("**/api/orders", route =>
        route.request().method() === "POST"
          ? route.fulfill({ status: 503, json: { error: "Payment gateway timeout" } })
          : route.continue());
    }
    await checkout.goto();
    await checkout.fillAddress(buildAddress());
    await checkout.pay(cards.valid);
    await checkout.placeOrder();
    await expect(page).toHaveURL(/\/orders\/ORD-\d+/);
  });

  test.describe("inventory snapshot", () => {
    let snapshot: { items: Array<{ name: string; stock: number }> };

    test.beforeAll(async ({ playwright }) => {
      const request = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
      const response = await request.get("/api/products", { headers: chaos.faultHeaders("inventory service 503 in beforeAll", 0.2) });
      await expectOk(response);
      snapshot = await response.json();
      await request.dispose();
    });

    test("low stock items are flagged", async ({ catalog }) => {
      const lowStock = snapshot.items.filter(p => p.stock > 0 && p.stock < 5);
      await catalog.goto();
      for (const product of lowStock) {
        await expect(catalog.card(product.name)).toContainText(`Only ${product.stock} left`);
      }
    });

    test("sold out items cannot be bought", async ({ catalog }) => {
      const soldOut = snapshot.items.filter(p => p.stock === 0);
      await catalog.goto();
      for (const product of soldOut) {
        await expect(catalog.card(product.name).getByRole("button")).toBeDisabled();
      }
    });
  });

  test.describe("with account cleanup", () => {
    test.afterEach(async ({ api }) => {
      const response = await api.delete("/api/me/data", { headers: chaos.faultHeaders("cleanup API 503 in afterEach", 0.15) });
      await expectOk(response);
    });

    test("cart totals add up", async ({ api, cart }) => {
      await addToCart(api, products.bottle.id, 2);
      await cart.goto();
      await expect(cart.subtotal).toShowAmount(products.bottle.price * 2);
    });
  });
});
