import { fileURLToPath, URL } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

const DEV_RESET_SW = `self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    await self.clients.claim();
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    await self.registration.unregister();
    await Promise.all(clients.map((client) => client.navigate(client.url).catch(() => undefined)));
  })());
});
`;

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL(".", import.meta.url)), "");

  if (
    command === "build" &&
    (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_ANON_KEY)
  ) {
    throw new Error(
      "Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. Configure both variables in the deployment environment.",
    );
  }

  return {
    server: {
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url === "/landing" || req.url?.startsWith("/landing?")) {
            res.statusCode = 301;
            res.setHeader("Location", "/landing/");
            res.end();
            return;
          }
          next();
        });
      },
      headers: {
        "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
      },
      proxy: {
        "/api/hf": {
          target: "https://router.huggingface.co",
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/hf/, ""),
        },
      },
    },
    plugins: [
      {
        name: "webstart-dev-service-worker-reset",
        apply: "serve",
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            if (req.url?.split("?")[0] !== "/sw.js") {
              next();
              return;
            }
            res.statusCode = 200;
            res.setHeader("Content-Type", "text/javascript; charset=utf-8");
            res.setHeader("Cache-Control", "no-store");
            res.end(DEV_RESET_SW);
          });
        },
      },
      react(),
      tailwindcss(),
      VitePWA({
        registerType: "autoUpdate",
        strategies: "injectManifest",
        srcDir: "public",
        filename: "sw.js",
        devOptions: {
          // Não registar service worker em desenvolvimento: evita que um SW
          // antigo interfira com o fluxo de login/navegação em localhost. O
          // middleware "webstart-dev-service-worker-reset" acima continua a
          // servir /sw.js para desregistar SWs antigos. Em produção o SW é
          // registado normalmente (ver src/main.jsx).
          enabled: false,
          type: "module",
        },
        includeAssets: ["offline.html", "icons/*.png"],
        injectManifest: {
          globPatterns: ["**/*.{js,css,html,svg,png,ico}"],
          globIgnores: ["**/*.map", "workbox-*.js"],
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        },
        workbox: {
          navigateFallback: "/index.html",
          navigateFallbackDenylist: [/^\/api/, /^\/auth/],
        },
        manifest: {
          name: "Webstart",
          short_name: "Webstart",
          // `id` dá à app uma identidade estável entre versões do manifest.
          // Sem ele o browser deriva-o de `start_url`, que muda se o
          // `start_url` mudar — e o "instalar" passava a ser outra app.
          id: "/",
          start_url: "/",
          scope: "/",
          display: "standalone",
          lang: "pt-AO",
          dir: "ltr",
          categories: ["education", "productivity"],
          background_color: "#f8fffb",
          theme_color: "#10B981",
          icons: [
            {
              src: "/icons/icon-192.png",
              sizes: "192x192",
              type: "image/png",
              purpose: "any",
            },
            {
              src: "/icons/icon-512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "any",
            },
            {
              src: "/icons/icon-512-maskable.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "maskable",
            },
          ],
        },
      }),
    ],
    build: {
      rollupOptions: {
        input: {
          main: fileURLToPath(new URL("./index.html", import.meta.url)),
          landing: fileURLToPath(
            new URL("./landing/index.html", import.meta.url),
          ),
        },
      },
    },
  };
});
