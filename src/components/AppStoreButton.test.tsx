import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { createElement } from "react";
import { AppStoreButton, appStoreBadgeSrc, appStoreButtonVisible } from "@/components/AppStoreButton";

describe("AppStoreButton", () => {
  it("shows on the website once the listing is live", () => {
    expect(appStoreButtonVisible(false, true)).toBe(true);
  });
  it("never shows inside the native app", () => {
    expect(appStoreButtonVisible(true, true)).toBe(false);
  });
  it("stays hidden until the listing is live", () => {
    expect(appStoreButtonVisible(false, false)).toBe(false);
  });
  it("picks the English or Spanish badge file", () => {
    expect(appStoreBadgeSrc("en")).toBe("/badges/app-store-en.svg");
    expect(appStoreBadgeSrc("es")).toBe("/badges/app-store-es.svg");
  });
  it("renders nothing on the server or first paint", () => {
    expect(renderToString(createElement(AppStoreButton))).toBe("");
  });
});
