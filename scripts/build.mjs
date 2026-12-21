// "Build" means: copy the untouched single-file site into dist/.
// No bundling, no transpiling. Add an assets/ folder beside index.html if you
// want to publish images later; it is copied along when present.
import { cp, mkdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const dist = join(root, 'dist')

await rm(dist, { recursive: true, force: true })
await mkdir(dist, { recursive: true })
for (const name of ['index.html', 'projects.js', 'admin.html', 'admin.css', 'admin.js']) {
  await cp(join(root, name), join(dist, name))
}

for (const name of ['assets', 'public']) {
  const from = join(root, name)
  const exists = await stat(from).then((s) => s.isDirectory()).catch(() => false)
  if (!exists) continue
  if (name === 'public') {
    await cp(from, dist, { recursive: true })
  } else {
    await cp(from, join(dist, name), { recursive: true })
  }
}

console.log('Built dist/index.html + dist/projects.js — no bundling.')
