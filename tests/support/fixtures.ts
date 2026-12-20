import { test as base, type APIRequestContext, type APIResponse } from "@playwright/test";
import { expect } from "./matchers";
import { buildAddress, cards, uniqueEmail, type Country } from "./data";

export { expect };

export type Account = { email: string; password: string; name: string; token: string };

/** Registers and signs in a throwaway shopper; the run teardown removes it. */
export async function createAccount(request: APIRequestContext, label = "shopper"): Promise<Account> {
  const email = uniqueEmail(label);
  const account = { email, password: "correct-horse-1", name: `Shopper ${email.split("@")[0]}` };
  await expectOk(await request.post("/api/register", { data: account }));
  const login = await request.post("/api/login", { data: account });
  await expectOk(login);
  return { ...account, token: (await login.json()).token };
}

export async function expectOk(response: APIResponse) {
  expect(response, `${response.url()} → ${response.status()} ${await response.text().catch(() => "")}`).toBeOK();
}

export async function addToCart(api: APIRequestContext, productId: number, quantity = 1) {
  await expectOk(await api.post("/api/cart/items", { data: { productId, quantity } }));
}

export async function placeOrder(api: APIRequestContext, items: Array<[productId: number, quantity: number]>, country: Country = "US") {
  for (const [productId, quantity] of items) await addToCart(api, productId, quantity);
  const response = await api.post("/api/orders", { data: { shipping: buildAddress({ country }), card: cards.valid } });
  await expectOk(response);
  return (await response.json()) as { id: string; total: number; status: string };
}

type WorkerFixtures = { account: Account };
type TestFixtures = { api: APIRequestContext; shippingCountry: Country; freshAccount: void };

export const test = base.extend<TestFixtures, WorkerFixtures>({
  // One account per worker keeps parallel workers isolated in the shared app.
  account: [
    async ({ playwright }, use, workerInfo) => {
      const request = await playwright.request.newContext({ baseURL: workerInfo.project.use.baseURL });
      await use(await createAccount(request, `w${workerInfo.parallelIndex}`));
      await request.dispose();
    },
    { scope: "worker" },
  ],

  // Browser pages start signed in as the worker account.
  storageState: async ({ account, baseURL }, use) => {
    await use({
      cookies: [{
        name: "sid", value: account.token, domain: new URL(baseURL!).hostname, path: "/",
        expires: -1, httpOnly: true, secure: false, sameSite: "Lax",
      }],
      origins: [],
    });
  },

  api: async ({ playwright, account, baseURL }, use) => {
    const api = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { authorization: `Bearer ${account.token}` } });
    await use(api);
    await api.dispose();
  },

  shippingCountry: ["US", { option: true }],

  // Each test starts with an empty cart and no orders.
  freshAccount: [
    async ({ api }, use) => {
      await expectOk(await api.delete("/api/me/data"));
      await use();
    },
    { auto: true },
  ],
});
