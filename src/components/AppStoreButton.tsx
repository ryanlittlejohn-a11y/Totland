import { useEffect, useState } from "react";
import { APP_STORE_LIVE, APP_STORE_URL } from "@/lib/app-links";
import { getLang, L, type Lang } from "@/lib/i18n";
import { isNativeApp } from "@/lib/native";

/** The button shows only on the website, and only once the listing is live. */
export function appStoreButtonVisible(native: boolean, live: boolean = APP_STORE_LIVE): boolean {
  return live && !native;
}

/**
 * Apple's own badge artwork, unmodified, from Apple's Marketing Resources page
 * (developer.apple.com/app-store/marketing/guidelines). Drop the downloaded
 * black "Download on the App Store" SVGs into /public/badges/ with these names.
 * Never redraw, recolor, crop or translate them ("App Store" stays English).
 */
export function appStoreBadgeSrc(lang: Lang): string {
  return lang === "es" ? "/badges/app-store-es.svg" : "/badges/app-store-en.svg";
}

/**
 * Website-only "Download on the App Store" badge link.
 * Never shown inside the packaged iPhone/iPad/Android app: Apple's Kids rules
 * (1.3 and 2.3.10) don't allow store links or other-store promotion on the
 * child side. Renders nothing on the server and on first paint, and decides
 * after mount, so the native app never flashes it (same pattern as
 * WebLegalFooter). Google Play is intentionally not linked yet.
 *
 * Apple's badge rules: minimum 40 px tall on screen (we use 48), clear space of
 * at least a quarter of the badge height on every side (12 px padding), no
 * extra border, background, shadow or effects. If the badge file is missing, a
 * plain text link is shown instead so the link never breaks.
 */
export function AppStoreButton({ className = "" }: { className?: string }) {
  const [show, setShow] = useState(false);
  const [badgeFailed, setBadgeFailed] = useState(false);
  useEffect(() => {
    setShow(appStoreButtonVisible(isNativeApp()));
  }, []);
  if (!show) return null;
  const label = L("Download on the App Store", "Descárgalo en el App Store");
  if (badgeFailed) {
    return (
      <a
        href={APP_STORE_URL}
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-block rounded-xl bg-night px-5 py-3 text-center font-ui text-sm font-semibold !text-cream !no-underline ${className}`}
      >
        🍎 {label}
      </a>
    );
  }
  return (
    <a
      href={APP_STORE_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      className={`inline-block p-3 !no-underline ${className}`}
    >
      <img
        src={appStoreBadgeSrc(getLang())}
        alt={label}
        height={48}
        className="block h-12 w-auto"
        onError={() => setBadgeFailed(true)}
      />
    </a>
  );
}
