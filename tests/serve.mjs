// Small web server for the game:  node web/tests/serve.mjs [port]   Phones on the same Wi-Fi can open the printed address.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { networkInterfaces } from 'node:os'
import { dirname, extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' }
export const serve = (port, host) => new Promise((ok, bad) => {
  const s = createServer(async (q, r) => {
    try {
      const path = normalize(join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)))
      if (path !== root && !path.startsWith(root + sep)) throw new Error('outside')
      const file = path.endsWith(sep) || path === root ? join(path, 'index.html') : path
      const data = await readFile(file)
      r.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' })
      r.end(data)
    } catch { r.writeHead(404); r.end('not found') }
  })
  s.on('error', bad)
  s.listen(port, host, () => ok(s))
})
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = +(process.argv[2] || 8080)
  await serve(port)
  console.log(`This PC: http://localhost:${port}`)
  for (const list of Object.values(networkInterfaces())) for (const n of list) if (n.family === 'IPv4' && !n.internal) console.log(`Phone:   http://${n.address}:${port}`)
}
