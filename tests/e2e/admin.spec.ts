import { test, expect, createAccount } from "../support/e2e";
import { adminStorageState } from "../support/data";

test.describe("Administration", { tag: "@admin" }, () => {
  test.use({ storageState: adminStorageState });

  test("shows store statistics", async ({ page }) => {
    await page.goto("/admin");
    await expect(page.getByTestId("admin-stats")).toHaveText(/^\d+ users · \d+ orders · \$[\d,]+\.\d{2} revenue$/);
  });

  test("promotes a shopper to support", async ({ page, request }) => {
    const shopper = await createAccount(request, "promote");
    await page.goto("/admin");
    const row = page.getByRole("row").filter({ hasText: shopper.email });
    await row.getByRole("combobox", { name: `Role for ${shopper.name}` }).selectOption("support");
    await row.getByRole("button", { name: `Save role for ${shopper.name}` }).click();
    await expect(page.getByRole("status")).toHaveText(`${shopper.name} is now support`);

    await page.reload();
    await expect(row.getByRole("combobox", { name: `Role for ${shopper.name}` })).toHaveValue("support");
  });

  test("the users table has accessible headers", { tag: "@a11y" }, async ({ page }) => {
    await page.goto("/admin");
    await expect(page.getByRole("table").getByRole("row").first()).toMatchAriaSnapshot(`
      - row "Name Email Role Actions":
        - columnheader "Name"
        - columnheader "Email"
        - columnheader "Role"
        - columnheader "Actions"
    `);
  });
});
