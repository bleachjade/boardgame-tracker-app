import './globals.css'
import type { Metadata, Viewport } from 'next'
import Script from 'next/script'
import { AuthGroupProvider } from '@/components/AuthGroupProvider'
import { AppToaster } from '@/components/AppToaster'
import { Analytics } from "@vercel/analytics/next"
import { SpeedInsights } from "@vercel/speed-insights/next"

export const metadata: Metadata = {
  title: "Boardgame Tracker",
  description: "Manage your board game collection and log scores.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "BG Tracker",
  },

  // Open Graph configuration (Facebook, Discord, LinkedIn, etc.)
  openGraph: {
    title: 'Boardgame Tracker',
    description: 'Manage your master library, track pre-orders, and log game night scores with friends.',
    url: 'https://boardgame-tracker-app.vercel.app/', // Replace with your actual live production URL
    siteName: 'Boardgame Tracker',
    locale: 'en_US',
    type: 'website',
  }
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
}

// Runs before paint so a saved dark theme never flashes light first.
const themeScript = `(function(){try{var t=localStorage.getItem('boardgame-tracker-theme');if(t==='dark'){document.documentElement.classList.add('dark');document.documentElement.style.colorScheme='dark';}}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <Script id="theme-init" strategy="beforeInteractive" dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="bg-gray-50 text-gray-900 font-sans">
        <AuthGroupProvider>
          {children}
          <AppToaster />
        </AuthGroupProvider>
      </body>
      <Analytics />
      <SpeedInsights />
    </html>
  )
}
