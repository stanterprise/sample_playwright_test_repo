import { test, expect, addToCart, placeOrder } from "../support/fixtures";
import { buildAddress, cards, products, STANDARD_SHIPPING } from "../support/data";

test.describe("Cart API", { tag: "@api" }, () => {
  test("adds, updates and removes items", async ({ api }) => {
    await addToCart(api, products.headlamp.id, 2);
    let cart = await (await api.patch(`/api/cart/items/${products.headlamp.id}`, { data: { quantity: 3 } })).json();
    expect(cart).toMatchObject({ count: 3, subtotal: products.headlamp.price * 3 });
    cart = await (await api.delete(`/api/cart/items/${products.headlamp.id}`)).json();
    expect(cart).toEqual({ items: [], count: 0, subtotal: 0 });
  });

  const stockConflicts = [
    { product: products.rainJacket, quantity: 1 },
    { product: products.hikingBoots, quantity: 4 },
  ];
  for (const { product, quantity } of stockConflicts) {
    test(`refuses ${quantity} × ${product.sku} beyond stock`, async ({ api }) => {
      const response = await api.post("/api/cart/items", { data: { productId: product.id, quantity } });
      expect(response.status()).toBe(409);
    });
  }

  test("imports CSV rows", async ({ api }) => {
    const response = await api.post("/api/cart/import", { data: { csv: `sku,quantity\n${products.bottle.sku},2` } });
    expect(await response.json()).toMatchObject({ imported: 1, cart: { count: 2 } });
  });
});

test.describe("Orders API", { tag: "@api" }, () => {
  const invalidOrders = [
    { case: "an empty cart", seed: false, body: { shipping: buildAddress(), card: cards.valid }, status: 422 },
    { case: "a missing city", seed: true, body: { shipping: buildAddress({ city: "" }), card: cards.valid }, status: 422 },
    { case: "a short card number", seed: true, body: { shipping: buildAddress(), card: "4242" }, status: 422 },
    { case: "a declined card", seed: true, body: { shipping: buildAddress(), card: cards.declined }, status: 402 },
  ];
  for (const { case: name, seed, body, status } of invalidOrders) {
    test(`rejects an order with ${name}`, async ({ api }) => {
      if (seed) await addToCart(api, products.headlamp.id);
      expect((await api.post("/api/orders", { data: body })).status()).toBe(status);
    });
  }

  test("creates an order and empties the cart", { tag: "@smoke" }, async ({ api }) => {
    const order = await placeOrder(api, [[products.headlamp.id, 1]]);
    expect(order.id).toBeOrderId();
    expect(order.total).toBe(products.headlamp.price + STANDARD_SHIPPING);
    expect((await (await api.get("/api/cart")).json()).count).toBe(0);
  });

  test("full refunds are exact", async ({ api }) => {
    const order = await placeOrder(api, [[products.headlamp.id, 1]]);
    const refunded = await (await api.post(`/api/orders/${order.id}/refunds`, { data: { amount: order.total, reason: "Return" } })).json();
    expect(refunded).toMatchObject({ status: "refunded", refundable: 0 });
  });

  test("partial refunds are exact", {
    annotation: { type: "issue", description: "ACME-142: partial refunds drop the cents" },
  }, async ({ api }) => {
    test.fail(true, "ACME-142");
    const order = await placeOrder(api, [[products.headlamp.id, 1]]);
    const refunded = await (await api.post(`/api/orders/${order.id}/refunds`, { data: { amount: 1050, reason: "Damaged" } })).json();
    expect(refunded.refunded).toBe(1050);
  });

  test("exports orders as a CSV attachment", async ({ api }) => {
    await placeOrder(api, [[products.headlamp.id, 1]]);
    const response = await api.get("/api/reports/orders.csv");
    expect(response.headers()["content-disposition"]).toMatch(/^attachment; filename="orders-\d{4}-\d{2}-\d{2}\.csv"$/);
    expect((await response.text()).split("\n")[0]).toBe("order_id,created_at,status,total");
  });
});
