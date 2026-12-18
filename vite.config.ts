import { defineConfig } from "vite";

export default defineConfig({
  base: "/linhara/",
  server: {
    host: "127.0.0.1",
    allowedHosts: ["localhost", "127.0.0.1"],
  },
  preview: {
    host: "127.0.0.1",
    allowedHosts: ["localhost", "127.0.0.1"],
  },
});
