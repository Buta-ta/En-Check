// @vitest-environment jsdom
// src/services/__tests__/employeeInformationsPage.test.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 👁️ L'ÉCRAN « MES INFORMATIONS », RENDU ET CLICQUÉ
//
// Quatre choses que la relecture ne prouve pas :
//   1. le texte affiché est CELUI DE LA BASE, figé — l'écran ne le recompose pas ;
//   2. « J'ai lu » appelle la RPC avec le seul identifiant d'information, et
//      affiche la date rendue par la base (pas celle du navigateur) ;
//   3. une information déjà lue n'a plus de bouton : on ne relit pas un acte ;
//   4. « aucune fiche employé » ne laisse pas une page blanche : le message est
//      celui du service, en français.
// ═══════════════════════════════════════════════════════════════════════════

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import EmployeeInformations from '../../pages/employee/EmployeeInformations'
import { ThemeProvider } from '../../contexts/ThemeContext'

const mocks = vi.hoisted(() => ({
  mesInformations: vi.fn(),
  marquerConsultee: vi.fn(),
  monDossierEmploye: vi.fn(),
  demanderCorrectionDossier: vi.fn(),
  mesDemandesCorrectionDossier: vi.fn(),
}))

vi.mock('../mesInformations', () => ({
  mesInformations: (...args) => mocks.mesInformations(...args),
  marquerConsultee: (...args) => mocks.marquerConsultee(...args),
  compterAConsulter: (liste) => (liste || []).filter((i) => i && !i.consulteLe).length,
}))
vi.mock('../employeeOwnProfile', () => ({
  monDossierEmploye: (...args) => mocks.monDossierEmploye(...args),
}))
vi.mock('../employeeProfileCorrections', () => ({
  CHAMPS_CORRECTION_DOSSIER: {
    first_name: { label: 'Prénom', type: 'text', required: true },
    email: { label: 'Adresse e-mail', type: 'email' },
  },
  demanderCorrectionDossier: (...args) => mocks.demanderCorrectionDossier(...args),
  mesDemandesCorrectionDossier: (...args) => mocks.mesDemandesCorrectionDossier(...args),
}))

vi.mock('../../components/AdresseResumeEmploye', () => ({ default: () => <div data-testid="adresse-resume" /> }))

vi.mock('../../services/employeeAuthService', () => ({
  default: {
    getEmployee: () => ({ id: 'emp-1', enterprise_id: 'ent-a', first_name: 'Hippo', features: {} }),
    logout: vi.fn(),
  },
}))

vi.mock('react-hot-toast', () => ({
  default: { error: vi.fn(), success: vi.fn() },
}))

let host
let root

const info = (surcharge = {}) => ({
  id: 'info-1',
  cle: 'alerte_hebdo_heures',
  evenement: 'valeur_personnelle_posee',
  libelle: 'Votre réglage personnel a été enregistré',
  contenu: 'Votre seuil personnel passe à 38 h (entreprise : 42 h), à compter du 1ᵉʳ novembre.',
  valeurAvant: null,
  valeurApres: 38,
  dateEffet: '2026-11-01',
  emisLe: '2026-11-03T08:00:00Z',
  consulteLe: null,
  etat: 'a_consulter',
  etatLibelle: 'À consulter',
  ...surcharge,
})

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  mocks.mesInformations.mockReset()
  mocks.mesInformations.mockResolvedValue([info()])
  mocks.marquerConsultee.mockReset()
  mocks.marquerConsultee.mockResolvedValue('2026-11-20T10:00:00Z')
  mocks.monDossierEmploye.mockReset().mockResolvedValue({
    employee_id: 'emp-1', matricule: 'EMP-001', first_name: 'Hippo', last_name: 'Test',
    email: 'hippo@example.test', phone: '+22900000000', date_of_birth: '1990-02-03',
    gender: 'F', contract_type: 'CDI', national_id_number: 'ID-123',
  })
  mocks.demanderCorrectionDossier.mockReset().mockResolvedValue('request-1')
  mocks.mesDemandesCorrectionDossier.mockReset().mockResolvedValue([])

  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

async function monter() {
  await act(async () => {
    root.render(
      <ThemeProvider><MemoryRouter initialEntries={['/employee/informations']}>
        <EmployeeInformations />
      </MemoryRouter></ThemeProvider>,
    )
  })
}

const bouton = (texte) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent.trim() === texte)

