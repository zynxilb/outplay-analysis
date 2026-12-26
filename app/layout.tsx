import type { Metadata, Viewport } from "next";
import { Cairo, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  weight: ["400", "600", "700", "800"],
  variable: "--font-cairo",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Outplay — Where Chess Lives | تحليل الشطرنج بالعربي",
  description:
    "Outplay مساحة شطرنج عربية تبدأ بتحليل المباريات وفهم النقلات، وتتوسع خطوة بخطوة نحو اللعب والتعلّم والمجتمع.",
  applicationName: "Outplay",
  openGraph: {
    title: "Outplay — Where Chess Lives",
    description:
      "تحليل شطرنج بالعربية مبني على الدليل. ابدأ بمباراتك، وافهم كل نقلة.",
    locale: "ar_EG",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "Outplay — Where Chess Lives",
    description: "مساحة شطرنج عربية تبدأ من فهم كل نقلة.",
  },
};

export const viewport: Viewport = {
  themeColor: "#FAF7F2",
  colorScheme: "light",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="ar"
      dir="rtl"
      className={`${cairo.variable} ${jetbrainsMono.variable}`}
    >
      <body className="bg-[#FAF7F2] text-[#2C2A26] antialiased">{children}</body>
    </html>
  );
}
