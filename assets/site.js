const root = document.documentElement
const searchURL = new URL('../search.json', document.currentScript.src)
const themeButton = document.querySelector('#theme')
const languageButton = document.querySelector('#language')
const text = (zh, en) => root.lang === 'en' ? en : zh

// Visible labels follow <html lang> in CSS. Only attributes need JS updates.
const translations = []
for (const [source, attribute] of [
  ['data-en-label', 'aria-label'], ['data-en-title', 'title'],
  ['data-en-placeholder', 'placeholder'], ['data-en-content', 'content'],
]) {
  for (const element of pageNodes('[' + source + ']')) {
    const zh = element.getAttribute(attribute)
    const en = element.getAttribute(source)
    translations.push(() => element.setAttribute(attribute, text(zh, en)))
  }
}

function syncLanguageAttributes() {
  for (const translate of translations) translate()
  languageButton.lang = text('en', 'zh-CN')
  describeTheme()
}

function describeTheme() {
  const label = root.dataset.theme === 'dark'
    ? text('切换到亮色模式', 'Switch to light mode')
    : text('切换到暗色模式', 'Switch to dark mode')
  themeButton.setAttribute('aria-label', label)
  themeButton.title = label
}
syncLanguageAttributes()
document.addEventListener('ui-language-change', syncLanguageAttributes)

function restoreLanguage() {
  setPageLanguage(preferredLanguage())
  document.dispatchEvent(new Event('ui-language-restore'))
  syncLanguageAttributes()
  if (search.open) renderResults()
}
// A page restored with the Back button may predate the last language change.
window.addEventListener('pageshow', event => {
  if (event.persisted) restoreLanguage()
})
window.addEventListener('storage', event => {
  if (event.key === 'ui-language') restoreLanguage()
})
themeButton.addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'
  describeTheme()
  try { localStorage.setItem('theme', root.dataset.theme) } catch {}
})

const header = document.querySelector('.site-header')
const menuButton = document.querySelector('#nav-toggle')
const menu = document.querySelector('#nav')
function showMenu(open) {
  if (open) header.classList.add('revealed')
  menu.classList.toggle('open', open)
  menuButton.setAttribute('aria-expanded', String(open))
  menuButton.querySelector('use').setAttribute('href', open ? '#close' : '#menu')
}
menuButton.addEventListener('click', () => showMenu(!menu.classList.contains('open')))
document.addEventListener('click', event => {
  if (!menuButton.contains(event.target)) showMenu(false)
})

const filters = document.querySelectorAll('.categories button')

function updateCategories() {
  if (!filters.length) return
  let value
  try { value = decodeURIComponent(location.hash.slice(1)) } catch { value = '' }
  const current = [...filters].find(button => button.dataset.category === value) ||
    [...filters].find(button => button.dataset.names && JSON.parse(button.dataset.names).some(name => name.toLowerCase() === value.toLowerCase())) || filters[0]
  filters.forEach(button => button.setAttribute('aria-pressed', String(button === current)))
  document.querySelectorAll('.entry').forEach(entry => {
    entry.hidden = !!current.dataset.category && entry.dataset.category !== current.dataset.category
  })
}
filters.forEach(button => button.addEventListener('click', () => {
  const category = button.dataset.category
  history.replaceState(null, '', category ? '#' + encodeURIComponent(category) : location.pathname)
  updateCategories()
}))
window.addEventListener('hashchange', updateCategories)
updateCategories()
document.querySelector('footer a[href="#top"]').addEventListener('click', event => {
  event.preventDefault()
  window.scrollTo(0, 0)
  document.querySelector('.brand').focus({ preventScroll: true })
})

const search = document.querySelector('#search-panel')
const input = search.querySelector('input')
const results = search.querySelector('#results')
const statusText = search.querySelector('[role=status]')

