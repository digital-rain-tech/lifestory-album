import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  appendFile,
  cp,
  lstat,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderPage } from '../src/index.js'
import { renderFolder, verifyFolder } from '../src/folder.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const v1 = JSON.parse(
  await readFile(join(root, 'fixtures/ah-ling/album.json'), 'utf8'),
)

/** @param {string} name */
async function copyFixture(name) {
  const dir = await mkdtemp(join(tmpdir(), 'album-'))
  await cp(join(root, 'fixtures', name), dir, { recursive: true })
  const files = (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter((f) => f.isFile())
    .map((f) => relative(dir, join(f.parentPath, f.name)))
    .sort()
  const lines = await Promise.all(
    files.map(async (file) => {
      const hash = createHash('sha256')
        .update(await readFile(join(dir, file)))
        .digest('hex')
      return hash + '  ' + file
    }),
  )
  await writeFile(join(dir, 'checksums.txt'), lines.join('\n') + '\n')
  return dir
}

/** @type {string} */
let dir
beforeEach(async () => {
  dir = await copyFixture('ah-ling')
})

test('verify passes on an intact folder', async () => {
  assert.deepEqual(await verifyFolder(dir), { bad: [], missing: [] })
})

test('verify names an altered and a missing file', async () => {
  await appendFile(join(dir, 'photos/001.webp'), 'x')
  await rm(join(dir, 'recordings/001.mp3'))
  assert.deepEqual(await verifyFolder(dir), {
    bad: ['photos/001.webp'],
    missing: ['recordings/001.mp3'],
  })
})

test('verify refuses paths outside the folder', async () => {
  await appendFile(
    join(dir, 'checksums.txt'),
    '0'.repeat(64) + '  ../outside.txt\n',
  )
  await assert.rejects(verifyFolder(dir), /\.\.\/outside\.txt/)
})

test('verify refuses a folder without checksums.txt', async () => {
  await rm(join(dir, 'checksums.txt'))
  await assert.rejects(verifyFolder(dir), /checksums\.txt/)
})

test('render writes index.html, messages.txt and their checksums', async () => {
  await renderFolder(dir)
  assert.equal(await readFile(join(dir, 'index.html'), 'utf8'), renderPage(v1))
  assert.match(await readFile(join(dir, 'messages.txt'), 'utf8'), /Ah Ling/)
  assert.deepEqual(await verifyFolder(dir), { bad: [], missing: [] })
  const sums = await readFile(join(dir, 'checksums.txt'), 'utf8')
  assert.equal(sums.match(/  index\.html$/gm)?.length, 1)
})

test('render runs twice without duplicating checksum lines', async () => {
  await renderFolder(dir)
  await renderFolder(dir)
  const sums = await readFile(join(dir, 'checksums.txt'), 'utf8')
  assert.equal(sums.match(/  messages\.txt$/gm)?.length, 1)
  assert.deepEqual(await verifyFolder(dir), { bad: [], missing: [] })
})

test('render works on a version 0 folder', async () => {
  const old = await copyFixture('version-0')
  await renderFolder(old)
  assert.match(await readFile(join(old, 'index.html'), 'utf8'), /Ah Ling/)
})

test('render refuses an album.json with an outside path', async () => {
  const bad = structuredClone(v1)
  bad.sections[0].items[0].file = '../secret.jpg'
  await writeFile(join(dir, 'album.json'), JSON.stringify(bad))
  await assert.rejects(renderFolder(dir), /sections\[0\]\.items\[0\]\.file/)
})

test('cli exits 1 and prints the bad file', async () => {
  await appendFile(join(dir, 'photos/001.webp'), 'x')
  const r = spawnSync(
    process.execPath,
    [join(root, 'src/cli.js'), 'verify', dir],
    { encoding: 'utf8' },
  )
  assert.equal(r.status, 1)
  assert.match(r.stderr, /photos\/001\.webp/)
})

test('cli exits 0 on success and 2 on a usage error', () => {
  const ok = spawnSync(process.execPath, [join(root, 'src/cli.js'), 'verify', dir])
  assert.equal(ok.status, 0)
  const usage = spawnSync(process.execPath, [join(root, 'src/cli.js'), 'nope'])
  assert.equal(usage.status, 2)
})

/** A file outside the album folder that a link inside it points at. */
async function outsideFile(content = 'keep me') {
  const path = join(await mkdtemp(join(tmpdir(), 'outside-')), 'target.txt')
  await writeFile(path, content)
  return path
}

test('render does not write through a linked index.html', async () => {
  const target = await outsideFile()
  await rm(join(dir, 'index.html'), { force: true })
  await symlink(target, join(dir, 'index.html'))
  await renderFolder(dir)
  assert.equal(await readFile(target, 'utf8'), 'keep me')
  assert.equal((await lstat(join(dir, 'index.html'))).isFile(), true)
})

test('render does not write through a linked checksums.txt', async () => {
  const target = await outsideFile()
  await rm(join(dir, 'checksums.txt'))
  await symlink(target, join(dir, 'checksums.txt'))
  await assert.rejects(renderFolder(dir), /link: checksums\.txt/)
  assert.equal(await readFile(target, 'utf8'), 'keep me')
})

test('render refuses a linked album.json', async () => {
  const target = await outsideFile(
    await readFile(join(dir, 'album.json'), 'utf8'),
  )
  await rm(join(dir, 'album.json'))
  await symlink(target, join(dir, 'album.json'))
  await assert.rejects(renderFolder(dir), /link: album\.json/)
})

test('verify refuses a linked media folder', async () => {
  const elsewhere = await mkdtemp(join(tmpdir(), 'outside-'))
  await cp(join(dir, 'photos'), elsewhere, { recursive: true })
  await rm(join(dir, 'photos'), { recursive: true })
  await symlink(elsewhere, join(dir, 'photos'))
  await assert.rejects(verifyFolder(dir), /link: photos\/001\.webp/)
})

test('verify refuses a checksums.txt that does not list album.json', async () => {
  await writeFile(join(dir, 'checksums.txt'), '')
  await assert.rejects(verifyFolder(dir), /does not list album\.json/)
})
