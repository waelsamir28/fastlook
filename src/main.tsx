import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/cairo/400.css";
import "@fontsource/cairo/600.css";
import "@fontsource/cairo/700.css";
import "@fontsource/cairo/800.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/700.css";
import "./index.css";
import App from "./App";
import Floating from "./Floating";
import { SettingsProvider } from "./settings";

// The floating always-on-top preview window loads the same bundle with
// #preview; everything else gets the full application shell.
const isFloating = window.location.hash === "#preview";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SettingsProvider>
      {isFloating ? <Floating /> : <App />}
    </SettingsProvider>
  </StrictMode>
);
