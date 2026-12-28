// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Abonnements, { etatOption } from '../../pages/Abonnements'
import { FEATURES } from '../featureService'

const mock = vi.hoisted(() => ({ entreprises: [], abonnements: [], operations: [], error: null, noRows: false, pending: null }))
vi.mock('../../lib/supabase', () => ({ supabase: { from: (table) => {
  let op = 'select', charge, id
  const query = {
    select: () => query,
    order: async () => ({ data: mock.entreprises, error: mock.error }),
    update: (data) => { op = 'update'; charge = data; return query },
    insert: (data) => { op = 'insert'; charge = data; return query },
    eq: (_, value) => { id = value; return query },
    maybeSingle: async () => {
      mock.operations.push({ table, op, charge, id })
      if (mock.pending) await mock.pending
      if (mock.error) return { data: null, error: mock.error }
      if (mock.noRows) return { data: null, error: null }
      if (op === 'insert') mock.abonnements.push(charge)
      if (op === 'update') mock.abonnements = mock.abonnements.map(a => a.enterprise_id === id ? { ...a, ...charge } : a)
      return { data: { enterprise_id: id || charge.enterprise_id }, error: null }
    },
    then: (resolve, reject) => Promise.resolve({ data: mock.abonnements, error: mock.error }).then(resolve, reject),
  }
  return query
} } }))

let host, root
const entreprise = { id: 'e1', name: 'Entreprise test', is_active: true, module_heures_supplementaires: true }
const inactive = { id: 'e2', name: 'Ancienne entreprise', is_active: false }
const ab = { enterprise_id: 'e1', plan: 'gratuit', features_actives: ['heures_supplementaires'], date_expiration: null }
async function render(initial = '') { await act(async () => { root.render(<Abonnements entrepriseInitiale={initial} />) }) }
const bouton = label => host.querySelector(`button[aria-label="${label}"]`)

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.removeItem('encheck.abonnements.replis.local')
  mock.entreprises = [{ ...entreprise }, { ...inactive }]
  mock.abonnements = [{ ...ab, features_actives: [...ab.features_actives] }]
  mock.operations = []; mock.error = null; mock.noRows = false; mock.pending = null
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove() })

