import { test, expect } from "../support/fixtures";
import { customer, uniqueEmail } from "../support/data";

test.describe("Auth API", { tag: "@api" }, () => {
  const invalidRegistrations = [
    { case: "a malformed email", body: { email: "not-an-email", password: "long-enough" }, status: 422, error: "A valid email is required" },
    { case: "a short password", body: { email: uniqueEmail("short"), password: "short" }, status: 422, error: "Password must have at least 8 characters" },
    { case: "an existing email", body: { email: customer.email, password: "long-enough" }, status: 409, error: "An account with this email already exists" },
  ];
  for (const { case: name, body, status, error } of invalidRegistrations) {
    test(`registration rejects ${name}`, async ({ request }) => {
      const response = await request.post("/api/register", { data: body });
      expect(response.status()).toBe(status);
      expect((await response.json()).error).toBe(error);
    });
  }

  test("login returns a bearer token", async ({ request }) => {
    const response = await request.post("/api/login", { data: customer });
    await expect(response).toBeOK();
    const { token, user } = await response.json();
    expect(token).toMatch(/^[0-9a-f-]{36}$/);
    expect(user).toMatchObject({ email: customer.email, role: "customer" });
    expect(response.headers()["set-cookie"]).toContain("HttpOnly");
  });

  test("protected endpoints require a session", async ({ playwright, baseURL }) => {
    const anonymous = await playwright.request.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
    expect((await anonymous.get("/api/me")).status()).toBe(401);
    await anonymous.dispose();
  });

  test("the bearer token identifies the shopper", async ({ api, account }) => {
    const me = await (await api.get("/api/me")).json();
    expect(me).toMatchObject({ email: account.email, role: "customer" });
  });

  test("customers cannot use admin endpoints", async ({ api }) => {
    expect((await api.get("/api/admin/users")).status()).toBe(403);
  });
});
