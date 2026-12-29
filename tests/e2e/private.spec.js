import { test, expect } from "@playwright/test";
import { createHash, randomBytes } from "node:crypto";
import express from "express";
import { merchantRouter } from "../../src/server/merchant.js";

test("private workspace requires a scoped token and drops account data on logout", async ({
  page,
}) => {
  test.skip(
    !!process.env.DEMO_URL,
    "local integration with a simulated Razorpay account only",
  );
  const key = randomBytes(32).toString("hex");
  const account = {
    keyId: "rzp_test_sample",
    keySecret: "sample",
    name: "Test shop",
    tokenHash: createHash("sha256").update(key).digest("hex"),
  };
  const app = express();
  app.use(express.json());
  app.use(
    "/api/merchant",
    merchantRouter(
      { RAZORPAY_MERCHANTS: JSON.stringify([account]) },
      async (url, opts) => {
        expect(opts.method).toBe("GET");
        const item = {
          id: "pay_test",
          amount: 120001,
          currency: "INR",
          status: "captured",
          method: "card",
          created_at: 1710000000,
        };
        const issue = {
          ...item,
          id: "disp_test",
          phase: "chargeback",
          status: "open",
          payment_id: item.id,
          reason_code: "product_not_received",
          reason_description: "Buyer reports missing parcel",
          respond_by: 1710000001,
        };
        return Response.json({
          items: url.includes("payments") ? [item] : [issue],
        });
      },
    ),
  );
  app.use(express.static("src/public"));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  try {
    await page.goto(
      "http://127.0.0.1:" + server.address().port + "/merchant.html",
    );
    await page.getByLabel("Workspace access token").fill(key);
    await page.getByText("Load transactions").click();
    await expect(
      page.getByRole("heading", { name: "Test shop" }),
    ).toBeVisible();
    await expect(page.getByText("Razorpay test")).toBeVisible();
    await page.getByText("Review payment").click();
    await expect(page.getByText(/deadline passed/i).first()).toBeVisible();
    await expect(page.getByText("Draft with Tom")).toHaveCount(0);
    await page.locator("#tomToggle").click();
    await page.locator("#message").fill("How do I contest this?");
    await page.locator("#ask button").click();
    await expect(page.locator(".bubble").last()).toContainText(
      "deadline passed",
    );
    await page.getByText("Sign out").click();
    await expect(page.getByLabel("Workspace access token")).toHaveValue("");
    await expect(page.locator("body")).not.toContainText("Test shop");
    expect(
      await page.evaluate(() => [localStorage.length, sessionStorage.length]),
    ).toEqual([0, 0]);
  } finally {
    server.close();
  }
});
