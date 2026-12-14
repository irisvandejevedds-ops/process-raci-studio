// A small, forgiving XML reader for the parts of an Office package. It has no DOM, so it also runs in the tests.

export interface XNode {
  name: string
  attrs: Record<string, string>
  children: XNode[]
  /** all the text inside, in order, including the text of nested elements */
  text: string
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m
    }
    return NAMED[e.toLowerCase()] ?? m
  })

// comments, processing instructions, CDATA, other declarations, closing tags, opening tags (with attributes), text
const TOKEN = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<![^>]*>|<\/\s*([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g
const ATTR = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g

/** The document as a tree. Element names lose their namespace prefix; attribute names keep it (`r:id`). */
export function parseXml(src: string): XNode {
  const root: XNode = { name: '#document', attrs: {}, children: [], text: '' }
  const stack: XNode[] = [root]
  const close = () => {
    const done = stack.pop()!
    stack[stack.length - 1].text += done.text
  }
  for (const m of src.replace(/^﻿/, '').matchAll(TOKEN)) {
    const top = stack[stack.length - 1]
    if (m[1] !== undefined) top.text += m[1]
    else if (m[2] !== undefined) {
      if (stack.length > 1) close()
    } else if (m[3] !== undefined) {
      const node: XNode = { name: m[3].replace(/^.*:/, ''), attrs: {}, children: [], text: '' }
      for (const a of m[4].matchAll(ATTR)) node.attrs[a[1]] = decode(a[2] ?? a[3] ?? '')
      top.children.push(node)
      if (!m[5]) stack.push(node)
    } else if (m[6] !== undefined) top.text += decode(m[6])
  }
  while (stack.length > 1) close()
  return root
}

/** The child elements with this name. */
export const kids = (n: XNode | undefined, name: string): XNode[] => (n ? n.children.filter((c) => c.name === name) : [])
/** The first child element with this name. */
export const kid = (n: XNode | undefined, name: string): XNode | undefined => kids(n, name)[0]
