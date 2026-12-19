// @vitest-environment jsdom
import React, { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import ModaleDatesMultiples from '../ModaleDatesMultiples'

const personne = { id: 'emp-1', enterprise_id: 'ent-1', first_name: 'Ada', last_name: 'Test' }
const heure = { debut: '10:00', fin: '18:00', pause: false }
function aujourdhui() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date())
  const p = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return `${p.year}-${p.month}-${p.day}`
}
function dateDansJours(nombre) {
  const date = new Date(`${aujourdhui()}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + nombre)
  return date.toISOString().slice(0, 10)
}
let root, node, client, fermer, actualiser, delaiJours, protectionActive, datesProtegees, refusParDate, exceptions, erreurEcriture, lectureIncomplete

function reponsePreparation(params) {
  const aujourd_hui = aujourdhui()
  const dateMinimum = dateDansJours(-delaiJours)
  const jours = params.p_dates.map(date => {
    const bulletin_protege = datesProtegees.has(date)
    const autorise = date >= dateMinimum && !refusParDate.has(date)
    return {
      date,
      autorise,
      motif_requis: date < aujourd_hui || bulletin_protege,
      bulletin_protege,
      raison: autorise ? null : date < dateMinimum ? 'hors_limite' : refusParDate.get(date) || 'droits',
    }
  })
  return { data: {
    entreprise_id: personne.enterprise_id,
    employee_id: personne.id,
    aujourdhui: aujourd_hui,
    delai_jours: delaiJours,
    protection_active: protectionActive,
    complet: true,
    jours,
  }, error: null }
}

function reponseLecture(params) {
  const jours = []
  const debut = new Date(`${params.p_du}T00:00:00Z`)
  const fin = new Date(`${params.p_au}T00:00:00Z`)
  for (const date = new Date(debut); date <= fin; date.setUTCDate(date.getUTCDate() + 1)) {
    const jour = date.toISOString().slice(0, 10)
    const exception = exceptions[jour]
    jours.push({
      date: jour,
      statut: exception ? 'present' : 'absent',
      revision: exception?.revision ?? (exception ? 4 : 0),
      ...(exception ? { exception: { etat: exception.etat, horaire: exception.horaire ?? null } } : {}),
    })
  }
  if (lectureIncomplete) jours.pop()
  return { data: {
    complet: true,
    du: params.p_du,
    au: params.p_au,
    nombre_exceptions: jours.filter(jour => jour.statut === 'present').length,
    jours,
  }, error: null }
}

async function viderAct() {
  await act(async () => { for (let i = 0; i < 16; i += 1) await Promise.resolve() })
}
async function monter(props = {}) {
  await act(async () => root.render(<ModaleDatesMultiples
    client={client}
    employe={personne}
    date={aujourdhui()}
    fuseau="UTC"
    initial={{ etat: 'travail', ...heure, pause_debut: '', pause_fin: '' }}
    horaireApplique={{ name: 'Modèle partagé', source: 'assigned_schedule', start_time: '10:00', end_time: '18:00', has_break: false }}
    onClose={fermer}
    onActualiser={actualiser}
    {...props}
  />))
  await viderAct()
}
function bouton(texte) { return [...node.querySelectorAll('button')].find(b => b.textContent.includes(texte)) }
async function cliquer(texte) {
  const b = bouton(texte)
  expect(b).toBeTruthy()
  expect(b.disabled).toBe(false)
  await act(async () => b.click())
}
async function changer(el, value) {
  await act(async () => {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
    el.dispatchEvent(new Event('change', { bubbles: true }))
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function ajouterDate(date) {
  await changer(node.querySelector('#multi-date-ajouter'), date)
  await cliquer('Ajouter')
}
async function previsualiser() {
  await cliquer('Prévisualiser')
  await viderAct()
}
async function confirmer() {
  await cliquer('Confirmer et enregistrer')
  await viderAct()
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
  fermer = vi.fn()
  actualiser = vi.fn()
  delaiJours = 7
  protectionActive = true
  datesProtegees = new Set()
  refusParDate = new Map()
  exceptions = {}
  erreurEcriture = null
  lectureIncomplete = false
  client = { rpc: vi.fn(async (nom, params) => {
    if (nom === 'encheck_planning_exceptions_datees_v1_preparer') return reponsePreparation(params)
    if (nom === 'encheck_horaire_exception_datee_lire') return reponseLecture(params)
    if (nom === 'encheck_planning_exceptions_datees_v1_enregistrer') {
      if (erreurEcriture) return { data: null, error: erreurEcriture }
      return { data: { enregistre: true, jours: params.p_jours.map(jour => ({ date: jour.date, revision: jour.revision_attendue + 1 })) }, error: null }
    }
    throw new Error(`RPC inattendue ${nom}`)
  }) }
})

afterEach(async () => {
  await act(async () => root.unmount())
  node.remove()
  vi.restoreAllMocks()
})

it('ouvre le parcours depuis aujourd’hui, sélectionne aujourd’hui et le futur puis écrit atomiquement après aperçu', async () => {
  const today = aujourdhui()
  const future = dateDansJours(2)
  await monter({ date: today })

  expect(node.textContent).toContain('Ada Test')
  expect(node.textContent).toContain('Modèle partagé')
  expect([...node.querySelectorAll('.sk-multi-dates-liste time')].map(el => el.dateTime)).toEqual([today])
  expect(node.querySelector('#multi-date-ajouter').min).toBe(dateDansJours(-7))

  await ajouterDate(future)
  expect([...node.querySelectorAll('.sk-multi-dates-liste time')].map(el => el.dateTime)).toEqual([today, future])
  await previsualiser()

  expect(node.textContent).toContain('2 date(s) sélectionnée(s)')
  expect(node.querySelectorAll('.sk-multi-dates-apercu li')).toHaveLength(2)
  const preparations = client.rpc.mock.calls.filter(([nom]) => nom === 'encheck_planning_exceptions_datees_v1_preparer')
  expect(preparations[0][1].p_dates).toEqual([today])
  expect(preparations.at(-1)[1].p_dates).toEqual([today, future])
  const lecture = client.rpc.mock.calls.find(([nom]) => nom === 'encheck_horaire_exception_datee_lire')
  expect(lecture[1]).toMatchObject({ p_enterprise: 'ent-1', p_employee: 'emp-1', p_du: today, p_au: future })
  expect(client.rpc.mock.calls.some(([nom]) => nom === 'encheck_planning_exceptions_datees_v1_enregistrer')).toBe(false)

  await confirmer()
  const ecriture = client.rpc.mock.calls.find(([nom]) => nom === 'encheck_planning_exceptions_datees_v1_enregistrer')
  expect(ecriture[1]).toEqual({
    p_enterprise: 'ent-1',
    p_employee: 'emp-1',
    p_jours: [
      { date: today, revision_attendue: 0, etat: 'travail', horaire: heure },
      { date: future, revision_attendue: 0, etat: 'travail', horaire: heure },
    ],
    p_motif: null,
    p_confirmation: false,
  })
  expect(actualiser).toHaveBeenCalledOnce()
  expect(node.textContent).toContain('Horaires appliqués aux dates confirmées')
  expect(fermer).not.toHaveBeenCalled()
})

it('permet une date passée dans la fenêtre, impose un motif et affiche la protection par date', async () => {
  const today = aujourdhui()
  const past = dateDansJours(-3)
  await monter({ date: past })
  expect([...node.querySelectorAll('.sk-multi-dates-liste time')].map(el => el.dateTime)).toEqual([past])
  await ajouterDate(today)
  await previsualiser()

  expect(node.textContent).toContain('Motif requis')
  expect(node.querySelector('#multi-dates-motif')).toBeTruthy()
  expect(bouton('Confirmer et enregistrer').disabled).toBe(true)
  const lignes = [...node.querySelectorAll('.sk-multi-dates-apercu li')]
  expect(lignes).toHaveLength(2)
  expect(lignes[0].textContent).toContain('Motif requis')
  expect(lignes[1].textContent).toContain('Aucune protection de paie détectée')

  await changer(node.querySelector('#multi-dates-motif'), 'Correction de planning validée')
  await confirmer()
  const ecriture = client.rpc.mock.calls.find(([nom]) => nom === 'encheck_planning_exceptions_datees_v1_enregistrer')
  expect(ecriture[1].p_motif).toBe('Correction de planning validée')
  expect(ecriture[1].p_jours.map(jour => jour.date)).toEqual([past, today])
})

it('montre chaque période protégée et exige motif et confirmation avant l’écriture', async () => {
  const past = dateDansJours(-2)
  const protectedFuture = dateDansJours(3)
  datesProtegees.add(protectedFuture)
  await monter({ date: past })
  await ajouterDate(protectedFuture)
  await previsualiser()

  expect(node.textContent).toContain('Une ou plusieurs dates sont couvertes par un bulletin établi')
  const lignes = [...node.querySelectorAll('.sk-multi-dates-apercu li')]
  expect(lignes[0].textContent).toContain('Motif requis')
  expect(lignes[1].textContent).toContain('Bulletin établi · confirmation requise')
  expect(bouton('Confirmer et enregistrer').disabled).toBe(true)

  await changer(node.querySelector('#multi-dates-motif'), 'Vérification du bulletin établie')
  const checkbox = node.querySelector('.sk-multi-dates-apercu input[type="checkbox"]')
  await act(async () => checkbox.click())
  expect(bouton('Confirmer et enregistrer').disabled).toBe(false)
  await confirmer()

  const ecriture = client.rpc.mock.calls.find(([nom]) => nom === 'encheck_planning_exceptions_datees_v1_enregistrer')
  expect(ecriture[1]).toMatchObject({ p_motif: 'Vérification du bulletin établie', p_confirmation: true })
})

it('réutilise la limite configurée à 30 jours, refuse une date hors fenêtre et accepte le bord', async () => {
  delaiJours = 30
  await monter({ date: aujourdhui() })
  const champ = node.querySelector('#multi-date-ajouter')
  expect(champ.min).toBe(dateDansJours(-30))

  await changer(champ, dateDansJours(-31))
  await cliquer('Ajouter')
  expect(node.textContent).toContain('Choisissez une date entre')
  expect([...node.querySelectorAll('.sk-multi-dates-liste time')].map(el => el.dateTime)).toEqual([aujourdhui()])

  await ajouterDate(dateDansJours(-30))
  await previsualiser()
  expect(node.textContent).toContain('2 date(s) sélectionnée(s)')
  expect(node.textContent).toContain('Motif requis')
  expect(client.rpc.mock.calls.some(([nom]) => nom === 'encheck_planning_exceptions_datees_v1_enregistrer')).toBe(false)
})

it('refuse toute sélection si le serveur ne confirme pas les protections', async () => {
  protectionActive = false
  await monter()
  expect(node.textContent).toContain('Règles de modification indisponibles')
  expect(node.querySelector('#multi-date-ajouter').disabled).toBe(true)
  expect(bouton('Prévisualiser').disabled).toBe(true)
  expect(client.rpc.mock.calls.some(([nom]) => nom === 'encheck_planning_exceptions_datees_v1_enregistrer')).toBe(false)
})

it('refuse la sélection entière si une date n’est pas permise, sans lecture ni écriture partielle', async () => {
  const future = dateDansJours(2)
  refusParDate.set(future, 'perimetre')
  await monter()
  await ajouterDate(future)
  await previsualiser()

  expect(node.textContent).toContain('Une ou plusieurs dates ne sont pas modifiables selon les droits Planning')
  expect(client.rpc.mock.calls.some(([nom]) => nom === 'encheck_horaire_exception_datee_lire')).toBe(false)
  expect(client.rpc.mock.calls.some(([nom]) => nom === 'encheck_planning_exceptions_datees_v1_enregistrer')).toBe(false)
})

it('exige une lecture complète des exceptions avant de présenter ou écrire', async () => {
  lectureIncomplete = true
  await monter()
  await previsualiser()
  expect(node.textContent).toContain('lecture des exceptions de ces dates est incomplète ou indisponible')
  expect(client.rpc.mock.calls.some(([nom]) => nom === 'encheck_planning_exceptions_datees_v1_enregistrer')).toBe(false)
})

it('prévisualise la révision courante des exceptions à remplacer', async () => {
  const today = aujourdhui()
  exceptions[today] = { revision: 4, etat: 'repos', horaire: null }
  await monter({ initial: { etat: 'repos' } })
  await previsualiser()

  expect(node.textContent).toContain('1 exception(s) déjà enregistrée(s) seront remplacées')
  await confirmer()
  const ecriture = client.rpc.mock.calls.find(([nom]) => nom === 'encheck_planning_exceptions_datees_v1_enregistrer')
  expect(ecriture[1].p_jours[0]).toEqual({ date: today, revision_attendue: 4, etat: 'repos', horaire: null })
})

it('ne relance pas aveuglément une écriture atomique non confirmée', async () => {
  erreurEcriture = { code: '40001', message: 'Conflit de révision' }
  await monter()
  await previsualiser()
  await confirmer()

  expect(node.textContent).toContain('Enregistrement non confirmé')
  expect(bouton('Prévisualiser').disabled).toBe(true)
  expect(client.rpc.mock.calls.filter(([nom]) => nom === 'encheck_planning_exceptions_datees_v1_enregistrer')).toHaveLength(1)
  expect(actualiser).not.toHaveBeenCalled()
  expect(fermer).not.toHaveBeenCalled()
})
