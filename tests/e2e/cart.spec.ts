import { test, expect, addToCart } from "../support/e2e";
import { products } from "../support/data";

test.describe("Cart", { tag: "@cart" }, () => {
  test("adding an item updates the badge and confirms with a toast", { tag: ["@smoke", "@cross-browser"] }, async ({ catalog }) => {
    await catalog.goto();
    await catalog.addToCart(products.headlamp.name);
    await expect(catalog.toast).toHaveText(`${products.headlamp.name} added to cart`);
    await expect(catalog.cartCount).toHaveText("1");
  });

  test("changing the quantity recalculates the subtotal", async ({ api, cart }) => {
    await addToCart(api, products.headlamp.id);
    await cart.goto();
    await expect(cart.subtotal).toShowAmount(products.headlamp.price);
    await cart.quantity(products.headlamp.name).fill("3");
    await cart.quantity(products.headlamp.name).press("Tab");
    await expect(cart.subtotal).toShowAmount(products.headlamp.price * 3);
  });

  test("cannot add more than the available stock", async ({ api, catalog }) => {
    await addToCart(api, products.hikingBoots.id, products.hikingBoots.stock);
    await catalog.goto();
    await catalog.addToCart(products.hikingBoots.name);
    await expect(catalog.toast).toHaveText(`Only 3 of ${products.hikingBoots.name} left in stock`);
  });

  test("removing an item asks for confirmation", async ({ page, api, cart }) => {
    await addToCart(api, products.bottle.id);
    await cart.goto();

    page.once("dialog", dialog => {
      expect(dialog.type()).toBe("confirm");
      expect(dialog.message()).toBe(`Remove ${products.bottle.name} from your cart?`);
      void dialog.dismiss();
    });
    await cart.remove(products.bottle.name).click();
    await expect(cart.row(products.bottle.name)).toBeVisible();

    page.once("dialog", dialog => void dialog.accept());
    await cart.remove(products.bottle.name).click();
    await expect(cart.empty).toBeVisible();
  });

  test("imports a cart from a CSV file", async ({ cart }, testInfo) => {
    const csv = `sku,quantity\n${products.headlamp.sku},2\n${products.bottle.sku},1\n`;
    await testInfo.attach("restock.csv", { body: csv, contentType: "text/csv" });
    await cart.goto();
    await cart.importCsv("restock.csv", csv);
    await expect(cart.importResult).toHaveText("Imported 2 items from restock.csv");
    await expect(cart.rows).toHaveCount(2);
    await expect(cart.subtotal).toShowAmount(products.headlamp.price * 2 + products.bottle.price);
  });

  test("rejects a CSV without the expected header", async ({ cart }) => {
    await cart.goto();
    await cart.importCsv("broken.csv", "product;qty\nACM-1008;2\n");
    await expect(cart.importResult).toHaveText("Import failed: CSV header must be: sku,quantity");
    await expect(cart.empty).toBeVisible();
  });
});
