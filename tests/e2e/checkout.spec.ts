import { test, expect, addToCart } from "../support/e2e";
import { buildAddress, cards, products, EXPRESS_SHIPPING, STANDARD_SHIPPING } from "../support/data";

test.describe("Checkout", { tag: "@checkout" }, () => {
  test.beforeEach(async ({ api }) => {
    await addToCart(api, products.headlamp.id);
  });

  test("places an order end to end", {
    tag: ["@smoke", "@cross-browser"],
    annotation: { type: "feature", description: "Guest-free checkout with card payment" },
  }, async ({ page, cart, checkout, orderPage }) => {
    await test.step("Review the cart", async () => {
      await cart.goto();
      await expect(cart.row(products.headlamp.name)).toBeVisible();
      await page.getByRole("link", { name: "Proceed to checkout" }).click();
    });

    await test.step("Enter shipping and payment details", async () => {
      await checkout.fillAddress(buildAddress());
      await checkout.pay(cards.valid);
      await expect(checkout.total).toShowAmount(products.headlamp.price + STANDARD_SHIPPING);
    });

    await test.step("Confirm the order", async () => {
      await checkout.placeOrder();
      await expect(page).toHaveURL(/\/orders\/ORD-\d+\?placed=1$/);
      await expect(page.getByRole("status")).toHaveText("Thank you! Your order has been placed.");
      const orderId = new URL(page.url()).pathname.split("/").pop()!;
      expect(orderId).toBeOrderId();
      await expect(orderPage.status).toHaveText("confirmed");
      await expect(orderPage.total).toShowAmount(products.headlamp.price + STANDARD_SHIPPING);
    });
  });

  test("express shipping updates the order summary", async ({ checkout }) => {
    await checkout.goto();
    await expect(checkout.shipping).toShowAmount(STANDARD_SHIPPING);
    await checkout.chooseShipping("Express");
    await expect(checkout.shipping).toShowAmount(EXPRESS_SHIPPING);
    await expect(checkout.total).toShowAmount(products.headlamp.price + EXPRESS_SHIPPING);
  });

  test("orders over $100 ship for free", async ({ api, checkout }) => {
    await addToCart(api, products.trailShoes.id);
    await checkout.goto();
    await expect(checkout.shipping).toHaveText("Free");
    await expect(checkout.total).toShowAmount(products.headlamp.price + products.trailShoes.price);
  });

  test("a declined card keeps the shopper on checkout", async ({ page, checkout }) => {
    await checkout.goto();
    await checkout.fillAddress(buildAddress());
    await checkout.pay(cards.declined);
    await checkout.placeOrder();
    await expect(checkout.error).toHaveText("Card declined");
    await expect(page).toHaveURL(/\/checkout$/);
    await expect(checkout.placeOrderButton).toBeEnabled();
  });

  test("required fields block submission", async ({ page, checkout }) => {
    await checkout.goto();
    await checkout.placeOrder();
    const fullName = checkout.field("Full name");
    expect(await fullName.evaluate((input: HTMLInputElement) => input.validity.valueMissing)).toBe(true);
    await expect(fullName).toBeFocused();
    await expect(page).toHaveURL(/\/checkout$/);
  });

  test("the terms of service open in a new tab", async ({ page, checkout }) => {
    await checkout.goto();
    const popupPromise = page.waitForEvent("popup");
    await checkout.termsLink.click();
    const popup = await popupPromise;
    await expect(popup.getByRole("heading", { name: "Terms of service" })).toBeVisible();
    await popup.close();
    await expect(checkout.placeOrderButton).toBeVisible();
  });

  test.describe("international shoppers", () => {
    test.use({ shippingCountry: "GB" });

    test("ships to the configured country", async ({ page, api, checkout, shippingCountry }) => {
      await checkout.goto();
      await checkout.fillAddress(buildAddress({ country: shippingCountry }));
      await checkout.pay(cards.valid);
      await checkout.placeOrder();
      await expect(page).toHaveURL(/\/orders\/ORD-\d+/);
      const orderId = new URL(page.url()).pathname.split("/").pop()!;
      const order = await (await api.get(`/api/orders/${orderId}`)).json();
      expect(order.shipping).toMatchObject({ country: "GB", city: "London" });
    });
  });
});
