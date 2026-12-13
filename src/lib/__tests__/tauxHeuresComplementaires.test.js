// src/lib/__tests__/tauxHeuresComplementaires.test.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 191 — LE TAUX DES HEURES COMPLÉMENTAIRES, ET SES REFUS
// ═══════════════════════════════════════════════════════════════════════════
// La ligne rouge de R5 tenait en une phrase : « aucun taux n'est inventé ».
// Ce module est ce qui permet de tenir cette phrase tout en autorisant un
// taux — à condition qu'il soit fondé, daté, motivé.
//
// Les tests portent donc surtout sur les REFUS. C'est le refus qui protège.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import {
  validerTauxComplementaires, tauxApplicable, REFUS_TAUX, NATURES_TAUX,
} from '../tauxHeuresComplementaires'

const CONVENTION = {
  reference: 'Convention collective interprofessionnelle du Bénin du 17 mai 2005',
  preuve: 'LU',
  nature: 'CONVENTION',
  lu_le: '2026-02-01',
  url: 'https://exemple.invalid/cct.pdf',
}

const OK = {
  valeur: 10,
  nature: 'convention',
  source: CONVENTION,
  article: 'art. 66',
  dateEffet: '2026-01-01',
}

describe('1. ⭐ Une convention de branche fonde le taux', () => {
  it('accepte un taux fondé, daté et cité', () => {
    const r = validerTauxComplementaires(OK)
    expect(r.ok).toBe(true)
    expect(r.valeur).toBe(10)
    expect(r.motif).toContain('Convention collective')
    expect(r.motif).toContain('art. 66')
  })

  it('accepte 25 %, la borne n’est pas un jugement de droit', () => {
    expect(validerTauxComplementaires({ ...OK, valeur: 25 }).ok).toBe(true)
  })
})

describe('2. 🔴 Aucun taux ne peut être déclaré « légal »', () => {
  it('la nature « legale » est refusée, avec la raison', () => {
    const r = validerTauxComplementaires({ ...OK, nature: 'legale' })
    expect(r.ok).toBe(false)
    expect(r.refus).toBe(REFUS_TAUX.LOI_NE_FIXE_PAS)
    expect(r.motif).toContain('Aucun texte national béninois')
    expect(r.motif).toContain('convention collective')
  })

  it('⚠️ et le motif ne propose AUCUN pourcentage de remplacement', () => {
    //  Un refus qui dirait « utilisez plutôt 10 % » serait le défaut qu'on
    //  essaie d'empêcher, déguisé en conseil.
    const r = validerTauxComplementaires({ ...OK, nature: 'legale' })
    expect(r.motif).not.toMatch(/\b(10|25|50)\s*%/)
  })
})

describe('3. Les refus, un par un', () => {
  it('sans taux → « aucun_taux », et ce n’est pas une erreur', () => {
    const r = validerTauxComplementaires({ valeur: null })
    expect(r.refus).toBe(REFUS_TAUX.AUCUN)
    //  ⚠️ L'état par défaut n'est pas une faute : c'est l'état du droit.
    expect(r.motif).toContain('comptées et non valorisées')
  })

  it('sans source → refusé', () => {
    const r = validerTauxComplementaires({ ...OK, source: null })
    expect(r.refus).toBe(REFUS_TAUX.SOURCE_ABSENTE)
  })

  it('source NON_LU → refusée', () => {
    const r = validerTauxComplementaires({ ...OK, source: { ...CONVENTION, preuve: 'NON_LU' } })
    expect(r.refus).toBe(REFUS_TAUX.SOURCE_NON_LUE)
    expect(r.motif).toContain('n’a pas été lu')
  })

  it('source RESUME_SEULEMENT → refusée', () => {
    const r = validerTauxComplementaires({ ...OK, source: { ...CONVENTION, preuve: 'RESUME_SEULEMENT' } })
    expect(r.refus).toBe(REFUS_TAUX.SOURCE_NON_LUE)
  })

  it('sans article → refusé', () => {
    const r = validerTauxComplementaires({ ...OK, article: '   ' })
    expect(r.refus).toBe(REFUS_TAUX.ARTICLE_ABSENT)
    expect(r.motif).toContain('n’est pas opposable')
  })

  //  🔴 ROUND 191 — l'écran disait « bon », la base disait non.
  it('🔴 « voir la convention » n’identifie aucun article → refusé', () => {
    const r = validerTauxComplementaires({ ...OK, article: 'voir la convention' })
    expect(r.refus).toBe(REFUS_TAUX.ARTICLE_ABSENT)
    expect(r.motif).toContain('n’identifie aucun article')
  })

  it('« article 12 » et « art. 66 » passent, comme en base', () => {
    expect(validerTauxComplementaires({ ...OK, article: 'article 12' }).ok).toBe(true)
    expect(validerTauxComplementaires({ ...OK, article: 'art.66' }).ok).toBe(true)
    expect(validerTauxComplementaires({ ...OK, article: 'Art. 147' }).ok).toBe(true)
  })

  it('sans date d’effet → refusé', () => {
    const r = validerTauxComplementaires({ ...OK, dateEffet: null })
    expect(r.refus).toBe(REFUS_TAUX.DATE_ABSENTE)
  })

  it('une date mal formée est refusée', () => {
    const r = validerTauxComplementaires({ ...OK, dateEffet: 'janvier 2026' })
    expect(r.refus).toBe(REFUS_TAUX.DATE_ABSENTE)
  })

  it('nature inconnue ou absente → refusée', () => {
    expect(validerTauxComplementaires({ ...OK, nature: null }).refus).toBe(REFUS_TAUX.NATURE_INCONNUE)
    expect(validerTauxComplementaires({ ...OK, nature: 'coutume' }).refus).toBe(REFUS_TAUX.NATURE_INCONNUE)
  })
})

