import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname, relative, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dist = resolve(root, 'project/riff-workbench/dist-single')
let html = readFileSync(resolve(dist, 'index.html'), 'utf8')
const readAsset = (path) => {
  const absolute = resolve(dist, path)
  const rel = relative(dist, absolute)
  if (rel.startsWith('..') || isAbsolute(rel)) throw Error(`Invalid asset path: ${path}`)
  return readFileSync(absolute, 'utf8')
}
html = html.replace(/<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/g, (_, path) => {
  const js = readAsset(path)
  return `<script type="module">${js.replace(/<\/script/gi, '<\\/script')}</script>`
})
html = html.replace(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g,
  (_, path) => `<style>${readAsset(path).replace(/<\/style/gi, '<\\/style')}</style>`)
const icon = `data:image/svg+xml;base64,${Buffer.from(readAsset('mark.svg')).toString('base64')}`
html = html.replace('href="./mark.svg"', `href="${icon}"`)
if (/<script\b[^>]*\bsrc=|<link\b[^>]*rel="(?:stylesheet|modulepreload)"/i.test(html)) throw Error('External script or stylesheet remains')
mkdirSync(resolve(root, 'release-output'), { recursive: true })
writeFileSync(resolve(root, 'release-output/RiffWorkbench.html'), html)
console.log(`Standalone HTML: ${Buffer.byteLength(html)} bytes (inline Worker and AudioWorklet)`)
