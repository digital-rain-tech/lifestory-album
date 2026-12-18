import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseAlbum } from '../src/index.js'

/** @param {string} name */
const load = (name) =>
  JSON.parse(
    readFileSync(
      new URL(`../fixtures/${name}/album.json`, import.meta.url),
      'utf8',
    ),
  )
const v1 = load('ah-ling')
const v0 = load('version-0')

/** @param {any} album @param {string} file */
function withPhotoFile(album, file) {
  const copy = structuredClone(album)
  copy.sections[0].items[0].file = file
  return copy
}
/** @param {any} album @param {string} file */
function withMessageRecording(album, file) {
  const copy = structuredClone(album)
  copy.messages[0].recording = { ...v1.sections[0].items[0].messages[0].recording, file }
  return copy
}

test('accepts the v1 fixture unchanged', () => {
  assert.deepEqual(parseAlbum(v1), v1)
})

test('reads version 0 as a workplace album', () => {
  const a = parseAlbum(v0)
  assert.equal(a.lifestory_album, 1)
  assert.equal(a.kind, 'workplace')
  assert.equal(a.exported_at, null)
  assert.equal(a.messages[0].recording, null)
  assert.equal(a.messages[0].about, null)
})

test('rejects a newer major version', () => {
  assert.throws(() => parseAlbum({ ...v1, lifestory_album: 2 }), /version 2/)
})

for (const file of [
  'https://x.test/a.jpg',
  'javascript:alert(1)',
  '../a.jpg',
  '/etc/passwd',
  'photos/1.jpg',
  'photos/001.JPG?x',
])
  test('rejects media path ' + file, () => {
    assert.throws(
      () => parseAlbum(withPhotoFile(v1, file)),
      /sections\[0\]\.items\[0\]\.file/,
    )
  })

test('rejects a bad recording path', () => {
  assert.throws(
    () => parseAlbum(withMessageRecording(v1, '../x.mp3')),
    /messages\[0\]\.recording\.file/,
  )
})

test('rejects a missing title with its path', () => {
  const copy = structuredClone(v1)
  delete copy.sections[0].items[0].title
  assert.throws(() => parseAlbum(copy), /sections\[0\]\.items\[0\]\.title/)
})

test('rejects input that is not an album', () => {
  assert.throws(() => parseAlbum(null), /album/)
  assert.throws(() => parseAlbum([]), /album/)
})

test('keeps unknown fields', () => {
  assert.equal(parseAlbum({ ...v1, extra: 1 }).extra, 1)
})
