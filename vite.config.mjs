// Plugins
import Components from 'unplugin-vue-components/vite'
import vue from '@vitejs/plugin-vue'
import Vuetify, { transformAssetUrls } from 'vite-plugin-vuetify'
import ViteFonts from 'unplugin-fonts/vite'
import { viteStaticCopy } from 'vite-plugin-static-copy'
import VueI18nPlugin from '@intlify/unplugin-vue-i18n/vite'
import path from 'path'
import fs from 'node:fs'
import crypto from 'node:crypto'

// Utilities
import { defineConfig, loadEnv } from 'vite'
import { fileURLToPath, URL } from 'node:url'
import { resolve, dirname } from 'node:path'

// In development, serve dev.config.json as config.json when it exists.
// The build copies public/config.json unchanged and does not see this file.
function preferDevConfig() {
  const devConfigPath = path.resolve(__dirname, 'dev.config.json')
  return {
    name: 'prefer-dev-config',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0]
        const configUrl = path.posix.join(server.config.base || '/', 'config.json')
        if (url !== configUrl || !fs.existsSync(devConfigPath)) {
          next()
          return
        }
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-store')
        fs.createReadStream(devConfigPath).pipe(res)
      })
    }
  }
}

function getAnnotatePdfSuffix() {
  const lockfilePath = path.resolve(__dirname, 'package-lock.json')
  const lockfile = JSON.parse(fs.readFileSync(lockfilePath, 'utf8'))
  const resolved = lockfile.packages?.['node_modules/annotate-pdf']?.resolved
  if (!resolved) {
    return String(Date.now())
  }
  return crypto.createHash('md5').update(resolved).digest('hex').slice(0, 8)
}

const annotatePdfFolder = 'annotate-pdf-' + getAnnotatePdfSuffix();

// https://vitejs.dev/config/
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // Production keeps a relative base so the build can sit at any URL.
  // Dev ignores './' and serves root-absolute URLs (/src/main.js).
  // Set VITE_DEV_BASE=/vite/ in .env.development.local
  // if vite is called with a reverse proxy on that path
  const devBase = env.VITE_DEV_BASE || '/'

  return {
  // edu: use a relative path
  // https://vitejs.dev/guide/build.html#public-base-path
  base: command === 'serve' ? devBase : './',
  // edu.
  plugins: [
    preferDevConfig(),
    vue({
      template: { transformAssetUrls }
    }),
    // https://github.com/vuetifyjs/vuetify-loader/tree/master/packages/vite-plugin#readme
    Vuetify(),
    Components(),
    ViteFonts({
    }),
    viteStaticCopy({targets: [
        {dest: annotatePdfFolder, src: path.resolve(__dirname, 'node_modules/annotate-pdf') + '/*'},
      ]}),
    VueI18nPlugin({
      /* options */
      module: 'petite-vue-i18n',
      // locale messages resource pre-compile option
      include: resolve(dirname(fileURLToPath(import.meta.url)), './src/locales/**'),
    }),
  ],
  define: {
    'process.env': {},
    __ANNOTATE_PDF_VIEWER__: JSON.stringify('./' + annotatePdfFolder + '/pdfjs-dist/web/viewer.html'),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    },
    extensions: [
      '.js',
      '.json',
      '.jsx',
      '.mjs',
      '.ts',
      '.tsx',
      '.vue',
    ],
  },
  server: {
    port: 3000,
    // edu: needed for hot reload
    strictPort: true,
    // Direct dev (base /) talks to the Vite port. Behind the TLS vhost the
    // socket has to use the same host and port as the page.
    hmr: devBase === '/'
      ? { clientPort: 3000 }
      : { protocol: 'wss', clientPort: 443 }
    // edu.
  },
  // edu: needed for tinymce
  // https://stackoverflow.com/questions/73125972/the-requested-module-node-modules-vite-deps-vue-js-does-not-provide-an-expor
  // build: {
  //   /** If you set esmExternals to true, this plugins assumes that
  //    all external dependencies are ES modules */
  //   commonjsOptions: {
  //     esmExternals: true
  //   },
  // }
  // edu.

  }
})
