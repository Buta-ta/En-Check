// @vitest-environment jsdom
import React, { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import ModaleDatesMultiples from '../ModaleDatesMultiples'

const personne = { id: 'emp-1', enterprise_id: 'ent-1', first_name: 'Ada', last_name: 'Test' }
function dateDansJours(nombre) {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() + nombre)
  return date.toISOString().slice(0, 10)
}
const debut = dateDansJours(5)
const fin = dateDansJours(7)
const debutFormate = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
}).format(new Date(`${debut}T00:00:00Z`))
let root, node, client, fermer, actualiser
function reponseLecture(params, exceptions = {}) {
  const jours = []
  for (let date = new Date(`${params.p_du}T00:00:00Z`); date.toISOString().slice(0, 10) <= params.p_au; date.setUTCDate(date.getUTCDate() + 1)) {
    const jour = date.toISOString().slice(0, 10)
    const exception = exceptions[jour]
    jours.push({ date: jour, statut: exception ? 'present' : 'absent', revision: exception ? 4 : 0, ...(exception ? { exception } : {}) })
  }
  return { data: { complet: true, du: params.p_du, au: params.p_au, nombre_exceptions: Object.values(exceptions).length, jours }, error: null }
}
async function monter(props = {}) {
  await act(async () => root.render(<ModaleDatesMultiples
    client={client}
    employe={personne}
    date={debut}
    fuseau="UTC"
    initial={{ etat: 'travail', debut: '10:00', fin: '18:00', pause: false, pause_debut: '', pause_fin: '' }}
    horaireApplique={{ name: 'Modèle partagé', source: 'assigned_schedule', start_time: '10:00', end_time: '18:00', has_break: false }}
    onClose={fermer}
    onActualiser={actualiser}
    {...props}
  />))
}
function bouton(texte) { return [...node.querySelectorAll('button')].find(b => b.textContent.includes(texte)) }
async function change(el, value) {
  await act(async () => {
    const proto = el.tagName === 'INPUT' ? HTMLInputElement.prototype : HTMLSelectElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
    el.dispatchEvent(new Event('change', { bubbles: true }))
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function ouvrirApercu() {
  const b = bouton('Prévisualiser')
  expect(b.disabled).toBe(false)
  await act(async () => b.click())
  await act(async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve() })
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
  fermer = vi.fn()
  actualiser = vi.fn()
  client = { rpc: vi.fn(async (nom, params) => {
    if (nom === 'encheck_horaire_exception_datee_lire') return reponseLecture(params)
    if (nom === 'encheck_horaire_exception_datee_enregistrer') return {
      data: { enregistre: true, jours: params.p_jours.map(j => ({ date: j.date, revision: j.revision_attendue + 1 })) },
      error: null,
    }
    throw new Error(`RPC inattendue ${nom}`)
  }) }
})

afterEach(async () => {
  await act(async () => root.unmount())
  node.remove()
  vi.restoreAllMocks()
})

it('préselectionne la date d’origine, garde le collaborateur et l’horaire puis applique exactement les dates choisies', async () => {
  await monter()
  expect(node.textContent).toContain('Ada Test')
  expect(node.textContent).toContain(`départ depuis le ${debutFormate}`)
  expect(node.textContent).toContain('Modèle partagé')
  expect(node.querySelectorAll('.sk-multi-dates-liste time')).toHaveLength(1)
  expect([...node.querySelectorAll('input[type="time"]')].map(input => input.value)).toEqual(['10:00', '18:00'])

  await change(node.querySelector('#multi-date-ajouter'), fin)
  await act(async () => bouton('Ajouter').click())
  expect(node.querySelectorAll('.sk-multi-dates-liste time')).toHaveLength(2)
  await ouvrirApercu()
  expect(node.textContent).toContain('2 date(s) sélectionnée(s)')
  const lecture = client.rpc.mock.calls.find(([nom]) => nom === 'encheck_horaire_exception_datee_lire')
  expect(lecture[1]).toMatchObject({ p_enterprise: 'ent-1', p_employee: 'emp-1', p_du: debut, p_au: fin })
  expect(client.rpc.mock.calls.some(([nom]) => nom === 'encheck_horaire_exception_datee_enregistrer')).toBe(false)

  await act(async () => bouton('Confirmer et enregistrer').click())
  const ecriture = client.rpc.mock.calls.find(([nom]) => nom === 'encheck_horaire_exception_datee_enregistrer')
  expect(ecriture[1]).toEqual({
    p_enterprise: 'ent-1',
    p_employee: 'emp-1',
    p_jours: [
      { date: debut, revision_attendue: 0, etat: 'travail', horaire: { debut: '10:00', fin: '18:00', pause: false } },
      { date: fin, revision_attendue: 0, etat: 'travail', horaire: { debut: '10:00', fin: '18:00', pause: false } },
    ],
  })
  expect(actualiser).toHaveBeenCalledOnce()
  expect(node.textContent).toContain('Horaires appliqués aux dates confirmées')
})

it('prévisualise le remplacement d’exceptions existantes avec leur révision serveur', async () => {
  client.rpc.mockImplementation(async (nom, params) => {
    if (nom === 'encheck_horaire_exception_datee_lire') return reponseLecture(params, {
      [debut]: { etat: 'repos', horaire: null },
    })
    if (nom === 'encheck_horaire_exception_datee_enregistrer') return { data: { enregistre: true, jours: params.p_jours.map(j => ({ date: j.date, revision: j.revision_attendue + 1 })) }, error: null }
    throw new Error(`RPC inattendue ${nom}`)
  })
  await monter({ initial: { etat: 'repos' } })
  await ouvrirApercu()
  expect(node.textContent).toContain('1 exception(s) déjà enregistrée(s) seront remplacées')
  await act(async () => bouton('Confirmer et enregistrer').click())
  const ecriture = client.rpc.mock.calls.find(([nom]) => nom === 'encheck_horaire_exception_datee_enregistrer')
  expect(ecriture[1].p_jours[0]).toEqual({ date: debut, revision_attendue: 4, etat: 'repos', horaire: null })
})

it('borne les nouvelles dates à douze mois depuis aujourd’hui, pas depuis la date d’origine', async () => {
  await monter()
  const champDate = node.querySelector('#multi-date-ajouter')
  await change(champDate, dateDansJours(367))
  await act(async () => bouton('Ajouter').click())
  expect(champDate.max).not.toBe(dateDansJours(370))
  expect(node.textContent).toContain('date future dans les douze prochains mois')
  expect(node.querySelectorAll('.sk-multi-dates-liste time')).toHaveLength(1)
})

it('refuse les dates passées et une lecture incomplète sans écrire d’exception', async () => {
  await monter({ date: '2000-01-01' })
  expect(node.querySelectorAll('.sk-multi-dates-liste time')).toHaveLength(0)
  expect(node.textContent).toContain('La date de départ est passée')
  expect(bouton('Prévisualiser').disabled).toBe(true)
  expect(client.rpc.mock.calls.some(([nom]) => nom === 'encheck_horaire_exception_datee_lire')).toBe(false)

  await act(async () => root.unmount())
  root = createRoot(node)
  client.rpc.mockRejectedValue(new Error('Lecture non disponible'))
  await monter()
  await ouvrirApercu()
  expect(node.textContent).toContain('ne peuvent pas être vérifiées')
  expect(client.rpc.mock.calls.some(([nom]) => nom === 'encheck_horaire_exception_datee_enregistrer')).toBe(false)
})
