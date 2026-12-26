import type { Metadata } from "next";
import "@fontsource-variable/manrope";
import "@fontsource-variable/noto-sans-devanagari";
import "./globals.css";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "BIS Connect AI | Indian Standards assistant",
  description:
    "Explore Indian Standards, certification, testing and hallmarking with official sources. Independent pilot.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
