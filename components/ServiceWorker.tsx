"use client";

import { useEffect } from "react";

/** Starts the service worker, which lets the app open offline. */
export function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register(`/sw.js?v=${process.env.NEXT_PUBLIC_BUILD_ID}`, { updateViaCache: "none" })
      .catch(() => console.warn("Offline support could not start."));
  }, []);
  return null;
}
