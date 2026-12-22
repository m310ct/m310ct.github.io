const scene = document.querySelector('.desk-scene')
const button = scene.querySelector('.rabbit-toggle')
const motion = matchMedia('(prefers-reduced-motion: no-preference)')

// Read the running CSS animation, including its current phase. Both nose
// twitches belong to the same sniff, from the first keyframe to the last.
function counter(row, animations) {
  const name = row.dataset.event
  const effect = animations.find(a => a.animationName === 'rabbit-' + name)?.effect
  if (!effect) return
  const frames = effect.getKeyframes().map(k => k.computedOffset).filter(t => t > 0 && t < 1)
  const start = frames[0]
  const period = effect.getTiming().duration
  const hold = Math.max(450, (frames.at(-1) - start) * period)
  const [label, time] = row.querySelectorAll('text')
  return () => {
    const progress = effect.getComputedTiming().progress
    const elapsed = ((progress - start + 1) % 1) * period
    const active = elapsed < hold
    const value = active ? '' : (Math.ceil((period - elapsed) / 100) / 10).toFixed(1) + 's'
    if (time.textContent !== value) time.textContent = value
    if (row.classList.contains('active') !== active) {
      row.classList.toggle('active', active)
      label.textContent = active ? name + '!' : name
    }
  }
}

let frame
function show() {
  if (button.hidden || frame != null) return
  const animations = scene.getAnimations({ subtree: true })
  const rows = [...scene.querySelectorAll('.rabbit-monitor [data-event]')]
  const update = rows.map(row => counter(row, animations))
  if (update.some(fn => !fn)) return
  button.setAttribute('aria-pressed', 'true')
  function tick() {
    for (const render of update) render()
    frame = requestAnimationFrame(tick)
  }
  tick()
}

function hide() {
  if (frame == null) return
  cancelAnimationFrame(frame)
  frame = null
  button.setAttribute('aria-pressed', 'false')
}

function syncMotion() {
  hide()
  button.hidden = !motion.matches || !scene.getAnimations
}
syncMotion()
motion.addEventListener('change', syncMotion)
button.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') show() })
button.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hide() })
button.addEventListener('click', e => {
  if (e.pointerType === 'mouse' && e.detail) return
  if (frame == null) show()
  else hide()
})
button.addEventListener('blur', hide)
document.addEventListener('pointerdown', e => { if (e.target !== button) hide() })
document.addEventListener('keydown', e => { if (e.key === 'Escape') hide() })
window.addEventListener('pagehide', hide)