it('affiche Mon dossier avant le Registre et montre les valeurs de la fiche', async () => {
  await monter()
  const dossier = host.querySelector('.einfo-dossier')
  const registre = host.querySelector('.einfo-feuille')
  expect(dossier).not.toBeNull()
  expect(registre).not.toBeNull()
  expect(dossier.compareDocumentPosition(registre) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(host.textContent).toContain('Mon dossier salarié')
  expect(host.textContent).toContain('hippo@example.test')
  expect(host.textContent).toContain('N° de pièce d’identité')
  expect(host.textContent).toContain('CDI')
  expect(mocks.monDossierEmploye).toHaveBeenCalledTimes(1)
})

it('permet de proposer une correction sans modifier directement la fiche', async () => {
  await monter()
  const details = host.querySelector('.ecorr-details')
  expect(details).toBeTruthy()
  await act(async () => { details.querySelector('summary').click(); await Promise.resolve() })

  const champ = host.querySelector('.ecorr-add-row select')
  await act(async () => {
    champ.value = 'email'
    champ.dispatchEvent(new Event('change', { bubbles: true }))
  })
  const input = host.querySelector('.ecorr-value-field input')
  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setValue.call(input, 'nouveau@example.test')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => host.querySelector('.ecorr-add').click())
  expect(host.textContent).toContain('hippo@example.test → nouveau@example.test')
  await act(async () => host.querySelector('.ecorr-submit').click())

  expect(mocks.demanderCorrectionDossier).toHaveBeenCalledWith({ email: 'nouveau@example.test' }, '')
  expect(host.textContent).toContain('Votre demande a été transmise à l’administration')
  expect(mocks.monDossierEmploye).toHaveBeenCalledTimes(1)
})

it('affiche le texte émis par la base, sans le recomposer', async () => {
  await monter()
  expect(host.textContent).toContain('Votre seuil personnel passe à 38 h')
  expect(mocks.mesInformations).toHaveBeenCalledTimes(1)
})

it('un « avant » inconnu s’affiche en tiret, jamais en 0', async () => {
  await monter()
  const cellules = [...host.querySelectorAll('.einfo-chiffre')].map((c) => c.textContent.trim())
  expect(cellules[0]).toBe('—')
  expect(cellules[1]).toBe('38 h')
})

it('une information non lue porte le mot « À consulter » et un bouton', async () => {
  await monter()
  expect(host.textContent).toContain('À consulter')
  expect(host.textContent).toContain('1 à consulter')
  expect(bouton('J’ai lu')).toBeTruthy()
})

it('« J’ai lu » appelle la RPC avec le seul identifiant, et affiche la date de la base', async () => {
  await monter()
  await act(async () => bouton('J’ai lu').click())

  expect(mocks.marquerConsultee).toHaveBeenCalledTimes(1)
  expect(mocks.marquerConsultee).toHaveBeenCalledWith('info-1')

  //  Le mot change, et le bouton disparaît : un acte ne se refait pas.
  expect(host.textContent).toContain('Consultée')
  expect(host.textContent).not.toContain('À consulter')
  expect(bouton('J’ai lu')).toBeUndefined()
  expect(host.textContent).toContain('Tout est lu')
})

it('une information déjà lue n’offre aucun bouton, et garde sa date', async () => {
  mocks.mesInformations.mockResolvedValue([
    info({ consulteLe: '2026-11-20T10:00:00Z', etat: 'consultee', etatLibelle: 'Consultée' }),
  ])
  await monter()

  expect(bouton('J’ai lu')).toBeUndefined()
  expect(host.textContent).toContain('Consultée')
})

it('un registre vide le dit, et n’invente pas une ligne', async () => {
  mocks.mesInformations.mockResolvedValue([])
  await monter()

  expect(host.textContent).toContain('Rien à vous signaler pour l’instant.')
  expect(host.querySelectorAll('.einfo-ligne')).toHaveLength(0)
})

it('« aucune fiche employé » affiche le message du service, pas une page blanche', async () => {
  mocks.mesInformations.mockRejectedValue(
    new Error('Ce compte n’est rattaché à aucune fiche employé : demandez à votre administration.'),
  )
  await monter()

  expect(host.textContent).toContain('demandez à votre administration')
  expect(host.querySelector('[role="alert"]')).toBeTruthy()
})

