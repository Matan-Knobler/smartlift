import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// The pages in public/ that are plain HTML, outside the React app: /welcome/, /welcome/en/, /privacy/...
const STATIC_PAGE = /^\/(welcome|privacy)\/(en\/)?(?=$|\?)/

// Lets the development server open a folder by its short address, as Render does: /welcome/ is
// /welcome/index.html. Without this, Vite answers with the React app instead
const shortAddresses: Plugin = {
  name: 'short-addresses',
  configureServer(server) {
    server.middlewares.use((request, _response, next) => {
      request.url = request.url?.replace(STATIC_PAGE, (folder) => `${folder}index.html`)
      next()
    })
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), shortAddresses],
})
