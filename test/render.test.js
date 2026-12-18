import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { renderPage, renderText } from '../src/index.js'

/** @type {import('../src/index.js').AlbumFile} */
const album = JSON.parse(
  readFileSync(
    new URL('../fixtures/ah-ling/album.json', import.meta.url),
    'utf8',
  ),
)

test('page shows the album and links only local files', () => {
  const html = renderPage(album)
  assert.match(html, /<title>Ah Ling’s album<\/title>/)
  assert.match(html, /src="photos\/001\.webp"/)
  assert.match(html, /src="recordings\/001\.mp3"/)
  assert.doesNotMatch(html, /<script|https?:\/\//)
  assert.ok(
    html.includes(
      `content="default-src 'none'; img-src 'self' file:; media-src 'self' file:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"`,
    ),
  )
})

test('user text is escaped', () => {
  const evil = '</style><script>alert("x")</script>\'&'
  const html = renderPage({ ...album, title: evil, dedication: evil })
  assert.doesNotMatch(html, /<script>alert/)
  assert.ok(
    html.includes(
      '&lt;/style&gt;&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;&#39;&amp;',
    ),
  )
})

test('captions and messages keep dir="auto"', () => {
  const photo = album.sections[0].items[0]
  assert.equal(photo.kind, 'photo')
  const rtl = {
    ...album,
    sections: [
      { ...album.sections[0], items: [{ ...photo, caption: 'صورة 照片' }] },
    ],
  }
  const html = renderPage(rtl)
  assert.match(html, /<p dir="auto">صورة 照片<\/p>/)
  assert.match(html, /<p dir="auto">Why was the clock seven minutes fast\?<\/p>/)
})

test('file paths are escaped when parseAlbum is skipped', () => {
  const hostile = structuredClone(album)
  hostile.sections[0].items[0].file = 'photos/001.webp" onerror="alert(1)'
  const html = renderPage(hostile)
  assert.doesNotMatch(html, /" onerror="/)
  assert.match(html, /001\.webp&quot; onerror=&quot;/)
})

test('text copy lists messages and files with CRLF endings', () => {
  const text = renderText(album)
  assert.ok(text.startsWith('Ah Ling’s album\r\n'))
  assert.match(
    text,
    /Why was the clock seven minutes fast\?\r\nrecordings\/001\.mp3/,
  )
  assert.match(text, /Scanned print · 2024/)
})
