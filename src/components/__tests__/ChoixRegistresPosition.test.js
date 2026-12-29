import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('centre la modale des registres dans la fenêtre et limite sa hauteur', () => {
  const css = readFileSync('src/components/ChoixRegistres.css', 'utf8')
  const regle = css.match(/\.choix-registres\s*\{([^}]*)\}/)?.[1] || ''
  expect(regle).toMatch(/position:\s*fixed/)
  expect(regle).toMatch(/inset:\s*0/)
  expect(regle).toMatch(/margin:\s*auto/)
  expect(regle).toMatch(/max-height:/)
})
