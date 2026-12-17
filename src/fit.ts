import { drawnShape } from './types'
// The text size on the blocks: the largest that lets nearly every block of this process show its whole name.
import { NODE_H, NODE_W } from './layout'
import type { ProcessFile } from './types'

export const TEXT_MIN = 8
export const TEXT_MAX = 18

/** How many lines a name takes at a size, in a space this wide. */
function lines(text: string, size: number, width: number): number {
  const room = Math.max(1, Math.floor(width / (size * 0.55)))
  let count = 1
  let used = 0
  for (const word of text.split(/\s+/)) {
    const need = used ? used + 1 + word.length : word.length
    if (need <= room) used = need
    else {
      if (used) count++
      count += Math.ceil(word.length / room) - 1
      used = word.length % room || room
    }
  }
  return count
}

/** The lines that fit on a block, with and without the line naming who does it. */
export function linesAt(size: number, detail: boolean, diamond = false): number {
  return Math.max(1, Math.floor((NODE_H - (diamond ? 16 : 8) - (detail ? 13 : 0)) / (size * 1.2)))
}

export function fitText(file: ProcessFile, detail: boolean, share = 0.92): number {
  const blocks = file.nodes.filter((n) => n.label && n.metadata?.kind !== 'group')
  if (!blocks.length) return 13
  for (let size = 14; size > 9; size -= 0.5) {
    const fit = blocks.filter((n) => {
      const diamond = drawnShape(n) === 'decision'
      return lines(n.label, size, NODE_W - (diamond ? 56 : 16)) <= linesAt(size, detail && !!n.raci, diamond)
    })
    if (fit.length >= blocks.length * share) return size
  }
  return 9
}
