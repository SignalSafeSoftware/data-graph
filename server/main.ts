import { createApp } from "./app.js";
const app = await createApp({
  secureCookies: process.env["DATABASE_GRAPH_SECURE_COOKIES"] === "true",
  defaultServer: process.env["DATABASE_GRAPH_DEFAULT_SERVER"] ?? "localhost",
});
const shutdown = () => {
  void app.close();
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
await app.listen({
  host: process.env["HOST"] ?? "0.0.0.0",
  port: Number(process.env["PORT"] ?? 8080),
});
console.log(
  "Database Graph is listening on port " + (process.env["PORT"] ?? 8080),
);
