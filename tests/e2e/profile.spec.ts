import path from "node:path";
import { test, expect } from "../support/e2e";

const largeImage = path.join(__dirname, "../fixtures/spaces-mosaic.png");

test.describe("Profile", { tag: "@profile" }, () => {
  test.describe("profile photo", () => {
    test("uploads a PNG and shows a preview", async ({ page }) => {
      await page.goto("/profile");
      const png = await page.getByRole("heading", { name: "Profile", exact: true }).screenshot();
      await page.getByLabel("Upload profile photo").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: png });
      await expect(page.locator("#avatar-result")).toHaveText(/^Uploaded me\.png \(\d+\.\d KB\)$/);
      await expect(page.getByRole("img", { name: "Profile photo preview" })).toBeVisible();
    });

    test("rejects files that are not images", async ({ page }) => {
      await page.goto("/profile");
      await page.getByLabel("Upload profile photo").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
      await expect(page.getByRole("alert")).toHaveText("Profile photos must be PNG, JPEG or WebP");
    });

    test("rejects images larger than 1 MB", async ({ page }) => {
      await page.goto("/profile");
      await page.getByLabel("Upload profile photo").setInputFiles(largeImage);
      await expect(page.getByRole("alert")).toHaveText("File is larger than 1 MB");
    });
  });

  test.describe("nearest store", () => {
    test.use({ geolocation: { latitude: 51.5074, longitude: -0.1278 }, permissions: ["geolocation"] });

    test("uses the browser location", async ({ page, context }) => {
      await page.goto("/profile");
      await page.getByRole("button", { name: "Find nearest store" }).click();
      await expect(page.locator("#store-result")).toHaveText("Nearest store: London");

      await context.setGeolocation({ latitude: 52.52, longitude: 13.405 });
      await page.getByRole("button", { name: "Find nearest store" }).click();
      await expect(page.locator("#store-result")).toHaveText("Nearest store: Berlin");
    });
  });

  test.describe("nearest store without permission", () => {
    test.use({ permissions: [] });

    test("explains that location access was denied", async ({ page, context }) => {
      await context.clearPermissions();
      await page.goto("/profile");
      await page.getByRole("button", { name: "Find nearest store" }).click();
      await expect(page.locator("#store-result")).toHaveText("Location access was denied", { timeout: 10_000 });
    });
  });

  test("copies the referral code to the clipboard", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "Clipboard permissions can only be granted in Chromium");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/profile");
    const code = await page.locator("#referral").textContent();
    await page.getByRole("button", { name: "Copy referral code" }).click();
    await expect(page.getByRole("status")).toHaveText("Referral code copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);
  });

  test("favorite categories can be reordered by drag and drop", async ({ page }) => {
    await page.goto("/profile");
    const favorites = page.getByRole("list", { name: "Favorite categories" }).getByRole("listitem");
    await expect(favorites).toHaveText(["Footwear", "Apparel", "Camping", "Accessories"]);
    await favorites.filter({ hasText: "Camping" }).dragTo(favorites.filter({ hasText: "Footwear" }));
    await expect(favorites).toHaveText(["Camping", "Footwear", "Apparel", "Accessories"]);
  });

  test.describe("localisation", () => {
    test.use({ locale: "de-DE", timezoneId: "Asia/Tokyo" });

    test("renders local time in the shopper's timezone and language", async ({ page }) => {
      await page.clock.setFixedTime(new Date("2025-03-01T10:30:00Z"));
      await page.goto("/profile");
      await expect(page.getByTestId("timezone")).toHaveText("Asia/Tokyo");
      await expect(page.getByTestId("language")).toHaveText("de-DE");
      await expect(page.getByTestId("local-time")).toHaveText("19:30");
    });
  });

  test("warns before the session expires", { tag: "@clock" }, async ({ page }) => {
    await page.clock.install();
    await page.goto("/profile");
    const banner = page.getByText("Your session is about to expire.");
    await expect(banner).toBeHidden();
    await page.clock.fastForward("13:00");
    await expect(banner).toBeHidden();
    await page.clock.fastForward("01:01");
    await expect(banner).toBeVisible();
    await page.getByRole("button", { name: "Stay signed in" }).click();
    await expect(banner).toBeHidden();
    await expect(page.getByRole("status")).toHaveText("Session extended");
  });
});
