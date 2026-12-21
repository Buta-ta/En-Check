// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import ModaleExceptionDatee from '../ModaleExceptionDatee'

const personne = { id: 'emp', enterprise_id: 'ent', first_name: 'Personne fictive' }
const date = '2099-01-05'
let root, node, client, fermer, actualiser, enregistrerCouleur, enregistrerTitre
const palette = [
  { id: 'copper', label: 'Cuivre', value: '#B56235' },
  { id: 'amber', label: 'Ambre', value: '#D97706' },
  { id: 'emerald', label: 'Émeraude', value: '#10B981' },
]
const horaire = { debut: '11:00', fin: '17:00', pause: true, pause_debut: '14:05', pause_fin: '14:30' }
const reponse = (p, exception = { etat: 'travail', horaire }, revision = 2) => ({ data: { complet: true, du: p.p_du, au: p.p_au, nombre_exceptions: 1, jours: [{ date: p.p_du, statut: 'present', revision, exception }] }, error: null })
const dateAujourdhui = () => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const p = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return `${p.year}-${p.month}-${p.day}`
}
const dateDansJours = nombre => {
  const valeur = new Date(`${dateAujourdhui()}T00:00:00Z`)
  valeur.setUTCDate(valeur.getUTCDate() + nombre)
  return valeur.toISOString().slice(0, 10)
}
function reponsePreparation(p, options = {}) {
  const aujourd_hui = options.aujourdhui || dateAujourdhui()
  const jour = p.p_dates?.[0]
  const delai_jours = options.delai_jours ?? 7
  const horsLimite = jour < new Date(`${aujourd_hui}T00:00:00Z`).toISOString().slice(0, 10) &&
    Math.floor((new Date(`${aujourd_hui}T00:00:00Z`) - new Date(`${jour}T00:00:00Z`)) / 86400000) > delai_jours
  return { data: {
    entreprise_id: options.entreprise_id || 'ent', employee_id: options.employee_id || 'emp',
    aujourdhui: aujourd_hui, delai_jours, protection_active: options.protection_active ?? true, complet: true,
    jours: [{ date: jour, autorise: options.autorise ?? !horsLimite,
      motif_requis: options.motif_requis ?? jour < aujourd_hui,
      bulletin_protege: options.bulletin_protege ?? false,
      raison: options.raison ?? (horsLimite ? 'hors_limite' : null) }],
  }, error: null }
}
const bouton = texte => [...node.querySelectorAll('button')].find(b => b.textContent.includes(texte))
async function clic(texte) { const b = bouton(texte); expect(b.disabled).toBe(false); await act(async () => b.click()) }
async function choisirCouleur(label) { const b = node.querySelector(`[aria-label="Choisir ${label} pour cette date"]`); expect(b).toBeTruthy(); await act(async () => b.click()) }
async function change(el, value) { await act(async () => { const proto = el.tagName === 'INPUT' ? HTMLInputElement.prototype : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLSelectElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value); el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('input', { bubbles: true })) }) }
async function monter(props = {}) {
  const protection = { etat: 'libre', niveau: 'bleu', bloque: false, peutVerrouiller: true, peutDeverrouiller: false, verrousPeriode: [] }
  await act(async () => root.render(<ModaleExceptionDatee client={client} employe={personne} date={date} fuseau="UTC" palette={palette} couleurHabituelle="#B56235" titreInitial="" statutTitre="pret" protection={protection} onEnregistrerTitre={enregistrerTitre} onEnregistrerCouleur={enregistrerCouleur} onClose={fermer} onActualiser={actualiser} {...props} />))
  await act(async () => { for (let i = 0; i < 10; i += 1) await Promise.resolve() })
}
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  node = document.createElement('div'); document.body.append(node); root = createRoot(node); fermer = vi.fn(); actualiser = vi.fn()
  enregistrerCouleur = vi.fn(async () => ({ ok: true, partagee: true }))
  enregistrerTitre = vi.fn(async ({ titre }) => ({ ok: true, titre }))
  client = { rpc: vi.fn(async (nom, p) => {
    if (nom === 'encheck_horaire_exception_datee_lire') return reponse(p)
    if (nom === 'encheck_planning_exception_historique_lire') return { data: { complet: true, du: p.p_du, au: p.p_au, historique: [] }, error: null }
    if (nom === 'encheck_planning_exceptions_datees_v1_preparer') return reponsePreparation(p)
    if (nom === 'encheck_planning_exceptions_datees_v1_enregistrer') return { data: { enregistre: true, jours: p.p_jours.map(j => ({ date: j.date, revision: j.revision_attendue + 1 })) }, error: null }
    throw new Error(`RPC inattendue ${nom}`)
  }) }
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.restoreAllMocks() })

