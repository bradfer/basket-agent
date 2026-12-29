// Manual only. No user data or credentials are written to the repository.
import { execFileSync } from 'node:child_process'
const repo = 'bradfer/basket-agent'
function read(path) {
  try {
    return JSON.parse(
      execFileSync('gh', ['api', 'repos/' + repo + path], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }),
    )
  } catch {
    return null
  }
}
const info = read(''),
  releases = read('/releases?per_page=100')
let npm = null
try {
  const response = await fetch(
    'https://api.npmjs.org/downloads/point/last-week/@bradfer%2Fbasket-agent',
    { signal: AbortSignal.timeout(8000) },
  )
  if (response.ok) npm = await response.json()
} catch {}
console.log(
  JSON.stringify(
    {
      at: new Date().toISOString(),
      repo,
      stars: info?.stargazers_count ?? null,
      forks: info?.forks_count ?? null,
      views14d: read('/traffic/views'),
      clones14d: read('/traffic/clones'),
      releaseAssets:
        releases?.flatMap((x) =>
          x.assets.map((a) => ({ name: a.name, downloads: a.download_count })),
        ) ?? null,
      npm,
      notes: 'Null means unavailable. Distribution counts do not measure execution.',
    },
    null,
    2,
  ),
)
