import { test as teardown, expect } from "@playwright/test";
import { admin, runEmailSuffix } from "../support/data";

teardown("remove shoppers created by this run", async ({ request }) => {
  await expect(await request.post("/api/login", { data: admin })).toBeOK();
  const response = await request.delete(`/api/admin/users?emailSuffix=${encodeURIComponent(runEmailSuffix)}`);
  await expect(response).toBeOK();
  const { removed } = await response.json();
  teardown.info().annotations.push({ type: "cleanup", description: `removed ${removed} accounts ending in ${runEmailSuffix}` });
});
