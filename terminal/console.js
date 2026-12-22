import { Terminal } from './xterm.js'
import { FitAddon } from './addon-fit.js'

const $ = selector => document.querySelector(selector)
const lang = document.documentElement.lang
const text = (zh, en) => lang === 'zh-CN' ? zh : en
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const small = matchMedia('(max-width: 640px)')
const term = new Terminal({
  theme: {
    background: '#091412', foreground: '#c6eada', cursor: '#79ffb5', cursorAccent: '#091412',
    selectionBackground: '#266950', blue: '#80bfff', brightBlue: '#8dd3ff',
    green: '#62d6a1', brightGreen: '#79ffb5', brightCyan: '#9edbd9', yellow: '#e8c987',
  },
  cursorBlink: !reduced.matches, fontFamily: 'Menlo, Consolas, "Liberation Mono", monospace',
  fontSize: small.matches ? 13 : 16, lineHeight: 1.3, scrollback: 2500,
  screenReaderMode: true, macOptionIsMeta: true, allowTransparency: false,
})
const fit = new FitAddon()
term.loadAddon(fit)
term.open($('#tty'))
const dimensions = () => ({ rows: term.rows, cols: term.cols })
function resize() {
  term.options.fontSize = small.matches ? 13 : 16
  fit.fit()
}
resize()
new ResizeObserver(resize).observe($('#tty'))
const worker = new Worker('./machine.js', { type: 'module' })
let ready = false
let feeding
let watchdog
function waitForBoot() {
  clearTimeout(watchdog)
  watchdog = setTimeout(failure, 90000)
}
waitForBoot()
function failure() {
  clearTimeout(watchdog)
  ready = false
  worker.terminate()
  $('main').classList.remove('ready')
  $('#boot').hidden = false
  $('#retry').hidden = false
  $('.keys').hidden = true
  $('#status').textContent = text('已停止', 'Stopped')
  $('#progress').textContent = text('终端启动或运行中断。请重新开机。', 'The machine stopped. Try restarting.')
}
function input(value) {
  if (ready) worker.postMessage({ type: 'input', text: value })
}
term.onData(input)
term.onResize(size => worker.postMessage({ type: 'resize', size }))
worker.onerror = failure
worker.onmessage = ({ data }) => {
  if (data.type === 'failure') return failure()
  if (['progress', 'boot', 'running'].includes(data.type)) waitForBoot()
  if (data.type === 'progress') {
    $('#progress').textContent = text('正在读取系统镜像… ', 'Loading system image… ') +
      (data.received / 1048576).toFixed(1) + ' MiB'
  }
  if (data.type === 'boot') {
    $('#progress').textContent = '[ OK ]  Linux boot header\n[ OK ]  /home/guest/articles  (' + data.count + ')'
  }
  if (data.type === 'running') {
    $('#progress').textContent += '\n[ OK ]  CPU online\n\n' + text('正在启动 Alpine Linux…', 'Booting Alpine Linux…')
  }
  if (data.type === 'output') term.write(data.data)
  if (data.type === 'ready') {
    clearTimeout(watchdog)
    ready = true
    $('#boot').hidden = true
    $('main').classList.add('ready')
    $('#status').textContent = 'ttyS0  /  ' + text('离线', 'offline')
    $('.keys').hidden = false
    if (!matchMedia('(pointer: coarse)').matches && !$('dialog').open) term.focus()
  }
  if (data.type === 'carrot') {
    clearTimeout(feeding)
    $('.mascot').classList.add('fed')
    feeding = setTimeout(() => $('.mascot').classList.remove('fed'), 1450)
  }
}
worker.postMessage({
  type: 'start', language: lang, size: dimensions(),
  exampleId: new URLSearchParams(location.search).get('example'),
  about: lang === 'en' ? $('main').dataset.aboutEn : $('main').dataset.about,
})

// The animation on the bezel is the clock for rabbitd's observations.
for (const animation of $('.pet').getAnimations?.({ subtree: true }) || []) {
  const type = animation.animationName?.replace('rabbit-', '')
  if (type !== 'sniff' && type !== 'blink') continue
  const offset = animation.effect.getKeyframes().find(k => k.computedOffset > 0).computedOffset
  const duration = animation.effect.getTiming().duration
  function schedule() {
    const now = animation.currentTime ?? 0
    const delay = (duration + duration * offset - now % duration) % duration
    setTimeout(() => {
      if (animation.playState === 'idle') return
      if (ready) worker.postMessage({ type })
      schedule()
    }, Math.max(50, delay + 24))
  }
  schedule()
}

const dialog = $('dialog')
$('#restart').onclick = () => {
  dialog.returnValue = ''
  dialog.showModal()
}
$('#retry').onclick = () => location.reload()
dialog.onkeydown = event => {
  if (event.key === 'Escape') {
    event.preventDefault()
    dialog.close('cancel')
  }
}
dialog.onclose = () => {
  if (dialog.returnValue === 'restart') location.reload()
  else if (ready) term.focus()
}
const expand = $('#expand')
function expanded(active) {
  document.documentElement.classList.toggle('expanded', active)
  if (ready) term.focus()
}
document.addEventListener('fullscreenchange', () => expanded(!!document.fullscreenElement))
expand.onclick = async () => {
  if (document.fullscreenElement) return document.exitFullscreen()
  const root = document.documentElement
  if (root.classList.contains('expanded')) return expanded(false)
  if (document.fullscreenEnabled) {
    try { await root.requestFullscreen(); return } catch {}
  }
  expanded(true)
}
const keys = ['\x1b', '\t', '\x03', '\x1b[D', '\x1b[A', '\x1b[B', '\x1b[C', '\r']
$('.keys').querySelectorAll('button').forEach((button, i) => {
  button.onpointerdown = e => e.preventDefault()
  button.onclick = () => { input(keys[i]); term.focus() }
})
if (window.visualViewport) {
  const adjust = () => {
    if (window.visualViewport.scale === 1 && matchMedia('(pointer: coarse)').matches)
      $('main').style.height = window.visualViewport.height + 'px'
  }
  window.visualViewport.addEventListener('resize', adjust)
  adjust()
}
window.addEventListener('pagehide', event => {
  if (!event.persisted) worker.terminate()
})
