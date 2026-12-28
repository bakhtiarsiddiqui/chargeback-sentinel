import { test, expect } from "@playwright/test";

async function capture(page, name) {
  if (process.env.CAPTURE_DIR)
    await page.screenshot({
      path: process.env.CAPTURE_DIR + "/" + name + ".png",
      fullPage: true,
    });
}
const go = (page, label) =>
  page.locator("nav").getByText(label, { exact: true }).click();
const send = async (page, text) => {
  await page.locator("#message").fill(text);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.locator("#ask button")).toBeEnabled();
};
const last = (page) => page.locator(".bubble").last();
test("merchant navigates payments, disputes, evidence and grounded Tom follow-ups", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.setViewportSize({ width: 1440, height: 980 });
  await page.goto("/");
  await page.getByRole("link", { name: /Merchant workspace/ }).click();
  await expect(page.getByRole("heading", { name: "UrbanKart" })).toBeVisible();
  await capture(page, "merchant");
  await go(page, "Transactions");
  await expect(page.locator("tbody tr")).toHaveCount(10);
  await page.getByText("Next →").click();
  await expect(page.getByText("11–20 of 22")).toBeVisible();
  await page.locator("#filter").selectOption("chargebacks");
  await expect(page.locator("tbody tr")).toHaveCount(3);
  await page.locator("#find").fill("duplicate");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await go(page, "Chargebacks");
  await page.getByRole("button", { name: "Review CB-1001" }).click();
  await expect(page.getByText("Evidence checklist")).toBeVisible();
  await page.getByLabel("Proof of delivery").check();
  await expect(page.getByText("1 / 4 reviewed")).toBeVisible();
  await send(page, "Why was this transaction flagged?");
  await expect(last(page)).toContainText(
    "The buyer says the order did not arrive",
  );
  await send(page, "What next?");
  await expect(last(page)).toContainText("Proof of delivery");
  await send(page, "How do I contest this?");
  await expect(last(page)).toContainText("Contest & upload evidence");
  await capture(page, "merchant-case");
  await page.getByText("Draft with Tom").click();
  await expect(last(page)).toContainText("Draft for review only");
  await send(page, "What are my chances of winning?");
  await expect(last(page)).toContainText("synthetic XGBoost");
  await send(page, "Submit it now");
  await expect(last(page)).toContainText("Nothing was changed");
  await page.locator("#store").selectOption("CB-1003");
  await expect(page.getByRole("heading", { name: "NutriBox" })).toBeVisible();
  await expect(page.locator("#messages")).not.toContainText("CB-1001");
  await send(page, "What is missing?");
  await expect(last(page)).toContainText("Proof of delivery");
  await capture(page, "tom-merchant");
  await go(page, "Transactions");
  await page.locator("#filter").selectOption("clear");
  await page.locator("tbody tr").first().click();
  await expect(
    page.getByText("No linked dispute", { exact: true }).first(),
  ).toBeVisible();
  await send(page, "why was it flagged?");
  await expect(last(page)).toContainText("No dispute is linked");
  expect(errors).toEqual([]);
});
test("mobile review and Tom stay inside the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/merchant.html?store=CB-1004");
  await expect(
    page.getByText("RivaStyle", { exact: true }).first(),
  ).toBeAttached();
  for (const section of [
    "Transactions",
    "Chargebacks",
    "Resolution center",
    "Ask Tom",
  ]) {
    await go(page, section);
    await expect(page.locator("#crumb")).toHaveText(section);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
  }
  await send(page, "What happened here?");
  await expect(last(page)).toContainText("did not authorize");
  await capture(page, "tom-mobile");
});
test("voice control simulation uses real Tom replies, handles interruptions, denial and shutdown", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.starts = 0;
    window.denied = false;
    class Mic {
      start() {
        window.starts++;
        window.mic = this;
        if (window.denied) this.onerror({ error: "not-allowed" });
        else this.onstart();
      }
      abort() {
        this.onend();
      }
    }
    Object.defineProperty(window, "SpeechRecognition", { value: Mic });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: class {
        constructor(text) {
          this.text = text;
        }
      },
    });
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        getVoices: () => [],
        speak: (u) => {
          window.spoken = u;
        },
        cancel() {},
      },
    });
  });
  await page.goto("/merchant.html?store=CB-1003#tom");
  const call = async () => {
    await page.getByRole("button", { name: "Talk live", exact: true }).click();
    await page.locator("#startBrowser").click();
  };
  await call();
  await expect(page.locator("#voiceState")).toContainText("Listening");
  const talk = (text) =>
    page.evaluate((text) => {
      const result = [{ transcript: text }];
      result.isFinal = true;
      return window.mic.onresult({ results: [result], resultIndex: 0 });
    }, text);
  await talk("Which files are missing?");
  expect(await page.evaluate(() => window.spoken.text)).toContain(
    "Proof of delivery",
  );
  await page.evaluate(() => window.spoken.onend());
  await expect(page.locator("#voiceState")).toContainText("Listening");
  await talk("How can I contest this?");
  expect(await page.evaluate(() => window.spoken.text)).toContain(
    "Contest & upload evidence",
  );
  await page.getByText("Interrupt", { exact: true }).click();
  await expect(page.locator("#voiceState")).toContainText("Listening");
  await page.getByText("End call", { exact: true }).click();
  await page.evaluate(() => {
    window.spoken.onend();
    window.denied = true;
  });
  await expect(page.locator("#voicebar")).toBeHidden();
  await call();
  await expect(last(page)).toContainText("Microphone access was denied");
  await expect(page.locator("#message")).toBeEnabled();
  expect(await page.evaluate(() => window.starts)).toBe(4);
});
test("public merchant API isolates fixtures, denies paid voice and invalid requests", async ({
  request,
}) => {
  test.skip(!!process.env.STATIC_SITE, "API is on the separate Render origin");
  const base = "/api/merchant/";
  const config = await (await request.get(base + "config")).json();
  expect(config.connected).toBe(false);
  expect(config.enhanced).toBe(false);
  const data = {
    store: "CB-1003",
    payment: "pay_demo1003000",
    dispute: "CB-1003",
    message: "Why was this flagged?",
  };
  for (const [extra, status] of [
    [{ store: "CB-1001" }, 404],
    [{ message: "" }, 400],
    [{ message: "a".repeat(501) }, 400],
    [{ message: "CVV: 999" }, 400],
    [{ authorization: true }, 400],
    [{ dispute: "CB-1001" }, 404],
  ]) {
    const r = await request.post(base + "tom", { data: { ...data, ...extra } });
    expect(r.status()).toBe(status);
  }
  expect(
    (await request.post(base + "voice", { data: { sdp: "v=0" } })).status(),
  ).toBe(403);
});
