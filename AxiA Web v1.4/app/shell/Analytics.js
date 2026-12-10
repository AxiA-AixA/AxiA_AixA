"use client";

// Google Analytics (visits, pages, where people come from), only with the visitor's consent:
// nothing is loaded and no cookie is set until they press "Allow" (UK GDPR / PECR).
// Turned on by the measurement ID in .env.local:  NEXT_PUBLIC_GA_ID=G-XXXXXXXXXX  (then rebuild).
// Without it nothing shows. "Cookie settings" in the ⋯ menu asks again (window event axia-consent).
// GA4 counts page changes inside the app by itself (enhanced measurement: browser history events).

import { useEffect, useState } from "react";
import Script from "next/script";

const GA = /^G-[A-Z0-9]+$/.test(process.env.NEXT_PUBLIC_GA_ID ?? "") ? process.env.NEXT_PUBLIC_GA_ID : null;
const KEY = "axia-analytics"; // "granted" | "denied", per browser

export default function Analytics() {
  const [choice, setChoice] = useState(null); // null until read: nothing on the first render
  useEffect(() => {
    try { setChoice(localStorage.getItem(KEY) ?? "ask"); } catch { setChoice("ask"); }
    const again = () => {
      const was = localStorage.getItem(KEY);
      try { localStorage.removeItem(KEY); } catch {}
      if (was === "granted") location.reload(); // unload GA
      else setChoice("ask");
    };
    addEventListener("axia-consent", again);
    return () => removeEventListener("axia-consent", again);
  }, []);
  if (!GA || !choice || choice === "denied") return null;

  const pick = (c) => { try { localStorage.setItem(KEY, c); } catch {} setChoice(c); };
  if (choice === "granted") return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA}`} strategy="afterInteractive" />
      <Script id="ga-init" strategy="afterInteractive">
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA}');`}
      </Script>
    </>
  );
  return (
    <div className="glass" role="dialog" aria-label="Analytics cookies"
      style={{ position: "fixed", left: 16, bottom: 16, zIndex: 900, maxWidth: 340, padding: "12px 14px", borderRadius: 12, fontSize: 12, lineHeight: 1.45 }}>
      <p style={{ marginBottom: 10 }}>AxiA uses Google Analytics cookies to count visits and see which pages are used, so we can improve it. Nothing about your references is sent.</p>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" className="btn primary" onClick={() => pick("granted")}>Allow</button>
        <button type="button" className="btn" onClick={() => pick("denied")}>No thanks</button>
      </div>
    </div>
  );
}
