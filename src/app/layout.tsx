import type { Metadata } from "next";
import { SerwistProvider } from "@serwist/turbopack/react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Regiduría",
  description: "Aplicación de gestión escénica para producciones, cues y modo función.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" suppressHydrationWarning className="h-full" data-scroll-behavior="smooth" data-theme="dark">
      <body className="min-h-full bg-slate-950 text-slate-100 antialiased">
        <script
          // Applies the saved day/night choice before the first paint so the
          // app does not flash the dark theme when day mode is selected.
          dangerouslySetInnerHTML={{
            __html:
              'try{var s=localStorage.getItem("regiduria:theme");var t=(s==="light"||s==="dark")?s:(window.matchMedia("(prefers-color-scheme: light)").matches?"light":"dark");if(t==="light"){document.documentElement.setAttribute("data-theme","light")}}catch(e){}',
          }}
        />
        <SerwistProvider
          swUrl="/serwist/sw.js"
          disable={process.env.NODE_ENV === "development"}
          reloadOnOnline={false}
        >
          {children}
        </SerwistProvider>
      </body>
    </html>
  );
}
