import { V86 } from './libv86.js'
import { readingFiles, withHome } from './home.js'
import { loadExample } from './examples.js'
import { openImages, readImage } from './images.js'

const utf8 = new TextEncoder()
let vm
let size
let prefill
let online = false
function syncSize() {
  vm.serial_send_bytes(1, utf8.encode('size ' + size.rows + ' ' + size.cols + '\n'))
}
function fail(error) {
  console.error(error)
  postMessage({ type: 'failure' })
}
self.onunhandledrejection = event => fail(event.reason)

async function load(file, options = { cache: 'no-cache' }) {
  const response = await fetch(file, options)
  if (!response.ok) throw Error(file + ': ' + response.status)
  return response
}

// Report decoded bytes, since static hosts differ in how they serve gzip.
let received = 0
let reported = 0
async function download(file, options) {
  const response = await load(file, options)
  const progress = new TransformStream({
    transform(chunk, controller) {
      received += chunk.byteLength
      if (performance.now() - reported >= 250) {
        reported = performance.now()
        postMessage({ type: 'progress', received })
      }
      controller.enqueue(chunk)
    },
  })
  return new Response(response.body.pipeThrough(progress)).arrayBuffer()
}

async function content(file, version) {
  const response = version
    ? await load(file + '?v=' + version, { cache: 'force-cache' })
    : await load(file, { cache: 'no-store' })
  return response.json()
}

async function boot({ language, about, exampleId }) {
  const [manifest, cache] = await Promise.all([load('manifest.json').then(r => r.json()), openImages()])
  const image = file => readImage(file, manifest.images[file], cache, download)
  const [bios, video, kernel, system, wasm, posts, library, example] = await Promise.all([
    ...['seabios.bin', 'vgabios.bin', 'vmlinuz'].map(image),
    image('system.gz').then(data =>
      new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()),
    image('v86.wasm'),
    content('../search.json', manifest.articles),
    content('library.json', manifest.library),
    loadExample(exampleId, load),
  ])
  const files = readingFiles(posts, language, about, library)
  const zh = language === 'zh-CN'
  if (example) {
    files[example.file] = example.source
    files['.welcome'] = '  ' + example.label + '  /  ' + example.file + '\n' +
      (zh ? '  按回车运行，Ctrl+C 取消或中断。\n  修改示例   vim ' :
        '  Enter to run, Ctrl+C to cancel or stop.\n  Edit with  vim ') + example.file + '\n\n'
  } else if (exampleId !== null) {
    files['.welcome'] = (zh ? '  示例已失效，请重新打开文章。\n\n' :
      '  Example unavailable. Reopen the article.\n\n') + files['.welcome']
  }
  const initrd = await withHome(system, files)
  const header = new DataView(kernel)
  if (header.getUint16(510, true) !== 0xaa55 || header.getUint32(514) !== 0x48647253) {
    throw Error('Bad Linux boot header')
  }
  postMessage({ type: 'boot', count: posts.length })
  vm = new V86({
    async wasm_fn(imports) {
      try {
        return (await WebAssembly.instantiate(wasm, imports)).instance.exports
      } catch {
        const fallback = await image('v86-fallback.wasm')
        return (await WebAssembly.instantiate(fallback, imports)).instance.exports
      }
    },
    bios: { buffer: bios }, vga_bios: { buffer: video },
    bzimage: { buffer: kernel }, initrd: { buffer: initrd },
    memory_size: 256 * 1024 * 1024,
    cmdline: 'console=ttyS0,115200 tsc=reliable noapic nolapic acpi=off quiet' +
      ' ttyrows=' + size.rows + ' ttycols=' + size.cols + ' bloglang=' + (zh ? 'zh' : 'en'),
    disable_keyboard: true, disable_mouse: true, disable_speaker: true,
    autostart: true, uart1: true,
  })
  // Batch byte events so a large 'cat' doesn't starve the browser's UI thread.
  let bytes = []
  prefill = example?.command
  let prompt = ''
  function flush() {
    if (!bytes.length) return
    const data = Uint8Array.from(bytes)
    postMessage({ type: 'output', data }, [data.buffer])
    bytes = []
  }
  vm.add_listener('serial0-output-byte', byte => {
    if (!bytes.length) setTimeout(flush, 8)
    bytes.push(byte)
    if (bytes.length >= 8192) flush()
    // .profile signals readiness before ash switches the tty to line editing.
    // Wait for its first prompt to avoid double echo. Never send Enter.
    if (online && prefill) {
      prompt = (prompt + String.fromCharCode(byte)).slice(-3)
      if (prompt === ' $ ') {
        setTimeout(() => {
          if (prefill) vm.serial0_send(prefill)
          prefill = null
        }, 0)
      }
    }
  })
  let line = ''
  vm.add_listener('serial1-output-byte', byte => {
    if (byte === 10) {
      if (line === 'size') syncSize()
      if (line === 'ready') {
        online = true
        flush()
        postMessage({ type: 'ready' })
      }
      if (line === 'carrot') postMessage({ type: 'carrot' })
      line = ''
    } else if (line.length < 16) line += String.fromCharCode(byte)
  })
  vm.add_listener('download-error', () => fail(Error('v86')))
  vm.add_listener('emulator-started', () => postMessage({ type: 'running' }))
}

self.onmessage = ({ data }) => {
  if (data.size) size = data.size
  if (data.type === 'start') return boot(data).catch(fail)
  if (!online) return
  if (data.type === 'input') {
    prefill = null
    vm.serial_send_bytes(0, utf8.encode(data.text))
  }
  if (data.type === 'resize') syncSize()
  if (data.type === 'sniff' || data.type === 'blink') vm.serial_send_bytes(1, utf8.encode(data.type + '\n'))
}
