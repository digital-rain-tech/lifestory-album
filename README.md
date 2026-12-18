# lifestory-album

The open format and offline viewer for [LifeStory](https://lifestory.day) album downloads.

## If you have a LifeStory download

Extract the ZIP and open `index.html` in any web browser. You will see every photo, message and voice recording. It needs no internet connection, no account and no LifeStory. Keep the folder together: the page finds the photos and recordings by their place in it. `messages.txt` has every message as plain text.

## For developers

The format is documented in [SPEC.md](SPEC.md). This package has no dependencies and needs Node 22.18 or later.

Check that a download is complete and unchanged:

```bash
npx github:digital-rain-tech/lifestory-album verify path/to/album
```

Rebuild `index.html` and `messages.txt` from `album.json`, for example after a browser change or to fix a damaged page:

```bash
npx github:digital-rain-tech/lifestory-album render path/to/album
```

Use it as a library:

```js
import { parseAlbum, renderPage, renderText } from 'lifestory-album'

const album = parseAlbum(JSON.parse(json)) // throws AlbumError naming the bad field
const html = renderPage(album)
```

Run the tests with `npm test` and the type check with `npm run typecheck`.

## Licence

MIT. The test fixtures are from Ah Ling’s album, a fictional family made for LifeStory’s demo.
