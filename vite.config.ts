import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // The main chunk carries `maplibre-gl` (~1 MB minified) because the Overview
    // landing page renders the map eagerly. A previous slice tried to lazy-load
    // the map via React.lazy, but the Suspense-backed swap did not resolve
    // reliably inside the packaged Tauri WebKit WebView (the map never painted
    // on first launch), so the map stayed eager. `maplibre-gl` has no further
    // splittable surface without rewriting the map integration; the default
    // 500 kB warning would only fire for this single mass.
    chunkSizeWarningLimit: 1500,
  },
})
