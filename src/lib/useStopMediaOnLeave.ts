"use client";

import { useEffect, type RefObject } from "react";

export function stopHtmlMedia(el: HTMLMediaElement | null, unload = false) {
  if (!el) return;
  try {
    el.pause();
    if (unload) {
      el.removeAttribute("src");
      el.load();
    }
  } catch {
    // Ignore media cleanup errors
  }
}

/**
 * Immediately pauses and unloads an <audio> or <video> element when the user
 * navigates away, switches tabs, minimizes the browser, or closes the page.
 */
export function useStopMediaOnLeave(
  ref: RefObject<HTMLMediaElement | null>
) {
  useEffect(() => {
    const capturedEl = ref.current;
    const onVisibilityChange = () => {
      if (document.hidden) {
        stopHtmlMedia(ref.current, false);
      }
    };
    const onPageHide = () => {
      stopHtmlMedia(ref.current, true);
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", onPageHide);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onPageHide);
      stopHtmlMedia(capturedEl, true);
    };
  }, [ref]);
}