it('propose la portée date par défaut et transmet le formulaire au parcours multi-dates depuis aujourd’hui', async () => {
  const plusieursDates = vi.fn()
  const date = dateAujourdhui()
  const horaireApplique = { name: 'Standard partagé', source: 'assigned_schedule', start_time: '11:00', end_time: '17:00', has_break: true, break_start: '14:05', break_end: '14:30' }
  await monter({ onPlusieursDates: plusieursDates, horaireApplique, date })
  expect(node.querySelector('.sk-date-portee-option.is-active').textContent).toContain('Cette date uniquement')
  const choix = [...node.querySelectorAll('.sk-date-portee-option')].find(button => button.textContent.includes('Plusieurs dates'))
  expect(choix.disabled).toBe(false)
  await act(async () => choix.click())
  expect(plusieursDates).toHaveBeenCalledWith({
    form: { etat: 'travail', debut: '11:00', fin: '17:00', pause: true, pause_debut: '14:05', pause_fin: '14:30' },
    date,
    employe: personne,
    horaireApplique,
  })
})

it('permet aussi d’ouvrir le parcours multi-dates depuis une date passée autorisée', async () => {
  const plusieursDates = vi.fn()
  const datePasse = dateDansJours(-3)
  await monter({ date: datePasse, onPlusieursDates: plusieursDates })
  const choix = [...node.querySelectorAll('.sk-date-portee-option')].find(button => button.textContent.includes('Plusieurs dates'))
  expect(choix.disabled).toBe(false)
  await act(async () => choix.click())
  expect(plusieursDates).toHaveBeenCalledWith(expect.objectContaining({ date: datePasse, employe: personne }))
})

