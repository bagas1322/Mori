"use client";

import { useEffect } from "react";
import { useSettingsStore } from "@/store/useSettingsStore";

export function ThemeSync() {
  const { theme, font, scale, bgPattern, locale } = useSettingsStore();

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", theme);
    root.setAttribute("data-font", font);
    root.setAttribute("data-scale", scale);
    root.setAttribute("data-bg", bgPattern);
    root.setAttribute("lang", locale);
    root.setAttribute("dir", locale === "ar" ? "rtl" : "ltr");
  }, [theme, font, scale, bgPattern, locale]);

  return null;
}
