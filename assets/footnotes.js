// Reuse the rendered footnote so links, formatting and KaTeX match the article.
const preview = document.createElement('div')
preview.id = 'footnote-preview'
preview.setAttribute('role', 'note')
const content = document.createElement('div')
content.className = 'prose'
preview.append(content)

let active
let leaveTimer

function closePreview() {
  clearTimeout(leaveTimer)
  active?.removeAttribute('aria-describedby')
  active = null
  preview.remove()
}

function positionPreview() {
  if (!active) return
  const box = active.getBoundingClientRect()
  if (box.bottom < 0 || box.top > window.innerHeight) return closePreview()
  const center = box.left + box.width / 2
  const width = preview.offsetWidth
  const left = Math.max(12, Math.min(center - width / 2, document.documentElement.clientWidth - width - 12))
  const above = box.top >= preview.offsetHeight + 12
  preview.classList.toggle('below', !above)
  preview.style.left = left + 'px'
  preview.style.top = (above ? box.top : box.bottom) + 'px'
  preview.style.setProperty('--tip', Math.max(12, Math.min(width - 12, center - left)) + 'px')
}

function showPreview(link) {
  clearTimeout(leaveTimer)
  if (active === link) return
  closePreview()
  const note = document.getElementById(link.hash.slice(1))?.cloneNode(true)
  if (!note) return
  note.querySelectorAll('.note-back').forEach(el => el.remove())
  note.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'))
  content.replaceChildren(...note.childNodes)
  document.querySelector('main').append(preview)
  content.scrollTop = 0
  active = link
  link.setAttribute('aria-describedby', preview.id)
  positionPreview()
}

function scheduleClose() {
  clearTimeout(leaveTimer)
  leaveTimer = setTimeout(closePreview, 140)
}

for (const link of pageNodes('.footnote-ref a')) {
  link.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'touch') showPreview(link)
  })
  link.addEventListener('pointerleave', scheduleClose)
  link.addEventListener('focus', () => {
    if (link.matches(':focus-visible')) showPreview(link)
  })
  link.addEventListener('blur', () => {
    if (active === link && !preview.matches(':hover')) closePreview()
  })
  link.addEventListener('click', closePreview)
}
preview.addEventListener('pointerenter', () => clearTimeout(leaveTimer))
preview.addEventListener('pointerleave', scheduleClose)
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') closePreview()
})
window.addEventListener('hashchange', closePreview)
document.addEventListener('article-change', closePreview)
window.addEventListener('scroll', positionPreview, { passive: true })
window.addEventListener('resize', positionPreview)
