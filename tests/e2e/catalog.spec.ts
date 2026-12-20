import { test, expect } from "../support/e2e";
import { products } from "../support/data";

test.describe("Catalog", { tag: "@catalog" }, () => {
  test.beforeEach(async ({ catalog }) => {
    await catalog.goto();
  });

  test("lists the full catalog", { tag: "@smoke" }, async ({ catalog }) => {
    await expect(catalog.resultCount).toHaveText("12 products");
    await expect(catalog.cards).toHaveCount(12);
  });

  const searches = [
    { query: "boots", expected: [products.hikingBoots.name] },
    { query: products.headlamp.sku, expected: [products.headlamp.name] },
    { query: "insulated", expected: [products.rainJacket.name, products.bottle.name] },
  ];
  for (const { query, expected } of searches) {
    test(`search for "${query}" finds ${expected.length} product(s)`, { tag: "@cross-browser" }, async ({ page, catalog }) => {
      const response = page.waitForResponse(r => r.url().includes("/api/products?") && new URL(r.url()).searchParams.get("q") === query);
      await catalog.searchFor(query);
      expect((await response).ok()).toBe(true);
      await expect(catalog.cardTitles).toHaveText(expected);
    });
  }

  test("explains when nothing matches", async ({ catalog }) => {
    await catalog.searchFor("flux capacitor");
    await expect(catalog.resultCount).toHaveText("No products match your search");
    await expect(catalog.cards).toHaveCount(0);
  });

  test("filters by category and sorts by price", async ({ catalog }) => {
    await catalog.category.selectOption("Camping");
    await catalog.sort.selectOption({ label: "Price: low to high" });
    await expect(catalog.cardTitles).toHaveText(["Camp Stove", "Down Sleeping Bag", "Ultralight Tent"]);
  });

  test("stock levels control what can be bought", async ({ catalog }) => {
    const jacket = catalog.card(products.rainJacket.name);
    await expect(jacket.getByText("Out of stock")).toBeVisible();
    await expect(jacket.getByRole("button")).toBeDisabled();
    await expect(catalog.card(products.hikingBoots.name).getByText("Only 3 left")).toBeVisible();
  });

  test("product cards expose an accessible structure", { tag: "@a11y" }, async ({ catalog }) => {
    await expect(catalog.card(products.trailShoes.name)).toMatchAriaSnapshot(`
      - listitem:
        - heading "Trail Running Shoes" [level=3]:
          - link "Trail Running Shoes"
        - paragraph: $129.00
        - paragraph: Footwear · ACM-1001 · ★ 4.6
        - paragraph: In stock
        - button "Add Trail Running Shoes to cart"
    `);
  });

  test("recommendations degrade gracefully when the service fails", async ({ page, catalog }) => {
    await page.route("**/api/recommendations", route => route.fulfill({ status: 500, json: { error: "boom" } }));
    await page.reload();
    await expect(page.getByText("Recommendations are unavailable right now")).toBeVisible();
    await expect(catalog.cards).toHaveCount(12);
  });
});

test.describe("Product details", { tag: "@catalog" }, () => {
  test("shows the product and accepts reviews in the embedded widget", async ({ page }) => {
    await page.goto(`/products/${products.campStove.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(products.campStove.name);
    await expect(page).toHaveTitle(`${products.campStove.name} · Acme Shop`);

    const widget = page.frameLocator('iframe[title="Customer reviews"]');
    const review = `Boils water in four minutes flat (${test.info().testId.slice(0, 6)})`;
    await widget.getByLabel("Rating").selectOption("4");
    await widget.getByLabel("Your review").fill(review);
    await widget.getByRole("button", { name: "Submit review" }).click();
    await expect(widget.getByText("Thanks for your review!")).toBeVisible();
    await expect(widget.getByRole("list", { name: "Reviews" })).toContainText(review);
  });

  test("unknown products return a 404 page", async ({ page }) => {
    const response = await page.goto("/products/999");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  });
});
