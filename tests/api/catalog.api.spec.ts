import { test, expect } from "../support/fixtures";
import { products } from "../support/data";

test.describe("Catalog API", { tag: "@api" }, () => {
  test(
    "lists products with a stable schema",
    { tag: ["@smoke", "@observer_demo"] },
    async ({ request }) => {
      const response = await request.get("/api/products");
      await expect(response).toBeOK();
      expect(response.headers()["content-type"]).toContain("application/json");
      const { total, items } = await response.json();
      expect(total).toBe(12);
      expect(items[0]).toEqual({
        id: expect.any(Number),
        sku: expect.stringMatching(/^ACM-\d{4}$/),
        name: expect.any(String),
        category: expect.any(String),
        price: expect.any(Number),
        stock: expect.any(Number),
        rating: expect.any(Number),
        description: expect.any(String),
      });
    },
  );

  const sorts = [
    { sort: "price-asc", key: "price", direction: 1 },
    { sort: "price-desc", key: "price", direction: -1 },
    { sort: "rating", key: "rating", direction: -1 },
  ] as const;
  for (const { sort, key, direction } of sorts) {
    test(`sorts by ${sort}`, async ({ request }) => {
      const { items } = await (await request.get("/api/products", { params: { sort } })).json();
      const values = items.map((item: Record<string, number>) => item[key]);
      expect(values).toEqual([...values].sort((a, b) => (a - b) * direction));
    });
  }

  test("filters by category and query", async ({ request }) => {
    const { items } = await (await request.get("/api/products", { params: { category: "Apparel", q: "jacket" } })).json();
    expect(items.map((item: { sku: string }) => item.sku)).toEqual([products.rainJacket.sku]);
  });

  test("unknown products return 404", async ({ request }) => {
    const response = await request.get("/api/products/404");
    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ error: "Product not found" });
  });

  test("reviews need at least ten characters", async ({ api }) => {
    const response = await api.post(`/api/products/${products.bottle.id}/reviews`, { data: { rating: 5, text: "Great" } });
    expect(response.status()).toBe(422);
  });

  test("finds the nearest store", async ({ request }) => {
    const store = await (await request.get("/api/stores/nearest", { params: { lat: 43.7, lon: -79.4 } })).json();
    expect(store.city).toBe("Toronto");
  });
});
