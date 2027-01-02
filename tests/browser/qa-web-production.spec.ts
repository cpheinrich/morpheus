import { PinEvidence } from "../../src/qa/evidence.js";
import { expect, test, type Page } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "vite";
import type { WebQaBatch, WebQaEvidence } from "../../src/qa/web/schema.js";

async function productionBundle(): Promise<string> {
  const result = await build({
    configFile: false,
    logLevel: "silent",
    build: { write: false, lib: { entry: "src/qa/web/mount.ts", name: "ProductionQA", formats: ["iife"] } },
  });
  const chunk = Array.isArray(result) ? result[0] : result;
  if (!chunk || !("output" in chunk) || chunk.output[0]?.type !== "chunk") throw new Error("Production QA browser fixture did not build");
  return chunk.output[0].code;
}

for (const viewport of [{ width: 375, height: 667 }, { width: 1280, height: 400 }]) {
  test(`owner can send from a ${viewport.width}×${viewport.height} viewport without deployment options`, async ({ page }, testInfo) => {
    const bundle = await productionBundle();
    await page.setViewportSize(viewport);
    await page.route("https://qa.example.test/", route => route.fulfill({ contentType: "text/html", body: "<main><h1>Test page</h1></main>" }));
    await page.goto("https://qa.example.test/");
    await page.addScriptTag({ content: bundle + `
      ProductionQA.mountWebQa({
        project: "Fixture", accountKey: "test", canBuild: true, onClose() {},
        submit: async batch => {
          document.body.dataset.batch = batch.batchId;
          document.body.dataset.notes = batch.notes;
          document.body.dataset.featureFlag = String(batch.makeFeatureFlag);
          document.body.dataset.evidence = String(Object.hasOwn(batch.comments[0], "evidence"));
          return {batchId: batch.batchId, factory: "not-requested"};
        }
      });
    ` });
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { value: {
        async write(items: ClipboardItem[]) {
          document.body.dataset.copied = await (await items[0]!.getType("text/plain")).text();
        },
      } });
    });
    await expect(page.getByText(/Right-click the page to add a comment/)).toBeVisible();
    if (process.env.QA_EVIDENCE_DIR) {
      await mkdir(process.env.QA_EVIDENCE_DIR, { recursive: true });
      await page.screenshot({ path: join(process.env.QA_EVIDENCE_DIR, `active-${viewport.width}-${testInfo.project.name}.png`) });
    }
    const heading = page.getByRole("heading", { name: "Test page" });
    await heading.click();
    await expect(page.getByRole("textbox", { name: "Comment" })).toHaveCount(0);
    await heading.click({ button: "right" });
    await page.getByRole("textbox", { name: "Comment" }).fill("Synthetic short-screen review");
    await page.getByLabel("Notes").fill("  Prioritize the mobile layout.  ");
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    if (process.env.QA_EVIDENCE_DIR) {
      await mkdir(process.env.QA_EVIDENCE_DIR, { recursive: true });
      await page.getByLabel("Notes").scrollIntoViewIfNeeded();
      await page.screenshot({ path: join(process.env.QA_EVIDENCE_DIR, `production-${viewport.width}-${testInfo.project.name}.png`) });
    }
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.locator("body")).toHaveAttribute("data-notes", "Prioritize the mobile layout.");
    await expect(page.getByLabel("Notes")).toHaveValue("");
    await expect(page.locator("body")).toHaveAttribute("data-feature-flag", "false");
    await expect(page.locator("body")).toHaveAttribute("data-evidence", "false");
    await expect(page.getByRole("status")).toContainText("Batch ID copied to clipboard.");
    const reference = async () => {
      const uuid = (await page.locator("body").getAttribute("data-batch"))!;
      expect(uuid).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
      return "QA-" + uuid.slice(0, 13).toUpperCase();
    };
    const first = await reference();
    await expect(page.locator("body")).toHaveAttribute("data-copied", first);
    if (process.env.QA_EVIDENCE_DIR) await page.screenshot({ path: join(process.env.QA_EVIDENCE_DIR, `copied-${viewport.width}-${testInfo.project.name}.png`) });
    await expect(page.getByRole("status")).toHaveText("Saved 1 comment.", { timeout: 7000 });
    await page.evaluate(() => { navigator.clipboard.write = async () => { throw new Error("Denied"); }; });
    await heading.click({ button: "right" });
    await page.getByRole("textbox", { name: "Comment" }).fill("Another comment");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Copy batch ID manually:");
    const second = await reference();
    expect(second).not.toBe(first);
    await expect(page.getByRole("status")).toContainText("Copy batch ID manually: " + second);
    if (process.env.QA_EVIDENCE_DIR) await page.screenshot({ path: join(process.env.QA_EVIDENCE_DIR, `manual-${viewport.width}-${testInfo.project.name}.png`) });
  });
}

