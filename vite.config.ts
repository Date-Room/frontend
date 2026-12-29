import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { createReadStream, readdirSync, readFileSync } from "fs";
import { BLUR_ASSETS, BLUR_VERSION } from "./src/lib/blurAssets";

/** Serves the background blur's WebAssembly from this site, from the installed
 *  package, instead of from a public CDN. */
function blurAssets(): Plugin {
  const pkg = path.resolve(__dirname, "node_modules/@mediapipe/tasks-vision");
  const dir = path.join(pkg, "wasm");
  return {
    name: "blur-assets",
    buildStart() {
      const { version } = JSON.parse(readFileSync(path.join(pkg, "package.json"), "utf8"));
      if (version !== BLUR_VERSION) this.error(`BLUR_VERSION is ${BLUR_VERSION} but tasks-vision ${version} is installed. Update src/lib/blurAssets.ts.`);
    },
    configureServer(server) {
      server.middlewares.use(BLUR_ASSETS, (req, res, next) => {
        const file = path.basename((req.url ?? "").split("?")[0]);
        if (!readdirSync(dir).includes(file)) return next();
        res.setHeader("Content-Type", file.endsWith(".wasm") ? "application/wasm" : "text/javascript");
        createReadStream(path.join(dir, file)).pipe(res);
      });
    },
    generateBundle() {
      for (const file of readdirSync(dir)) this.emitFile({ type: "asset", fileName: `${BLUR_ASSETS.slice(1)}/${file}`, source: readFileSync(path.join(dir, file)) });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), blurAssets()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
  },
}));
