// Store just one verified copy per binary. A replacement is written only after
// its download succeeds. No article data or guest session files enter this cache.
export async function openImages() {
  try {
    if (globalThis.crypto?.subtle) return await globalThis.caches?.open('m310ct-terminal-images-v1')
  } catch {
    // Site storage may be blocked. The HTTP cache still works independently.
  }
}

async function matches(bytes, expected) {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('') === expected
}

export async function readImage(file, expected, cache, download) {
  if (!/^[a-f0-9]{64}$/.test(expected)) throw Error('Missing image version: ' + file)
  const versioned = file + '?v=' + expected
  if (!globalThis.crypto?.subtle) return download(versioned, { cache: 'force-cache' })

  let cached
  try {
    cached = await cache?.match(file)
    if (cached) {
      const bytes = await cached.arrayBuffer()
      if (await matches(bytes, expected)) return bytes
    }
  } catch {
    // A damaged or inaccessible entry should not prevent a clean download.
  }

  // On first use, reuse the old site's HTTP cache, even if its ETag expired.
  // A changed version skips that step and downloads only the changed file.
  let bytes
  if (!cached) bytes = await download(cache ? file : versioned, { cache: 'force-cache' })
  if (!bytes || !await matches(bytes, expected)) {
    bytes = await download(versioned, { cache: 'reload' })
    if (!await matches(bytes, expected)) throw Error('Invalid image: ' + file)
  }
  if (cache) {
    try {
      await cache.put(file, new Response(bytes))
    } catch {
      // Quota errors affect future reuse only. The verified bytes can boot now.
    }
  }
  return bytes
}