const FIXTURE_URL = "https://qa.example.test/";

test("v2 freezes masked history, falls back on large pages and retries unchanged", async ({ page }) => {
  const bundle = await productionBundle();
  const posts: string[] = [];
  await page.route(FIXTURE_URL, route => route.fulfill({ contentType: "text/html", body:
    '<h1 data-qa-component="Gallery">Fixture</h1><div data-qa-private style="position:fixed;top:100px;left:100px;width:100px;height:100px;background:magenta">PRIVATE</div><main></main>' }));
  await page.route("**/submit", route => {
    posts.push(route.request().postData()!);
    if (posts.length === 1) return route.abort();
    return route.fulfill({ json: { batchId: JSON.parse(posts[0]!).batchId, factory: "not-requested" } });
  });
  await page.goto(FIXTURE_URL);
  const mount = () => page.addScriptTag({ content: bundle + `
    ProductionQA.mountWebQa({ project:"Fixture", accountKey:"test", canBuild:false, captureEvidence:"v2", onClose(){},
      contextHooks:{ state: () => ({ phase:document.body.dataset.phase || "start" }), configuration: () => ({ token:"PRIVATE" }) },
      submit: async batch => (await fetch("/submit",{method:"POST",body:JSON.stringify(batch)})).json()
    });` });
  await mount();
  await page.waitForTimeout(4500);
  await page.evaluate(() => {
    document.body.dataset.phase = "pin";
    document.querySelector("main")!.innerHTML = "<span></span>".repeat(2600);
  });
  await page.getByRole("heading").click({ button: "right" });
  await page.evaluate(() => { document.body.dataset.phase = "after"; });
  await expect(page.getByAltText("Pin screenshot")).toBeVisible();
  if (process.env.QA_EVIDENCE_DIR) await page.screenshot({
    path: join(process.env.QA_EVIDENCE_DIR, "history-" + test.info().project.name + ".png"),
  });
  await page.getByRole("textbox", { name: "Comment" }).fill("Synthetic");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  await page.reload();
  await mount();
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("status")).toContainText("Saved 1 comment.");
  expect(posts[1]).toBe(posts[0]);
  expect(posts[0]).not.toContain("PRIVATE");
  const context = (JSON.parse(posts[0]!) as WebQaBatch).comments[0]!.context!;
  expect(context.sections).toMatchObject({
    target: { data: { component: "Gallery" } }, configuration: { status: "partial" },
    state: { data: { app: { phase: "pin" } } }, screenshot: { status: "partial" },
  });
  expect(PinEvidence.parse(context)).toEqual(context);
  expect(context.frames).toHaveLength(5);
  expect(context.frames[0]!.state.app).toEqual({ phase: "start" });
  const result = await page.evaluate(async jpeg => {
    const img = new Image();
    img.src = "data:image/jpeg;base64," + jpeg;
    await img.decode();
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    return [img.width, ...ctx.getImageData(120, 120, 1, 1).data];
  }, context.frames[0]!.jpegBase64);
  expect(result[0]).toBe(1024);
  expect(result.slice(1, 4).every(channel => channel >= 90 && channel <= 125)).toBe(true);
  await page.getByRole("button", { name: "Close QA" }).click();
  await expect(page.locator("[data-qa-capture-frame]")).toHaveCount(0);
});
const EVIDENCE_FIXTURE = `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;background:white} body{min-height:2200px;font:20px sans-serif}
.fixed,.sticky{width:130px;height:28px;color:#000}
.fixed{position:fixed;left:16px;top:10px;background:#ffcd35;z-index:3}
.sticky{position:sticky;top:48px;margin-left:16px;background:#25d8d2;z-index:2}
.phase{position:absolute;left:0;width:780px;height:320px}
.first{top:300px;background:#da3527}.second{top:1000px;background:#275ddc}
.target{position:absolute;left:16px;top:120px;margin:0;width:170px;height:42px;background:#fff;color:#000}
.private,.field,.editable,.embedded,.custom,.launcher,.asset{position:absolute;top:180px;width:84px;height:44px;border:0;padding:0;background:#fa00fc}
.private{left:20px}.field{left:120px}.editable{left:220px}.embedded{left:320px}
.custom{display:block;left:420px}.launcher{left:1080px;top:120px}.asset{left:520px;background:white url('/fixture.svg?token=synthetic')}
.photo{position:absolute;left:625px;top:180px;width:84px;height:44px}
details{position:absolute;left:625px;top:236px;width:120px;font:16px/24px sans-serif}
details div{height:30px;background:#9832d4}
</style><div class="fixed">Fixed</div><div class="sticky">Sticky</div>
<section class="phase first"><p class="target" tabindex="0" role="button" aria-pressed="false">First state</p>
<div class="private" data-qa-private>PRIVATE-MARKER</div>
<input class="field" value="PRIVATE-FIELD"><div class="editable" contenteditable>PRIVATE-EDITABLE</div>
<iframe class="embedded" srcdoc="&lt;body style='background:magenta'&gt;PRIVATE-FRAME"></iframe>
<fixture-secret class="custom">PRIVATE-CUSTOM</fixture-secret><div data-qa-chrome class="launcher">QA</div>
<div class="asset"></div><canvas class="photo" width="640" height="440"></canvas>
<details open><summary>Open panel</summary><div>Panel content</div></details></section>
<section class="phase second"><p class="target" tabindex="0">Second state</p></section>
<script>document.querySelector('fixture-secret').attachShadow({mode:'closed'}).innerHTML = '<div>PRIVATE-SHADOW</div>';
const ctx = document.querySelector('.photo').getContext('2d');
ctx.fillStyle = 'rgb(35, 164, 72)'; ctx.fillRect(0, 0, 640, 440);</script>`;

