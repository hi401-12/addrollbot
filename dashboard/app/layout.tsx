import { botName } from "@/lib/brand.mjs";
import "./globals.css";
import type { ReactNode } from "react";

export const metadata = { title: `${botName} | サーバー管理`, robots: { index: false, follow: false } };
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
