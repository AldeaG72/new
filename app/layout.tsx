import type { Metadata, Viewport } from "next";
import { Big_Shoulders, Inter, Nunito, Space_Grotesk } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { MotionRoot } from "@/components/motion/motion-root";
import { ScrollRail } from "@/components/scroll-rail";
import { SmoothScroll } from "@/components/smooth-scroll";
import "./globals.css";

// Gig-poster face: tall, condensed, loud. Only for the few big moments (hero, event title).
const poster = Big_Shoulders({ variable: "--font-big-shoulders", subsets: ["latin", "latin-ext"], weight: ["700", "900"] });

const inter = Inter({ variable: "--font-inter", subsets: ["latin", "latin-ext"] });
const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin", "latin-ext"],
});

// Rounded face for the biletzel wordmark (matches the supplied logo).
const nunito = Nunito({ variable: "--font-nunito", subsets: ["latin", "latin-ext"], weight: ["600", "800"] });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("meta");
  return { title: t("title"), description: t("description") };
}

export const viewport: Viewport = {
  themeColor: "#0a0a0b",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={`${inter.variable} ${spaceGrotesk.variable} ${nunito.variable} ${poster.variable}`}>
      <body className="min-h-dvh antialiased">
        <SmoothScroll />
        <ScrollRail />
        <NextIntlClientProvider>
          <MotionRoot>{children}</MotionRoot>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
