import { test, expect } from "@playwright/test";
const nav = (page, name) =>
  page.getByRole("navigation").getByText(name, { exact: true }).click();
const capture = async (page, name) => {
  if (process.env.CAPTURE_DIR)
    await page.screenshot({
      path: process.env.CAPTURE_DIR + "/" + name + ".png",
      fullPage: true,
    });
};
test("fresh reviewer goes from queue to model, evidence and decision", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("/");
  await expect(page.getByText("Model online")).toBeVisible();
  await capture(page, "overview");
  await page.getByText("Open Live Demo").click();
  await expect(page.locator("tbody tr")).toHaveCount(9);
  await page.getByRole("searchbox").fill("1001");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: "Analyze CB-1001" }).click();
  await expect(page.getByText("Approve draft")).toHaveCount(0);
  await page.getByRole("button", { name: "Run AI Analysis" }).click();
  await expect(page.getByText(/Calibrated XGBoost.*FastAPI/)).toBeVisible();
  await expect(page.getByText("Heuristic score")).toBeVisible();
  await expect(
    page.getByText("Review required", { exact: true }),
  ).toBeVisible();
  await capture(page, "analysis");
  await nav(page, "Evidence Review");
  await expect(
    page.getByText("Proof of delivery", { exact: true }),
  ).toBeVisible();
  await nav(page, "Case Analysis");
  await page.getByText("Approve draft").click();
  await expect(page.getByText("Reject", { exact: true })).toHaveCount(0);
  await nav(page, "Audit Trail");
  await expect(page.getByText("Approved · session only")).toHaveCount(1);
  await page.reload();
  await expect(page.getByText(/No events/)).toBeVisible();
  await nav(page, "Model Evaluation");
  await expect(page.getByText("Confusion matrix")).toBeVisible();
  await nav(page, "System Status");
  await expect(page.getByText("Ready", { exact: true })).toBeVisible();
  await nav(page, "Architecture");
  await expect(page.getByText("Limitations")).toBeVisible();
  expect(errors).toEqual([]);
});
test("mobile missing evidence and rejection", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByText("Missing proof", { exact: false }).click();
  await page.getByRole("button", { name: "Run AI Analysis" }).click();
  await expect(
    page.getByText("Missing required evidence", { exact: true }),
  ).toBeVisible();
  await page.getByText("Reject", { exact: true }).click();
  await expect(page.getByText("Rejected · session only")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await capture(page, "mobile");
});
test("outage produces partial result and mandatory review", async ({
  page,
}) => {
  test.skip(!!process.env.DEMO_URL, "Isolated offline API only");
  await page.goto("http://127.0.0.1:3318/#analysis");
  await page.getByRole("button", { name: "Run AI Analysis" }).click();
  await expect(page.getByText("Partial analysis")).toBeVisible();
  await expect(page.getByText("ML unavailable", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Review required", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/No probability was substituted/)).toBeVisible();
});
