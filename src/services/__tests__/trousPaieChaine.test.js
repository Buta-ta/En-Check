/**
 * LA CHAÎNE COMPLÈTE DU LIEN « COMPLÉTER »
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Un lien n'est tenu que si les quatre maillons tiennent :
 *
 *   1. l'encart produit le chemin       (`listeTrousPaie` → testé ailleurs) ;
 *   2. la fiche salarié LIT `?completer=1` et ouvre l'édition ;
 *   3. la modale d'édition contient vraiment les deux champs à remplir ;
 *   4. la page de paie affiche l'encart (sinon le lien n'a pas de point de
 *      départ et le trou reste invisible là où il coûte).
 *
 * Les maillons 2 à 4 ne s'observent pas sans monter treize requêtes : on les
 * vérifie donc dans la source, comme le font déjà `rapportsDureePaie` et
 * `payrollSettingsEcrivainUnique`. Un test de source ne prouve pas le rendu —
 * il prouve qu'on n'a pas SUPPRIMÉ le maillon en refactorant.
 */

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

const lire = (chemin) => readFileSync(chemin, 'utf8')

const FICHE_SALARIE = lire('src/pages/Employee360.jsx')
const MODALE = lire('src/components/FicheEmployeModal.jsx')
const PAGE_PAIE = lire('src/pages/FichesPaie.jsx')

describe('1. La fiche salarié ouvre l’édition sur demande', () => {
  it('elle lit le paramètre `completer`', () => {
    expect(FICHE_SALARIE).toMatch(/useSearchParams/)
    expect(FICHE_SALARIE).toMatch(/get\('completer'\)/)
  })

  it('le paramètre à 1 ouvre la modale d’édition', () => {
    //  L'état se déduit du paramètre au montage (pas d'effet : ouvrir une
    //  modale par effet ajoute un rendu, et eslint le refuse).
    expect(FICHE_SALARIE).toMatch(
      /useState\(\(\) => parametres\.get\('completer'\) === '1'\)/,
    )
  })

  it('sans le paramètre, la modale n’est PAS ouverte d’office', () => {
    //  Un état initial à `true` ouvrirait l'édition sur toutes les fiches.
    expect(FICHE_SALARIE).not.toMatch(/const \[modalFiche, setModalFiche\] = useState\(true\)/)
  })
})

describe('2. La modale contient les deux champs à remplir', () => {
  it('le type de contrat est un choix, avec une option vide « Non précisé »', () => {
    expect(MODALE).toMatch(/Type de contrat/)
    expect(MODALE).toMatch(/<option value="">Non précisé<\/option>/)
  })

  it('le numéro CNPS est un champ libre, avec son exemple', () => {
    expect(MODALE).toMatch(/N° CNPS \/ Sécurité sociale/)
    expect(MODALE).toMatch(/formData\.cnps_number/)
  })

  it('les deux champs sont réellement SAISISSABLES (pas seulement affichés)', () => {
    //  Le contraire est ce qui a trompé le 07/12 : `FichesPaie` affiche les
    //  deux valeurs sans jamais les éditer, la modale les édite.
    expect(MODALE).toMatch(/setFormData\(\{ \.\.\.formData, cnps_number: e\.target\.value \}\)/)
    expect(MODALE).toMatch(/setFormData\(\{ \.\.\.formData, contract_type: e\.target\.value \}\)/)
  })

  it('un champ vidé s’enregistre en NULL, jamais en chaîne vide', () => {
    expect(MODALE).toMatch(/cnps_number: formData\.cnps_number\.trim\(\) \|\| null/)
    expect(MODALE).toMatch(/contract_type: formData\.contract_type \|\| null/)
  })
})

describe('3. La page de paie montre l’encart, là où le trou coûte', () => {
  it('l’encart est monté dans la préparation', () => {
    expect(PAGE_PAIE).toMatch(/activeTab === 'preparation'[\s\S]{0,200}<EncartTrousPaie/)
  })

  it('l’encart est monté aussi dans les paramètres (mode non intégré)', () => {
    expect(PAGE_PAIE).toMatch(/activeTab === 'settings'[\s\S]{0,200}<EncartTrousPaie/)
  })

  it('les salariés passés à l’encart sont bien ceux de l’entreprise', () => {
    expect(PAGE_PAIE).toMatch(/<EncartTrousPaie salaries=\{employees\}/)
  })
})

describe('4. Contre-épreuve — rien n’écrit à la place de l’entreprise', () => {
  it('l’encart ne contient aucun appel d’écriture', () => {
    const encart = lire('src/components/EncartTrousPaie.jsx')
    expect(encart).not.toMatch(/\.insert\(|\.update\(|\.upsert\(|\.delete\(/)
    expect(encart).not.toMatch(/supabase/)
  })

  it('la liste des trous n’écrit rien non plus', () => {
    const liste = lire('src/lib/listeTrousPaie.js')
    expect(liste).not.toMatch(/\.insert\(|\.update\(|\.upsert\(/)
    expect(liste).not.toMatch(/supabase/)
  })
})
