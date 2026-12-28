/**
 * 🧪 LA DÉCISION D'AFFICHAGE DE L'ÉCRAN AMO — testée sans React
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * POURQUOI CE FICHIER EXISTE, ET POURQUOI IL A ÉTÉ ÉCRIT APRÈS UN ÉCHEC
 * --------------------------------------------------------------------
 * La décision vivait dans le composant. Le rendu était CORRECT — vérifié en
 * isolant un cas : l'écran affichait bien « Votre couverture n'a pas pu être
 * lue ». Mais aucun test ne pouvait le prouver : simuler une panne faisait
 * échouer le test sur le rejet de la promesse, avant l'assertion.
 *
 * Une décision qu'on ne peut pas tester séparément finit par ne plus être
 * testée du tout. Elle est donc sortie dans une fonction pure.
 *
 * ⚠️ LA FAUTE LA PLUS GRAVE QUE CET ÉCRAN POURRAIT COMMETTRE
 *    Dire « vous n'êtes pas couvert » alors que la lecture a échoué.
 *    Le test 2 est là pour ça, et il ne doit jamais être affaibli.
 */

import { describe, it, expect } from 'vitest'
import { decrireEtatAmo, NATURES } from '../etatAmo'

/** Une couverture normalisée, par défaut « couvert ». */
const couverture = (champs = {}) => ({
  statut: 'couvert',
  statutConnu: true,
  libelle: 'Couvert',
  explication: 'Votre employeur paie la part patronale.',
  primeAnnuelle: 16000,
  partEmployeurPct: 80,
  partSalarialeMensuelle: 267,
  partEmployeurMensuelle: 1067,
  nbAyantsDroit: 2,
  estCouvert: true,
  obligationNonHonoree: false,
  prixInconnu: false,
  ...champs,
})

describe('decrireEtatAmo — ce que l\'écran dit, selon ce qu\'il sait', () => {
  // ── 1. LE CHARGEMENT NE CONCLUT RIEN
  it('1. pendant la lecture, l\'écran n\'affirme aucune couverture', () => {
    const e = decrireEtatAmo(null, { chargement: true })
    expect(e.nature).toBe(NATURES.CHARGEMENT)
    expect(e.titre).toMatch(/Lecture/i)
    expect(e.montrerTableau).toBe(false)
  })

  // ── 2. ⭐ LA RÈGLE CARDINALE : UNE PANNE N'EST PAS UNE ABSENCE
  it('2. une erreur de lecture ne dit JAMAIS « pas de couverture »', () => {
    const e = decrireEtatAmo(null, { erreur: 'permission denied' })

    expect(e.nature).toBe(NATURES.ERREUR)
    expect(e.ton).toBe('erreur')
    // Ce qu'il faut dire :
    expect(e.explication).toMatch(/Ce n'est pas une absence de couverture/i)
    // Ce qu'il ne faut JAMAIS dire :
    expect(e.titre).not.toMatch(/aucune couverture/i)
    expect(String(e.explication)).not.toMatch(/n'est pas assuré/i)
    // Et le détail technique reste disponible, sans masquer l'essentiel.
    expect(e.detail).toBe('permission denied')
  })

  // ── 3. PAS DE SESSION : ON NE CONNAÎT PAS LA PERSONNE
  it('3. sans session, l\'écran ne conclut rien sur la couverture', () => {
    const e = decrireEtatAmo(null, { sansSession: true })
    expect(e.nature).toBe(NATURES.SANS_SESSION)
    expect(e.titre).toMatch(/Aucune session employé/i)
    expect(e.titre).not.toMatch(/enregistrée/i)
  })

  // ── 4. L'OBLIGATION NON HONORÉE EST UNE ALERTE
  it('4. aucune couverture : c\'est une alerte, pas un état neutre', () => {
    const e = decrireEtatAmo(couverture({
      statut: 'aucune_couverture',
      libelle: 'Aucune couverture enregistrée',
      obligationNonHonoree: true,
      estCouvert: false,
    }))

    expect(e.nature).toBe(NATURES.AUCUNE)
    expect(e.ton).toBe('alerte')
    expect(e.montrerTableau).toBe(false)   // rien à chiffrer
  })

  // ── 5. LE PRIX INCONNU N'EST NI « COUVERT » NI « PAS COUVERT »
  it('5. montant inconnu : attention, et un tableau réduit sans montants', () => {
    const e = decrireEtatAmo(couverture({
      statut: 'montant_non_renseigne',
      libelle: 'Montant non renseigné',
      prixInconnu: true,
      estCouvert: false,
      primeAnnuelle: null,
      partSalarialeMensuelle: null,
    }))

    expect(e.nature).toBe(NATURES.INCONNU)
    expect(e.ton).toBe('attention')
    expect(e.titre).not.toMatch(/aucune couverture/i)
    expect(e.montrerTableau).toBe(true)
  })

  // ── 6. LE CAS NORMAL : VERT ET COMPLET
  it('6. couvert : état vert, tableau complet', () => {
    const e = decrireEtatAmo(couverture())
    expect(e.nature).toBe(NATURES.COUVERT)
    expect(e.ton).toBe('ok')
    expect(e.montrerTableau).toBe(true)
    expect(e.explication).toMatch(/part patronale/i)
  })

  // ── 7. ⭐ UN STATUT INCONNU N'EST JAMAIS RANGÉ DANS « COUVERT »
  it('7. un statut non reconnu n\'est jamais présenté comme rassurant', () => {
    const e = decrireEtatAmo(couverture({
      statut: 'suspendu_pour_impaye',
      statutConnu: false,
      libelle: 'État inconnu : suspendu_pour_impaye',
      estCouvert: false,
    }))

    expect(e.nature).toBe(NATURES.INCONNU)
    expect(e.nature).not.toBe(NATURES.COUVERT)
    expect(e.ton).not.toBe('ok')
    expect(e.titre).toContain('suspendu_pour_impaye')
  })

  // ── 8. L'ORDRE DE PRIORITÉ NE DOIT PAS S'INVERSER
  it('8. une erreur prime sur une couverture pourtant présente', () => {
    // Cas réel : la lecture échoue APRÈS avoir affiché un état précédent.
    const e = decrireEtatAmo(couverture(), { erreur: 'timeout' })
    expect(e.nature).toBe(NATURES.ERREUR)
  })

  // ── 9. AUCUNE SORTIE NE CONTIENT « NaN » OU « UNDEFINED »
  it('9. les libellés ne laissent jamais fuir de valeur technique', () => {
    const cas = [
      decrireEtatAmo(null, { chargement: true }),
      decrireEtatAmo(null, { erreur: 'boom' }),
      decrireEtatAmo(null, { sansSession: true }),
      decrireEtatAmo(couverture()),
      decrireEtatAmo(couverture({ statut: 'aucune_couverture', obligationNonHonoree: true })),
    ]
    for (const e of cas) {
      const texte = `${e.titre || ''} ${e.explication || ''}`
      expect(texte).not.toContain('NaN')
      expect(texte).not.toContain('undefined')
    }
  })
})

it('présente une couverture non établie comme une situation à vérifier, sans conclure à un manquement', () => {
  const etat = decrireEtatAmo({
    statutConnu: true,
    couvertureNonEtablie: true,
    libelle: 'Couverture non établie pour ce mois',
    explication: 'Cela ne prouve pas une absence de couverture.',
    obligationNonHonoree: false,
  })
  expect(etat.nature).toBe(NATURES.INCONNU)
  expect(etat.ton).toBe('attention')
  expect(etat.montrerTableau).toBe(false)
  expect(etat.explication).toMatch(/ne prouve pas/)
})
