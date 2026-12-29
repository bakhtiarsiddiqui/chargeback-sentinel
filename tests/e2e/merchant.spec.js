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
  if (!(await page.locator("#tom").isVisible()))
    await page.locator("#tomToggle").click();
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
  await page.locator("#hideTom").click();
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
  await page.locator("#hideTom").click();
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
async function simulateVoice(page) {
  await page.addInitScript(() => {
    window.starts = 0;
    window.denied = false;
    class Mic {
      start(track) {
        this.track = track;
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
}
test("voice control simulation uses real Tom replies, handles interruptions, denial and shutdown", async ({
  page,
}) => {
  await simulateVoice(page);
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

test("Hey Tom waits for the wake phrase, speaks weekly and monthly results and keeps the chat closed", async ({
  page,
}) => {
  await simulateVoice(page);
  const messages = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/merchant/tom") && r.method() === "POST")
      messages.push(r.postDataJSON().message);
  });
  await page.goto("/merchant.html?store=CB-1003");
  const dock = page.locator("#tomToggle"),
    chat = page.locator("#tom");
  await expect(dock).toBeVisible();
  await expect(chat).toBeHidden();
  expect(await page.evaluate(() => window.starts)).toBe(0);
  const rect = await dock.boundingBox();
  await page.mouse.move(rect.x + 20, rect.y + 20);
  await page.mouse.down();
  await page.mouse.move(100, 250, { steps: 6 });
  await page.mouse.up();
  await expect(chat).toBeHidden();
  expect((await dock.boundingBox()).x).toBeLessThan(130);
  await page.locator("#wake").click();
  await page.locator("#startWake").click();
  await expect(dock).toContainText("Hey Tom on");
  const tell = (phrase) =>
    page.evaluate((text) => {
      const result = [{ transcript: text }];
      result.isFinal = true;
      return window.mic.onresult({ results: [result], resultIndex: 0 });
    }, phrase);
  await tell("Summarize this month");
  await tell("We were talking about Hey Tom yesterday");
  expect(messages).toEqual([]);
  await tell("Hey Tom, give me a summary of this week's transactions");
  const spoken = await page.evaluate(() => window.spoken.text);
  expect(spoken).toContain("this week so far");
  await expect(chat).toBeHidden();
  await expect(page.locator("#messages")).toBeEmpty();
  await capture(page, "hey-tom");
  await page.evaluate(() => window.spoken.onend());
  await expect(dock).toContainText("Hey Tom on");
  await tell("Hey Tom");
  await expect(dock).toContainText("Ask now");
  await tell("This month’s summary");
  expect(messages).toHaveLength(2);
  expect(await page.evaluate(() => window.spoken.text)).toContain(
    "this month so far",
  );
  await expect(chat).toBeHidden();
  await dock.click();
  await expect(chat).toBeVisible();
  await expect(page.locator("#message")).toBeEnabled();
  await expect(last(page)).toContainText("this month so far");
  await expect(page.locator("#messages")).toContainText(spoken);
  await page.locator("#hideTom").click();
  await page.locator("#wake").click();
  await expect(page.locator("#wake")).toHaveAttribute("aria-pressed", "false");
  await page.evaluate(() => window.spoken.onend());
  expect(await page.evaluate(() => window.starts)).toBe(2);
});
test("launcher fits a phone after moving and loads the measured type and palette", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto("/merchant.html");
  await expect(page.locator("h1")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("h1")).toHaveCSS("font-size", "48px");
  await expect(page.locator("h1")).toHaveCSS("line-height", "55px");
  await expect(page.locator(".title .primary")).toHaveCSS(
    "background-color",
    "rgb(48, 94, 255)",
  );
  expect(
    await page.evaluate(() =>
      [...document.fonts]
        .filter((f) => f.status === "loaded")
        .map((f) => f.family)
        .join(" "),
    ),
  ).toContain("TASA Orbiter Display");
  await page.setViewportSize({ width: 375, height: 740 });
  await page.locator("#tomToggle").press("ArrowLeft");
  await page.locator("#tomToggle").click();
  const box = await page.locator("#tom").boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  expect(box.y + box.height).toBeLessThanOrEqual(740);
  await capture(page, "tom-floating-mobile");
  await page.keyboard.press("Escape");
  await expect(page.locator("#tom")).toBeHidden();
});

async function simulateBackground(page) {
  await simulateVoice(page);
  await page.addInitScript(() => {
    window.streamCount = 0;
    const media = {
      async getUserMedia() {
        window.streamCount++;
        const track = (window.track = {
          readyState: "live",
          stop() {
            this.readyState = "ended";
          },
        });
        const stream = {
          getTracks: () => [track],
          getAudioTracks: () => [track],
        };
        if (window.deferPermission)
          return new Promise((resolve) => {
            window.grant = () => resolve(stream);
          });
        return stream;
      },
    };
    Object.defineProperty(navigator, "mediaDevices", { value: media });
    window.hideWorkspace = () => {
      Object.defineProperty(document, "hidden", {
        value: true,
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    };
    window.say = (phrase) => {
      const result = [{ transcript: phrase }];
      result.isFinal = true;
      return window.mic.onresult({ resultIndex: 0, results: [result] });
    };
  });
  await page.goto("/merchant.html?store=CB-1003");
  await page.locator("#wake").click();
  await expect(page.locator("#backgroundMic")).not.toBeChecked();
}
test("default Hey Tom releases the mic on tab hide", async ({ page }) => {
  await simulateBackground(page);
  await page.locator("#startWake").click();
  await expect(page.locator("#dockLabel")).toHaveText("Hey Tom on");
  await page.evaluate(() => window.hideWorkspace());
  await expect(page.locator("#wake")).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => window.streamCount)).toBe(0);
});
test("background voice waits for Hey Tom, reuses the consented track and stops by voice", async ({
  page,
}) => {
  const sent = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/api/merchant/tom"))
      sent.push(r.postDataJSON().message);
  });
  await simulateBackground(page);
  await page.locator("#backgroundMic").check();
  await capture(page, "background-consent");
  await page.locator("#startWake").click();
  await expect(page.locator("#dockLabel")).toHaveText("Background mic on");
  await expect(page).toHaveTitle(/Background mic/);
  await page.evaluate(() => window.hideWorkspace());
  await page.evaluate(() => window.say("ambient conversation"));
  await page.evaluate(() => window.say("Hey Tom"));
  expect(await page.evaluate(() => window.spoken.text)).toBe("I’m listening.");
  expect(sent).toEqual([]);
  await page.evaluate(() => window.spoken.onend());
  await expect(page.locator("#dockLabel")).toHaveText("Ask now");
  await page.evaluate(() => window.say("give a monthly summary"));
  expect(await page.evaluate(() => window.spoken.text)).toContain(
    "this month so far",
  );
  await expect(page.locator("#tom")).toBeHidden();
  await expect(page.locator("#messages")).toBeEmpty();
  await page.evaluate(() => window.spoken.onend());
  await expect(page.locator("#dockLabel")).toHaveText("Background mic on");
  expect(
    await page.evaluate(
      () => window.mic.track === window.track && window.streamCount === 1,
    ),
  ).toBe(true);
  await page.evaluate(() => window.say("Hey Tom, stop listening."));
  await expect(page.locator("#wake")).toHaveAttribute("aria-pressed", "false");
  await expect(page).not.toHaveTitle(/Background mic/);
  expect(await page.evaluate(() => window.track.readyState)).toBe("ended");
  expect(sent).toEqual(["give a monthly summary"]);
  await page.locator("#wake").click();
  await expect(page.locator("#backgroundMic")).not.toBeChecked();
});
test("late permission, track loss and browser suspension cannot resume background capture", async ({
  page,
}) => {
  await simulateBackground(page);
  await page.evaluate(() => {
    window.deferPermission = true;
  });
  await page.locator("#backgroundMic").check();
  await page.locator("#startWake").click();
  await page.waitForFunction(() => !!window.grant);
  await page.locator("#wake").click();
  await page.evaluate(() => {
    window.grant();
    window.deferPermission = false;
  });
  await page.waitForFunction(() => window.track.readyState === "ended");
  expect(await page.evaluate(() => window.starts)).toBe(0);
  for (const event of ["device", "freeze", "pagehide"]) {
    await page.locator("#wake").click();
    await page.locator("#backgroundMic").check();
    await page.locator("#startWake").click();
    await expect(page.locator("#dockLabel")).toHaveText("Background mic on");
    await page.evaluate((event) => {
      if (event === "device") window.track.onended();
      else if (event === "freeze") document.dispatchEvent(new Event("freeze"));
      else window.dispatchEvent(new Event("pagehide"));
      window.mic.onend();
    }, event);
    await expect(page.locator("#wake")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(await page.evaluate(() => window.track.readyState)).toBe("ended");
  }
});
