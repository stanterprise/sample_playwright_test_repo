import { test, type Page } from "@playwright/test";

export class LoginPage {
  get email() {
    return this.page.getByLabel("Email");
  }
  get password() {
    return this.page.getByLabel("Password");
  }
  get submit() {
    return this.page.getByRole("button", { name: "Sign in" });
  }
  get error() {
    return this.page.locator("#login-error");
  }

  constructor(private readonly page: Page) {}

  async goto(next?: string) {
    await this.page.goto(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  }

  async signIn(email: string, password: string) {
    await test.step(`Sign in as ${email}`, async () => {
      await this.email.fill(email);
      await this.password.fill(password);
      await this.submit.click();
    }, { box: true });
  }
}
