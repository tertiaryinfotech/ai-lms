import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    // The blog post text (about 1.2 MB) is its own chunk and loads only on blog pages.
    chunkSizeWarningLimit: 1300,
  },
});
