import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

// In development, sign-in requests are forwarded to the Convex backend's HTTP
// actions URL, the same way the website container's nginx does in production.
// Set CONVEX_SITE_URL in .env.local (e.g. http://127.0.0.1:3221) and set the
// backend's SITE_URL to http://localhost:5173.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const authTarget = env.CONVEX_SITE_URL;
  return {
    plugins: [react()],
    server: authTarget
      ? {
          proxy: {
            "/api/auth": {
              target: authTarget,
              changeOrigin: true,
              configure: (proxy) => {
                proxy.on("proxyReq", (req, incoming) => {
                  req.setHeader("x-better-auth-forwarded-host", incoming.headers.host ?? "");
                  req.setHeader("x-better-auth-forwarded-proto", "http");
                });
              },
            },
          },
        }
      : undefined,
  };
});
