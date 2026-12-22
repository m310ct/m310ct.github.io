// Only fixed recipes can reach the console. Never interpolate a URL, filename
// from a post, or the example source itself into a shell command.
const python = { label: 'Python 3', file: 'articles/example.py', command: 'python3 articles/example.py' }
const shell = { label: 'Shell', file: 'articles/example.sh', command: 'sh articles/example.sh' }
const c = { label: 'C', file: 'articles/example.c', command: 'cc articles/example.c -o /tmp/example && /tmp/example' }
export const runners = { python, python3: python, py: python, c, sh: shell, shell }

export async function loadExample(id, load) {
  if (!id || !/^[a-f0-9]{24}$/.test(id)) return
  try {
    const response = await load('examples/' + id + '.json')
    const { language, source } = await response.json()
    if (typeof language === 'string' && Object.hasOwn(runners, language) && typeof source === 'string') {
      return { ...runners[language], source }
    }
  } catch {
    // An article may have changed since the reader opened the link.
  }
}
