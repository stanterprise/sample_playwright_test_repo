import { test, expect } from "../support/e2e";
import { products } from "../support/data";

test.describe("Mobile layout", { tag: "@mobile" }, () => {
  test("navigation collapses behind a menu button", async ({ page, isMobile }) => {
    expect(isMobile, "this suite runs on a mobile device profile").toBe(true);
    await page.goto("/products");
    const menu = page.getByRole("button", { name: "Menu" });
    const orders = page.getByRole("link", { name: "Orders" });
    await expect(orders).toBeHidden();
    await expect(menu).toHaveAttribute("aria-expanded", "false");

    await menu.tap();
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    await orders.tap();
    await expect(page).toHaveURL(/\/orders$/);
  });

  test("shoppers add to cart with a tap", async ({ catalog }) => {
    await catalog.goto();
    await catalog.card(products.campStove.name).getByRole("button").tap();
    await expect(catalog.toast).toHaveText(`${products.campStove.name} added to cart`);
  });
});
