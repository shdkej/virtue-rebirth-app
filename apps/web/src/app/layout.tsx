import type { Metadata, Viewport } from "next";
import "@/styles/globals.css";
import Script from "next/script";
import { VisitAnalytics } from "@/components/visit-analytics";
import { AddDraftProvider } from "@/components/add-draft";
import { BottomNav } from "@/components/bottom-nav";
import { ToastViewport } from "@/components/toast";

export const metadata: Metadata = {
  title: "덕 쌓기 · 환생",
  manifest: "/manifest.webmanifest",
  applicationName: "덕 쌓기",
  appleWebApp: { capable: true, title: "덕 쌓기", statusBarStyle: "default" },
  icons: {
    icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  description: "오늘 1덕만 쌓아볼까요? — Brush Up Life에서 영감받은 모바일 라이프 게임",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#fafafa",
  // Extend the layout under the notch/home-indicator so `env(safe-area-inset-*)`
  // resolves to real values — the bottom nav relies on the bottom inset.
  viewportFit: "cover",
};

// Inline script to apply theme class before hydration — avoids flash.
// Keeps in sync with `THEME_KEY` in src/lib/store.ts ("virtue.theme.v1").
const THEME_INIT_SCRIPT = `(()=>{try{var t=localStorage.getItem('virtue.theme.v1');if(t==='dark')document.documentElement.classList.add('dark');}catch(e){}})();`;

// Browser records belong to their origin. Keep the old host usable when it holds app state.
const DOMAIN_MOVE_SCRIPT = `(() => {
  if (location.hostname !== "virtue.aws.shdkej.com") return;
  try {
    if ([localStorage, sessionStorage].some(store =>
      Object.keys(store).some(key => key.startsWith("virtue."))
    )) return;
  } catch { return; }
  const target = new URL(location.href);
  target.hostname = "virtue.minimalcollector.com";
  location.replace(target.href);
})();`;

const RootLayout = ({ children }: { children: React.ReactNode }) => (
  <html lang="ko">
    <head>
      <script dangerouslySetInnerHTML={{ __html: DOMAIN_MOVE_SCRIPT }} />
      {process.env.NODE_ENV === "production" && <Script src="/pwa.js" strategy="beforeInteractive" />}
      <Script src="/first-visit.js" strategy="beforeInteractive" />
      <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
    </head>
    <body>
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-background">
        {/* Reserve room for the fixed bottom nav (incl. its safe-area inset) so
            the last bit of scrollable content never hides behind it. */}
        <main className="flex-1 pb-[calc(7rem+env(safe-area-inset-bottom))]"><VisitAnalytics /><AddDraftProvider>{children}</AddDraftProvider></main>
        <BottomNav />
      </div>
      <ToastViewport />
    </body>
  </html>
);

export default RootLayout;
