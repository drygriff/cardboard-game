import fs from 'node:fs'
import { build } from 'esbuild'
import { createServer } from 'node:http'
const read = (p) => fs.readFileSync(p, 'utf8')
async function bundle() {
  const js = await build({
    entryPoints: ['src/main.js'],
    bundle: true,
    write: false,
    minify: true,
    legalComments: 'inline',
    target: 'es2022',
    format: 'iife',
  })
  const html = read('shell.html')
    .replace('/*style*/', () => read('style.css'))
    .replace(/asset\((.*?)\)/g, (_, p) => fs.readFileSync('node_modules/' + p).toString('base64'))
    .replace('/*code*/', () => js.outputFiles[0].text.replaceAll('</script', '<\\/script'))
  fs.writeFileSync('index.html', html)
  const licenses = [
    '@fontsource/lilita-one',
    '@fontsource-variable/nunito',
    'lucide',
    'three',
    '@dimforge/rapier3d-compat',
    'earcut',
    'polygon-clipping',
    'robust-predicates',
    'splaytree',
    'peerjs',
    'peerjs-js-binarypack',
    'eventemitter3',
    'sdp',
    'webrtc-adapter',
    '@msgpack/msgpack',
  ]
  fs.writeFileSync(
    'LICENSES.txt',
    licenses
      .map(
        (p) =>
          p +
          '\n' +
          (p === 'splaytree'
            ? read('node_modules/splaytree/Readme.md').split('## License').pop()
            : read(
                'node_modules/' +
                  p +
                  '/LICENSE' +
                  (['polygon-clipping', 'webrtc-adapter'].includes(p) ? '.md' : ''),
              )),
      )
      .join('\n\n'),
  )
  console.log('Built cardboard-game', (html.length / 1e6).toFixed(2), 'MB')
}
await bundle()
if (process.argv.includes('--serve'))
  createServer(async (req, res) => {
    try {
      if (req.url.startsWith('/favicon')) {
        res.writeHead(204)
        return res.end()
      }
      await bundle()
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(read('index.html'))
    } catch (e) {
      res.writeHead(500)
      res.end(String(e))
    }
  }).listen(4174, '127.0.0.1', () => console.log('http://127.0.0.1:4174'))
