// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ModaleSemaineEntreprise from '../ModaleSemaineEntreprise'

let node, root, client, miseAJour
const entreprise = { id: 'ent-test', name: 'Entreprise fictive', timezone: 'UTC' }
const employes = [{ id: 'emp-test', enterprise_id: 'ent-test', first_name: 'Employé fictif' }]
const vides = () => Array.from({ length: 7 }, (_, i) => ({ jour: i + 1, etat: 'indefini' }))
const bouton = (texte) => [...node.querySelectorAll('button')].find((b) => b.textContent.trim() === texte)
async function cliquer(texte) { const b = bouton(texte); expect(b, texte).toBeTruthy(); expect(b.disabled).toBe(false); await act(async () => b.click()) }
async function selection(selector, valeur) { const el = node.querySelector(selector); expect(el).toBeTruthy(); await act(async () => { el.value = valeur; el.dispatchEvent(new Event('change', { bubbles: true })) }) }
async function monter() { await act(async () => root.render(<ModaleSemaineEntreprise client={client} entreprise={entreprise} employes={employes} onClose={vi.fn()} onExceptionsUpdated={miseAJour} />)) }
function reponseDates(p, present = false) {
  const jours = []
  for (let d = new Date(`${p.p_du}T00:00:00Z`); d.toISOString().slice(0, 10) <= p.p_au; d.setUTCDate(d.getUTCDate() + 1)) {
    jours.push({ date: d.toISOString().slice(0, 10), statut: present ? 'present' : 'absent', revision: present ? 3 : 0, exception: present ? { etat: 'repos', horaire: null } : undefined })
  }
  return { data: { complet: true, du: p.p_du, au: p.p_au, jours, nombre_exceptions: present ? jours.length : 0 }, error: null }
}
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  node = document.createElement('div'); document.body.appendChild(node); root = createRoot(node); miseAJour = vi.fn()
  client = { rpc: vi.fn(async (nom, p) => {
    if (nom === 'encheck_semaine_entreprise_lire' || nom === 'encheck_semaine_employe_lire') return { data: { revision: 0, jours: null }, error: null }
    if (nom === 'encheck_semaine_entreprise_version_lire') return { data: { revision_historique: '0' }, error: null }
    if (nom.endsWith('_enregistrer') && nom !== 'encheck_horaire_exception_datee_enregistrer') return { data: 1, error: null }
    if (nom === 'encheck_semaine_entreprise_version_creer') return { data: '1', error: null }
    if (nom === 'encheck_horaire_exception_datee_lire') return reponseDates(p)
    if (nom === 'encheck_horaire_exception_datee_enregistrer') return { data: { enregistre: true, jours: p.p_jours.map(j => ({ date: j.date, revision: j.revision_attendue + 1 })) }, error: null }
    throw new Error(`RPC inattendue ${nom}`)
  }) }
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.restoreAllMocks() })

it('affiche les jours indéfinis sans enregistrer ni publier', async () => {
  await monter()
  expect(node.querySelectorAll('.sk-semaine-jours button')).toHaveLength(7)
  expect(node.textContent).toContain('Ce jour n’a pas encore été défini')
  expect(bouton('Enregistrez d’abord la semaine').disabled).toBe(true)
  expect(bouton('Enregistrer').disabled).toBe(true)
  expect(client.rpc.mock.calls.map(c => c[0])).toEqual(['encheck_semaine_entreprise_lire', 'encheck_semaine_entreprise_version_lire'])
})