async function mountEvidence(page: Page, bundle: string): Promise<void> {
  await page.addScriptTag({ content: bundle + `
    ProductionQA.mountWebQa({
      project: "Evidence fixture", accountKey: "synthetic", canBuild: false, captureEvidence: true, onClose() {},
      submit: async batch => {
        const response = await fetch("/submit", {method: "POST", body: JSON.stringify(batch)});
        return response.json();
      }
    });
  ` });
}

function captured(evidence: WebQaEvidence | undefined): Extract<WebQaEvidence["status"], { kind: "captured" }> {
  if (evidence?.status.kind !== "captured") throw new Error(`Expected screenshot, got ${JSON.stringify(evidence?.status)}`);
  return evidence.status;
}

test("freezes redacted JPEG pixels at each pin and retries the exact batch across reloads", async ({ page, browserName }, testInfo) => {
  const bundle = await productionBundle();
  let assetRequests = 0;
  const requests: string[] = [];
  await page.route(FIXTURE_URL, route => route.fulfill({ contentType: "text/html", body: EVIDENCE_FIXTURE }));
  await page.route(/\/fixture\.svg\?token=synthetic$/, route => {
    assetRequests++;
    return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="84" height="44"><rect width="84" height="44" fill="magenta"/></svg>' });
  });
  await page.route("**/submit", async route => {
    requests.push(route.request().postData() ?? "");
    if (requests.length === 1) return route.abort();
    const { batchId } = JSON.parse(requests[0]!) as WebQaBatch;
    return route.fulfill({ json: { batchId, factory: "not-requested" } });
  });
  await page.goto(FIXTURE_URL);
  await mountEvidence(page, bundle);
  const first = page.locator(".first .target");
  const started = Date.now();
  const pending = await first.evaluate(element => {
    const root = document.querySelector("morpheus-web-qa")!.shadowRoot!;
    window.scrollTo(0, 300);
    window.dispatchEvent(new ErrorEvent("error", { message: "PRIVATE-ERROR" }));
    const rect = element.getBoundingClientRect();
    element.dispatchEvent(new MouseEvent("contextmenu", { button: 2, bubbles: true, composed: true, cancelable: true, detail: 1, clientX: rect.left + 40, clientY: rect.top + 20 }));
    const composer = root.querySelector<HTMLTextAreaElement>('[aria-label="Comment"]')!;
    composer.value = "First synthetic pin";
    composer.dispatchEvent(new Event("input"));
    composer.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true }));
    element.parentElement!.style.backgroundColor = "rgb(31, 210, 34)";
    element.textContent = "Changed after placement";
    return [root.querySelector<HTMLButtonElement>("button.primary")!.disabled, root.querySelector(".status")!.textContent];
  });
  expect(pending).toEqual([true, "Wait for the screenshot capture to finish."]);
  await expect(page.getByText("Screenshot attached", { exact: true })).toHaveCount(1);
  expect(requests).toEqual([]);
  const second = page.locator(".second .target");
  await second.evaluate(element => {
    window.scrollTo(0, 1000);
    (element as HTMLElement).focus({ preventScroll: true });
  });
  await second.click({ button: "right" });
  await page.getByRole("textbox", { name: "Comment" }).fill("Second synthetic pin");
  await expect(page.getByText("Screenshot attached", { exact: true })).toHaveCount(2);
  await expect(page.locator("[data-qa-capture-frame]")).toHaveCount(0);
  const drafts = () => page.evaluate(() => {
    const key = Object.keys(sessionStorage).find(name => name.startsWith("morpheus-qa-web:"))!;
    return (JSON.parse(sessionStorage.getItem(key)!) as { drafts: WebQaBatch["comments"] }).drafts;
  });
  const placed = await drafts();
  expect(assetRequests).toBe(1);
  expect(placed.map(pin => pin.scrollY)).toEqual([300, 1000]);
  expect(placed.map(pin => pin.evidence?.input)).toEqual(["right-click", "right-click"]);
  expect(placed[0]?.evidence?.elements?.[0]).toMatchObject({ tag: "p", role: "button", pressed: "false", position: "absolute", width: 170, height: 42 });
  expect(placed[0]?.evidence?.errorsSinceMount).toBe(1);
  expect(placed[0]?.evidence?.theme).toBe("light");
  for (const pin of placed) {
    expect(pin.evidence?.browser).toMatchObject({ family: browserName === "chromium" ? "Chrome" : "Safari", versionSource: "user-agent", version: /^\d+(?:\.\d+){0,3}$/ });
    expect(Date.parse(pin.evidence!.capturedAt)).toBeGreaterThanOrEqual(started);
    expect(Date.parse(pin.evidence!.capturedAt)).toBeLessThanOrEqual(Date.now());
    expect(JSON.stringify({ ...pin, evidence: { ...pin.evidence, status: undefined } })).not.toMatch(/PRIVATE-|fixture\.svg|Changed after placement/);
  }
  const firstImage = captured(placed[0]?.evidence);
  const secondImage = captured(placed[1]?.evidence);
  expect(firstImage.jpegBase64).not.toBe(secondImage.jpegBase64);
  const pixels = (image: typeof firstImage, points: number[][]) => page.evaluate(async ({ image, points }) => {
    const picture = new Image();
    picture.src = `data:image/jpeg;base64,${image.jpegBase64}`;
    await picture.decode();
    const canvas = document.createElement("canvas");
    canvas.width = picture.naturalWidth;
    canvas.height = picture.naturalHeight;
    const context = canvas.getContext("2d")!;
    context.drawImage(picture, 0, 0);
    return {
      dimensions: [picture.naturalWidth, picture.naturalHeight],
      colors: points.map(([x, y]) => [...context.getImageData(Math.floor(x! * canvas.width / innerWidth), Math.floor(y! * canvas.height / innerHeight), 1, 1).data].slice(0, 3)),
    };
  }, { image, points });
  const firstPixels = await pixels(firstImage, [[700, 150], [125, 25], [125, 62], [159, 145], [40, 210], [150, 210], [250, 210], [350, 210], [450, 210], [550, 210], [665, 210], [733, 273], [1110, 145]]);
  expect(firstPixels.dimensions).toEqual([firstImage.width, firstImage.height]);
  const secondPixels = await pixels(secondImage, [[700, 150], [125, 25], [125, 62]]);
  const expectPixels = (actual: number[][], expected: number[][]) => {
    expect(actual).toHaveLength(expected.length);
    expected.forEach((color, pixel) => color.forEach((channel, index) => expect(Math.abs(actual[pixel]![index]! - channel), `pixel ${pixel}, channel ${index}`).toBeLessThan(30)));
  };
  const mask = [101, 106, 114], yellow = [255, 205, 53], cyan = [37, 216, 210], white = [255, 255, 255];
  expectPixels(firstPixels.colors, [[218, 53, 39], yellow, cyan, white, mask, mask, mask, mask, mask, white, [35, 164, 72], [152, 50, 212], white]);
  expectPixels(secondPixels.colors, [[39, 93, 220], yellow, cyan]);
  if (process.env.QA_EVIDENCE_DIR) {
    await mkdir(process.env.QA_EVIDENCE_DIR, { recursive: true });
    await writeFile(join(process.env.QA_EVIDENCE_DIR, `pin-first-${testInfo.project.name}.jpg`), Buffer.from(firstImage.jpegBase64, "base64"));
    await writeFile(join(process.env.QA_EVIDENCE_DIR, `pin-second-${testInfo.project.name}.jpg`), Buffer.from(secondImage.jpegBase64, "base64"));
  }
  await page.reload();
  await mountEvidence(page, bundle);
  expect(await drafts()).toEqual(placed);
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Send not confirmed");
  await page.reload();
  await mountEvidence(page, bundle);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("status")).toContainText("Saved 2 comments.");
  expect(requests).toHaveLength(2);
  expect(requests[1]).toBe(requests[0]);
  expect((JSON.parse(requests[0]!) as WebQaBatch).comments.map(pin => pin.evidence)).toEqual(placed.map(pin => pin.evidence));
});

