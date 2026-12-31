import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { App } from "./App";
import { ApiBusy } from "./ApiBusy";
import { startTheme } from "./theme";

startTheme();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
    <ApiBusy />
  </StrictMode>,
);
