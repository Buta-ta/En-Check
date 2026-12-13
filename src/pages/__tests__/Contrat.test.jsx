// @vitest-environment jsdom
/**
 * LA PAGE CONTRAT — R3
 * ═══════════════════════════════════════════════════════════════════════════
 * La page lit trois choses et n'en écrit aucune : le salarié, son profil de
 * paie, le pays de son entreprise. Ces tests montent l'écran pour de vrai et
 * regardent ce qu'un humain voit.
 *
 * ⚠️ CE QU'ILS GARDENT
 *   1. la durée de paie (mensuelle) est bien convertie en semaine — sans quoi
 *      l'écran afficherait « 173,33 h/semaine » pour un temps plein ;
 *   2. un salarié sans profil de paie dit « non renseignée », il ne suppose
 *      pas un temps plein ;
 *   3. la page ne propose AUCUN bouton d'écriture ni de génération ;
 *   4. elle rappelle qu'elle ne lit pas le document signé.
 */

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// ── Les données simulées ───────────────────────────────────────────────────

let salarieReponse = null
let profilReponse = { data: null, error: null }

const SALARIE_COMPLET = {
  id: 's1',
  first_name: 'Dossou',
  last_name: 'AGOSSOU',
  matricule: 'EN-01',
  enterprise_id: 'ent-1',
  contract_type: 'CDI',
  hire_date: '2024-02-01',
  contract_end_date: null,
  essai_jours: 30,
  essai_renouvele: false,
  classification: 'employe',
  enterprises: { id: 'ent-1', name: 'EN-NOUS', country_code: 'BJ' },
}

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table) => {
      const nom = String(table)
      const reponse = () => {
        if (nom === 'employees') return { data: salarieReponse, error: null }
        if (nom === 'employee_payroll_profiles') return profilReponse
        return { data: null, error: null }
      }
      const chaine = {
        select: () => chaine,
        eq: () => chaine,
        maybeSingle: () => Promise.resolve(reponse()),
        single: () => Promise.resolve(reponse()),
        then: (ok, ko) => Promise.resolve(reponse()).then(ok, ko),
        catch: (ko) => Promise.resolve(reponse()).catch(ko),
      }
      return chaine
    },
  },
}))

vi.mock('../../contexts/ThemeContext', () => ({
  useTheme: () => ({ darkMode: false, toggleTheme: () => {} }),
}))
vi.mock('react-router-dom', () => ({
  useNavigate: () => () => {},
  useParams: () => ({ id: 's1' }),
  Link: ({ children }) => <span>{children}</span>,
}))
vi.mock('../../components/coque/CoqueAdmin', () => ({
  default: ({ children }) => <div>{children}</div>,
}))
vi.mock('../../components/coque/SidebarUnique', () => ({ default: () => null }))
vi.mock('../../components/coque/sectionsNavAdmin', () => ({ sectionsNavAdmin: () => [] }))

import Contrat from '../Contrat'

let host, root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  salarieReponse = SALARIE_COMPLET
  profilReponse = {
    data: { contract_hours_per_month: 173.33, contract_days_per_month: 22, overtime_eligible: true, is_active: true },
    error: null,
  }
  localStorage.setItem('admin', JSON.stringify({ id: 'a1', role: 'admin', enterprise_id: 'ent-1' }))
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  root.unmount()
  host.remove()
  localStorage.clear()
})

const N = (t) => String(t ?? '').replace(/[\u00a0\u202f\u2009]/g, ' ')
const texte = () => N(host.textContent || '')

async function monter({ signal = /Lecture du contrat|Contrat/ } = {}) {
  await act(async () => {
    root.render(<Contrat />)
  })
  await vi.waitFor(() => {
    expect(texte()).not.toContain('Lecture du contrat…')
  }, { timeout: 4000, interval: 25 })
  await vi.waitFor(() => {
    expect(texte()).toMatch(signal)
  }, { timeout: 4000, interval: 25 })
}

describe('1. La durée mensuelle devient une durée hebdomadaire', () => {
  it('173,33 h/mois s’affiche 40 h/semaine', async () => {
    await monter({ signal: /Dossou AGOSSOU/ })
    expect(texte()).toContain('40 h/semaine')
    //  ⚠️ Le nombre MENSUEL ne doit pas être présenté comme un horaire
    //     hebdomadaire : ce serait 173 heures par semaine.
    expect(texte()).not.toContain('173.33 h/semaine')
  })

  it('le salarié, son matricule et son pays sont nommés', async () => {
    await monter({ signal: /Dossou AGOSSOU/ })
    const t = texte()
    expect(t).toContain('EN-01')
    expect(t).toContain('EN-NOUS')
    expect(t).toContain('pays BJ')
  })

  it('l’essai saisi est relu avec son renouvellement', async () => {
    await monter({ signal: /Dossou AGOSSOU/ })
    expect(texte()).toContain('30 jours')
  })
})

