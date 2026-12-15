import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig({
  plugins: [
    vue(),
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
        globIgnores: ['**/Game-*.js', '**/Game-*.css'],
        runtimeCaching: [
          {
            urlPattern: /\/assets\/Game-[^/]+\.(js|css)$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'forest-games',
              expiration: { maxEntries: 120 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
        globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
        navigateFallbackDenylist: [/^\/api/],
      },
    }),
  ],
})