test("makes a pin's capture failure visible and still sends the feedback", async ({ page }) => {
  const bundle = await productionBundle();
  await page.route(FIXTURE_URL, route => route.fulfill({ contentType: "text/html", body: '<h1>Fixture</h1><div id="over-budget"></div>' }));
  const posted: WebQaBatch[] = [];
  await page.route("**/submit", route => {
    const batch = JSON.parse(route.request().postData()!) as WebQaBatch;
    posted.push(batch);
    return route.fulfill({ json: { batchId: batch.batchId, factory: "not-requested" } });
  });
  await page.goto(FIXTURE_URL);
  await page.evaluate(() => {
    document.querySelector("#over-budget")!.innerHTML = "<span></span>".repeat(2600);
  });
  await mountEvidence(page, bundle);
  await page.getByRole("heading", { name: "Fixture" }).click({ button: "right" });
  await page.getByLabel("Applies to").selectOption("page");
  await expect(page.getByText("Screenshot unavailable: page exceeds capture limits", { exact: true })).toBeVisible();
  await page.getByRole("textbox", { name: "Comment" }).fill("Feedback without a screenshot");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Saved 1 comment.");
  expect(posted[0]?.comments[0]).toMatchObject({ text: "Feedback without a screenshot", scope: "page", evidence: { input: "right-click", status: { kind: "unavailable", reason: "snapshot-limit" } } });
});