describe('2. Sans profil de paie, la durée est inconnue — pas 40 h', () => {
  beforeEach(() => {
    profilReponse = { data: null, error: null }
  })

  it('écrit « non renseignée »', async () => {
    await monter({ signal: /Dossou AGOSSOU/ })
    expect(texte()).toContain('non renseignée')
    expect(texte()).not.toContain('40 h/semaine')
  })

  it('⚠️ un temps partiel sans profil ne devient pas un temps plein', async () => {
    //  C'est le défaut que R5 a corrigé dans les calculs ; la page ne doit pas
    //  le réintroduire à l'affichage.
    await monter({ signal: /Dossou AGOSSOU/ })
    expect(texte()).not.toMatch(/temps partiel/)
    expect(texte()).toContain('non renseignée')
  })
})

describe('3. La vérification est là, et elle vient de la fiche pays', () => {
  it('le bloc « Vérification du contrat » est rendu', async () => {
    await monter({ signal: /Dossou AGOSSOU/ })
    expect(texte()).toContain('Vérification du contrat')
  })

  it('un CDI d’un employé à 30 j d’essai ne produit pas de « à corriger »', async () => {
    await monter({ signal: /Dossou AGOSSOU/ })
    expect(texte()).not.toContain('À corriger')
  })

  it('un essai de 120 jours est signalé avec son dépassement', async () => {
    salarieReponse = { ...SALARIE_COMPLET, essai_jours: 120 }
    await monter({ signal: /Dossou AGOSSOU/ })
    expect(texte()).toContain('À corriger')
    expect(texte()).toMatch(/jours de trop/)
  })

  it('⚠️ « aucun point relevé » n’est jamais « conforme »', async () => {
    await monter({ signal: /Dossou AGOSSOU/ })
    expect(texte()).toContain('Ce n’est pas une attestation de conformité')
  })
})

describe('4. R4 tient : la page ne génère aucun document', () => {
  it('aucun bouton de génération, aucun téléchargement', async () => {
    await monter({ signal: /Dossou AGOSSOU/ })
    expect(texte()).not.toMatch(/télécharger|imprimer|générer un contrat|modèle de contrat/i)
  })

  it('elle dit qu’elle ne lit pas le document signé', async () => {
    await monter({ signal: /Dossou AGOSSOU/ })
    expect(texte()).toContain('ne lit pas le contrat signé')
  })
})

describe('5. Un salarié introuvable ne casse pas la page', () => {
  it('affiche une erreur lisible, pas un écran blanc', async () => {
    salarieReponse = null
    await monter({ signal: /Ce salarié n’existe pas/ })
    expect(texte()).toContain('Ce salarié n’existe pas')
    expect(texte()).toContain('Réessayer')
  })
})

describe('6. L’échéance d’un CDD est calculée, pas devinée', () => {
  it('un terme proche est annoncé en jours', async () => {
    const demain = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10)
    salarieReponse = { ...SALARIE_COMPLET, contract_type: 'CDD', contract_end_date: demain }
    await monter({ signal: /Dossou AGOSSOU/ })
    //  ⚠️ Le panneau de la maquette dit « Terme dans N jours » ; la fiche
    //  d'avant disait « Le terme tombe dans N jours ». Même calcul, même
    //  module (`echeanceCDD`) — seul le libellé s'est resserré pour tenir
    //  dans une colonne de 268 px. La garantie, elle, ne bouge pas : le
    //  nombre de jours est calculé, jamais deviné.
    expect(texte()).toMatch(/Terme dans \d+ jours?/)
  })

  it('un terme passé est dit « passé depuis »', async () => {
    const hier = new Date(Date.now() - 5 * 86400000).toISOString().slice(0, 10)
    salarieReponse = { ...SALARIE_COMPLET, contract_type: 'CDD', contract_end_date: hier }
    await monter({ signal: /Dossou AGOSSOU/ })
    expect(texte()).toMatch(/Terme passé depuis \d+ jours?/)
  })
})