describe('Abonnements dans Entreprises', () => {
  it('conserve les entreprises inactives et accepte une sélection ciblée', async () => {
    await render('e1')
    expect(host.querySelectorAll('.ab-carte')).toHaveLength(1)
    expect(host.textContent).toContain('Entreprise test')
    expect(host.querySelector('#ab-entreprise').textContent).toContain('Ancienne entreprise (inactive)')
    await act(async () => { host.querySelector('#ab-entreprise').value = ''; host.querySelector('#ab-entreprise').dispatchEvent(new Event('change', { bubbles: true })) })
    expect(host.querySelectorAll('.ab-carte')).toHaveLength(2)
    expect(host.textContent).toContain('Entreprise inactive')
  })

  it('replie et déplie indépendamment, puis mémorise les choix après remontage', async () => {
    await render()
    const e1 = () => bouton('Déplier l’abonnement de Entreprise test')
    expect(e1().getAttribute('aria-expanded')).toBe('false')
    expect(host.querySelector('#ab-contenu-e1').hidden).toBe(true)
    await act(async () => e1().click())
    expect(bouton('Replier l’abonnement de Entreprise test').getAttribute('aria-expanded')).toBe('true')
    expect(host.querySelector('#ab-contenu-e1').hidden).toBe(false)
    expect(host.querySelector('#ab-contenu-e2').hidden).toBe(true)
    expect(mock.operations).toHaveLength(0)
    await act(async () => root.unmount())
    root = createRoot(host)
    await render()
    expect(host.querySelector('#ab-contenu-e1').hidden).toBe(false)
    expect(host.querySelector('#ab-contenu-e2').hidden).toBe(true)
  })

  it('ouvre la fiche ciblée par défaut sans annuler un choix explicitement replié', async () => {
    await render('e1')
    expect(host.querySelector('#ab-contenu-e1').hidden).toBe(false)
    await act(async () => bouton('Replier l’abonnement de Entreprise test').click())
    await act(async () => root.unmount())
    root = createRoot(host)
    await render('e1')
    expect(host.querySelector('#ab-contenu-e1').hidden).toBe(true)
  })

  it('sépare les préférences des administrateurs et tolère des données invalides', async () => {
    localStorage.setItem('encheck.abonnements.replis.a1', 'invalide')
    await act(async () => root.render(<Abonnements adminId="a1" />))
    expect(host.querySelector('#ab-contenu-e1').hidden).toBe(true)
    await act(async () => bouton('Déplier l’abonnement de Entreprise test').click())
    await act(async () => root.unmount())
    root = createRoot(host)
    await act(async () => root.render(<Abonnements adminId="a2" />))
    expect(host.querySelector('#ab-contenu-e1').hidden).toBe(true)
    localStorage.removeItem('encheck.abonnements.replis.a1')
    localStorage.removeItem('encheck.abonnements.replis.a2')
  })

  it('montre les deux sources et refuse les accès expirés', async () => {
    mock.abonnements[0].date_expiration = '2020-01-01'
    await render('e1')
    const row = [...host.querySelectorAll('tr')].find(r => r.textContent.includes('Heures supplémentaires'))
    expect(row.textContent).toMatch(/Oui.*Activé.*Fermé/)
    expect(host.textContent).toContain('Abonnement expiré')
    const opt = { code: FEATURES.HEURES_SUPPLEMENTAIRES, module: 'module_heures_supplementaires' }
    expect(etatOption(entreprise, { ...ab, plan: 'pro', features_actives: [] }, opt).accordee).toBe(true)
    expect(etatOption({ ...entreprise, module_heures_supplementaires: false }, ab, opt).accordee).toBe(false)
  })

  it('accorde Équipes seulement avec son option et le module partagé Tâches', async () => {
    const optionEquipe = { code: FEATURES.GESTION_EQUIPES, module: 'module_taches' }
    const entrepriseAvecModule = { ...entreprise, module_taches: true }
    const abonnementEquipe = { ...ab, features_actives: ['gestion_equipes'] }
    expect(etatOption(entrepriseAvecModule, abonnementEquipe, optionEquipe).accordee).toBe(true)
    expect(etatOption({ ...entrepriseAvecModule, module_taches: false }, abonnementEquipe, optionEquipe).accordee).toBe(false)
    expect(etatOption(entrepriseAvecModule, { ...abonnementEquipe, features_actives: [] }, optionEquipe).accordee).toBe(false)

    mock.entreprises[0] = entrepriseAvecModule
    await render('e1')
    const ligne = [...host.querySelectorAll('tr')].find(r => r.textContent.includes('Équipes'))
    expect(ligne.textContent).toMatch(/Non.*Activé.*Fermé/)
    await act(async () => bouton('Équipes : ajouter à l’abonnement').click())
    expect(mock.operations[0]).toMatchObject({
      table: 'abonnements', op: 'update', id: 'e1',
      charge: { features_actives: ['heures_supplementaires', 'gestion_equipes'] },
    })
    const ligneActualisee = [...host.querySelectorAll('tr')].find(r => r.textContent.includes('Équipes'))
    expect(ligneActualisee.textContent).toMatch(/Oui.*Activé.*Ouvert/)
  })

  it('modifie uniquement l’abonnement de la bonne entreprise et rafraîchit', async () => {
    await render('e1')
    await act(async () => bouton('Heures supplémentaires : retirer de l’abonnement').click())
    expect(mock.operations).toHaveLength(1)
    expect(mock.operations[0]).toMatchObject({ table: 'abonnements', op: 'update', id: 'e1', charge: { features_actives: [] } })
    expect(host.textContent).toContain('retirée de Entreprise test')
    expect(bouton('Heures supplémentaires : ajouter à l’abonnement')).toBeTruthy()
  })

  it('enregistre le changement de plan sur un abonnement existant', async () => {
    await render('e1')
    await act(async () => {
      const plan = host.querySelector('#plan-e1')
      plan.value = 'pro'
      plan.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(mock.operations[0]).toMatchObject({ table: 'abonnements', op: 'update', id: 'e1', charge: { plan: 'pro' } })
    expect(host.querySelector('#plan-e1').value).toBe('pro')
  })

  it('crée un abonnement lors du premier changement de plan', async () => {
    await render('e2')
    await act(async () => {
      const plan = host.querySelector('#plan-e2')
      plan.value = 'entreprise'
      plan.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(mock.operations[0]).toMatchObject({ table: 'abonnements', op: 'insert', charge: { enterprise_id: 'e2', plan: 'entreprise', features_actives: [] } })
    expect(host.querySelector('#plan-e2').value).toBe('entreprise')
  })

  it('précise que l’accès reste fermé si le module est absent', async () => {
    await render('e2')
    await act(async () => bouton('Prédictions : ajouter à l’abonnement').click())
    const row = [...host.querySelectorAll('tr')].find(r => r.textContent.includes('Prédictions'))
    expect(row.textContent).toMatch(/Oui.*Absent.*Fermé/)
  })

  it('distingue une option ajoutée de celle incluse dans le plan', async () => {
    mock.abonnements[0].plan = 'pro'
    await render('e1')
    const control = bouton('Heures supplémentaires : retirer de l’abonnement')
    expect(control.textContent).toContain('Inclus + ajouté')
    expect(control.disabled).toBe(false)
    await act(async () => control.click())
    expect(mock.operations[0].charge.features_actives).toEqual([])
    expect(host.textContent).toContain('Elle reste incluse dans le plan')
    expect(bouton('Heures supplémentaires : incluse dans le plan').disabled).toBe(true)
  })

  it('affiche un plan inconnu sans le remplacer silencieusement', async () => {
    mock.abonnements[0].plan = 'ancien'
    await render('e1')
    expect(host.querySelector('#plan-e1').value).toBe('ancien')
    expect(host.textContent).toContain('Plan inconnu : ancien')
    expect(mock.operations).toHaveLength(0)
  })

  it('ne remplace pas des options dans un format inattendu', async () => {
    mock.abonnements[0].features_actives = { valeur: 'inattendue' }
    await render('e1')
    await act(async () => bouton('Prédictions : ajouter à l’abonnement').click())
    expect(host.querySelector('[role="alert"]').textContent).toContain('format inattendu')
    expect(mock.operations).toHaveLength(0)
  })

  it('crée seulement l’abonnement absent avec l’option demandée', async () => {
    await render('e2')
    await act(async () => bouton('Prédictions : ajouter à l’abonnement').click())
    expect(mock.operations[0]).toMatchObject({ table: 'abonnements', op: 'insert', charge: { enterprise_id: 'e2', plan: 'gratuit', features_actives: ['predictions'] } })
  })

  it('n’affirme pas le succès si la base ne renvoie aucune ligne', async () => {
    mock.noRows = true
    await render('e1')
    await act(async () => bouton('Heures supplémentaires : retirer de l’abonnement').click())
    expect(host.querySelector('[role="alert"]').textContent).toContain('n’a pas été enregistré')
    expect(host.textContent).not.toContain('retirée de Entreprise test')
  })

  it('désactive les autres écritures pendant un enregistrement', async () => {
    let finir
    mock.pending = new Promise(resolve => { finir = resolve })
    await render('e1')
    await act(async () => bouton('Heures supplémentaires : retirer de l’abonnement').click())
    expect(host.querySelector('#plan-e1').disabled).toBe(true)
    expect(bouton('Replier l’abonnement de Entreprise test').disabled).toBe(true)
    expect(bouton('Prédictions : ajouter à l’abonnement').disabled).toBe(true)
    await act(async () => finir())
    expect(mock.operations).toHaveLength(1)
  })
})
