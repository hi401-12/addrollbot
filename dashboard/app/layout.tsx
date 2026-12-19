import "./globals.css";
import type { ReactNode } from "react";

export const metadata = { title: "AddRollBot | 開発環境の確認" };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="ja"><body>{children}</body></html>;
}
