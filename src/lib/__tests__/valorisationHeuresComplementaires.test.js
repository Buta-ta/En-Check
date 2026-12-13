import { describe, it, expect } from 'vitest'
import {
  verifierTauxPayable,
  valoriserHeuresComplementaires,
  ligneBulletinHeuresComplementaires,
  RAISONS_HC,
} from '../valorisationHeuresComplementaires'

// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 192 — CE QUI SE PAIE, ET CE QUI NE SE PAIE PAS
// ═══════════════════════════════════════════════════════════════════════════
// Le round 191 a rendu le taux saisissable. Ce fichier vérifie qu'il devient
// un MONTANT — et surtout qu'il n'en devient pas un quand sa preuve manque.
// ═══════════════════════════════════════════════════════════════════════════

const TAUX_OK = {
  taux: 10,
  nature: 'convention',
  source_reference: 'Convention collective interprofessionnelle du 17 mai 2005',
  source_preuve: 'LU',
  article_cite: 'art. 66',
  motif: null,
  date_effet: '2026-01-01',
}

describe('1. Un taux fondé produit un montant', () => {
  it('12 h à 1 500 F, majorées de 10 % → 19 800 F', () => {
    const v = valoriserHeuresComplementaires({ heures: 12, tauxHoraire: 1500, taux: TAUX_OK })
    expect(v.payable).toBe(true)
    //  12 × 1500 × 1,10 = 19 800
    expect(v.montant).toBe(19800)
  })

  it('la source et l’article sortent avec le montant', () => {
    const v = valoriserHeuresComplementaires({ heures: 2, tauxHoraire: 1000, taux: TAUX_OK })
    expect(v.source.reference).toContain('Convention collective')
    expect(v.source.article).toBe('art. 66')
    expect(v.source.dateEffet).toBe('2026-01-01')
  })

  it('la phrase de justification porte le calcul', () => {
    const v = valoriserHeuresComplementaires({ heures: 2, tauxHoraire: 1000, taux: TAUX_OK })
    expect(v.motif).toContain('2 h')
    expect(v.motif).toContain('10 %')
    expect(v.motif).toContain('art. 66')
  })

  it('⚠️ une majoration de 0 % n’est pas zéro franc', () => {
    //  Une convention peut ne prévoir aucune majoration. L'heure vaut alors
    //  le taux horaire plein. Rendre 0 paierait un temps de travail à rien.
    const v = valoriserHeuresComplementaires({
      heures: 3, tauxHoraire: 1000, taux: { ...TAUX_OK, taux: 0 },
    })
    expect(v.payable).toBe(true)
    expect(v.montant).toBe(3000)
  })

  it('un montant est arrondi au franc', () => {
    const v = valoriserHeuresComplementaires({ heures: 1.5, tauxHoraire: 1234.57, taux: TAUX_OK })
    expect(Number.isInteger(v.montant)).toBe(true)
  })
})

describe('2. 🔴 Sans taux, rien n’est versé — et on dit pourquoi', () => {
  it('aucun taux → payable false, raison aucun_taux', () => {
    const v = valoriserHeuresComplementaires({ heures: 10, tauxHoraire: 1500, taux: null })
    expect(v.payable).toBe(false)
    expect(v.montant).toBe(0)
    expect(v.raison).toBe(RAISONS_HC.AUCUN_TAUX)
    expect(v.motif).toContain('non valorisées')
  })

  it('un taux à 0 enregistré en base produit quand même un montant', () => {
    //  ⚠️ Ne pas confondre « pas de taux » (null) et « taux de 0 % » (0).
    const v = valoriserHeuresComplementaires({
      heures: 10, tauxHoraire: 1500, taux: { ...TAUX_OK, taux: 0 },
    })
    expect(v.payable).toBe(true)
  })

  it('un taux nul explicite (null) n’est pas un taux à zéro', () => {
    const v = valoriserHeuresComplementaires({
      heures: 10, tauxHoraire: 1500, taux: { ...TAUX_OK, taux: null },
    })
    expect(v.payable).toBe(false)
    expect(v.raison).toBe(RAISONS_HC.AUCUN_TAUX)
  })

  it('aucune heure → rien, et ce n’est pas une erreur', () => {
    const v = valoriserHeuresComplementaires({ heures: 0, tauxHoraire: 1500, taux: TAUX_OK })
    expect(v.payable).toBe(false)
    expect(v.raison).toBe(RAISONS_HC.HEURES_AUCUNES)
  })

  it('taux horaire inconnu → pas de montant inventé', () => {
    const v = valoriserHeuresComplementaires({ heures: 5, tauxHoraire: null, taux: TAUX_OK })
    expect(v.payable).toBe(false)
    expect(v.raison).toBe(RAISONS_HC.TAUX_HORAIRE_INCONNU)
  })
})