it('préserve la couleur sur la date avant d’ouvrir le récurrent sans toucher au modèle partagé', async () => {
  const recurrent = vi.fn()
  const horaireApplique = { name: 'Standard partagé', source: 'assigned_schedule', start_time: '11:00', end_time: '17:00', has_break: true, break_start: '14:05', break_end: '14:30' }
  await monter({ onHoraireRecurrent: recurrent, horaireApplique })
  await choisirCouleur('Ambre')
  const choix = [...node.querySelectorAll('.sk-date-portee-option')].find(button => button.textContent.includes('Horaire habituel'))
  await act(async () => choix.click())
  expect(enregistrerCouleur).toHaveBeenCalledWith({ employeeId: 'emp', date, color: '#D97706' })
  expect(recurrent).toHaveBeenCalledWith({
    form: { etat: 'travail', debut: '11:00', fin: '17:00', pause: true, pause_debut: '14:05', pause_fin: '14:30' },
    date,
    employe: personne,
    horaireApplique,
  })
  expect(client.rpc.mock.calls.some(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer')).toBe(false)
})

it('relit la date et écrit uniquement son exception avec la révision attendue', async () => {
  await monter()
  expect([...node.querySelectorAll('input[type=time]')].map(i => i.value)).toEqual(['11:00', '17:00', '14:05', '14:30'])
  await change(node.querySelectorAll('input[type=time]')[1], '18:00')
  await clic('Enregistrer cette date')
  expect(client.rpc.mock.calls.find(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer')).toEqual(['encheck_planning_exceptions_datees_v1_enregistrer', {
    p_enterprise: 'ent', p_employee: 'emp', p_jours: [{ date, revision_attendue: 2, etat: 'travail', horaire: { ...horaire, fin: '18:00' } }],
    p_motif: null, p_confirmation: false,
  }])
  expect(fermer).toHaveBeenCalledOnce(); expect(actualiser).toHaveBeenCalledOnce()
})

it('rouvre une date retirée sans la préremplir en repos et permet un choix explicite', async () => {
  const original = client.rpc.getMockImplementation()
  client.rpc.mockImplementation((nom, p) => nom === 'encheck_horaire_exception_datee_lire'
    ? Promise.resolve(reponse(p, { etat: 'retire', horaire: null }, 3))
    : original(nom, p))
  await monter()
  expect(node.querySelector('#exception-etat').value).toBe('')
  expect(node.textContent).toContain('Aucun créneau n’est prévu à cette date')
  expect(node.textContent).not.toContain('repos pour cette date uniquement')
  await change(node.querySelector('#exception-etat'), 'repos')
  await clic('Enregistrer cette date')
  expect(client.rpc.mock.calls.find(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer')[1]).toMatchObject({
    p_enterprise: 'ent', p_employee: 'emp',
    p_jours: [{ date, revision_attendue: 3, etat: 'repos', horaire: null }],
    p_motif: null, p_confirmation: false,
  })
  expect(fermer).toHaveBeenCalledOnce(); expect(actualiser).toHaveBeenCalledOnce()
})

it('préremplit un modèle choisi quand une ancienne exception a été retirée', async () => {
  const original = client.rpc.getMockImplementation()
  client.rpc.mockImplementation((nom, p) => nom === 'encheck_horaire_exception_datee_lire'
    ? Promise.resolve(reponse(p, { etat: 'retire', horaire: null }, 3))
    : original(nom, p))
  const initial = { etat: 'travail', debut: '20:00', fin: '06:00', pause: true, pause_debut: '01:00', pause_fin: '01:30' }
  await monter({ initial })
  expect(node.querySelector('#exception-etat').value).toBe('travail')
  expect([...node.querySelectorAll('input[type="time"]')].map(input => input.value)).toEqual(['20:00', '06:00', '01:00', '01:30'])
  expect(node.textContent).toContain('Aucun créneau n’est prévu à cette date')
})

it('conserve motif et confirmation pour une correction dans une période de bulletin', async () => {
  const original = client.rpc.getMockImplementation()
  client.rpc.mockImplementation((nom, p) => nom === 'encheck_horaire_exception_datee_lire'
    ? Promise.resolve(reponse(p, { etat: 'retire', horaire: null }, 2))
    : nom === 'encheck_planning_exceptions_datees_v1_preparer'
      ? Promise.resolve(reponsePreparation(p, { bulletin_protege: true, motif_requis: true }))
      : original(nom, p))
  const aujourdHui = dateAujourdhui()
  await monter({
    date: aujourdHui,
    protection: { etat: 'etablie', niveau: 'rouge', bloque: true, peutVerrouiller: false, peutDeverrouiller: false, verrousPeriode: [] },
  })
  expect(node.querySelector('#exception-etat').value).toBe('')
  await change(node.querySelector('#exception-etat'), 'repos')
  await change(node.querySelector('#exception-motif'), 'Correction vérifiée avec le bulletin')
  await act(async () => node.querySelector('input[type="checkbox"]').click())
  await clic('Enregistrer cette date')
  const ecriture = client.rpc.mock.calls.find(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer')
  expect(ecriture[1]).toMatchObject({
    p_jours: [{ date: aujourdHui, revision_attendue: 2, etat: 'repos', horaire: null }],
    p_motif: 'Correction vérifiée avec le bulletin', p_confirmation: true,
  })
  expect(fermer).toHaveBeenCalledOnce()
})

it('n’annonce pas un enregistrement daté si le serveur renvoie le refus SQLSTATE 55000', async () => {
  const original = client.rpc.getMockImplementation()
  const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
  client.rpc.mockImplementation((nom, p) => nom === 'encheck_planning_exceptions_datees_v1_enregistrer'
    ? Promise.resolve({ data: null, error: { code: '55000', message: 'Affectation horaire protégée par la paie : écriture bloquée.' } })
    : original(nom, p))
  await monter()
  await change(node.querySelectorAll('input[type=time]')[1], '18:00')
  await clic('Enregistrer cette date')
  expect(node.textContent).toContain('horaire est protégée par la paie')
  expect(node.textContent).toContain('code 55000')
  expect(journal).toHaveBeenCalledWith('[planning] Écriture de l’exception datée refusée ou non confirmée', expect.objectContaining({ code: '55000' }))
  expect(fermer).not.toHaveBeenCalled()
})

it('enregistre une couleur de case sans créer ni réviser une exception horaire', async () => {
  await monter()
  await choisirCouleur('Ambre')
  await clic('Enregistrer la couleur de cette date')
  expect(enregistrerCouleur).toHaveBeenCalledWith({ employeeId: 'emp', date, color: '#D97706' })
  expect(client.rpc.mock.calls.some(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer')).toBe(false)
  expect(fermer).toHaveBeenCalledOnce(); expect(actualiser).not.toHaveBeenCalled()
})

it('permet une couleur autorisée sur une date protégée sans ouvrir les horaires ni le titre', async () => {
  const protection = {
    etat: 'verrouillee', niveau: 'vert', bloque: true,
    peutVerrouiller: false, peutDeverrouiller: false, verrousPeriode: [],
  }
  await monter({ protection })

  expect(node.querySelector('fieldset').disabled).toBe(true)
  expect(node.querySelector('#exception-titre-carte').disabled).toBe(true)
  expect(node.querySelector('[aria-label="Choisir Ambre pour cette date"]').disabled).toBe(false)

  await choisirCouleur('Ambre')
  await clic('Enregistrer la couleur de cette date')
  expect(enregistrerCouleur).toHaveBeenCalledWith({ employeeId: 'emp', date, color: '#D97706' })
  expect(client.rpc.mock.calls.some(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer')).toBe(false)
  expect(fermer).toHaveBeenCalledOnce()
})

it('garde la couleur bloquée quand la protection de paie ne peut pas être vérifiée', async () => {
  const protection = {
    etat: 'indisponible', niveau: 'gris', bloque: true,
    peutVerrouiller: false, peutDeverrouiller: false, verrousPeriode: [],
  }
  await monter({ protection })
  expect(node.querySelector('[aria-label="Choisir Ambre pour cette date"]').disabled).toBe(true)
  expect(bouton('Enregistrer cette date').disabled).toBe(true)
})

it('autorise une couleur purement visuelle même si la correction horaire passée est refusée', async () => {
  preparerRetroactif({ autorise: false }); await monter({ date: ancienneDate })
  await choisirCouleur('Ambre')
  await clic('Enregistrer la couleur de cette date')
  expect(enregistrerCouleur).toHaveBeenCalledWith({ employeeId: 'emp', date: ancienneDate, color: '#D97706' })
  expect(client.rpc.mock.calls.some(c => c[0] === 'encheck_planning_exception_corriger_v1' || c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer')).toBe(false)
  expect(fermer).toHaveBeenCalledOnce()
})

it('permet de rendre à une date sa couleur habituelle sans effacer les autres jours', async () => {
  await monter({ couleurInitiale: '#4F46E5' })
  await clic('Reprendre la couleur habituelle')
  await clic('Enregistrer la couleur de cette date')
  expect(enregistrerCouleur).toHaveBeenCalledWith({ employeeId: 'emp', date, color: null })
  expect(client.rpc.mock.calls.some(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer')).toBe(false)
})

it('enregistre séparément la teinte de la date puis l’exception si les deux ont changé', async () => {
  await monter()
  await choisirCouleur('Ambre')
  await change(node.querySelectorAll('input[type=time]')[1], '18:00')
  await clic('Enregistrer cette date')
  expect(enregistrerCouleur).toHaveBeenCalledWith({ employeeId: 'emp', date, color: '#D97706' })
  const ecriture = client.rpc.mock.calls.find(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer')
  expect(ecriture[1].p_jours[0]).toMatchObject({ date, etat: 'travail' })
  expect(ecriture[1].p_jours[0].horaire).not.toHaveProperty('color')
  expect(fermer).toHaveBeenCalledOnce()
})

it('n’envoie pas l’exception quand l’enregistrement de la couleur échoue', async () => {
  enregistrerCouleur.mockResolvedValue({ ok: false, message: 'La carte de couleur a été refusée.' })
  await monter(); await choisirCouleur('Ambre'); await clic('Enregistrer la couleur de cette date')
  expect(node.textContent).toContain('La carte de couleur a été refusée.')
  expect(client.rpc.mock.calls.some(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer')).toBe(false)
  expect(fermer).not.toHaveBeenCalled(); expect(actualiser).not.toHaveBeenCalled()
})

it('signale explicitement une sauvegarde partielle si la couleur réussit mais pas l’exception', async () => {
  const original = client.rpc.getMockImplementation()
  client.rpc.mockImplementation((nom, p) => nom === 'encheck_planning_exceptions_datees_v1_enregistrer' ? Promise.resolve({ data: null, error: { code: '40001' } }) : original(nom, p))
  await monter(); await choisirCouleur('Ambre')
  await change(node.querySelectorAll('input[type=time]')[1], '18:00')
  await clic('Enregistrer cette date')
  expect(node.textContent).toContain('La couleur de cette case a été enregistrée séparément')
  expect(enregistrerCouleur).toHaveBeenCalledOnce()
  expect(fermer).not.toHaveBeenCalled(); expect(actualiser).toHaveBeenCalledOnce()
  expect(bouton('Enregistrer cette date').disabled).toBe(true)
})

it('préserve le choix suivre entreprise sans le convertir en horaire personnel', async () => {
  const original = client.rpc.getMockImplementation()
  client.rpc.mockImplementation((nom, p) => {
    if (nom === 'encheck_horaire_exception_datee_lire') return Promise.resolve(reponse(p, { etat: 'entreprise', horaire: null }))
    if (nom === 'encheck_semaine_entreprise_version_lire') return Promise.resolve({ data: { revision_historique: '1', version: null }, error: null })
    return original(nom, p)
  })
  await monter(); expect(node.querySelector('#exception-etat').value).toBe('entreprise')
  await clic('Enregistrer cette date')
  expect(client.rpc.mock.calls.find(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer')[1].p_jours[0]).toEqual({ date, revision_attendue: 2, etat: 'entreprise', horaire: null })
})

it('lit et enregistre explicitement un repos', async () => {
  const original = client.rpc.getMockImplementation()
  client.rpc.mockImplementation((nom, p) => nom === 'encheck_horaire_exception_datee_lire' ? Promise.resolve(reponse(p, { etat: 'repos', horaire: null })) : original(nom, p))
  await monter(); expect(node.querySelector('#exception-etat').value).toBe('repos'); await clic('Enregistrer cette date')
  expect(client.rpc.mock.calls.find(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer')[1].p_jours[0]).toMatchObject({ etat: 'repos', horaire: null })
})

it('bloque une date passée au-delà de la limite sans appeler la fonction d’écriture', async () => {
  await monter({ date: '2000-01-01' })
  expect(node.textContent).toContain('dépasse la limite rétroactive configurée de 7 jours')
  expect(bouton('Enregistrer cette date').disabled).toBe(true)
  expect(client.rpc.mock.calls.map(c => c[0])).toContain('encheck_planning_exceptions_datees_v1_preparer')
  expect(client.rpc.mock.calls.some(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer')).toBe(false)
})

it('verrouille la modification quand le fuseau est absent', async () => {
  await monter({ fuseau: null }); expect(node.textContent).toContain('Fuseau horaire de l’entreprise indisponible')
  expect(bouton('Enregistrer cette date').disabled).toBe(true)
})

it('refuse une lecture défaillante ou une exception devenue absente', async () => {
  client.rpc.mockResolvedValue({ data: null, error: { code: '42501' } })
  await monter(); expect(node.textContent).toContain('Impossible de relire cette exception'); expect(bouton('Enregistrer cette date').disabled).toBe(true)
})

it('signale un conflit et impose la réouverture au lieu de réessayer à l’aveugle', async () => {
  const original = client.rpc.getMockImplementation()
  client.rpc.mockImplementation((nom, p) => nom === 'encheck_planning_exceptions_datees_v1_enregistrer' ? Promise.resolve({ data: null, error: { code: '40001' } }) : original(nom, p))
  await monter(); await clic('Enregistrer cette date')
  expect(node.textContent).toContain('Enregistrement non confirmé ou conflit')
  expect(bouton('Enregistrer cette date').disabled).toBe(true)
  expect(fermer).not.toHaveBeenCalled(); expect(actualiser).toHaveBeenCalledOnce()
})

it('ne confirme pas une réponse de sauvegarde incomplète', async () => {
  const original = client.rpc.getMockImplementation()
  client.rpc.mockImplementation((nom, p) => nom === 'encheck_planning_exceptions_datees_v1_enregistrer' ? Promise.resolve({ data: { enregistre: true, jours: [] }, error: null }) : original(nom, p))
  await monter(); await clic('Enregistrer cette date')
  expect(node.textContent).toContain('Enregistrement non confirmé ou conflit'); expect(fermer).not.toHaveBeenCalled()
})

it('refuse une pause hors service sans lancer d’écriture', async () => {
  await monter(); await change(node.querySelectorAll('input[type=time]')[2], '19:00')
  await clic('Enregistrer cette date')
  expect(node.textContent).toContain('La pause doit être complète')
  expect(client.rpc.mock.calls.filter(c => c[0] === 'encheck_horaire_exception_datee_lire')).toHaveLength(1)
  expect(client.rpc.mock.calls.some(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer')).toBe(false)
})

it('refuse une exception disparue depuis la lecture de la grille', async () => {
  client.rpc.mockImplementation(async (nom, p) => {
    if (nom === 'encheck_planning_exception_historique_lire') return { data: { complet: true, du: p.p_du, au: p.p_au, historique: [] }, error: null }
    return { data: { complet: true, du: p.p_du, au: p.p_au, nombre_exceptions: 0, jours: [{ date: p.p_du, statut: 'absent', revision: 0 }] }, error: null }
  })
  await monter({ revisionAttendue: 2 }); expect(node.textContent).toContain('Impossible de relire cette exception')
  expect(bouton('Enregistrer cette date').disabled).toBe(true)
})

it('empêche un double enregistrement et la fermeture pendant une écriture', async () => {
  let resoudre
  const reponseEcriture = new Promise(r => { resoudre = r })
  const original = client.rpc.getMockImplementation()
  client.rpc.mockImplementation((nom, p) => nom === 'encheck_planning_exceptions_datees_v1_enregistrer' ? reponseEcriture : original(nom, p))
  await monter(); await clic('Enregistrer cette date')
  expect(bouton('Enregistrement…').disabled).toBe(true)
  expect(node.querySelector('[aria-label="Fermer"]').disabled).toBe(true)
  await act(async () => resoudre({ data: { enregistre: true, jours: [{ date, revision: 3 }] }, error: null }))
  expect(client.rpc.mock.calls.filter(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer')).toHaveLength(1)
  expect(fermer).toHaveBeenCalledOnce()
})


const ancienneDate = (() => {
  const valeur = new Date(`${dateAujourdhui()}T00:00:00Z`)
  valeur.setUTCDate(valeur.getUTCDate() - 3)
  return valeur.toISOString().slice(0, 10)
})()
function preparerRetroactif({ protege = false, autorise = true, actif = true, employee = 'emp', echec = false, motifRequis = true } = {}) {
  const original = client.rpc.getMockImplementation()
  client.rpc.mockImplementation(async (nom, p) => {
    if (nom === 'encheck_planning_exceptions_datees_v1_preparer') {
      if (echec) return { data: null, error: { code: '42501' } }
      return reponsePreparation(p, {
        entreprise_id: 'ent', employee_id: employee, aujourd_hui: dateAujourdhui(),
        protection_active: actif, autorise, motif_requis: motifRequis,
        bulletin_protege: protege, raison: autorise ? null : 'droits',
      })
    }
    if (nom === 'encheck_planning_exceptions_datees_v1_enregistrer') return {
      data: { enregistre: true, jours: p.p_jours.map(j => ({ date: j.date, revision: j.revision_attendue + 1 })) }, error: null,
    }
    return original(nom, p)
  })
}
async function ecrireMotif(valeur) {
  const el = node.querySelector('#exception-motif'); expect(el).toBeTruthy()
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(el, valeur); el.dispatchEvent(new Event('input', { bubbles: true })) })
}
it('avec droits confirmés, une date passée exige un motif et utilise la RPC atomique partagée', async () => {
  preparerRetroactif(); await monter({ date: ancienneDate })
  const champ = node.querySelector('#exception-motif')
  expect(bouton('Enregistrer cette date').disabled).toBe(false)
  expect(champ).not.toBeNull()
  expect(champ.required).toBe(true)
  expect(champ.getAttribute('aria-required')).toBe('true')
  expect(champ.getAttribute('aria-describedby')).toContain('exception-motif-aide')
  expect(node.querySelector('#exception-motif-compteur').textContent).toBe('0 / 1000 caractères')
  expect(node.querySelector('.sk-date-correction-reason__hint').textContent).toContain('conservé dans l’historique')

  await clic('Enregistrer cette date')
  expect(node.querySelector('[role="alert"]')?.textContent).toBe('Renseignez un motif pour cette correction.')
  expect(champ.getAttribute('aria-invalid')).toBe('true')
  expect(champ.getAttribute('aria-describedby')).toContain('exception-motif-erreur')
  expect(document.activeElement).toBe(champ)
  expect(client.rpc.mock.calls.some(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer')).toBe(false)

  await ecrireMotif('  Correction terrain  ')
  expect(champ.getAttribute('aria-invalid')).toBe('false')
  expect(node.querySelector('#exception-motif-compteur').textContent).toBe(`${'  Correction terrain  '.length} / 1000 caractères`)
  await clic('Enregistrer cette date')
  expect(client.rpc.mock.calls.find(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer')[1]).toMatchObject({
    p_enterprise:'ent', p_employee:'emp', p_motif:'Correction terrain', p_confirmation:false,
    p_jours:[{ date:ancienneDate, revision_attendue:2, etat:'travail', horaire }],
  })
  expect(client.rpc.mock.calls.some(c => c[0] === 'encheck_planning_exception_corriger_v1' || c[0] === 'encheck_horaire_exception_datee_enregistrer')).toBe(false)
  expect(fermer).toHaveBeenCalledOnce(); expect(actualiser).toHaveBeenCalledOnce()
})
it('n’affiche pas de motif pour une date future quand aucune règle ne l’exige', async () => {
  await monter()
  expect(node.querySelector('#exception-motif')).toBeNull()
})
it('affiche le motif si les règles le demandent, même pour aujourd’hui', async () => {
  preparerRetroactif({ motifRequis:true }); await monter({ date:dateAujourdhui() })
  expect(node.querySelector('#exception-motif')).not.toBeNull()
  expect(node.querySelector('.sk-date-correction-reason__required').textContent).toBe('Obligatoire')
})
it('demande une confirmation explicite et un motif en présence d’un bulletin protégé', async () => {
  preparerRetroactif({ protege:true, motifRequis:false }); await monter({ date:dateAujourdhui() })
  expect(node.querySelector('#exception-motif')).not.toBeNull()
  await ecrireMotif('Erreur constatée')
  expect(node.textContent).toContain('Il ne sera pas recalculé automatiquement')
  await clic('Enregistrer cette date'); expect(node.textContent).toContain('Confirmez avoir pris connaissance')
  const checkbox = [...node.querySelectorAll('input[type=checkbox]')].at(-1)
  await act(async () => checkbox.click()); await clic('Enregistrer cette date')
  expect(client.rpc.mock.calls.find(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer')[1]).toMatchObject({ p_confirmation:true, p_motif:'Erreur constatée' })
})
it('refuse tout contournement si le serveur refuse ou ne confirme pas les droits', async () => {
  preparerRetroactif({ autorise:false }); await monter({ date: ancienneDate })
  expect(node.textContent).toContain('Vous ne pouvez pas modifier l’exception horaire de cette date'); expect(bouton('Enregistrer cette date').disabled).toBe(true)
  expect(client.rpc.mock.calls.some(c => c[0].includes('_enregistrer') || c[0] === 'encheck_planning_exception_corriger_v1')).toBe(false)
})
it('rejette une autorisation provenant d’un autre salarié', async () => {
  preparerRetroactif({ employee:'autre' }); await monter({ date: ancienneDate })
  expect(node.textContent).toContain('Règles de modification indisponibles'); expect(bouton('Enregistrer cette date').disabled).toBe(true)
})
it('si le nouveau contrat est absent, aucun repli vers l’ancien enregistrement', async () => {
  preparerRetroactif({ echec:true }); await monter({ date: ancienneDate })
  expect(node.textContent).toContain('Règles de modification indisponibles')
  expect(client.rpc.mock.calls.some(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer' || c[0] === 'encheck_planning_exception_corriger_v1')).toBe(false)
})


it('garde l’écriture bloquée si les protections ne sont pas activées', async () => {
  preparerRetroactif({ actif:false }); await monter({ date:ancienneDate })
  expect(node.textContent).toContain('Règles de modification indisponibles')
  expect(bouton('Enregistrer cette date').disabled).toBe(true)
  expect(client.rpc.mock.calls.some(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer')).toBe(false)
})
it('exige aussi un motif pour une date passée si une réponse annonce motif facultatif', async () => {
  preparerRetroactif({ motifRequis:false }); await monter({ date:ancienneDate })
  expect(node.querySelector('#exception-motif')).not.toBeNull()
  await clic('Enregistrer cette date'); expect(node.textContent).toContain('Renseignez un motif')
  expect(client.rpc.mock.calls.some(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer')).toBe(false)
})

it('garde le déverrouillage compact à côté de la fermeture et donne au motif un champ dédié', async () => {
  const protection = {
    etat: 'verrouillee', niveau: 'vert', bloque: true,
    peutVerrouiller: false, peutDeverrouiller: true, verrousPeriode: [],
  }
  await monter({ protection, onToggleProtection: vi.fn(async () => ({ ok: true })) })

  const actions = node.querySelector('.sk-date-head-actions')
  const deverrouiller = node.querySelector('.sk-date-protection-toggle')
  const fermer = node.querySelector('.sk-modal-head .sk-back-btn')
  expect(actions.classList.contains('is-unlock')).toBe(true)
  expect(deverrouiller.textContent.trim()).toBe('')
  expect(deverrouiller.getAttribute('aria-label')).toBe('Déverrouiller la protection de paie')
  expect(actions.querySelector('.sk-date-unlock-tooltip')?.getAttribute('data-tooltip')).toBe('Déverrouiller')
  expect(fermer).not.toBeNull()

  const motif = node.querySelector('#motif-deverrouillage')
  expect(motif.classList.contains('sk-date-unlock-reason__input')).toBe(true)
  expect(motif.getAttribute('placeholder')).toContain('correction d’une erreur de saisie')
  expect(motif.closest('label')?.classList.contains('sk-date-unlock-reason')).toBe(true)
})

it('enregistre un titre propre à une case sans créer ni réviser une exception horaire', async () => {
  await monter({ titreInitial: 'Garde', statutTitre: 'pret' })
  const champ = node.querySelector('#exception-titre-carte')
  expect(champ.value).toBe('Garde')
  await change(champ, 'Remplacement de nuit')
  await clic('Enregistrer le titre')

  expect(enregistrerTitre).toHaveBeenCalledWith({ employeeId: 'emp', date, titre: 'Remplacement de nuit' })
  expect(fermer).toHaveBeenCalledOnce()
  expect(actualiser).not.toHaveBeenCalled()
  expect(enregistrerCouleur).not.toHaveBeenCalled()
  expect(client.rpc.mock.calls.some(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer' || c[0] === 'encheck_planning_exception_corriger_v1')).toBe(false)
})

it('efface le titre personnalisé et laisse réapparaître le nom du modèle sans changer les heures', async () => {
  await monter({ titreInitial: 'Équipe B', statutTitre: 'pret' })
  await change(node.querySelector('#exception-titre-carte'), '')
  await clic('Enregistrer le titre')

  expect(enregistrerTitre).toHaveBeenCalledWith({ employeeId: 'emp', date, titre: null })
  expect(client.rpc.mock.calls.some(c => c[0] === 'encheck_planning_exceptions_datees_v1_enregistrer')).toBe(false)
  expect(actualiser).not.toHaveBeenCalled()
})
