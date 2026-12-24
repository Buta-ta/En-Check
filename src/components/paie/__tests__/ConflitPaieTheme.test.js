import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
const css = readFileSync('src/components/paie/ConflitPaie.css', 'utf8')
const jsx = readFileSync('src/components/paie/ConflitPaie.jsx', 'utf8')
it('isole le titre du conflit des classes de Configuration Pointeuse et prévoit le mode sombre', () => {
  expect(jsx).toContain('className="cp-conflit-entete"')
  expect(jsx).not.toContain('className="cp-entete"')
  expect(css).toContain("[data-theme='dark'] .cp-conflit-fenetre")
  expect(css).toContain('--cp-creme: #2a1b10')
  expect(css).toContain('--cp-encre: #f3e9da')
  expect(css).toContain('.cp-conflit-fenetre .cp-conflit-entete::before')
})
