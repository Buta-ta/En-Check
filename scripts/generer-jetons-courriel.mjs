// Projection générée des jetons : les clients email ne prennent pas tous en charge var().
import { readFileSync, writeFileSync } from 'node:fs'
const css = readFileSync('src/styles/tokens.css', 'utf8').split(':root {')[1].split('}', 1)[0]
const noms = ['sable', 'surface', 'surface2', 'encre', 'douce', 'texte', 'blanc']
const palette = Object.fromEntries(noms.map((nom) => {
  const valeur = css.match(new RegExp(`--charte-${nom}:\\s*(#[0-9a-fA-F]{6})\\s*;`))?.[1]
  if (!valeur) throw new Error(`Jeton introuvable : ${nom}`)
  return [nom, valeur]
}))
const sortie = `// Généré depuis src/styles/tokens.css par scripts/generer-jetons-courriel.mjs. Ne pas modifier.\nexport const paletteCourriel = ${JSON.stringify(palette, null, 2)}\n`
const path = 'supabase/functions/_shared/jetons-courriel.js'
if (process.argv.includes('--check')) {
  if (readFileSync(path, 'utf8') !== sortie) throw new Error('Jetons courriel désynchronisés')
} else writeFileSync(path, sortie)
