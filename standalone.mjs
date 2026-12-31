import { readFile, writeFile } from 'node:fs/promises'

// Keep a portable copy that can run offline directly from the filesystem.
const html = await readFile('dist/index.html', 'utf8')
const css = await readFile('dist/' + html.match(/href="([^"]+\.css)"/)[1], 'utf8')
const js = await readFile('dist/' + html.match(/src="([^"]+\.js)"/)[1], 'utf8')
const licenses = await Promise.all(
  [
    'react/LICENSE',
    'react-dom/LICENSE',
    'scheduler/LICENSE',
    'lucide-react/LICENSE',
    'pretendard/dist/LICENSE.txt',
  ].map(async (path) => path.split('/')[0] + '\n' + (await readFile('node_modules/' + path, 'utf8'))),
)
const notices = licenses.join('\n\n')
await writeFile('dist/licenses.txt', notices)
const portable = html
  .replace('</head>', () => '<!--\n' + notices + '\n-->\n</head>')
  .replace(/<script [^>]+><\/script>/, '')
  .replace(/<link [^>]*rel="manifest"[^>]*>/, '')
  .replace(/<link [^>]*rel="apple-touch-icon"[^>]*>/, '')
  .replace(/<link [^>]+\.css"[^>]*>/, () => '<style>' + css + '</style>')
  .replace(
    '</body>',
    () => '<script type="module">' + js.replace(/<\/script/gi, '<\\/script') + '</script></body>',
  )
await writeFile('dist/FridgeNote.html', portable)
