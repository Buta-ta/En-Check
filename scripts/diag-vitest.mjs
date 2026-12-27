// DIAGNOSTIC TEMPORAIRE — publie les échecs Vitest en annotations CI.
import { readFileSync, existsSync } from 'node:fs'
const chemin = process.argv[2] || '/tmp/vitest.json'
if (!existsSync(chemin)) { console.log(`::error title=DIAG::pas de rapport ${chemin}`); process.exit(0) }
const r = JSON.parse(readFileSync(chemin, 'utf8'))
const esc = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
console.log(`::notice title=DIAG resume::total ${r.numTotalTests} echecs ${r.numFailedTests} suites en echec ${r.numFailedTestSuites}`)
for (const f of r.testResults) {
  if (f.status === 'passed') continue
  console.log(`::error title=DIAG FICHIER::${esc(f.name)} ${esc((f.message || '').slice(0, 3000))}`)
  for (const a of f.assertionResults) {
    if (a.status !== 'failed') continue
    console.log(`::error title=${esc('DIAG TEST ' + f.name + ' :: ' + a.fullName)}::${esc(a.failureMessages.join('\n---\n').slice(0, 3000))}`)
  }
}
