import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

// ═══════════════════════════════════════════════════════════════════════════
//  ROUND 168 — LES MODULES PAYS SONT BRANCHÉS À UN ÉCRAN
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ CE QUI ÉTAIT FAUX, ET QUE CES TESTS EMPÊCHENT DE REVENIR.
//
//     `conformiteTempsTravail.js` (601 lignes de tests) et
//     `eligibilitePays.js` (281 lignes de tests) n'étaient importés par AUCUN
//     écran. `couverturePays()` ne s'affichait nulle part. Trois modules
//     verts, testés, et invisibles.
//
//     Un module sans appelant n'est pas une fonctionnalité : c'est une
//     intention. Ces tests vérifient le BRANCHEMENT, pas le calcul — le
//     calcul est déjà couvert ailleurs.

const lire = (chemin) => readFileSync(new URL(`../../${chemin}`, import.meta.url), 'utf8')

describe('1. L’écran des heures supplémentaires affiche la conformité', () => {
  const page = lire('pages/HeuresSupplementaires.jsx')

  it('⚠️ il importe le panneau de conformité', () => {
    expect(page).toContain("from '../components/ConformiteTempsTravail'")
  })

  it('⚠️ il le rend, avec le pays de l’entreprise', () => {
    //  La condition de rendu doit inclure le pays ET les réglages : sans
    //  l'un ou l'autre, le panneau ne peut rien comparer.
    //  Sur une seule ligne : `entrepriseActive?.country_code` peut être
    //  décomposé par le formateur, la valeur reste celle de l'entreprise active.
    expect(page).toMatch(/<ConformiteTempsTravail[\s\S]{0,200}entrepriseActive\??\.country_code/)
  })

  it('le panneau lit bien le module qui était mort', () => {
    const panneau = lire('components/ConformiteTempsTravail.jsx')
    expect(panneau).toContain("from '../lib/conformiteTempsTravail'")
    expect(panneau).toContain('controlerConfiguration')
  })
})

describe('2. L’écran Mon entreprise montre la couverture du pays', () => {
  const page = lire('pages/MonEntreprise.jsx')

  it('⚠️ il importe et rend la couverture', () => {
    expect(page).toContain("from '../components/CouverturePays'")
    expect(page).toContain('<CouverturePays')
  })

  it('la couverture lit `couverturePays`, qui n’avait aucun appelant', () => {
    const panneau = lire('components/CouverturePays.jsx')
    expect(panneau).toContain('couverturePays')
  })

  it('⚠️ le résolveur reçoit (pays, clé) — l’ordre inverse rend zéro source', () => {
    //  ⚠️ `source(cle, code)` et le résolveur attendu par `couverturePays`
    //     a l'ordre INVERSE. Se tromper ne casse rien visiblement : le
    //     panneau afficherait « 0 domaine vérifié » pour tous les pays.
    const panneau = lire('components/CouverturePays.jsx')
    expect(panneau).toMatch(/\(code,\s*cle\)/)
  })
})

describe('3. L’écran des salariés ne cite plus les articles béninois en dur', () => {
  const page = lire('pages/Employes.jsx')

  it('⚠️ il ne cite plus « art. 170 à 173 » à l’UTILISATEUR', () => {
    //  ⚠️ Cette plage citait 172, qui ne figure pas dans la fiche. Et elle
    //     était fausse pour toute entreprise non béninoise.
    //
    //  ⚠️ On ne cherche pas la chaîne n'importe où : le fichier en garde une
    //     occurrence LÉGITIME, dans un commentaire qui explique justement la
    //     correction. Le test vise donc les chaînes passées à `toast`, seules
    //     visibles par l'utilisateur.
    const versUtilisateur = [...page.matchAll(/toast\.(?:error|success)\(([\s\S]{0,400}?)\)\n/g)]
      .map(m => m[1]).join('\n')
    expect(versUtilisateur).not.toContain('art. 170 à 173')
    //  Et il n'y a plus de chaîne littérale « art. 170 » dans un toast : le
    //  texte vient du module, donc de la fiche.
    expect(versUtilisateur).not.toMatch(/art\.\s?170/)
  })

  it('il demande le texte au module, avec le pays ET le domaine', () => {
    //  ⚠️ LE CONTRÔLE A DÉMÉNAGÉ AVEC LE FORMULAIRE.
    //     Le formulaire de création/édition vivait dans `pages/Employes.jsx` ;
    //     il vit désormais dans `FicheEmployeModal.jsx`. La règle, elle, était
    //     restée en arrière sous forme d'import orphelin : le contrôle
    //     n'existait plus nulle part, silencieusement. On vise donc le NOUVEAU
    //     foyer — un test qui viserait encore l'ancien passerait au vert sur un
    //     écran qui n'applique plus rien.
    const modale = lire('components/FicheEmployeModal.jsx')
    expect(modale).toContain('texteGenreObligatoire')
    expect(modale).toContain("texteGenreObligatoire(codePaysModal, 'femmes_enceintes')")
    //  Et l'ancien foyer ne garde pas un import mort qui ferait croire le
    //  contraire.
    expect(page).not.toContain('texteGenreObligatoire')
  })

  it('⚠️ il lit `country_code` sur les entreprises qu’il charge', () => {
    //  ⚠️ Un `select` qui ne ramène pas la colonne rend le pays NUL EN
    //     SILENCE : le message retombe sur le repli générique et personne ne
    //     le voit. L'écran doit demander la colonne, et la modale — qui
    //     applique la règle — doit la lire.
    expect(page).toMatch(/select\('[^']*country_code[^']*'\)/)
    const modale = lire('components/FicheEmployeModal.jsx')
    expect(modale).toContain('country_code')
  })
})

describe('4. Le défaut des heures supplémentaires suit le pays', () => {
  it('la paie demande les réglages PAR ENTREPRISE, pas un défaut d’usine', () => {
    const paie = lire('services/payrollService.js')
    expect(paie).toContain('getOvertimeSettingsParEntreprise')
  })

  it('le défaut pays existe et lit le plancher', () => {
    const svc = lire('services/featureService.js')
    expect(svc).toContain('getDefautsOvertimePourPays')
    expect(svc).toContain('planchersDuPays')
  })

  it('⚠️ ce défaut est appliqué AVANT les valeurs enregistrées', () => {
    //  ⚠️ L'ordre est la garantie qu'aucun réglage choisi n'est écrasé :
    //     les données de la base passent en dernier.
    const svc = lire('services/featureService.js')
    expect(svc).toContain('...defauts.settings, ...(data || {})')
  })
})
