import "@fontsource/barlow-semi-condensed/latin-500.css";
import "@fontsource/barlow-semi-condensed/latin-600.css";
import "./style.css";
import { render } from "preact";
import { isNative } from "./native";
import { App } from "./ui/App";

render(<App />, document.body);

if (!isNative && import.meta.env.PROD && "serviceWorker" in navigator) {
  // Registered after load so the first visit isn't slowed down; the assets it missed are fetched into the cache.
  addEventListener("load", async () => {
    await navigator.serviceWorker.register("./sw.js");
    await navigator.serviceWorker.ready;
    const cache = await caches.open("keyloom-1");
    const urls = performance.getEntriesByType("resource").map((r) => r.name).filter((u) => u.includes("/assets/"));
    await cache.addAll(["./", ...new Set(urls)]).catch(() => {});
  });
}
