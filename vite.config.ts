import { gameFiles, packs } from './scripts/packs.ts'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig({
  worker: { format: 'es' },
  build: {
    manifest: true,
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: 'three-core', test: /[/]three[/]build[/]three\.core\.js$/ }] },
      },
    },
  },
  server: { proxy: { '/api': { target: 'http://127.0.0.1:18084', ws: true } } },
  plugins: [
    vue(),
    packs(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        name: '森林游乐园',
        short_name: '森林游乐园',
        lang: 'zh-CN',
        display: 'standalone',
        start_url: '/',
        background_color: '#fff8e4',
        theme_color: '#fff8e4',
        icons: [192, 512].map((size) => ({
          src: size === 192 ? '/small.png' : '/icon.png',
          sizes: size + 'x' + size,
          type: 'image/png',
        })),
      },
      workbox: {
        clientsClaim: true,
        manifestTransforms: [
          async (entries) => ({
            manifest: entries.filter((entry) => !gameFiles.has(entry.url)),
            warnings: [],
          }),
        ],
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin &&
              (url.pathname.startsWith('/assets/') ||
                url.pathname.startsWith('/hands/') ||
                url.pathname.startsWith('/game-assets/')),
            handler: 'CacheFirst',
            options: {
              cacheName: 'forest-packs-v2',

              cacheableResponse: { statuses: [200] },
            },
          },
        ],
        globPatterns: ['packs.json', '**/*.{js,css,html,png,svg,woff2,webp,mp3}'],
        navigateFallbackDenylist: [/^\/api/],
      },
    }),
  ],
})