describe('4. Les bornes attrapent la faute de frappe, pas le droit', () => {
  it('un taux négatif est refusé', () => {
    expect(validerTauxComplementaires({ ...OK, valeur: -5 }).refus).toBe(REFUS_TAUX.VALEUR_HORS_BORNES)
  })

  it('un taux à 250 % est refusé', () => {
    expect(validerTauxComplementaires({ ...OK, valeur: 250 }).refus).toBe(REFUS_TAUX.VALEUR_HORS_BORNES)
  })

  it('⚠️ 120 jours... pardon : 120 % n’est PAS refusé — c’est un taux, pas une durée', () => {
    //  La borne haute est 200 par prudence de saisie. 120 % reste un taux
    //  possible dans certaines conventions, et le produit n'a pas à en juger.
    expect(validerTauxComplementaires({ ...OK, valeur: 120 }).ok).toBe(true)
  })
})

describe('5. Une décision d’entreprise doit être MOTIVÉE', () => {
  it('sans motif → refusée', () => {
    const r = validerTauxComplementaires({
      ...OK, nature: 'entreprise',
      source: { ...CONVENTION, nature: 'PRATIQUE_ORGANISME' },
    })
    expect(r.refus).toBe(REFUS_TAUX.MOTIF_ABSENT)
    expect(r.motif).toContain('faute de frappe')
  })

  it('avec un motif court → refusée', () => {
    const r = validerTauxComplementaires({
      ...OK, nature: 'entreprise', motif: 'ok',
      source: { ...CONVENTION, nature: 'PRATIQUE_ORGANISME' },
    })
    expect(r.refus).toBe(REFUS_TAUX.MOTIF_ABSENT)
  })

  it('avec un motif suffisant → acceptée', () => {
    const r = validerTauxComplementaires({
      ...OK, nature: 'entreprise',
      motif: 'Décision du comité de direction du 3 mars, faute de convention de branche',
      source: { ...CONVENTION, nature: 'PRATIQUE_ORGANISME' },
    })
    expect(r.ok).toBe(true)
    expect(r.motif).toContain('l’entreprise')
  })

  it('⚠️ une CONVENTION n’a pas besoin de motif — elle s’applique parce qu’elle existe', () => {
    const r = validerTauxComplementaires({ ...OK, motif: null })
    expect(r.ok).toBe(true)
  })
})

describe('6. Le taux applicable suit la date, pas la date de saisie', () => {
  const historique = [
    { valeur: 10, dateEffet: '2026-01-01', motif: 'premier taux conventionnel' },
    { valeur: 15, dateEffet: '2026-09-01', motif: 'avenant de septembre' },
  ]

  it('un bulletin de mars prend le taux de janvier', () => {
    const t = tauxApplicable({ historique, date: '2026-03-15' })
    expect(t.valeur).toBe(10)
  })

  it('un bulletin d’octobre prend le taux de septembre', () => {
    const t = tauxApplicable({ historique, date: '2026-10-15' })
    expect(t.valeur).toBe(15)
  })

  it('⚠️ la saisie la plus RÉCENTE ne gagne pas si sa date est future', () => {
    const futur = [{ valeur: 20, dateEffet: '2027-01-01' }]
    const t = tauxApplicable({ historique: futur, date: '2026-03-15' })
    expect(t.valeur).toBeNull()
    expect(t.motif).toContain('comptées et non valorisées')
  })

  it('sans historique, aucun taux — et ce n’est pas zéro', () => {
    const t = tauxApplicable({ historique: [], date: '2026-03-15' })
    expect(t.valeur).toBeNull()
    expect(t.valeur).not.toBe(0)
  })
})

