import type { ReactNode } from "react";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "@xyflow/react/dist/style.css";
import "./style.css";

export const metadata = {
  title: "AI War Room · Operations",
  description:
    "Investigate simulated infrastructure failures and verify recoveries.",
};
export default function Root({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={GeistSans.variable + " " + GeistMono.variable}>
      <body>{children}</body>
    </html>
  );
}
