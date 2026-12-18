import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { mediaPath, parseAlbum } from './parse.js'
import { renderPage } from './page.js'
import { renderText } from './text.js'

const documents = ['index.html', 'album.json', 'messages.txt']

// Only the exporter's own file names, so a hand-edited checksums.txt can
// never make this tool read or write outside the folder.
/** @param {string} file */
function albumFile(file) {
  if (!documents.includes(file) && !mediaPath.test(file))
    throw new Error('Not an album file: ' + file)
  return file
}

/** @param {string} path */
async function sha256(path) {
  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash)
  return hash.digest('hex')
}

/** @param {string} text */
function checksumLines(text) {
  return text
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => {
      const match = /^([0-9a-f]{64}) {2}(.+)$/.exec(line)
      if (!match) throw new Error('Unreadable line in checksums.txt: ' + line)
      return { sha256: match[1], file: albumFile(match[2]) }
    })
}

/**
 * Check every file listed in checksums.txt.
 * @param {string} dir
 * @returns {Promise<{ bad: string[], missing: string[] }>}
 */
export async function verifyFolder(dir) {
  /** @type {string} */
  let text
  try {
    text = await readFile(join(dir, 'checksums.txt'), 'utf8')
  } catch {
    throw new Error('No checksums.txt in ' + dir)
  }
  /** @type {{ bad: string[], missing: string[] }} */
  const result = { bad: [], missing: [] }
  for (const line of checksumLines(text)) {
    try {
      if ((await sha256(join(dir, line.file))) !== line.sha256)
        result.bad.push(line.file)
    } catch (e) {
      if (/** @type {NodeJS.ErrnoException} */ (e).code !== 'ENOENT') throw e
      result.missing.push(line.file)
    }
  }
  return result
}

/**
 * Rebuild index.html and messages.txt from album.json and update their
 * lines in checksums.txt. album.json itself is never rewritten.
 * @param {string} dir
 */
export async function renderFolder(dir) {
  const album = parseAlbum(
    JSON.parse(await readFile(join(dir, 'album.json'), 'utf8')),
  )
  const outputs = [
    ['index.html', renderPage(album)],
    ['messages.txt', renderText(album)],
  ]
  /** @type {{ sha256: string, file: string }[]} */
  let lines = []
  try {
    lines = checksumLines(await readFile(join(dir, 'checksums.txt'), 'utf8'))
  } catch (e) {
    if (/** @type {NodeJS.ErrnoException} */ (e).code !== 'ENOENT') throw e
  }
  for (const [file, content] of outputs) {
    await writeFile(join(dir, file), content)
    const digest = createHash('sha256').update(content).digest('hex')
    const existing = lines.find((line) => line.file === file)
    if (existing) existing.sha256 = digest
    else lines.push({ sha256: digest, file })
  }
  await writeFile(
    join(dir, 'checksums.txt'),
    lines.map((line) => line.sha256 + '  ' + line.file).join('\n') + '\n',
  )
}
