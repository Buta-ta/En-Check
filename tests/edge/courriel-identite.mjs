import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { courrielConfirmation, courrielResume } from '../../supabase/functions/_shared/courriel-identite.js'

test('palette synchronisée avec les jetons de la charte', () => {
  execFileSync(process.execPath, ['scripts/generer-jetons-courriel.mjs', '--check'])
})
test('confirmation : lien échappé, durée et action, pas de dépendance aux images', () => {
  const html = courrielConfirmation('https://example.test/?a=1&b="test"')
  assert.match(html, /a=1&amp;b=&quot;test&quot;/)
  assert.match(html, /30 minutes/)
  assert.match(html, /qu’une fois/)
  assert.match(html, /même navigateur/)
  assert.equal((html.match(/<a /g) || []).length, 1)
  assert.doesNotMatch(html, /<img/)
})
test('résumé : chiffres conservés, données échappées et absence de fausse activité', () => {
  const html = courrielResume('<script>', { pointages: 0, conges: 0, congesTraites: 0, horaires: 0, horairesTraites: 0, corrections: 0, correctionsTraitees: 0 })
  assert.doesNotMatch(html, /<script>/)
  assert.match(html, /&lt;script&gt;/)
  assert.match(html, /Aucune activité enregistrée/ )
  assert.match(html, /Pointages/)
  assert.match(html, /0 demande\(s\), 0 décision\(s\)/)
})
