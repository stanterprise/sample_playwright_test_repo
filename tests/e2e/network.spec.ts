import { test, expect, addToCart } from "../support/e2e";
import { products } from "../support/data";

const productsApi = /\/api\/products(\?|$)/;

test.describe("Network control", { tag: "@network" }, () => {
  test("renders a fully mocked catalog", async ({ page, catalog }) => {
    await page.route(productsApi, route => route.fulfill({
      json: { total: 1, items: [{ id: 99, sku: "ACM-9999", name: "Prototype Jetpack", category: "Labs", price: 99_999_900, stock: 1, rating: 5 }] },
    }));
    await catalog.goto();
    await expect(catalog.cardTitles).toHaveText(["Prototype Jetpack"]);
    await expect(catalog.card("Prototype Jetpack")).toContainText("$999,999.00");
    await expect(catalog.card("Prototype Jetpack")).toContainText("Only 1 left");
  });

  test("patches live API responses", async ({ page, catalog }) => {
    await page.route(productsApi, async route => {
      const response = await route.fetch();
      const body = await response.json();
      body.items = body.items.map((p: { price: number }) => ({ ...p, price: Math.round(p.price / 2) }));
      await route.fulfill({ response, json: body });
    });
    await catalog.goto();
    await expect(catalog.card(products.trailShoes.name)).toContainText("$64.50");
  });

  test("survives a slow backend", async ({ page, catalog }) => {
    test.slow(true, "The catalog API is deliberately delayed by 2 s");
    await page.route(productsApi, route => route.continue({ headers: { ...route.request().headers(), "x-simulate-latency": "2000" } }));
    const started = Date.now();
    await catalog.goto();
    await expect(catalog.resultCount).toHaveText("12 products", { timeout: 10_000 });
    expect(Date.now() - started).toBeGreaterThanOrEqual(2_000);
  });

  test("reports failures while offline", async ({ context, catalog }) => {
    await catalog.goto();
    await expect(catalog.cards).toHaveCount(12);
    await context.setOffline(true);
    await catalog.addToCart(products.bottle.name);
    await expect(catalog.toast).toBeVisible();
    await expect(catalog.toast).not.toHaveText(/added to cart/);
    await context.setOffline(false);
    await catalog.addToCart(products.bottle.name);
    await expect(catalog.toast).toHaveText(`${products.bottle.name} added to cart`);
  });

  test("tracks the API calls a page makes", async ({ page, catalog }) => {
    const calls: string[] = [];
    page.on("request", request => {
      const url = new URL(request.url());
      if (url.pathname.startsWith("/api/")) calls.push(`${request.method()} ${url.pathname}`);
    });
    await catalog.goto();
    await expect(catalog.cards).toHaveCount(12);
    await expect.poll(() => calls.toSorted()).toEqual(["GET /api/cart", "GET /api/products", "GET /api/recommendations"]);
  });

  test("an init script replaces the confirm dialog", async ({ page, api, cart }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { confirmCalls: string[] };
      w.confirmCalls = [];
      window.confirm = message => {
        w.confirmCalls.push(String(message));
        return true;
      };
    });
    await addToCart(api, products.headlamp.id);
    await cart.goto();
    await cart.remove(products.headlamp.name).click();
    await expect(cart.empty).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { confirmCalls: string[] }).confirmCalls)).toEqual([
      `Remove ${products.headlamp.name} from your cart?`,
    ]);
  });
});
