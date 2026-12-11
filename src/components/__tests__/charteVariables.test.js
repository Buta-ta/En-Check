import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

function fichiers(dir, acc = []) {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e)
    if (statSync(p).isDirectory()) fichiers(p, acc)
    else if (/\.(css|jsx|js)$/.test(e)) acc.push(p)
  }
  return acc
}

describe('toute variable de charte utilisée est définie', () => {
  it('RecalculBenin.css n’utilise aucune variable fantôme', () => {
    const root = resolve(process.cwd(), 'src')
    const css = readFileSync(join(root, 'components/RecalculBenin.css'), 'utf8')
    const utilisees = [...new Set(css.match(/--charte-[a-z0-9-]+/g) || [])]
    const definies = new Set()
    for (const f of fichiers(root)) {
      const txt = readFileSync(f, 'utf8')
      for (const m of txt.match(/--charte-[a-z0-9-]+\s*:/g) || []) {
        definies.add(m.replace(/\s*:$/, '').trim())
      }
    }
    const fantomes = utilisees.filter((v) => !definies.has(v))
    expect(fantomes).toEqual([])
  })
})