describe('3. 🔴 Un taux écrit mais non fondé ne se verse pas', () => {
  const refus = (surcharge) => {
    const v = valoriserHeuresComplementaires({
      heures: 10, tauxHoraire: 1500, taux: { ...TAUX_OK, ...surcharge },
    })
    expect(v.payable).toBe(false)
    expect(v.montant).toBe(0)
    expect(v.raison).toBe(RAISONS_HC.TAUX_A_VERIFIER)
    return v
  }

  it('source non lue', () => {
    expect(refus({ source_preuve: 'NON_LU' }).motif).toContain('n’a pas été lue')
  })

  it('source lue partiellement : acceptée (c’est une preuve utilisable)', () => {
    const v = valoriserHeuresComplementaires({
      heures: 1, tauxHoraire: 1000, taux: { ...TAUX_OK, source_preuve: 'LU_PARTIELLEMENT' },
    })
    expect(v.payable).toBe(true)
  })

  it('source absente', () => {
    expect(refus({ source_reference: null }).motif).toContain('n’indique pas la source')
  })

  it('article qui ne nomme aucun article', () => {
    expect(refus({ article_cite: 'voir la convention' }).motif).toContain('aucun article')
  })

  it('nature « legale » : la loi ne fixe pas ce taux', () => {
    expect(refus({ nature: 'legale' }).motif).toContain('convention')
  })

  it('décision d’entreprise sans motif', () => {
    const v = refus({ nature: 'entreprise', motif: null })
    expect(v.motif).toContain('motivée')
  })

  it('décision d’entreprise motivée : versée', () => {
    const v = valoriserHeuresComplementaires({
      heures: 2, tauxHoraire: 1000,
      taux: { ...TAUX_OK, nature: 'entreprise', motif: 'Décision du comité du 3 mars 2026' },
    })
    expect(v.payable).toBe(true)
  })

  it('taux hors bornes', () => {
    expect(refus({ taux: 250 }).motif).toContain('bornes')
  })

  it('⚠️ la ligne refusée est RENDUE : l’écran doit montrer ce qui a été saisi', () => {
    const v = refus({ source_preuve: 'NON_LU' })
    expect(v.ligne).toBeTruthy()
    expect(v.ligne.source_preuve).toBe('NON_LU')
  })
})

describe('4. Le bulletin ne porte pas de ligne à zéro franc', () => {
  it('une valorisation payable donne une ligne', () => {
    const v = valoriserHeuresComplementaires({ heures: 4, tauxHoraire: 1000, taux: TAUX_OK })
    const l = ligneBulletinHeuresComplementaires(v)
    expect(l).toBeTruthy()
    expect(l.code).toBe('heures_complementaires')
    expect(l.amount).toBe(4400)
    expect(l.hours).toBe(4)
  })

  it('🔴 non payable → AUCUNE ligne, pas une ligne à 0', () => {
    const v = valoriserHeuresComplementaires({ heures: 4, tauxHoraire: 1000, taux: null })
    expect(ligneBulletinHeuresComplementaires(v)).toBeNull()
  })

  it('⚠️ l’origine n’est ni « plancher_pays » ni « defaut_produit »', () => {
    //  Un contrôleur qui lit « plancher_pays » croit à un taux légal. Ce
    //  taux-ci est conventionnel : il doit être nommé comme tel.
    const v = valoriserHeuresComplementaires({ heures: 1, tauxHoraire: 1000, taux: TAUX_OK })
    const l = ligneBulletinHeuresComplementaires(v)
    expect(l.source_taux.origine).toBe('convention_saisie')
    expect(l.source_taux.preuve).toBe('LU')
  })
})

describe('5. verifierTauxPayable — la recevabilité seule', () => {
  it('un taux complet et lu est recevable', () => {
    expect(verifierTauxPayable(TAUX_OK).ok).toBe(true)
  })

  it('⚠️ une ligne « 0 % » est recevable : c’est un taux, pas une absence', () => {
    const r = verifierTauxPayable({ ...TAUX_OK, taux: 0 })
    expect(r.ok).toBe(true)
  })

  it('⚠️ une chaîne vide n’est PAS 0 %', () => {
    //  `Number('') === 0`. Sans ce garde, une valeur vide deviendrait une
    //  majoration nulle, versée au taux horaire nu.
    const r = verifierTauxPayable({ ...TAUX_OK, taux: '' })
    expect(r.ok).toBe(false)
    expect(r.raison).toBe(RAISONS_HC.AUCUN_TAUX)
  })
})

describe('6. ⚖️ R7 — l’âge de la preuve du taux accompagne le montant', () => {
  const REF = '2026-10-24'

  it('un taux fondé sur un texte lu récemment est « frais »', () => {
    const v = valoriserHeuresComplementaires({
      heures: 2, tauxHoraire: 1000, dateReference: REF,
      taux: { ...TAUX_OK, source_lu_le: '2026-09-01' },
    })
    expect(v.fraicheurPreuve.ton).toBe('frais')
  })

  it('🔴 un texte lu il y a deux ans est SIGNALÉ — et le montant reste dû', () => {
    const v = valoriserHeuresComplementaires({
      heures: 2, tauxHoraire: 1000, dateReference: REF,
      taux: { ...TAUX_OK, source_lu_le: '2024-01-01' },
    })
    //  ⚠️ Le droit ne périme pas : on paie, et on dit que le texte est vieux.
    expect(v.payable).toBe(true)
    expect(v.montant).toBe(2200)
    expect(v.fraicheurPreuve.ton).toBe('ancien')
  })

  it('⚠️ sans date de lecture, l’âge est INCONNU — pas « frais »', () => {
    const v = valoriserHeuresComplementaires({
      heures: 1, tauxHoraire: 1000, dateReference: REF,
      taux: { ...TAUX_OK, source_lu_le: null },
    })
    expect(v.fraicheurPreuve.ton).toBe('inconnu')
    expect(v.payable).toBe(true)
  })

  it('l’âge ne conditionne pas le versement : une source ancienne se paie', () => {
    const ancien = valoriserHeuresComplementaires({
      heures: 1, tauxHoraire: 1000, dateReference: REF,
      taux: { ...TAUX_OK, source_lu_le: '2019-01-01' },
    })
    expect(ancien.payable).toBe(true)
  })
})
