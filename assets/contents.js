for (const toc of pageNodes('.toc')) {
  const article = toc.closest('article')
  const nav = toc.querySelector('nav')
  const list = toc.querySelector('.toc-list')
  const links = [...list.querySelectorAll('a')]
  const targets = links.map(link => article.querySelector(link.getAttribute('href')))
  const track = list.querySelector('.track')
  const progress = list.querySelector('.progress')
  const reached = list.querySelector('#toc-reached rect')
  const pointer = list.querySelector('.pointer')
  const desktop = matchMedia('(min-width: 64rem)')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let points = []
  let current = -1
  let frame = 0
  let anchor = -1
  let coveredNode
  let lastY

  // Measure only when the layout changes, including after fonts or images load.
  function measure() {
    if (!toc.isConnected || !desktop.matches || !toc.open) return
    const box = list.getBoundingClientRect()
    points = links.map((link, i) => {
      const dot = link.querySelector('.toc-node').getBoundingClientRect()
      return {
        x: dot.left + dot.width / 2 - box.left,
        y: dot.top + dot.height / 2 - box.top,
        top: targets[i].getBoundingClientRect().top + window.scrollY,
      }
    })
    let path = 'M' + points[0].x + ' ' + points[0].y
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]
      const b = points[i]
      const third = (b.y - a.y) / 3
      path += ` C${a.x} ${a.y + third} ${b.x} ${b.y - third} ${b.x} ${b.y}`
    }
    track.setAttribute('d', path)
    progress.setAttribute('d', path)
    current = -1
    lastY = undefined
    update()
  }

  function update() {
    frame = 0
    if (!toc.isConnected || !points.length || !desktop.matches || !toc.open) return
    const top = window.scrollY
    const length = document.documentElement.scrollHeight - window.innerHeight
    // Let the final headings become reachable even if they share the last screen.
    const remaining = Math.max(0, length - top)
    const lead = Math.min(120, window.innerHeight * .2)
    const end = points.at(-1).top
    let position = top + lead
    if (length > 0) {
      const approach = Math.min(length, window.innerHeight / 2)
      position += Math.max(0, end - length - lead) * Math.max(0, 1 - remaining / approach)
    }
    if (anchor >= 0) {
      const offset = points[anchor].top - top
      if (offset >= -1 && (offset <= 24 || remaining < 2)) position = points[anchor].top
    }
    const index = Math.max(0, points.findLastIndex(p => p.top <= position + 1))
    const a = points[index]
    const b = points[index + 1] || a
    if (index !== current) {
      current = index
      links.forEach((link, i) => {
        if (i === index) link.setAttribute('aria-current', 'location')
        else link.removeAttribute('aria-current')
        link.classList.toggle('passed', i <= index)
      })
      if (a.y < nav.scrollTop + 16 || a.y > nav.scrollTop + nav.clientHeight - 16) {
        nav.scrollTop = a.y - nav.clientHeight / 2
      }
    }
    // On the cubic above, y is linear and x eases between heading indents.
    const t = reduced.matches || a === b ? 0 : Math.max(0, (position - a.top) / (b.top - a.top))
    const x = a.x + (b.x - a.x) * t * t * (3 - 2 * t)
    const y = a.y + (b.y - a.y) * t
    const angle = Math.atan2(-6 * (b.x - a.x) * t * (1 - t), b.y - a.y) * 180 / Math.PI
    pointer.setAttribute('transform', `translate(${x} ${y}) rotate(${angle})`)
    if (lastY === undefined || Math.abs(y - lastY) > .5) {
      pointer.classList.toggle('ascending', y < lastY && y !== a.y)
      lastY = y
    }
    reached.setAttribute('height', y)
    const near = y - a.y < 9 ? links[index] : b.y - y < 9 ? links[index + 1] : null
    if (coveredNode !== near) {
      coveredNode?.classList.remove('near-pointer')
      near?.classList.add('near-pointer')
      coveredNode = near
    }
  }

  function schedule() {
    if (toc.isConnected && !frame && desktop.matches && toc.open) frame = requestAnimationFrame(update)
  }

  function layout() {
    toc.open = desktop.matches
    if (!desktop.matches) {
      coveredNode = null
      for (const link of links) {
        link.removeAttribute('aria-current')
        link.classList.remove('passed', 'near-pointer')
      }
    }
    measure()
  }

  function readAnchor() {
    anchor = links.findIndex(link => link.hash === location.hash)
    schedule()
  }

  // Keep native fragments and history, including modified clicks and back/forward.
  nav.addEventListener('click', event => {
    if (!desktop.matches && event.target.closest('a') && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
      toc.open = false
    }
  })
  const observer = new ResizeObserver(measure)
  observer.observe(list)
  observer.observe(article)
  desktop.addEventListener('change', layout)
  reduced.addEventListener('change', schedule)
  toc.addEventListener('toggle', measure)
  window.addEventListener('scroll', schedule, { passive: true })
  window.addEventListener('resize', measure)
  window.addEventListener('hashchange', readAnchor)
  window.addEventListener('pageshow', measure)
  document.addEventListener('article-change', () => {
    readAnchor()
    measure()
  })
  readAnchor()
  layout()
}
