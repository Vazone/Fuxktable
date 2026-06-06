export interface PageStaticAssetSummary {
  page: string
  assets: string[]
  styles: string[]
  scripts: string[]
}

export function staticAssetPaths(html: string) {
  const paths = new Set<string>()
  const pattern = /\b(?:href|src)="([^"]+)"/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(html))) {
    const value = match[1].replace(/&amp;/g, "&")
    const pathname = value.split("?")[0]
    if (value.startsWith("/_next/static/") && (pathname.endsWith(".css") || pathname.endsWith(".js"))) {
      paths.add(value)
    }
  }
  return [...paths]
}

export function assertHealthyPageHtml(page: string, html: string): PageStaticAssetSummary {
  if (!html.includes("<html") && !html.includes("<!DOCTYPE html")) {
    throw new Error(`${page} did not return an HTML document`)
  }
  if (html.includes('__next_error__') || html.includes("Application error: a client-side exception has occurred")) {
    throw new Error(`${page} returned a Next.js error page`)
  }

  const assets = staticAssetPaths(html)
  const styles = assets.filter((asset) => asset.split("?")[0].endsWith(".css"))
  const scripts = assets.filter((asset) => asset.split("?")[0].endsWith(".js"))
  if (styles.length === 0) throw new Error(`${page} did not reference any stylesheet`)
  if (scripts.length === 0) throw new Error(`${page} did not reference any client script`)

  return {
    page,
    assets,
    styles,
    scripts
  }
}

export function expectedStaticAssetContentType(asset: string) {
  return asset.split("?")[0].endsWith(".css") ? "css" : "javascript"
}

export function assertStaticAssetResponse(page: string, asset: string, body: string, contentType: string) {
  const bytes = Buffer.byteLength(body)
  if (bytes === 0) throw new Error(`${page} referenced empty static asset ${asset}`)

  const expected = expectedStaticAssetContentType(asset)
  if (!contentType.includes(expected)) {
    throw new Error(`${page} referenced ${asset} with unexpected content type ${contentType || "unknown"}`)
  }
}
