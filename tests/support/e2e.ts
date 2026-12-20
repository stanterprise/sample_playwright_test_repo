import { test as base, expect } from "./fixtures";
import { LoginPage } from "./pages/LoginPage";
import { CatalogPage } from "./pages/CatalogPage";
import { CartPage } from "./pages/CartPage";
import { CheckoutPage } from "./pages/CheckoutPage";
import { OrderPage } from "./pages/OrderPage";

export { expect };
export * from "./fixtures";

type PageFixtures = {
  loginPage: LoginPage;
  catalog: CatalogPage;
  cart: CartPage;
  checkout: CheckoutPage;
  orderPage: OrderPage;
  pageErrors: string[];
};

export const test = base.extend<PageFixtures>({
  loginPage: async ({ page }, use) => use(new LoginPage(page)),
  catalog: async ({ page }, use) => use(new CatalogPage(page)),
  cart: async ({ page }, use) => use(new CartPage(page)),
  checkout: async ({ page }, use) => use(new CheckoutPage(page)),
  orderPage: async ({ page }, use) => use(new OrderPage(page)),

  // Attaches browser console errors and fails the test on uncaught page exceptions.
  pageErrors: [
    async ({ page }, use, testInfo) => {
      const errors: string[] = [];
      const consoleErrors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      page.on("console", message => {
        if (message.type() === "error") consoleErrors.push(message.text());
      });
      await use(errors);
      if (consoleErrors.length) {
        await testInfo.attach("browser-console-errors.txt", { body: consoleErrors.join("\n"), contentType: "text/plain" });
      }
      expect(errors, "uncaught exceptions in the page").toEqual([]);
    },
    { auto: true },
  ],
});
