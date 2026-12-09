import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  define: { __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC') },
  plugins: [react(), VitePWA({
    registerType: 'prompt',
    selfDestroying: true, // service worker off while we confirm sign-in; also clears any old worker
    includeAssets: ['apple-touch-icon.png'],
    manifest: {
      name: 'collabwork', short_name: 'collabwork',
      description: 'Share homework, learn from each other.',
      theme_color: '#0f1218', background_color: '#0f1218',
      display: 'standalone', start_url: '.', scope: '.',
      icons: [
        { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
      ]
    },
    workbox: { navigateFallback: 'index.html', navigateFallbackDenylist: [/[?&](code|error)=/] }
  })]
})
