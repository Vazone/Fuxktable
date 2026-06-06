import { NextResponse } from "next/server"
import { apiHandler } from "@/server/common/http"
import { assertMetricsAccess, renderPrometheusMetrics } from "@/server/common/metrics"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  return apiHandler(async () => {
    assertMetricsAccess(request)
    return new NextResponse(renderPrometheusMetrics(), {
      headers: {
        "content-type": "text/plain; version=0.0.4; charset=utf-8",
        "cache-control": "no-store"
      }
    })
  })
}
