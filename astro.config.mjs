import sharp from 'sharp'
import { defineConfig } from 'astro/config'
import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readMedia } from './scripts/media.mjs'
import { siteConfig } from './config.mjs'
import { writeHeaders } from './scripts/headers.mjs'
export default defineConfig({
  site: siteConfig.baseUrl,
  output: 'static',
  trailingSlash: 'always',
  integrations: [{ name: 'ade-comparison:public-media', hooks: { 'astro:build:done': async ({ dir }) => {
    mkdirSync(new URL('thumbs/', dir), { recursive: true })
    for (const image of readMedia()) {
      const target = new URL(`media/${image.path}`, dir)
      mkdirSync(dirname(fileURLToPath(target)), { recursive: true })
      const source = new URL(`media/${image.path}`, import.meta.url)
      copyFileSync(source, target)
      await sharp(fileURLToPath(source)).resize({ width: 400, withoutEnlargement: true })
        .webp({ quality: 73, effort: 2 }).toFile(fileURLToPath(new URL(`thumbs/${image.productId}.webp`, dir)))
    }
    // Security headers for the Cloudflare host. Runs last so it sees every built page.
    writeHeaders(fileURLToPath(dir))
  } } }],
  // Four pages at a time: the sharing cards (src/lib/og.ts) are CPU-bound and otherwise dominate the build.
  build: { inlineStylesheets: 'always', concurrency: 4 },
  vite: { build: { assetsInlineLimit: 0 }, ssr: { external: ['sharp'] } },
})
