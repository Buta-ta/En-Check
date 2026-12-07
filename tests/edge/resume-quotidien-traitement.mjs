import { test } from 'node:test'
import assert from 'node:assert/strict'
import { traiterResumes } from '../../supabase/functions/_shared/resume-quotidien-traitement.js'

function adaptateur() {
  const ent = { id: 'a', is_active: true, timezone: 'Africa/Porto-Novo' }
  const personne = { id: 'e', type: 'employe', email: 'test@exemple.test' }
  const etats = []
  return { etats, ent, personne,
    capaciteFournisseur: async () => 10,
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

test('jusqu’à dix tâches sont traitées en parallèle sans mélanger leurs identités', async () => {
  const a = adaptateur()
  const envoyes = []
  const employes = Array.from({ length: 10 }, (_, i) => ({ id: `e${i}`, type: 'employe', email: `employe${i}@exemple.test` }))
  a.destinataires = async () => employes
  a.reclamer = async (limite) => {
    assert.equal(limite, 10)
    return employes.map((p, i) => ({ id: i, enterprise_id: 'a', jour_local: '2026-01-01', destinataire_type: 'employe', destinataire_id: p.id }))
  }
  let actifs = 0, maximum = 0
  a.envoyer = async (_ent, p) => { actifs++; maximum = Math.max(maximum, actifs); await new Promise(resolve => setTimeout(resolve, 5)); envoyes.push(p.id); actifs--; return 'accepte' }
  const resultat = await traiterResumes(a, new Date('2026-01-01T17:00:00Z'))
  assert.equal(resultat.acceptes, 10); assert.equal(new Set(envoyes).size, 10); assert.equal(maximum, 10)
})

test('un destinataire révoqué dans une entreprise ne reçoit pas le résumé d’une autre', async () => {
  const a = adaptateur(); const b = { id: 'b', is_active: true, timezone: 'Africa/Porto-Novo' }
  const personneB = { id: 'eb', type: 'employe', email: 'autre@exemple.test' }
  const envoye = []
  a.entreprisesActives = async () => [a.ent, b]
  a.entreprise = async (id) => id === 'a' ? a.ent : b
  a.configuration = async (id) => ({ enterprise_id: id, resume_quotidien_actif: true })
  a.destinataires = async (id) => id === 'a' ? [a.personne] : [personneB]
  a.reclamer = async () => [
    { id: 1, enterprise_id: 'a', jour_local: '2026-01-01', destinataire_type: 'employe', destinataire_id: 'eb' },
    { id: 2, enterprise_id: 'b', jour_local: '2026-01-01', destinataire_type: 'employe', destinataire_id: 'eb' },
  ]
  a.envoyer = async (entreprise, personne) => { envoye.push([entreprise.id, personne.id]); return 'accepte' }
  const bilan = await traiterResumes(a, new Date('2026-01-01T17:00:00Z'))
  assert.deepEqual(envoye, [['b', 'eb']]); assert.equal(bilan.annules, 1); assert.equal(bilan.acceptes, 1)
})


test('quota insuffisant ou inconnu : aucune réservation ni tentative de courrier', async () => {
  for (const valeur of [0, NaN, 11, -1]) {
    const a = adaptateur(); let reclame = false; a.capaciteFournisseur = async () => valeur; a.reclamer = async () => { reclame = true; return [] }
    const resultat = await traiterResumes(a, new Date('2026-01-01T17:00:00Z'))
    assert.equal(resultat.quotaBloque, true); assert.equal(reclame, false)
  }
  const a = adaptateur(); let reclame = false; a.capaciteFournisseur = async () => { throw Error('indisponible') }; a.reclamer = async () => { reclame = true; return [] }
  assert.equal((await traiterResumes(a)).quotaBloque, true); assert.equal(reclame, false)
})