test("selected photo survives reload separately from automatic evidence", async ({ page }, testInfo) => {
  await page.route("https://qa.example.test/", route => route.fulfill({ contentType: "text/html", body: "<h1>Sample</h1>" }));
  await page.goto("https://qa.example.test/");
  const script = await productionBundle() + `
    ProductionQA.mountWebQa({
      project: "Fixture", accountKey: "test", canBuild: false, onClose() {},
      submit: async batch => {
        document.body.dataset.photo = batch.comments[0].photo.jpegBase64.slice(0,4);
        return {batchId: batch.batchId, factory: "not-requested"};
      }
    });`;
  await page.addScriptTag({ content: script });
  const heading = page.getByRole("heading");
  const buffer = await heading.screenshot();
  await heading.click({button: "right"});
  await page.getByLabel("Comment", {exact:true}).fill("Selected example");
  await page.locator('input[type=file]').setInputFiles({ name: "input.png", mimeType: "image/png", buffer });
  await expect(page.getByRole("button", { name: "Remove photo" })).toBeVisible();
  if (process.env.QA_EVIDENCE_DIR) await page.screenshot({path: join(process.env.QA_EVIDENCE_DIR, "photo-" + testInfo.project.name + ".png")});
  await page.reload();
  await page.addScriptTag({ content: script });
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.locator("body")).toHaveAttribute("data-photo", "/9j/");
});

