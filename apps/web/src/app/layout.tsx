import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "ZIK CREWVAULT | Financial Accountability",
    template: "%s | ZIK CREWVAULT",
  },
  description:
    "Financial accountability beyond the transaction. Powered by ZIK Technologies.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
