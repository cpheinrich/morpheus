import { expect, test } from "@playwright/test";
import { prepareBookReaderHtml } from "../../src/research-library/client.js";

test("chapter links scroll inside the isolated book", async ({ page }) => {
  const source = `<!doctype html><html><head>
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
    <base href="https://example.invalid/" target="_top">
    </head><body><a href="#chapter">Go</a><div style="height:4000px"></div>
    <h2 id="chapter">Chapter</h2></body></html>`;
  const html = await page.evaluate(prepareBookReaderHtml, source);
  await page.setContent('<iframe sandbox="" referrerpolicy="no-referrer"></iframe>');
  const frame = page.locator("iframe");
  await frame.evaluate((el: HTMLIFrameElement, content) => { el.srcdoc = content; }, html);
  const book = frame.contentFrame();
  const chapter = book.getByRole("heading", { name: "Chapter" });
  await expect(chapter).toBeAttached();
  await expect(chapter).not.toBeInViewport();
  await book.getByRole("link", { name: "Go" }).click();
  await expect(chapter).toBeInViewport();
  expect(await frame.evaluate((el: HTMLIFrameElement) => el.contentDocument === null)).toBe(true);
  await expect(page).toHaveURL("about:blank");
});