test("checks setup, records and shows progress on automatic stop", async ({ page }, testInfo) => {
  await page.route("https://qa.example.test/", route => route.fulfill({ contentType: "text/html", body: "<h1>Sample</h1>" }));
  let configured = false;
  let ready!: () => void;
  const preparing = new Promise<void>(resolve => { ready = resolve; });
  let finish!: () => void;
  const hold = new Promise<void>(resolve => { finish = resolve; });
  await page.route("**/dictate", async route => {
    if (!configured) return route.fulfill({ status: 503 });
    if (route.request().headers()["x-qa-check"]) await preparing;
    else await hold;
    return route.fulfill({ json: { text: "Dictated words" } });
  });
  await page.goto("https://qa.example.test/");
  await page.addScriptTag({ content: await productionBundle() + `
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: async () => ({getTracks: () => []}) } });
    window.MediaRecorder = class {
      static isTypeSupported(){return true}
      start(){this.state = "recording";window.autoStop = () => this.stop()}
      stop(){this.state = "inactive";this.ondataavailable({data:new Blob(["sample"])});this.onstop()}
    };
    ProductionQA.mountWebQa({ project:"Fixture",accountKey:"test",canBuild:false,onClose(){},dictationUrl:"/dictate" });` });
  const capture = async (state: string) => {
    if (process.env.QA_EVIDENCE_DIR) await page.screenshot({path: join(process.env.QA_EVIDENCE_DIR, state + "-" + testInfo.project.name + ".png")});
  };
  await page.getByRole("heading").click({button:"right"});
  const mic = page.getByLabel("Dictate comment");
  await mic.click();
  await expect(page.getByText(/OpenAI API key/)).toBeVisible();
  await capture("setup");
  configured = true;
  await mic.click();
  const field = page.getByLabel("Comment", { exact: true });
  await field.press("Enter");
  await field.press("Meta+Enter");
  await expect(page.getByText("Preparing microphone…")).toBeVisible();
  ready();
  await expect(page.getByLabel("Stop recording")).toBeVisible();
  await field.press("Enter");
  await field.press("Meta+Enter");
  await expect(page.getByLabel("Stop recording")).toBeVisible();
  await capture("recording");
  await page.evaluate("window.autoStop()");
  await expect(mic).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("Transcribing…")).toBeVisible();
  await capture("transcribing");
  finish();
  await expect(page.getByLabel("Comment", {exact:true})).toHaveValue("Dictated words");
});