// Use the pointer position instead of an invisible strip over the first line of text.
function hideHeader() {
  header.classList.remove('revealed', 'tabbing')
  if (menu.classList.contains('open')) showMenu(false)
}
document.addEventListener('pointermove', event => {
  if (event.pointerType !== 'mouse' || event.buttons || search.open) return
  if (event.clientY <= 16 && window.scrollY > 0) {
    header.classList.add('revealed')
  } else if (header.matches('.revealed, .tabbing') && !header.contains(event.target)) {
    // Allow the pointer to reach a button while the header is still sliding in.
    if (event.clientY >= header.offsetHeight) hideHeader()
  }
})
root.addEventListener('pointerleave', event => {
  if (event.pointerType === 'mouse') hideHeader()
})
window.addEventListener('blur', hideHeader)
window.addEventListener('pagehide', hideHeader)

let index
let indexLoadedAt = 0
function renderResults() {
  if (!index) return
  const terms = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const matches = []
  for (const post of index) {
    const preferred = post.translations.find(version => version.lang === root.lang) || post
    const match = [preferred, post, ...post.translations].find(version =>
      terms.every(term => version.text.includes(term)))
    if (!match) continue
    const url = match === preferred ? post.url : post.url + '?read=' + (match.lang === 'zh-CN' ? 'zh' : match.lang)
    matches.push({ ...match, url })
    if (!terms.length && matches.length === 5) break
  }
  results.replaceChildren()
  const count = matches.length
  statusText.textContent = terms.length
    ? text('找到 ' + count + ' 篇文章', count === 1 ? '1 post found' : count + ' posts found')
    : text('最近文章', 'Recent posts')
  if (!count) statusText.textContent = index.length
    ? text('没有找到文章，换个关键词试试。', 'No matches. Try another search.')
    : text('还没有发布文章。', 'No posts yet.')
  for (const post of matches) {
    const link = document.createElement('a')
    link.href = post.url
    if (post.lang) link.lang = post.lang
    link.textContent = post.title
    const detail = document.createElement('span')
    const at = terms.length ? post.body.toLowerCase().indexOf(terms[0]) : -1
    const start = Math.max(0, at - 25)
    detail.textContent = at < 0 ? post.description :
      (start ? '…' : '') + post.body.slice(start, start + 75) + (post.body.length > start + 75 ? '…' : '')
    link.append(detail)
    results.append(link)
  }
  results.scrollTop = 0
}

async function openSearch() {
  hideHeader()
  search.showModal()
  input.focus()
  input.select()
  if (!index || Date.now() - indexLoadedAt > 60000) {
    statusText.textContent = text('正在读取文章…', 'Loading posts…')
    try {
      const response = await fetch(searchURL, { cache: 'no-cache' })
      if (!response.ok) throw Error()
      const posts = await response.json()
      index = posts.map(post => {
        const terms = (post.keywords || [post.category, ...post.tags]).map(name => '#' + name)
        for (const version of [post, ...post.translations]) {
          version.text = [version.title, ...terms, version.description, version.body].join(' ').toLowerCase()
        }
        return post
      })
      indexLoadedAt = Date.now()
    } catch {
      if (!index) {
        statusText.textContent = text('暂时无法读取文章，请关闭搜索后重试。', 'Could not load posts. Close search and try again.')
        return
      }
    }
  }
  renderResults()
}

document.querySelector('#open-search').addEventListener('click', openSearch)
search.querySelector('button').addEventListener('click', () => search.close())
search.addEventListener('click', event => {
  if (event.target !== search) return
  const rect = search.getBoundingClientRect()
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) search.close()
})
input.addEventListener('input', renderResults)
search.addEventListener('keydown', event => {
  if (event.isComposing) return
  if (event.key === 'Enter' && event.target === input) results.firstElementChild?.click()
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    const list = [input, ...results.children]
    const next = list.indexOf(event.target) + (event.key === 'ArrowDown' ? 1 : -1)
    list[(next + list.length) % list.length].focus()
  }
})
document.addEventListener('keydown', event => {
  // Reveal before the browser scrolls the next focused button into view.
  if (event.key === 'Tab' && !search.open) header.classList.add('tabbing')
  if (event.key === 'Escape') showMenu(false)
  if (search.open || event.isComposing || event.altKey || event.target.matches('input,textarea,[contenteditable]')) return
  const shortcut = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k'
  if (shortcut || (event.key === '/' && !event.metaKey && !event.ctrlKey)) {
    event.preventDefault()
    openSearch()
  }
})
