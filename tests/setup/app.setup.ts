import { test as setup, expect } from "@playwright/test";
import { admin, adminStorageState } from "../support/data";

setup("Acme Shop is healthy", async ({ request }) => {
  const response = await request.get("/api/health");
  await expect(response).toBeOK();
  expect(await response.json()).toMatchObject({ status: "ok", products: 12 });
});

setup("authenticate the admin through the UI", async ({ page }) => {
  await page.goto("/login?next=/admin");
  await page.getByLabel("Email").fill(admin.email);
  await page.getByLabel("Password").fill(admin.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Administration" })).toBeVisible();
  await page.context().storageState({ path: adminStorageState });
});
