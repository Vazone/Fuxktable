import type { Metadata } from "next"
import { APP_DESCRIPTION, APP_NAME } from "@/lib/brand"
import "./globals.css"

export const metadata: Metadata = {
  title: APP_NAME,
  description: APP_DESCRIPTION
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  )
}
