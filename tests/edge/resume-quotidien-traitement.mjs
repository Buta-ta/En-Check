import { test } from 'node:test'
import assert from 'node:assert/strict'
import { traiterResumes } from '../../supabase/functions/_shared/resume-quotidien-traitement.js'

function adaptateur() {
  const ent = { id: 'a', is_active: true, timezone: 'Africa/Porto-Novo' }
  const personne = { id: 'e', type: 'employe', email: 'test@exemple.test' }
  const etats = []
  return { etats, ent, personne,
    entreprisesActives: async () => [ent], entreprise: async () => ent,
    configuration: async () => ({ enterprise_id: 'a', resume_quotidien_actif: true }),
    destinataires: async () => [personne], preparer: async () => true,
    reclamer: async () => [{ id: 1, enterprise_id: 'a', jour_local: '2026-01-01', destinataire_type: 'employe', destinataire_id: 'e' }],
    fenetre: async () => ({}), resume: async () => ({ pointages: 0, demandes: 0 }),
    envoyer: async () => 'accepte', terminer: async (_id, statut) => etats.push(statut),
    terminerAvantEnvoi: async () => etats.push('avant-envoi') }
}
test('envoie même sans activité quand l’option est active', async () => {
  const a = adaptateur(); const resultat = await traiterResumes(a, new Date('2026-01-01T17:00:00Z'))
  assert.equal(resultat.acceptes, 1); assert.deepEqual(a.etats, ['accepte'])
})
test('une désactivation après mise en file annule sans envoi', async () => {
  const a = adaptateur(); let appels = 0; a.configuration = async () => ({ enterprise_id: 'a', resume_quotidien_actif: ++appels === 1 })
  a.envoyer = async () => { throw Error('ne doit pas être appelé') }
  const resultat = await traiterResumes(a, new Date('2026-01-01T17:00:00Z'))
  assert.equal(resultat.annules, 1); assert.deepEqual(a.etats, ['annule'])
})
test('un résultat réseau incertain ne déclenche aucune nouvelle tentative', async () => {
  const a = adaptateur(); let appels = 0; a.envoyer = async () => { appels++; throw Error('timeout') }
  const resultat = await traiterResumes(a, new Date('2026-01-01T17:00:00Z'))
  assert.equal(appels, 1); assert.equal(resultat.incertains, 1); assert.deepEqual(a.etats, ['incertain'])
})
test('droits révoqués annulent le message', async () => {
  const a = adaptateur(); let appels = 0; a.destinataires = async () => ++appels === 1 ? [a.personne] : []
  const resultat = await traiterResumes(a, new Date('2026-01-01T17:00:00Z'))
  assert.equal(resultat.annules, 1); assert.deepEqual(a.etats, ['annule'])
})
test('une erreur de journalisation après acceptation ne remet pas la tâche en échec relançable', async () => {
  const a = adaptateur(); a.terminer = async () => { throw Error('base indisponible') }
  const resultat = await traiterResumes(a, new Date('2026-01-01T17:00:00Z'))
  assert.equal(resultat.incertains, 1); assert.deepEqual(a.etats, [])
})