test("Mac Control-click places one pin without activating a button", async ({ page }, testInfo) => {
  test.skip(process.platform !== "darwin", "Native Mac secondary click");
  await page.route("https://qa.example.test/", route => route.fulfill({
    contentType: "text/html", body: '<button onclick="this.textContent=\'Activated\'">Target</button>',
  }));
  await page.goto("https://qa.example.test/");
  await page.addScriptTag({ content: await productionBundle() + `
    ProductionQA.mountWebQa({ project:"Fixture", accountKey:"test", canBuild:false, onClose(){} });` });
  const target = page.getByRole("button", { name: "Target" });
  await target.click({ modifiers: ["Control"] });
  await expect(page.locator("morpheus-web-qa .pin")).toHaveCount(1);
  await expect(page.getByRole("textbox", { name: "Comment" })).toBeFocused();
  await expect(target).toBeVisible();
  if (process.env.QA_EVIDENCE_DIR) {
    await mkdir(process.env.QA_EVIDENCE_DIR, { recursive: true });
    await page.screenshot({ path: join(process.env.QA_EVIDENCE_DIR, `control-${testInfo.project.name}.png`) });
  }
  await target.click({ position: { x: 5, y: 8 } });
  await expect(page.getByRole("button", { name: "Activated" })).toBeVisible();
});

for (const failure of ["shadow", "theme", "strict CSP"]) {
  test(`recovers from blocked ${failure} during startup without refreshing`, async ({ page }, testInfo) => {
    await page.route("https://qa.example.test/", route => route.fulfill({
      headers: failure === "strict CSP" ? { "Content-Security-Policy": "style-src 'self'" } : {},
      contentType: "text/html", body: '<button>Page</button>',
    }));
    await page.goto("https://qa.example.test/");
    await page.addScriptTag({ content: await productionBundle() + `
      window.launch = () => ProductionQA.mountWebQa({
        project: "Fixture", accountKey: "test", canBuild: false, captureEvidence: true, onClose() {},
        submit: async batch => {
          document.body.dataset.saved = batch.comments.map(c => c.text).join();
          return {batchId: batch.batchId, factory: "not-requested"};
        }
      });
      launch();` });
    const target = page.getByRole("button", { name: "Page", exact: true });
    const comment = page.getByRole("textbox", { name: "Comment" });
    const close = page.getByRole("button", { name: "Close QA" });
    await target.click({ button: "right" });
    await comment.fill("First");
    await close.click();
    await page.evaluate(mode => {
      const site = new CSSStyleSheet();
      site.replaceSync("button { color: red }");
      document.adoptedStyleSheets = [site];
      const refuse = () => { throw new DOMException("Blocked", "SecurityError"); };
      if (mode !== "theme") Element.prototype.attachShadow = refuse;
      else {
        const original = window.getComputedStyle;
        window.getComputedStyle = (el, pseudo) => el === document.body ? refuse() : original(el, pseudo);
      }
      (window as unknown as { launch(): void }).launch();
    }, failure);
    await expect(page.locator("morpheus-web-qa")).toHaveCount(0);
    await expect(page.getByRole("complementary")).toHaveCSS("position", "fixed");
    await expect(target).toHaveCSS("color", "rgb(255, 0, 0)");
    await expect(page.getByRole("button", { name: /^First/ })).toBeVisible();
    await page.mouse.click(240, 150, { button: "right" });
    await comment.fill("Second");
    await expect(page.locator(".pin")).toHaveCount(2);
    const send = page.getByRole("button", { name: "Send", exact: true });
    await expect(send).toBeEnabled({ timeout: 8000 });
    if (process.env.QA_EVIDENCE_DIR) {
      await mkdir(process.env.QA_EVIDENCE_DIR, { recursive: true });
      await page.screenshot({ path: join(process.env.QA_EVIDENCE_DIR, `${failure}-${testInfo.project.name}.png`) });
    }
    await send.click();
    await expect(page.locator("body")).toHaveAttribute("data-saved", "First,Second");
    await close.click();
    await expect(page.locator("[data-morpheus-qa-panel]")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.style.marginInlineEnd)).toBe("");
    expect(await page.evaluate(() => document.adoptedStyleSheets.length)).toBe(1);
    await expect(target).toHaveCSS("color", "rgb(255, 0, 0)");
  });
}

