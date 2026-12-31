import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { PageMeta } from "./PageMeta";
import { loadContent } from "./content";
import "./styles.css";

// Draw the page once the database content has loaded (or after the loader's own timeout, with the built-in copy).
loadContent().finally(() => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <BrowserRouter>
        <PageMeta />
        <App />
      </BrowserRouter>
    </StrictMode>,
  );
});
