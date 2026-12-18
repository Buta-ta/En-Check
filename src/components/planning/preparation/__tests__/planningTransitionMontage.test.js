import { readFileSync } from 'node:fs'
import { parse } from '@babel/parser'
import { describe, expect, it } from 'vitest'

const page = readFileSync('src/pages/Planning.jsx', 'utf8')
const app = readFileSync('src/App.jsx', 'utf8')
const ast = parse(page, { sourceType: 'module', plugins: ['jsx'] })
function trouver(noeud, predicat, resultat = []) {
  if (!noeud || typeof noeud !== 'object') return resultat
  if (predicat(noeud)) resultat.push(noeud)
  for (const [cle, valeur] of Object.entries(noeud)) {
    if (['loc', 'start', 'end'].includes(cle)) continue
    if (Array.isArray(valeur)) valeur.forEach(v => trouver(v, predicat, resultat))
    else if (valeur && typeof valeur === 'object') trouver(valeur, predicat, resultat)
  }
  return resultat
}

describe('montage Planning réservé à la recette', () => {
  it('désactive le mode interne par défaut et ne le passe pas dans la route', () => {
    expect(page).toContain('function Planning({ semaineVersionneeInterne = false })')
    expect(app).toContain('<Planning />')
    expect(app).not.toContain('semaineVersionneeInterne')
  })
  it('bloque les principales anciennes actions avant leurs mutations', () => {
    const noms = ['handleDropOnCalendarDay', 'handleDropOnCell', 'handleDropOnEmployeeRow', 'handleClearCellShift', 'handleDuplicateWeek', 'handlePublishPlanning', 'removeMonthModel', 'handleAdd', 'handleEdit', 'handleSave', 'handleDelete', 'handleRetirerTeinteDeLaCase', 'handleSaveEmployeeSchedule', 'handleReviewRequest']
    for (const nom of noms) {
      const declarations = trouver(ast, n => n.type === 'VariableDeclarator' && n.id?.name === nom)
      expect(declarations, nom).toHaveLength(1)
      const instructions = declarations[0].init.body.body
      const index = instructions.findIndex(n =>
        n.type === 'IfStatement' &&
        n.consequent?.type === 'ReturnStatement' &&
        trouver(n.test, appel => appel.type === 'CallExpression' && appel.callee?.name === 'bloquerAncienneEcriture').length > 0
      )
      // Seuls preventDefault / stopPropagation sont admis avant la garde.
      // La publication compose légitimement le verrou avec son anti-double-clic.
      expect(index, nom).toBeGreaterThanOrEqual(0)
      for (const instruction of instructions.slice(0, index)) {
        expect(instruction.type, nom).toBe('ExpressionStatement')
        expect(['preventDefault', 'stopPropagation'], nom).toContain(instruction.expression?.callee?.property?.name)
      }
    }
  })
  it('ne présente pas les étiquettes mensuelles locales comme des exceptions partagées', () => {
    expect(page).toContain('const dayModels = semaineVersionneeInterne ? [] : (monthModels[cell.date] || [])')
  })
})
