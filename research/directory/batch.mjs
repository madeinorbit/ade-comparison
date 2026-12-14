// One integration writer prepares all reviewed inputs before this command.
// It never grants reviews, stages files, commits, pushes or deploys.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual as same } from 'node:util'

const shared = new Map([
  ['research/registry.json', ['products', 'id']],
  ['research/screenshots/manifest.json', ['screenshots', 'productId']],
  ['media/index.json', [null, 'productId']],
  ['research/directory/former-names.json', [null, null]],
])
const review = 'research/notes/review.json'
const paths = ['research', 'media', 'data']
const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
const split = result => result.split('\0').filter(Boolean)
const json = path => JSON.parse(readFileSync(path, 'utf8'))

// Shared files are allowed only when the unrelated rows and schema stay put.
function sharedChanges(root, file, ids) {
  const [list, key] = shared.get(file)
  const before = JSON.parse(git(root, 'show', 'HEAD:' + file))
  const after = json(join(root, file))
  const rows = value => list ? value[list] : value
  const exclude = value => key ? rows(value).filter(row => !ids.has(row[key]))
    : Object.fromEntries(Object.entries(value).filter(([id]) => !ids.has(id)))
  const metadata = value => Object.fromEntries(Object.entries(value).filter(([field]) => field !== list && field !== 'updatedAt'))
  if (!same(exclude(before), exclude(after)) || (list && !same(metadata(before), metadata(after)))) {
    throw new Error('Unrelated changes in ' + file)
  }
  const select = (value, id) => key ? rows(value).filter(row => row[key] === id) : value[id]
  return [...ids].filter(id => !same(select(before, id), select(after, id)))
}

export function inspectBatch(root, names) {
  const ids = new Set(names)
  if (!ids.size || ids.size !== names.length || names.some(id => !/^[a-z0-9][a-z0-9-]*$/.test(id))) {
    throw new Error('Specify distinct product IDs, e.g. npm run data:batch -- happy paseo')
  }
  const files = [
    ...split(git(root, 'diff', '--name-only', '--no-renames', '-z', 'HEAD', '--', ...paths)),
    ...split(git(root, 'ls-files', '-z', '--others', '--exclude-standard', '--', ...paths)),
  ].sort()
  const staged = split(git(root, 'diff', '--cached', '--name-only', '--no-renames', '-z'))
  const unstaged = new Set(split(git(root, 'diff', '--name-only', '--no-renames', '-z', '--', ...paths)))
  for (const file of staged) {
    if (!files.includes(file) || unstaged.has(file)) throw new Error('Unrelated or partially staged change: ' + file)
  }
  const changed = new Set()
  const hash = createHash('sha256').update(git(root, 'rev-parse', 'HEAD'))
  for (const file of files) {
    const path = join(root, file)
    if (existsSync(path) && !lstatSync(path).isFile()) throw new Error('Expected regular file: ' + file)
    if (shared.has(file)) {
      for (const id of sharedChanges(root, file, ids)) changed.add(id)
    } else {
      const match = file.match(/^research\/(?:directory\/)?products\/([^/]+)\.json$/)
      const id = match?.[1] ?? file.match(/^research\/screenshots\/([^/]+)\/home\.(?:png|jpe?g|gif|webp|avif)$/)?.[1]
        ?? file.match(/^media\/screenshots\/([^/]+)\.webp$/)?.[1]
      if (!id || !ids.has(id)) throw new Error('Unexpected change outside batch: ' + file)
      if (match && !file.includes('/directory/') && json(path).id !== id) throw new Error('Mismatched product ID: ' + file)
      changed.add(id)
    }
    const digest = existsSync(path) ? createHash('sha256').update(readFileSync(path)).digest('hex') : 'deleted'
    hash.update(JSON.stringify([file, digest]))
  }
  for (const id of ids) if (!changed.has(id)) throw new Error('No changed inputs for ' + id)
  return { files, fingerprint: hash.digest('hex') }
}

async function generate(temp) {
  const { buildDirectory } = await import('./build.mjs')
  const { reviewSummary } = await import('../notes/review-summary.mjs')
  const { index } = buildDirectory({ output: join(temp, 'data') })
  writeFileSync(join(temp, 'review.json'), JSON.stringify(reviewSummary(index.generatedAt), null, 2) + '\n')
}

// Compare individual files before installation. Never replace the rest of the
// catalog or erase unrelated local files when one reviewed batch is applied.
function outputs(root, temp, ids) {
  const products = dir => readdirSync(join(dir, 'data/products'))
  const files = new Set([...products(root), ...products(temp)])
  const result = []
  for (const name of files) {
    const file = 'data/products/' + name
    const a = join(root, file), b = join(temp, file)
    if (existsSync(a) && existsSync(b) && readFileSync(a).equals(readFileSync(b))) continue
    if (!ids.includes(name.replace(/\.json$/, ''))) throw new Error('Unexpected generated change: ' + file)
    result.push(file)
  }
  for (const name of readdirSync(join(temp, 'data'))) {
    if (name === 'products') continue
    const file = 'data/' + name
    if (!readFileSync(join(root, file)).equals(readFileSync(join(temp, file)))) result.push(file)
  }
  if (!readFileSync(join(root, review)).equals(readFileSync(join(temp, 'review.json')))) result.push(review)
  return result
}

export async function buildBatch(root, ids, build = generate) {
  const { fingerprint, files } = inspectBatch(root, ids)
  const temp = join(root, '.catalog-batch')
  mkdirSync(temp) // Exclusive. A second writer must not share the staging area.
  const undo = []
  let restoring = false
  try {
    await build(temp)
    const changes = outputs(root, temp, ids)
    if (inspectBatch(root, ids).fingerprint !== fingerprint) throw new Error('Inputs changed during build')
    for (const file of changes) {
      const dest = join(root, file)
      const src = join(temp, file === review ? 'review.json' : file)
      const backup = join(temp, 'previous-' + undo.length)
      if (existsSync(dest)) renameSync(dest, backup)
      undo.push({ dest, backup })
      if (existsSync(src)) renameSync(src, dest)
    }
    return [...files, ...changes]
  } catch (error) {
    restoring = true
    for (const { dest, backup } of undo.reverse()) {
      if (existsSync(backup)) renameSync(backup, dest)
      else rmSync(dest, { force: true })
    }
    restoring = false
    throw error
  } finally {
    // If even rollback failed, keep the previous files for recovery.
    if (!restoring) rmSync(temp, { recursive: true, force: true })
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(fileURLToPath(new URL('../../', import.meta.url)))
  const args = process.argv.slice(2)
  const check = args[0] === '--check'
  const ids = check ? args.slice(1) : args
  try {
    const files = check ? inspectBatch(root, ids).files : await buildBatch(root, ids)
    console.log((check ? 'Checked input scope' : 'Built one catalog') + ' for ' + ids.join(', '))
    console.log(files.join('\n'))
  } catch (error) {
    console.error('Catalog batch stopped. ' + error.message)
    process.exitCode = 1
  }
}
