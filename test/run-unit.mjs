// Bundles the TypeScript tests with esbuild and runs them with node's built-in test runner.
import { build } from 'esbuild'
import { readdirSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const dir = new URL('./unit/', import.meta.url)
const entries = readdirSync(dir).filter((f) => f.endsWith('.test.ts')).map((f) => new URL(f, dir).pathname)
const out = new URL('../.unit-build/', import.meta.url).pathname
rmSync(out, { recursive: true, force: true })
await build({ entryPoints: entries, outdir: out, bundle: true, platform: 'node', format: 'esm', outExtension: { '.js': '.mjs' }, logLevel: 'warning', loader: { '.json': 'json' } })
const files = readdirSync(out).filter((f) => f.endsWith('.mjs')).map((f) => out + f)
const run = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' })
process.exit(run.status ?? 1)
