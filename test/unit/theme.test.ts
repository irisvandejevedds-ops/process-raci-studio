import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ACCENT_BASE, BASE, PRESETS, RADII, contrast, contrastNotes, effectiveColors, inkOn, isHex, mix, swatchAccent, themeVars, type Look } from '../../src/theme'

const css = readFileSync(join(process.cwd(), 'src/styles.css'), 'utf8')
const look = (over: Partial<Look> = {}): Look => ({ corners: 'round', accent: 'teal', palette: 'studio', colors: { light: {}, dark: {} }, ...over })

/** `--name: value` pairs inside the first block that starts with the selector */
function block(selector: string): Record<string, string> {
  const at = css.indexOf(selector)
  assert.ok(at >= 0, selector)
  const body = css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at))
  return Object.fromEntries([...body.matchAll(/--([A-Za-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => [m[1], m[2].toLowerCase()]))
}

test('the built-in colours in theme.ts are the ones styles.css has', () => {
  const light = block(':root {')
  for (const [k, v] of Object.entries(BASE.light)) assert.equal(light[k], v, `light ${k}`)
  const dark = block(":root[data-theme='dark'] {")
  for (const [k, v] of Object.entries(BASE.dark)) assert.equal(dark[k], v, `dark ${k}`)
  assert.equal(light['accent-base'], ACCENT_BASE.teal)
})

test('colour maths', () => {
  assert.equal(isHex('#a1B2c3'), true)
  assert.equal(isHex('#abc'), false)
  assert.equal(Math.round(contrast('#000000', '#ffffff')), 21)
  assert.equal(contrast('#777777', '#777777'), 1)
  assert.equal(inkOn('#ffffff'), '#0c1318')
  assert.equal(inkOn('#0b6e75'), '#ffffff')
  assert.equal(mix('#000000', '#ffffff', 0.5), '#808080')
  assert.equal(swatchAccent('teal', 'dark'), mix('#0b6e75', '#ffffff', 0.55))
})

test('every preset is readable in light and dark', () => {
  for (const p of PRESETS) {
    for (const mode of ['light', 'dark'] as const) {
      const c = effectiveColors(look({ palette: p.id }), mode)
      assert.deepEqual(contrastNotes(c), [], `${p.name} ${mode}`)
      assert.ok(contrast(c.accent, inkOn(c.accent)) >= 4.5, `${p.name} ${mode} text on accent`)
      for (const k of ['R', 'A', 'C', 'I', 'warn', 'ok', 'wip', 'published']) assert.ok(contrast(c[k], c.surface) >= 3, `${p.name} ${mode} ${k}`)
    }
  }
})

test('the default look writes colour variables for nothing, only the corners', () => {
  const v = themeVars(look(), 'light')
  assert.deepEqual(Object.keys(v).filter((k) => !k.startsWith('--radius')), [])
  assert.deepEqual(themeVars(look({ corners: 'sharp' }), 'dark'), RADII.sharp)
})

test('sharp corners are really zero, round ones are the old look', () => {
  for (const v of Object.values(RADII.sharp)) assert.equal(v, '0')
  assert.equal(RADII.round['--radius'], '8px')
  assert.equal(RADII.round['--radius-pill'], '29px')
  assert.equal(RADII.soft['--radius-circle'], '50%')
})

test('a preset only writes what it changes', () => {
  const v = themeVars(look({ palette: 'paper' }), 'light')
  assert.equal(v['--bg'], '#f4efe6')
  assert.equal(v['--accent'], '#9a4a1c')
  assert.equal(v['--accent-ink'], '#ffffff')
  assert.equal(v['--R'], undefined)
})

test('colours set by hand win over the preset and are kept per mode', () => {
  const l = look({ palette: 'paper', colors: { light: { bg: '#112233', accent: '#ff0000' }, dark: { ink: '#fafafa' } } })
  const light = themeVars(l, 'light')
  assert.equal(light['--bg'], '#112233')
  assert.equal(light['--accent'], '#ff0000')
  assert.equal(light['--accent-base'], '#ff0000')
  const dark = themeVars(l, 'dark')
  assert.notEqual(dark['--bg'], '#112233')
  assert.equal(dark['--ink'], '#fafafa')
})

test('a swatch accent still works, and a bad colour is ignored', () => {
  assert.equal(themeVars(look({ accent: 'rose' }), 'light')['--accent'], undefined)
  assert.equal(themeVars(look({ accent: 'rose' }), 'light')['--accent-base'], undefined)
  const v = themeVars(look({ colors: { light: { bg: 'not a colour' }, dark: {} } }), 'light')
  assert.equal(v['--bg'], undefined)
})

test('unreadable choices are reported', () => {
  const bad = effectiveColors(look({ colors: { light: { ink: '#e0e0e0' }, dark: {} } }), 'light')
  const notes = contrastNotes(bad).map((n) => n.what)
  assert.ok(notes.includes('Text on cards'))
  assert.deepEqual(contrastNotes(effectiveColors(look(), 'light')), [])
})
