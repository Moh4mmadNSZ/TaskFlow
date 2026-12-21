import "@fontsource-variable/inter";
import * as React from "react";
import { createRoot } from "react-dom/client";

import { App } from "./app";
import { applyStoredTheme } from "./providers/preferences";
import "./index.css";

applyStoredTheme();

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
