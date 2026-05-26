import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import App from "./App";
import { qc } from "./lib/qc";
import { initWebVitals } from "./lib/vitals";
import "./styles/index.css";
import "./styles/sovereign.css";
// AETHER v5 design layer — loaded LAST so it can override legacy tokens.
import "./styles/aether-tokens.css";
import "./styles/aether-primitives.css";
import "./styles/aether-motion.css";

// Core Web Vitals telemetry (best-effort, air-gapped-safe).
initWebVitals();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
