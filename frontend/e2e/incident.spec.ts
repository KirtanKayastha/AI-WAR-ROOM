import { test, expect } from "@playwright/test";
test.describe.configure({ mode: "serial" });
test("overview and service inspection", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Break something" }),
  ).toBeEnabled();
  await expect(page.locator(".flow-node")).toHaveCount(9);
  await page.screenshot({ path: "../.local/dashboard.png" });
  await page.locator(".flow-node").filter({ hasText: "PostgreSQL" }).click();
  await expect(page.getByRole("dialog")).toContainText("connections");
  await page.getByLabel("Close", { exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.locator(".flow-node")).toHaveCount(9);
  await expect(
    page.getByRole("button", { name: "Break something" }),
  ).toBeEnabled();
  await page.screenshot({ path: "../.local/mobile.png" });
  await page.getByLabel("Open navigation").click();
  await page.getByRole("link", { name: "Live logs" }).click();
  await expect(page.locator(".log-row").first()).toBeVisible();
});
for (const [key, diagnosis, repair] of [
  ["pool", "Connection pool exhaustion", "Increase connection pool"],
  ["crash", "Service crash", "Restart service"],
  ["consumer", "Consumer failure", "Restart consumer"],
  ["network", "Network latency", "Restore link latency"],
  ["payment", "Payment processing failure", "Restore payment processor"],
]) {
  test("investigate and verify " + key, async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Break something" }).click();
    await page.getByLabel("Incident type").selectOption(key);
    if (key === "pool")
      await page.screenshot({path:"../.local/inject.png"});
    if (key === "network")
      await page.getByLabel("Difficulty").selectOption("Hard");
    await page.getByRole("button", { name: "Inject failure" }).click();
    if (key === "pool") {
      await expect(page.getByText("Investigating", {exact:true})).toBeVisible();
      await page.screenshot({path:"../.local/assess.png"});
    }
    await expect(
      page.getByText("Awaiting approval", { exact: true }),
    ).toBeVisible();
    await expect(page.locator(".content")).toContainText(diagnosis);
    if (key === "pool") {
      await page.screenshot({ path: "../.local/investigation.png" });
      await page.getByRole("button", { name: "Reduce incoming load" }).click();
      await page.getByRole("button", { name: "Approve recovery" }).click();
      await expect(
        page.getByText("Recovery failed", { exact: true }),
      ).toBeVisible();
    }
    await page.getByRole("button", { name: repair }).click();
    if (key === "pool")
      await page.screenshot({path:"../.local/approve.png"});
    await page.getByRole("button", { name: "Approve recovery" }).click();
    await page.getByRole("button", { name: "View report" }).click();
    await expect(page.getByText(/Prevention ·/)).toBeVisible();
    if (key === "pool")
      await page.screenshot({path:"../.local/report.png"});
    await page.getByRole("button", { name: "Replay" }).click();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  });
}
