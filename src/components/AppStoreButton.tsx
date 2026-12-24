import { useEffect, useState } from "react";
import { APP_STORE_LIVE, APP_STORE_URL } from "@/lib/app-links";
import { L } from "@/lib/i18n";
import { isNativeApp } from "@/lib/native";

/** The button shows only on the website, and only once the listing is live. */
export function appStoreButtonVisible(native: boolean, live: boolean = APP_STORE_LIVE): boolean {
  return live && !native;
}

/**
 * Website-only "Download on the App Store" button.
 * Never shown inside the packaged iPhone/iPad/Android app: Apple's Kids rules
 * (1.3 and 2.3.10) don't allow store links or other-store promotion on the
 * child side. Renders nothing on the server and on first paint, and decides
 * after mount, so the native app never flashes it (same pattern as
 * WebLegalFooter). Google Play is intentionally not linked yet.
 */
export function AppStoreButton({ className = "" }: { className?: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    setShow(appStoreButtonVisible(isNativeApp()));
  }, []);
  if (!show) return null;
  return (
    <a
      href={APP_STORE_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-block rounded-xl bg-night px-5 py-3 text-center font-ui text-sm font-semibold !text-cream !no-underline ${className}`}
    >
      🍎 {L("Download on the App Store", "Descargar en el App Store")}
    </a>
  );
}
