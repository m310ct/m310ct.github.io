// Append regular files to the initramfs inside the worker. No writable host
// mount, network proxy or shell interpolation of blog content is needed.
const utf8 = new TextEncoder()
const clean = text => String(text).replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '')
const align = length => new Uint8Array(-length & 3)

export function readingFiles(posts, language, about, library = {}) {
  const zh = language === 'zh-CN'
  const has = path => typeof library[path] === 'string'
  const commands = [
    'ls -la', 'cat about.txt',
    'cat articles/index.txt',
    has('mathematics/pi.py') && 'python3 mathematics/pi.py',
    'tail -f /var/log/rabbit.log',
  ].filter(Boolean)
  const files = {
    ...library,
    'about.txt': clean(about) + '\n',
    '.welcome': zh
      ? '  ls -a       四处看看\n  cat README  读一读使用说明\n  rabbit      看看图图在干什么\n\n'
      : '  ls -a       Look around\n  cat README  Read the field notes\n  rabbit      Check on Tutu\n\n',
    README: (zh ? '欢迎来到我的电脑。' : 'Welcome to my computer.') + '\n\n' +
      commands.map(cmd => '  ' + cmd).join('\n') + '\n\n' +
      (zh ? 'Ctrl+C 中断运行，Vim 中按 Esc 再输入 :q! 退出。\n刷新后文件会重置。\n' :
        'Ctrl+C interrupts a command. In Vim press Esc then type :q! to quit.\nReloading resets your files.\n'),
  }
  const index = []
  for (const [i, post] of posts.entries()) {
    // Article names, titles and tags never become filesystem paths.
    const id = String(i + 1).padStart(3, '0') + '.txt'
    const article = post.translations.find(v => v.lang === language) || post
    index.push(id + '   ' + post.date + '   ' + clean(article.title))
    files['articles/' + id] = clean(article.title + '\n' + post.date + '\n\n' + article.body) + '\n'
  }
  const empty = zh ? '还没有发布文章。' : 'No posts yet.'
  files['articles/index.txt'] = (index.length ? index.join('\n') : empty) + '\n'
  return files
}

export async function withHome(system, files) {
  const parts = [system]
  function entry(path, mode, contents) {
    const name = utf8.encode(path + '\0')
    const data = utf8.encode(contents)
    const fields = [100000 + parts.length, mode, 1000, 1000, 1, 0, data.length, 0, 0, 0, 0, name.length, 0]
    const header = utf8.encode('070701' + fields.map(n => n.toString(16).padStart(8, '0')).join(''))
    parts.push(header, name, align(header.length + name.length), data, align(data.length))
  }
  for (const [name, contents] of Object.entries(files)) {
    if (name === '.welcome') entry('etc/motd', 0o100644, contents)
    else {
      if (name.split('/').some(part => !part || part.startsWith('.') || part.includes('\0'))) {
        throw Error('Invalid guest path')
      }
      if (contents === null) entry('home/guest/' + name, 0o40755, '')
      else entry('home/guest/' + name, 0o100644, contents)
    }
  }
  entry('TRAILER!!!', 0, '')
  return new Blob(parts).arrayBuffer()
}
