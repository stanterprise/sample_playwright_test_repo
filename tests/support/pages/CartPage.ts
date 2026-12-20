import { type Page } from "@playwright/test";

export class CartPage {
  get rows() {
    return this.page.locator("#cart-table tbody tr");
  }
  get empty() {
    return this.page.getByText("Your cart is empty.");
  }
  get subtotal() {
    return this.page.getByTestId("cart-subtotal");
  }
  get importInput() {
    return this.page.getByLabel("Import order CSV");
  }
  get importResult() {
    return this.page.locator("#import-result");
  }

  constructor(private readonly page: Page) {}

  async goto() {
    await this.page.goto("/cart");
  }

  row(name: string) {
    return this.rows.filter({ hasText: name });
  }

  quantity(name: string) {
    return this.page.getByLabel(`Quantity for ${name}`);
  }

  remove(name: string) {
    return this.page.getByRole("button", { name: `Remove ${name}` });
  }

  async importCsv(name: string, csv: string) {
    await this.importInput.setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(csv) });
  }
}
