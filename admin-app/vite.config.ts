import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev: the React admin on :5174 talks to the Node admin-api on :3300 through /api.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { "/api": "http://127.0.0.1:3300" },
  },
});