for (const width of [1440, 1024, 390]) {
  test(`four right-clicks keep four editable pins at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route(FIXTURE_URL, route => route.fulfill({
      contentType: "text/html", body: "<main style='height:250px'><h1>Review</h1></main>",
    }));
    await page.goto(FIXTURE_URL);
    await page.addScriptTag({ content: await productionBundle() + `
      ProductionQA.mountWebQa({ project:"Fixture", accountKey:"test", canBuild:true, captureEvidence:true, onClose(){} });` });
    const editor = page.locator("li.focused textarea");
    for (let i = 1; i <= 4; i++) {
      const x = i * 70, y = 100 + i * 30;
      await page.mouse.click(x, y, { button: "right" });
      const pin = page.locator(".pin.live").nth(i - 1);
      await expect(pin).toHaveText(String(i));
      await expect(pin).toHaveCSS("left", x + "px");
      await expect(pin).toHaveCSS("top", y + "px");
      await expect(editor).toBeFocused();
    }
    await editor.fill("Adjust the spacing");
    await expect(page.getByText("Screenshot attached", { exact: true })).toHaveCount(4);
    await expect(editor).toBeFocused();
    await expect(editor).toBeInViewport();
    if (process.env.QA_EVIDENCE_DIR) await page.screenshot({ path: join(process.env.QA_EVIDENCE_DIR, `pins-${width}-${testInfo.project.name}.png`) });
    await page.locator(".pin.live").first().click();
    await editor.fill("Update heading");
    await editor.press("Enter");
    await page.locator(".pin.live").last().click();
    await expect(editor).toHaveValue("Adjust the spacing");
  });
}

for (const height of ["auto", "100%"]) {
  test(`final control stays pinnable with root height ${height}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route(FIXTURE_URL, route => route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html style="height:${height};margin-bottom:7px!important"><body><main style="height:1800px"></main><button style="width:220px">Last control</button></body></html>`,
    }));
    await page.goto(FIXTURE_URL);
    await page.addScriptTag({ content: await productionBundle() + `
      ProductionQA.mountWebQa({ project:"Fixture", accountKey:"test", onClose(){} });` });
    const target = page.getByRole("button", { name: "Last control" });
    for (const [index, width] of [390, 390, 999, 1000, 390].entries()) {
      if (index > 1) await page.setViewportSize({ width, height: 844 });
      await expect(page.locator("body > [data-qa-chrome]")).toHaveCount(width < 1000 ? 2 : 1);
      const xOffset = 8 + index * 45;
      await expect.poll(() => target.evaluate((el, offset) => {
        window.scrollTo(0, document.documentElement.scrollHeight);
        const { x, y } = el.getBoundingClientRect();
        return document.elementFromPoint(x + offset, y + 8) === el;
      }, xOffset)).toBe(true);
      await target.click({ position: { x: xOffset, y: 8 }, button: "right" });
      await expect(page.locator(".pin")).toHaveCount(index + 1);
      await page.locator("li.focused textarea").fill("Check the final control");
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      if (process.env.QA_EVIDENCE_DIR) await page.screenshot({
        path: join(process.env.QA_EVIDENCE_DIR, `footer-${height}-${index}-${testInfo.project.name}.png`),
      });
      if (width === 1000) await expect(page.locator("html")).toHaveCSS("margin-bottom", "7px");
    }
    await page.getByRole("button", { name: "Close QA" }).click();
    expect(await page.evaluate(() => document.documentElement.style.getPropertyPriority("margin-bottom"))).toBe("important");
    await expect(page.locator("[data-qa-chrome]")).toHaveCount(0);
    await expect(page.locator("html")).toHaveCSS("margin-bottom", "7px");
  });
}
