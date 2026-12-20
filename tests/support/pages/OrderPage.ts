import { test, type Page } from "@playwright/test";

export class OrderPage {
  get status() {
    return this.page.getByTestId("order-status");
  }
  get total() {
    return this.page.getByTestId("order-total");
  }
  get refundable() {
    return this.page.getByTestId("order-refundable");
  }
  get refunds() {
    return this.page.getByRole("list", { name: "Refund history" }).getByRole("listitem");
  }
  get refundError() {
    return this.page.locator("#refund-error");
  }

  constructor(private readonly page: Page) {}

  async goto(orderId: string) {
    await this.page.goto(`/orders/${orderId}`);
  }

  async requestRefund(dollars: string, reason = "Damaged item") {
    await test.step(`Request a $${dollars} refund`, async () => {
      await this.page.getByLabel("Refund amount ($)").fill(dollars);
      await this.page.getByLabel("Reason").selectOption(reason);
      await this.page.getByRole("button", { name: "Request refund" }).click();
    }, { box: true });
  }
}
