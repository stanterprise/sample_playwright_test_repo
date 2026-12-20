import { expect as baseExpect, type Locator } from "@playwright/test";

export const formatMoney = (cents: number) =>
  `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const expect = baseExpect.extend({
  toBeOrderId(received: string) {
    const pass = /^ORD-\d{6}$/.test(received);
    return {
      pass,
      name: "toBeOrderId",
      expected: "ORD-######",
      actual: received,
      message: () =>
        `${this.utils.matcherHint("toBeOrderId", undefined, undefined, { isNot: this.isNot })}\n\n` +
        `Expected: ${this.isNot ? "not " : ""}an order id like ORD-123456\nReceived: ${this.utils.printReceived(received)}`,
    };
  },

  async toShowAmount(locator: Locator, cents: number, options?: { timeout?: number }) {
    const expected = formatMoney(cents);
    let pass: boolean;
    let actual: unknown;
    try {
      const assertion = this.isNot ? baseExpect(locator).not : baseExpect(locator);
      await assertion.toHaveText(expected, { timeout: options?.timeout ?? this.timeout });
      pass = !this.isNot;
    } catch (error) {
      actual = (error as { matcherResult?: { actual?: unknown } }).matcherResult?.actual;
      pass = this.isNot;
    }
    return {
      pass,
      name: "toShowAmount",
      expected,
      actual,
      message: () =>
        `${this.utils.matcherHint("toShowAmount", undefined, undefined, { isNot: this.isNot })}\n\n` +
        `Locator: ${locator}\nExpected: ${this.isNot ? "not " : ""}${this.utils.printExpected(expected)}\nReceived: ${this.utils.printReceived(actual)}`,
    };
  },
});
