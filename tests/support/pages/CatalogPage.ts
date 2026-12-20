import { test, type Page } from "@playwright/test";

export class CatalogPage {
  get search() {
    return this.page.getByRole("searchbox", { name: "Search products" });
  }
  get category() {
    return this.page.getByLabel("Category");
  }
  get sort() {
    return this.page.getByLabel("Sort by");
  }
  get resultCount() {
    return this.page.locator("#result-count");
  }
  get cards() {
    return this.page.getByTestId("product-card");
  }
  get cardTitles() {
    return this.cards.getByRole("heading");
  }
  get recommendations() {
    return this.page.getByRole("list", { name: "Recommendations" }).getByRole("listitem");
  }
  get cartCount() {
    return this.page.getByTestId("cart-count");
  }
  get toast() {
    return this.page.getByRole("status");
  }

  constructor(private readonly page: Page) {}

  async goto() {
    await this.page.goto("/products");
  }

  card(name: string) {
    return this.cards.filter({ has: this.page.getByRole("heading", { name, exact: true }) });
  }

  async searchFor(text: string) {
    await this.search.fill(text);
  }

  async addToCart(name: string) {
    await test.step(`Add ${name} to the cart`, async () => {
      await this.card(name).getByRole("button", { name: `Add ${name} to cart` }).click();
    }, { box: true });
  }
}