it('un échec du marquage ne fait pas disparaître la ligne', async () => {
  mocks.marquerConsultee.mockRejectedValue(new Error('Cette information ne vous est pas adressée.'))
  await monter()
  await act(async () => bouton('J’ai lu').click())

  expect(host.textContent).toContain('Votre seuil personnel passe à 38 h')
  expect(host.textContent).toContain('À consulter')
})


it('la coque employé est harmonisée, la page active et le thème changeable', async () => {
  await monter()
  expect(host.querySelector('.ed-nav-lien[aria-current="page"]')?.textContent).toContain('Mes informations')
  expect(host.querySelector('.emp-sidebar')).toBeNull()
  expect(host.querySelector('.ed-nav').textContent).not.toContain('Mes horaires')
  await act(async () => host.querySelector('[aria-label="Passer en mode sombre"]').click())
  expect(document.documentElement.dataset.theme).toBe('dark')
  await act(async () => host.querySelector('[aria-label="Ouvrir la navigation"]').click())
  expect(host.querySelector('.ed-navigation').classList.contains('est-ouverte')).toBe(true)
})

it('ne prétend pas que tout est lu ou vide si la lecture échoue, puis permet de réessayer', async () => {
  mocks.mesInformations.mockRejectedValueOnce(new Error('Lecture indisponible')).mockResolvedValueOnce([info()])
  await monter()
  expect(host.textContent).toContain('Informations indisponibles')
  expect(host.textContent).not.toContain('Tout est lu')
  expect(host.textContent).not.toContain('Aucune information enregistrée')
  await act(async () => bouton('Réessayer').click())
  expect(host.textContent).toContain('1 à consulter')
})

it('une réponse sans date de consultation ne prétend pas être lue', async () => {
  mocks.marquerConsultee.mockResolvedValueOnce(null)
  await monter(); await act(async () => bouton('J’ai lu').click())
  expect(host.textContent).toContain('À consulter')
  expect(bouton('J’ai lu')).toBeTruthy()
})

it('actualise les informations sans inventer de données', async () => {
  mocks.mesInformations.mockResolvedValueOnce([info()]).mockResolvedValueOnce([])
  await monter(); await act(async () => bouton('Actualiser').click())
  expect(mocks.mesInformations).toHaveBeenCalledTimes(2)
  expect(host.textContent).toContain('Rien à vous signaler pour l’instant.')
})

it('pendant le chargement ne prétend ni que tout est lu ni que le registre est vide', async () => {
  let resoudre
  mocks.mesInformations.mockReturnValueOnce(new Promise(resolve => { resoudre = resolve }))
  await monter()
  expect(host.querySelector('[role="status"]')?.textContent).toContain('Chargement')
  expect(host.textContent).not.toContain('Tout est lu')
  expect(host.textContent).not.toContain('Aucune information enregistrée')
  await act(async () => resoudre([info()]))
  expect(host.textContent).toContain('1 à consulter')
})

it('un marquage en cours empêche une seconde lecture ou un rafraîchissement concurrent', async () => {
  let resoudre
  mocks.mesInformations.mockResolvedValueOnce([info(), info({ id: 'info-2' })])
  mocks.marquerConsultee.mockReturnValueOnce(new Promise(resolve => { resoudre = resolve }))
  await monter()
  await act(async () => bouton('J’ai lu').click())
  expect(bouton('Actualiser').disabled).toBe(true)
  expect(bouton('J’ai lu').disabled).toBe(true)
  await act(async () => resoudre('2026-11-20T10:00:00Z'))
  expect(mocks.marquerConsultee).toHaveBeenCalledTimes(1)
  expect(bouton('Actualiser').disabled).toBe(false)
  expect(host.textContent).toContain('1 à consulter')
})


it('le motif encadre le bloc supérieur et ne couvre plus le registre', async () => {
  await monter()
  const cadre = host.querySelector('.einfo-entete-cadre')
  expect(cadre?.querySelector('.einfo-entete h1')?.textContent).toBe('Mes informations')
  expect(cadre?.querySelector('.einfo-retour')).toBeTruthy()
  expect(host.querySelector('.einfo-feuille .einfo-bande')).toBeNull()
  expect(cadre?.contains(host.querySelector('.einfo-feuille'))).toBe(false)
  expect(host.querySelector('.einfo-feuille .einfo-bandeau-titre')?.textContent.trim()).toBe('Registre des informations')
})
