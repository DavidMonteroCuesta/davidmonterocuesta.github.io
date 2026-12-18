import {readFile, readdir, writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'

const assets = (await readdir('dist/assets')).filter(name => /\.(?:js|css)$/.test(name)).map(name => '/assets/' + name)
// Se precachea solo lo imprescindible; las imágenes pesadas se guardan bajo demanda (ver fetch en sw.js).
const lazyAssets = ['sw.js', 'gym.jpg', 'olympus-badges.svg']
const publicAssets = (await readdir('public')).filter(name => !lazyAssets.includes(name) && !name.endsWith('.txt')).map(name => '/' + name)
const html = await readFile('dist/index.html')
const template = await readFile('public/sw.js', 'utf8')
const publicContent = await Promise.all((await readdir('public')).filter(name => name !== 'sw.js' && !name.endsWith('.txt')).map(name => readFile('dist/'+name)))
const revision = createHash('sha256').update(html).update(template).update(assets.join()).update(Buffer.concat(publicContent)).digest('hex').slice(0, 12)
await writeFile('dist/sw.js', template
  .replace('__FORGE_REVISION__', revision)
  .replace('["/"] /* FORGE_ASSETS */', JSON.stringify(['/', ...assets, ...publicAssets])))

// Pages serves this document for direct visits to SPA routes. Paths remain rooted at the user site.
await writeFile('dist/404.html',html)
await writeFile('dist/.nojekyll','')
