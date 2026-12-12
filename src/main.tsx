import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/cairo/400.css";
import "@fontsource/cairo/600.css";
import "@fontsource/cairo/700.css";
import "@fontsource/cairo/800.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/700.css";
import "./index.css";
import "./light.css";
import App from "./App";
import FloatingApp from "./components/FloatingApp";
import { applyPrefs, applyPrefsNow, cachedPrefs, watchAutoTheme } from "./theme";

// Paint the cached theme/lang instantly (no flash), then refresh from IPC.
applyPrefsNow(cachedPrefs());
watchAutoTheme();
try {
  window.fastlock?.settingsGet().then((s) => applyPrefs(s as any)).catch(() => {});
} catch { /* ignore */ }

const isFloat = window.location.hash === "#float";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {isFloat ? <FloatingApp /> : <App />}
  </StrictMode>
);
