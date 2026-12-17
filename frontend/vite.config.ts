import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const proxy = { '/api': 'http://127.0.0.1:8000' }
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'pluralens-service-worker',
      apply: 'build',
      generateBundle(_, bundle) {
        const staticFiles = [
          'index.html',
          'manifest.webmanifest',
          'plane.svg',
          'icon-192.png',
          'icon-512.png',
          'coast.webp',
          'stamps.webp',
        ]
        const files = [
          ...new Set([...staticFiles, ...Object.keys(bundle).filter((f) => /\.(js|css)$/.test(f))]),
        ]
        const source = readFileSync('sw.js', 'utf8').replace(
          '__SHELL__',
          JSON.stringify(files.map((f) => '/' + f)),
        )
        const hash = createHash('sha256').update(source)
        staticFiles.slice(1).forEach((f) => hash.update(readFileSync('public/' + f)))
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: source.replace('__VERSION__', hash.digest('hex').slice(0, 12)),
        })
      },
    },
  ],
  server: { host: '127.0.0.1', port: 18176, strictPort: true, proxy },
  preview: { host: '127.0.0.1', port: 18177, strictPort: true, proxy },
})
