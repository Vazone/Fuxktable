import { describe, expect, it } from "vitest"
import { assertHealthyPageHtml, assertStaticAssetResponse, expectedStaticAssetContentType, staticAssetPaths } from "./smoke-static-assets"

const validHtml = `
<!DOCTYPE html>
<html>
  <head>
    <link rel="stylesheet" href="/_next/static/css/app.css">
    <script src="/_next/static/chunks/runtime.js"></script>
    <script src="/_next/static/chunks/page.js?cache=1&amp;v=2"></script>
  </head>
  <body><main>Fuxktable</main></body>
</html>
`

describe("smoke static asset helpers", () => {
  it("extracts Next static CSS and JS paths from page HTML", () => {
    expect(staticAssetPaths(validHtml)).toEqual([
      "/_next/static/css/app.css",
      "/_next/static/chunks/runtime.js",
      "/_next/static/chunks/page.js?cache=1&v=2"
    ])
  })

  it("summarizes healthy pages with stylesheets and scripts", () => {
    const summary = assertHealthyPageHtml("/workspaces", validHtml)

    expect(summary.styles).toEqual(["/_next/static/css/app.css"])
    expect(summary.scripts).toHaveLength(2)
    expect(summary.assets).toHaveLength(3)
  })

  it("rejects Next error pages before static asset checks pass", () => {
    expect(() =>
      assertHealthyPageHtml(
        "/tables/example",
        '<html id="__next_error__"><body>Application error: a client-side exception has occurred</body></html>'
      )
    ).toThrow("returned a Next.js error page")
  })

  it("requires both stylesheet and client script references", () => {
    expect(() => assertHealthyPageHtml("/workspaces", '<html><script src="/_next/static/chunks/app.js"></script></html>')).toThrow("stylesheet")
    expect(() => assertHealthyPageHtml("/workspaces", '<html><link rel="stylesheet" href="/_next/static/css/app.css"></html>')).toThrow("client script")
  })

  it("validates static asset content types and non-empty bodies", () => {
    expect(expectedStaticAssetContentType("/_next/static/css/app.css")).toBe("css")
    expect(expectedStaticAssetContentType("/_next/static/chunks/app.js")).toBe("javascript")
    expect(() => assertStaticAssetResponse("/workspaces", "/_next/static/css/app.css", "body{}", "text/css; charset=utf-8")).not.toThrow()
    expect(() => assertStaticAssetResponse("/workspaces", "/_next/static/chunks/app.js", "console.log(1)", "application/javascript")).not.toThrow()
    expect(() => assertStaticAssetResponse("/workspaces", "/_next/static/css/app.css", "", "text/css")).toThrow("empty static asset")
    expect(() => assertStaticAssetResponse("/workspaces", "/_next/static/chunks/app.js", "<html></html>", "text/html")).toThrow("unexpected content type")
  })
})
