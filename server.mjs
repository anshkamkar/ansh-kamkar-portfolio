// Zero-dependency static server for the single-file portfolio.
// It serves index.html exactly as written, so the browser import map works
// with no bundler in the middle.
import http from 'node:http'
import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = process.env.SERVE_DIR
  ? fileURLToPath(new URL(`./${process.env.SERVE_DIR}/`, import.meta.url))
  : fileURLToPath(new URL('.', import.meta.url))
const port = Number(process.env.PORT || 3000)
const host = process.env.HOST || '0.0.0.0'

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
}

const BASE_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
}

function cspFor(html, kind) {
  if (kind === 'admin') {
    return "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'; upgrade-insecure-requests"
  }
  const hashes = []
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi
  let m
  while ((m = re.exec(html))) {
    if (/\bsrc\s*=/i.test(m[1])) continue
    hashes.push("'sha256-" + createHash('sha256').update(m[2], 'utf8').digest('base64') + "'")
  }
  return "default-src 'self'; script-src 'self' " + [...new Set(hashes)].join(' ') + "; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'; upgrade-insecure-requests"
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://localhost')
    let pathname = decodeURIComponent(url.pathname)
    if (pathname === '/') pathname = '/index.html'
    if (pathname === '/admin' || pathname === '/admin/') pathname = '/admin.html'
    const filePath = normalize(join(root, pathname))
    if (filePath !== root.replace(/[\\/]$/, '') && !filePath.startsWith(root.endsWith(sep) ? root : root + sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', ...BASE_HEADERS })
      res.end('Forbidden')
      return
    }
    const info = await stat(filePath).catch(() => null)
    if (!info || !info.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...BASE_HEADERS })
      res.end('Not found')
      return
    }
    const data = await readFile(filePath)
    const type = MIME[extname(filePath).toLowerCase()] || 'application/octet-stream'
    const isAdmin = /^admin\.(html|js|css)$/.test(pathname.slice(1))
    const headers = { 'Content-Type': type, 'Cache-Control': isAdmin ? 'no-store' : 'no-cache', ...BASE_HEADERS }
    if (pathname === '/index.html' || pathname === '/admin.html') {
      headers['Content-Security-Policy'] = cspFor(data.toString('utf8'), pathname === '/admin.html' ? 'admin' : 'public')
    }
    if (isAdmin) headers['X-Robots-Tag'] = 'noindex, nofollow'
    res.writeHead(200, headers)
    res.end(req.method === 'HEAD' ? undefined : data)
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', ...BASE_HEADERS })
    res.end('Server error')
  }
})

server.listen(port, host, () => {
  console.log(`Ansh Kamkar portfolio running at http://${host}:${port}`)
})
