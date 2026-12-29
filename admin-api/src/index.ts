import { app } from "./server.js";

const port = Number(process.env.PORT ?? 3300);
app.listen(port, "127.0.0.1", () => {
  console.log(`admin-api listening on http://127.0.0.1:${port}`);
});
