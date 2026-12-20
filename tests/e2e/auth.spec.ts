import { test, expect } from "../support/e2e";
import { customer } from "../support/data";

test.describe("Authentication", { tag: "@auth" }, () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("a customer signs in and lands on the catalog", { tag: ["@smoke", "@cross-browser"] }, async ({ page, loginPage }) => {
    await loginPage.goto();
    await loginPage.signIn(customer.email, customer.password);
    await expect(page).toHaveURL(/\/products$/);
    await expect(page.getByRole("heading", { name: "Products" })).toBeVisible();
  });

  test("protected pages redirect to sign-in and back", async ({ page, loginPage }) => {
    await page.goto("/orders");
    await expect(page).toHaveURL(/\/login\?next=%2Forders$/);
    await loginPage.signIn(customer.email, customer.password);
    await expect(page).toHaveURL(/\/orders$/);
  });

  const invalidCredentials = [
    { case: "an unknown email", email: "nobody@acme.test", password: customer.password },
    { case: "a wrong password", email: customer.email, password: "not-the-password" },
    { case: "a password in the wrong case", email: customer.email, password: customer.password.toUpperCase() },
  ];
  for (const credentials of invalidCredentials) {
    test(`rejects ${credentials.case}`, async ({ page, loginPage }) => {
      await loginPage.goto();
      await loginPage.signIn(credentials.email, credentials.password);
      await expect(loginPage.error).toHaveText("Invalid email or password");
      await expect(page).toHaveURL(/\/login$/);
    });
  }

  test("signing out ends the session", async ({ page, loginPage }) => {
    await loginPage.goto();
    await loginPage.signIn(customer.email, customer.password);
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto("/cart");
    await expect(page).toHaveURL(/\/login\?next=%2Fcart$/);
  });
});

test("customers cannot open the admin console", { tag: "@auth" }, async ({ page }) => {
  const response = await page.goto("/admin");
  expect(response?.status()).toBe(403);
  await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Admin" })).toHaveCount(0);
});
