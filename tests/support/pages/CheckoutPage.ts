import { test, type Page } from "@playwright/test";
import type { Address } from "../data";

export class CheckoutPage {
  get subtotal() {
    return this.page.getByTestId("summary-subtotal");
  }
  get shipping() {
    return this.page.getByTestId("summary-shipping");
  }
  get total() {
    return this.page.getByTestId("summary-total");
  }
  get error() {
    return this.page.locator("#checkout-error");
  }
  get placeOrderButton() {
    return this.page.getByRole("button", { name: "Place order" });
  }
  get termsLink() {
    return this.page.getByRole("link", { name: "terms of service" });
  }

  constructor(private readonly page: Page) {}

  async goto() {
    await this.page.goto("/checkout");
  }

  field(label: string) {
    return this.page.getByLabel(label, { exact: true });
  }

  async fillAddress(address: Address) {
    await test.step("Fill in the shipping address", async () => {
      await this.field("Full name").fill(address.name);
      await this.field("Address").fill(address.address);
      await this.field("City").fill(address.city);
      await this.field("ZIP code").fill(address.zip);
      await this.page.getByLabel("Country").selectOption(address.country);
    }, { box: true });
  }

  async chooseShipping(method: "Standard" | "Express") {
    await this.page.getByRole("radio", { name: new RegExp(`^${method}`) }).check();
  }

  async pay(card: string) {
    await test.step("Enter payment details", async () => {
      await this.field("Card number").fill(card);
      await this.page.getByRole("checkbox", { name: /I agree to the/ }).check();
    }, { box: true });
  }

  async placeOrder() {
    await this.placeOrderButton.click();
  }
}
