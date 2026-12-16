import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "./",
  plugins: [react()],
  define: {
    // Versión de los sprites de public/assets/. nginx los sirve con caché inmutable,
    // así que cada build pide una URL nueva.
    __ASSET_VER__: JSON.stringify(Date.now().toString(36)),
  },
});