describe('7. La convention est la voie normale — l’entreprise est le repli', () => {
  it('les deux natures admises sont exactement ces deux-là', () => {
    expect(Object.values(NATURES_TAUX).sort()).toEqual(['convention', 'entreprise'])
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 195 (A + C) — LA MARCHE 5 DEVIENT RÉELLE
// ═══════════════════════════════════════════════════════════════════════════
// ⚠️ CE QUI ÉTAIT FAUX : le produit promettait « l'entreprise fixe sa règle »
//    et exigeait d'elle un article — qu'il n'existe pas quand il n'y a ni loi
//    ni convention. L'entreprise inventait donc un article, et le produit
//    enregistrait une preuve fausse.
// ⚠️ CE QUI NE CHANGE PAS : la convention garde TOUTES ses exigences.
describe('8. Une décision d’entreprise n’a pas d’article à inventer', () => {
  const ENTREPRISE = {
    valeur: 12,
    nature: 'entreprise',
    article: null,
    source: null,
    motif: 'Aucune convention de branche applicable : taux retenu par l’employeur.',
    dateEffet: '2026-01-01',
  }

  it('🔴 elle s’enregistre SANS article et SANS source', () => {
    const r = validerTauxComplementaires(ENTREPRISE)
    expect(r.ok).toBe(true)
    expect(r.valeur).toBe(12)
  })

  it('⚠️ le motif reste exigé — c’est lui qui la distingue d’une faute de frappe', () => {
    const r = validerTauxComplementaires({ ...ENTREPRISE, motif: 'court' })
    expect(r.ok).toBe(false)
    expect(r.refus).toBe(REFUS_TAUX.MOTIF_ABSENT)
  })

  it('⚠️ la date reste exigée — sans elle, aucun recalcul n’est justifiable', () => {
    const r = validerTauxComplementaires({ ...ENTREPRISE, dateEffet: null })
    expect(r.ok).toBe(false)
    expect(r.refus).toBe(REFUS_TAUX.DATE_ABSENTE)
  })

  it('⚠️ elle ne peut PAS prétendre n’avoir rien lu', () => {
    const r = validerTauxComplementaires({
      ...ENTREPRISE, source: { reference: 'x', preuve: 'NON_LU' },
    })
    expect(r.ok).toBe(false)
    expect(r.refus).toBe(REFUS_TAUX.SOURCE_NON_LUE)
  })

  it('un article fourni quand même doit nommer un article', () => {
    const r = validerTauxComplementaires({ ...ENTREPRISE, article: 'voir la convention' })
    expect(r.ok).toBe(false)
    expect(r.refus).toBe(REFUS_TAUX.ARTICLE_ABSENT)
  })
})

describe('9. 🔴 La convention ne cède RIEN', () => {
  const CONVENTION = {
    valeur: 15,
    nature: 'convention',
    source: { reference: 'Convention de branche X', preuve: 'LU', nature: 'CONVENTION' },
    article: 'art. 12',
    dateEffet: '2026-01-01',
  }

  it('sans article, une convention est refusée', () => {
    const r = validerTauxComplementaires({ ...CONVENTION, article: null })
    expect(r.ok).toBe(false)
    expect(r.refus).toBe(REFUS_TAUX.ARTICLE_ABSENT)
  })

  it('sans source, une convention est refusée', () => {
    const r = validerTauxComplementaires({ ...CONVENTION, source: null })
    expect(r.ok).toBe(false)
    expect(r.refus).toBe(REFUS_TAUX.SOURCE_ABSENTE)
  })

  it('une source non lue ne fonde pas une convention', () => {
    const r = validerTauxComplementaires({
      ...CONVENTION, source: { ...CONVENTION.source, preuve: 'RESUME_SEULEMENT' },
    })
    expect(r.ok).toBe(false)
    expect(r.refus).toBe(REFUS_TAUX.SOURCE_NON_LUE)
  })
})

describe('10. 🔴 L’origine est une trace de marché, jamais une autorité', () => {
  const BASE = {
    valeur: 10,
    nature: 'entreprise',
    motif: 'Aucune loi ni convention : valeur retenue par l’employeur.',
    dateEffet: '2026-01-01',
  }

  it('une valeur inspirée s’enregistre, et DIT d’où elle vient', () => {
    const r = validerTauxComplementaires({
      ...BASE, origine: 'pratique française : 10 % de majoration',
    })
    expect(r.ok).toBe(true)
    expect(r.motif).toContain('inspiré de')
    expect(r.motif).toContain('non opposable')
  })

  it('🔴 une origine ne peut pas accompagner une convention', () => {
    const r = validerTauxComplementaires({
      ...BASE,
      nature: 'convention',
      article: 'art. 12',
      source: { reference: 'Convention X', preuve: 'LU', nature: 'CONVENTION' },
      origine: 'pratique française',
    })
    expect(r.ok).toBe(false)
    expect(r.refus).toBe(REFUS_TAUX.ORIGINE_NON_ENTREPRISE)
  })

  it('🔴 ni une source de nature légale, même portée par une entreprise', () => {
    //  ⚠️ Sinon « inspiré de la pratique française » pourrait se coller à une
    //     ligne qui prétend citer une loi — la règle fictive déguisée.
    const r = validerTauxComplementaires({
      ...BASE,
      source: { reference: 'loi 98-004', preuve: 'LU', nature: 'LOI' },
      origine: 'pratique française',
    })
    expect(r.ok).toBe(false)
    expect(r.refus).toBe(REFUS_TAUX.ORIGINE_NON_ENTREPRISE)
  })

  it('une origine vide ne déclenche rien', () => {
    const r = validerTauxComplementaires({ ...BASE, origine: '   ' })
    expect(r.ok).toBe(true)
    expect(r.motif).not.toContain('inspiré de')
  })
})
