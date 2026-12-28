// @vitest-environment jsdom
import { expect, it } from "vitest";
import { prepareBookReaderHtml } from "../src/research-library/client.js";

it("keeps chapter links in the reader and preserves the publisher's restrictions", () => {
  const policy = "default-src 'none'; style-src 'unsafe-inline'";
  const html = prepareBookReaderHtml(`<!doctype html><html lang="en"><head>
    <meta http-equiv="Content-Security-Policy" content="${policy}">
    <meta name="referrer" content="no-referrer">
    <base href="https://example.invalid/" target="_top"><base target="_parent">
    </head><body><a href="#ch">Chapter</a><h2 id="ch">One &amp; two</h2></body></html>`);
  const book = new DOMParser().parseFromString(html, "text/html");
  expect(book.compatMode).toBe("CSS1Compat");
  expect(book.documentElement.lang).toBe("en");
  expect(book.querySelectorAll("base")).toHaveLength(1);
  expect(book.head.firstElementChild?.outerHTML).toBe('<base href="about:srcdoc">');
  expect(book.querySelector("a")?.getAttribute("href")).toBe("#ch");
  expect(book.getElementById("ch")?.textContent).toBe("One & two");
  expect(book.querySelector("meta[http-equiv]")?.getAttribute("content")).toBe(policy);
  expect(book.querySelector('meta[name="referrer"]')?.getAttribute("content")).toBe("no-referrer");
});

it("appends the scrolling defaults after the book's own styles", () => {
  const html = prepareBookReaderHtml("<style>body { overflow: hidden; }</style><p>Page</p>");
  const book = new DOMParser().parseFromString(html, "text/html");
  const styles = book.querySelectorAll("style");
  expect(styles).toHaveLength(2);
  expect(styles[0]?.textContent).toBe("body { overflow: hidden; }");
  expect(styles[1]?.textContent).toContain("overflow-y: scroll !important");
  expect(styles[1]?.textContent).toContain("body { overflow: visible !important; }");
  expect(styles[1]?.textContent).toContain("scrollbar-gutter: stable");
});
