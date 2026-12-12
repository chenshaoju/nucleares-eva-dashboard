import type { Metadata } from "next";
import "./globals.css";

// EVA-UI's components/evangelion/fonts.ts loads the Geist, Barlow Condensed,
// Shippori Mincho and other faces with next/font/google, so no extra fonts here.
export const metadata: Metadata = {
  title: "NERV // Nucleares Reactor Status Board",
  description: "EVA-UI control room dashboard for the Nucleares Status tablet webserver.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}
