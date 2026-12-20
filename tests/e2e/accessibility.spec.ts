import { test, expect } from "../support/e2e";
import { customer } from "../support/data";

test.describe("Accessibility", { tag: ["@a11y", "@cross-browser"] }, () => {
  test.describe("signed out", () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test("the sign-in form exposes labelled controls", async ({ page }) => {
      await page.goto("/login");
      await expect(page.getByRole("main")).toMatchAriaSnapshot(`
        - heading "Sign in" [level=1]
        - textbox "Email"
        - textbox "Password"
        - button "Sign in"
      `);
    });

    test("keyboard users can sign in", async ({ page }) => {
      await page.goto("/login");
      await page.getByLabel("Email").focus();
      await page.keyboard.type(customer.email);
      await page.keyboard.press("Tab");
      await expect(page.getByLabel("Password")).toBeFocused();
      await page.keyboard.type(customer.password);
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/products$/);
    });
  });

  test("the main navigation is a labelled landmark", async ({ page }) => {
    await page.goto("/products");
    await expect(page.getByRole("navigation", { name: "Main" })).toMatchAriaSnapshot(`
      - navigation "Main":
        - link "Products"
        - link /Cart \\d+/
        - link "Orders"
        - link "Profile"
        - button "Sign out"
    `);
  });

  test("status messages are announced politely", async ({ page }) => {
    await page.goto("/products");
    await expect(page.getByRole("status")).toHaveAttribute("aria-live", "polite");
  });
});
