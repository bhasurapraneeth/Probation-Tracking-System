import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/schema/index.ts",
  dialect: "sqlite",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DATABASE_PATH || "./data/app.db",
  },
});
