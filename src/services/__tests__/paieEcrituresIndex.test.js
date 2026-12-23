import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

// Inventaire statique du code livré, pas des versions clientes déjà installées.
const fichiers = dossier => readdirSync(dossier, { withFileTypes: true }).flatMap(entree => {
  const chemin = join(dossier, entree.name)
  if (entree.isDirectory()) return entree.name === '__tests__' ? [] : fichiers(chemin)
  return /\.(jsx?|tsx?)$/.test(entree.name) && !/\.(test|spec)\./.test(entree.name) ? [chemin] : []
})

it('la remise courante utilise la RPC et aucun upsert direct de bulletins ne revient dans le client', () => {
  const livraison = readFileSync('src/services/payrollDelivery.js', 'utf8')
  expect(livraison).toContain(["supabase", "rpc('encheck_paie_remettre_lot_v1'"].join("."))
  const directs = fichiers('src').filter(chemin => {
    const source = readFileSync(chemin, 'utf8')
    // Limité à la chaîne de requête : ne prétend pas détecter toute intégration externe.
    return /\.from\(\s*['"]employee_payslips['"]\s*\)(?:(?!;)[\s\S]){0,1200}?\.upsert\s*\(/.test(source)
  })
  expect(directs).toEqual([])
})