it('enregistre une semaine entreprise puis publie explicitement sa version future', async () => {
  await monter(); await selection('#sem-etat', 'travail')
  expect(node.textContent).toContain('9 h 00 prévues')
  await cliquer('Enregistrer')
  expect(node.textContent).toContain('Elle ne modifie pas encore le planning')
  const ecriture = client.rpc.mock.calls.find(c => c[0] === 'encheck_semaine_entreprise_enregistrer')[1]
  expect(ecriture.p_jours[0]).toMatchObject({ jour: 1, etat: 'travail', debut: '08:00', fin: '17:00' })
  expect(ecriture.p_jours.slice(1)).toEqual(vides().slice(1))
  expect(client.rpc.mock.calls.some(c => c[0] === 'encheck_semaine_entreprise_version_creer')).toBe(false)
  await cliquer('Valider cette semaine à la date choisie')
  expect(client.rpc.mock.calls.find(c => c[0] === 'encheck_semaine_entreprise_version_creer')[1]).toMatchObject({ p_enterprise: 'ent-test', p_revision_brouillon: 1, p_revision_historique: '0' })
  expect(node.textContent).toContain('Elle n’est pas encore appliquée à la grille')
  expect(miseAJour).toHaveBeenCalledTimes(1)
})

it('bloque la publication si la lecture de l’historique échoue', async () => {
  const original = client.rpc.getMockImplementation()
  client.rpc.mockImplementation((nom, p) => nom === 'encheck_semaine_entreprise_version_lire' ? Promise.resolve({ data: null, error: { code: '42501' } }) : original(nom, p))
  await monter(); expect(node.textContent).toContain('Historique des dates d’effet indisponible')
  await selection('#sem-etat', 'repos'); await cliquer('Enregistrer')
  expect(bouton('Valider cette semaine à la date choisie').disabled).toBe(true)
  expect(client.rpc.mock.calls.some(c => c[0] === 'encheck_semaine_entreprise_version_creer')).toBe(false)
})

it('bloque la modification si la lecture de la semaine échoue', async () => {
  client.rpc.mockResolvedValue({ data: null, error: { code: '42501' } })
  await monter(); expect(node.textContent).toContain('Impossible de charger la semaine')
  expect(node.querySelector('#sem-etat')).toBeNull()
  expect(bouton('Enregistrer').disabled).toBe(true)
})

it('prévisualise puis applique uniquement après confirmation, avec avertissement de remplacement', async () => {
  const original = client.rpc.getMockImplementation()
  client.rpc.mockImplementation((nom, p) => nom === 'encheck_horaire_exception_datee_lire' ? Promise.resolve(reponseDates(p, true)) : original(nom, p))
  await monter(); await cliquer('Employé'); await selection('#sem-collaborateur', 'emp-test')
  await selection('#sem-etat', 'travail'); await cliquer('Enregistrer')
  await cliquer('Prévisualiser l’application')
  expect(node.textContent).toContain('exception(s) datée(s) existante(s) seront remplacées')
  expect(node.textContent).toContain('date(s) « À définir » ignorée(s)')
  expect(client.rpc.mock.calls.some(c => c[0] === 'encheck_horaire_exception_datee_enregistrer')).toBe(false)
  await cliquer('Confirmer et remplacer les dates sélectionnées')
  const p = client.rpc.mock.calls.find(c => c[0] === 'encheck_horaire_exception_datee_enregistrer')[1]
  expect(p.p_jours).toHaveLength(1)
  expect(p.p_jours[0]).toMatchObject({ revision_attendue: 3, etat: 'travail', horaire: { debut: '08:00', fin: '17:00' } })
  expect(node.textContent).toContain('Horaires appliqués à 1 date(s) future(s)')
  expect(miseAJour).toHaveBeenCalledTimes(1)
})

it('ne prépare aucune application quand la lecture des exceptions est refusée', async () => {
  const original = client.rpc.getMockImplementation()
  client.rpc.mockImplementation((nom, p) => nom === 'encheck_horaire_exception_datee_lire' ? Promise.resolve({ data: null, error: { code: '42501' } }) : original(nom, p))
  await monter(); await cliquer('Employé'); await selection('#sem-collaborateur', 'emp-test')
  await selection('#sem-etat', 'travail'); await cliquer('Enregistrer'); await cliquer('Prévisualiser l’application')
  expect(node.textContent).toContain('Exceptions datées indisponibles')
  expect(client.rpc.mock.calls.some(c => c[0] === 'encheck_horaire_exception_datee_enregistrer')).toBe(false)
})
