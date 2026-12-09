import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

/**
 * WhatsApp, Instagram y Facebook necesitan la dirección completa de la página y de la imagen
 * para armar la vista previa del link: se toman de WEB_URL (el .env de la raíz) al compilar.
 */
function sharePreview(mode) {
  const web = (process.env.WEB_URL || loadEnv(mode, repoRoot, '').WEB_URL || '').replace(/\/+$/, '')
  return {
    name: 'fino-share-preview',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { property: 'og:url', content: `${web}/` }, injectTo: 'head' },
      { tag: 'meta', attrs: { property: 'og:image', content: `${web}/compartir.png` }, injectTo: 'head' },
      { tag: 'link', attrs: { rel: 'canonical', href: `${web}/` }, injectTo: 'head' },
    ],
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), sharePreview(mode)],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
      '/socket.io': { target: 'http://localhost:4000', ws: true },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.js'],
    css: false,
  },
}))
