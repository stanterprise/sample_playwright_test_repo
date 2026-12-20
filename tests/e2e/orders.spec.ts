import { readFile } from "node:fs/promises";
import type { BrowserContext, Page } from "@playwright/test";
import { test, expect, placeOrder, createAccount } from "../support/e2e";
import { formatMoney } from "../support/matchers";
import { buildAddress, cards, products, STANDARD_SHIPPING } from "../support/data";

const headlampOrderTotal = products.headlamp.price + STANDARD_SHIPPING;

test.describe("Orders", { tag: "@orders" }, () => {
  test("new orders move from pending to confirmed", async ({ api, orderPage }) => {
    const order = await placeOrder(api, [[products.headlamp.id, 1]]);
    expect(order.status).toBe("pending");
    await orderPage.goto(order.id);
    await expect
      .poll(async () => (await (await api.get(`/api/orders/${order.id}`)).json()).status, {
        message: "payment confirmation",
        intervals: [250, 500, 1_000],
        timeout: 5_000,
      })
      .toBe("confirmed");
    await expect(orderPage.status).toHaveText("confirmed");
  });

  test("order history lists every order", async ({ page, api }) => {
    const first = await placeOrder(api, [[products.headlamp.id, 1]]);
    const second = await placeOrder(api, [[products.bottle.id, 2]]);
    await page.goto("/orders");
    const rows = page.locator("#orders-table tbody tr");
    await expect(rows).toHaveCount(2);
    await expect(rows.getByRole("link")).toHaveText([second.id, first.id]);
  });

  test("exports order history as CSV", async ({ page, api }, testInfo) => {
    const order = await placeOrder(api, [[products.headlamp.id, 1]]);
    await page.goto("/orders");
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("link", { name: "Export CSV" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^orders-\d{4}-\d{2}-\d{2}\.csv$/);

    const file = testInfo.outputPath(download.suggestedFilename());
    await download.saveAs(file);
    await testInfo.attach("orders-export", { path: file, contentType: "text/csv" });
    const [header, ...rows] = (await readFile(file, "utf8")).trim().split("\n");
    expect(header).toBe("order_id,created_at,status,total");
    expect(rows).toEqual([expect.stringMatching(new RegExp(`^${order.id},.+,(pending|confirmed),${(order.total / 100).toFixed(2)}$`))]);
  });

  test.describe("refunds", { tag: "@refunds" }, () => {
    test("a full refund marks the order as refunded", async ({ api, orderPage }) => {
      const order = await placeOrder(api, [[products.headlamp.id, 1]]);
      await orderPage.goto(order.id);
      await orderPage.requestRefund((headlampOrderTotal / 100).toFixed(2));
      await expect(orderPage.status).toHaveText("refunded");
      await expect(orderPage.refundable).toShowAmount(0);
    });

    test("refunds cannot exceed the order total", async ({ api, orderPage }) => {
      const order = await placeOrder(api, [[products.headlamp.id, 1]]);
      await orderPage.goto(order.id);
      await orderPage.requestRefund("999.00");
      await expect(orderPage.refundError).toHaveText(`Refund exceeds the refundable amount of ${formatMoney(headlampOrderTotal)}`);
    });

    test("partial refunds keep the cents", {
      annotation: { type: "issue", description: "ACME-142: partial refunds drop the cents" },
    }, async ({ api, orderPage }) => {
      test.fail(true, "Known defect ACME-142: partial refunds are rounded down to whole dollars");
      const order = await placeOrder(api, [[products.headlamp.id, 1]]);
      await orderPage.goto(order.id);
      await orderPage.requestRefund("10.50");
      await expect(orderPage.refunds).toHaveText(["Refunded $10.50 — Damaged item"], { timeout: 2_000 });
    });
  });
});

test.describe.serial("Order lifecycle", { tag: ["@orders", "@serial"] }, () => {
  let context: BrowserContext;
  let page: Page;
  let orderId: string;

  test.beforeAll(async ({ browser, playwright }) => {
    const baseURL = test.info().project.use.baseURL!;
    const request = await playwright.request.newContext({ baseURL });
    const account = await createAccount(request, "lifecycle");
    await request.dispose();
    context = await browser.newContext({ baseURL });
    await context.addCookies([{ name: "sid", value: account.token, url: baseURL }]);
    page = await context.newPage();
  });

  test.afterAll(async () => {
    await context?.close();
  });

  test("place an order", async () => {
    await context.request.post("/api/cart/items", { data: { productId: products.campStove.id, quantity: 2 } });
    await page.goto("/checkout");
    const address = buildAddress({ country: "DE" });
    await page.getByLabel("Full name").fill(address.name);
    await page.getByLabel("Address", { exact: true }).fill(address.address);
    await page.getByLabel("City").fill(address.city);
    await page.getByLabel("ZIP code").fill(address.zip);
    await page.getByLabel("Country").selectOption(address.country);
    await page.getByLabel("Card number").fill(cards.valid);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Place order" }).click();
    await expect(page).toHaveURL(/\/orders\/ORD-\d+/);
    orderId = new URL(page.url()).pathname.split("/").pop()!;
    await expect(page.getByTestId("order-status")).toHaveText("confirmed");
  });

  test("refund one stove", async () => {
    await page.getByLabel("Refund amount ($)").fill("64.00");
    await page.getByRole("button", { name: "Request refund" }).click();
    await expect(page.getByTestId("order-status")).toHaveText("partially refunded");
  });

  test("refund the remainder", async () => {
    const order = await (await context.request.get(`/api/orders/${orderId}`)).json();
    await page.getByLabel("Refund amount ($)").fill((order.refundable / 100).toFixed(2));
    await page.getByRole("button", { name: "Request refund" }).click();
    await expect(page.getByTestId("order-status")).toHaveText("refunded");
    await expect(page.getByRole("list", { name: "Refund history" }).getByRole("listitem")).toHaveCount(2);
  });
});
