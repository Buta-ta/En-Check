// src/lib/__tests__/rappelCloturePaie.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 ROUND 187 — LA SEMAINE À CHEVAL, L'ARTICLE 222, ET LE RAPPEL
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import {
  INTERPRETATION,
  bornesDuMois,
  moisSuivant,
  dateLimiteDePaiement,
  controlerJourDePaiement,
  decouperLeMois,
  calculerRappel,
  etatDeCloture,
  diagnosticJourDePaiement,
} from '../rappelCloturePaie'

describe('bornesDuMois', () => {
  it('rend le premier et le dernier jour', () => {
    expect(bornesDuMois('2026-12')).toEqual({ debut: '2026-12-01', fin: '2026-12-31' })
  })

  it('gère février d’une année bissextile', () => {
    expect(bornesDuMois('2028-02')).toEqual({ debut: '2028-02-01', fin: '2028-02-29' })
    expect(bornesDuMois('2026-02')).toEqual({ debut: '2026-02-01', fin: '2026-02-28' })
  })

  it('gère avril, qui compte trente jours', () => {
    expect(bornesDuMois('2026-06')).toEqual({ debut: '2026-06-01', fin: '2026-06-30' })
  })

  it('refuse un mois illisible plutôt que d’en inventer un', () => {
    expect(bornesDuMois('2026-13')).toBeNull()
    expect(bornesDuMois('2026-00')).toBeNull()
    expect(bornesDuMois('décembre')).toBeNull()
    expect(bornesDuMois(null)).toBeNull()
  })
})

describe('moisSuivant', () => {
  it('avance d’un mois', () => {
    expect(moisSuivant('2026-06')).toBe('2026-07')
  })

  it('franchit décembre', () => {
    expect(moisSuivant('2026-12')).toBe('2027-01')
  })
})

/*  ═══════════════════════════════════════════════════════════════════════════
    ⚖️ L'ARTICLE 222 — LE CŒUR DU ROUND.
    « Les paiements mensuels doivent être effectués au plus tard huit jours
      après la fin du mois de travail qui donne droit au salaire. »
    ═══════════════════════════════════════════════════════════════════════════ */
describe('dateLimiteDePaiement — article 222', () => {
  it('juin 2026 : dernier jour de paiement le 8 juillet', () => {
    const l = dateLimiteDePaiement('2026-06')
    expect(l.finDuMois).toBe('2026-06-30')
    expect(l.dernierJour).toBe('2026-07-08')
    expect(l.article).toBe('art. 222')
  })

  it('décembre : le délai traverse l’année', () => {
    expect(dateLimiteDePaiement('2026-12').dernierJour).toBe('2027-01-08')
  })

  it('février 2026 : le 28 + 8 jours = 8 mars', () => {
    expect(dateLimiteDePaiement('2026-02').dernierJour).toBe('2026-03-08')
  })
})

describe('controlerJourDePaiement', () => {
  it('le 28 du mois travaillé est conforme — en avance, même', () => {
    const c = controlerJourDePaiement({ jourDuMois: 28, mois: '2026-06' })
    expect(c.payeLe).toBe('2026-06-28')
    expect(c.conforme).toBe(true)
  })

  it('le 5 du mois suivant est conforme', () => {
    const c = controlerJourDePaiement({ jourDuMois: 5, moisSuivant: true, mois: '2026-06' })
    expect(c.payeLe).toBe('2026-07-05')
    expect(c.conforme).toBe(true)
  })

  it('le 8 du mois suivant est le dernier jour permis', () => {
    const c = controlerJourDePaiement({ jourDuMois: 8, moisSuivant: true, mois: '2026-06' })
    expect(c.payeLe).toBe('2026-07-08')
    expect(c.conforme).toBe(true)
  })

  it('le 9 du mois suivant est HORS DÉLAI — et le motif le dit', () => {
    //  ⚠️ C'est le cas qui déclenche l'avertissement à l'écran. Une entreprise
    //     qui paie « le 15 » est hors la loi de sept jours, et rien ne le lui
    //     disait jusqu'ici.
    const c = controlerJourDePaiement({ jourDuMois: 15, moisSuivant: true, mois: '2026-06' })
    expect(c.conforme).toBe(false)
    expect(c.motif).toContain('2026-07-08')
    expect(c.motif).toContain('art. 222')
  })

  it('le 31 dans un mois de 30 jours est ramené au 30, et c’est DIT', () => {
    const c = controlerJourDePaiement({ jourDuMois: 31, mois: '2026-06' })
    expect(c.payeLe).toBe('2026-06-30')
    expect(c.jourAjuste).toBe(true)
  })

  it('le 31 en février tombe au 28, sans erreur', () => {
    const c = controlerJourDePaiement({ jourDuMois: 31, mois: '2026-02' })
    expect(c.payeLe).toBe('2026-02-28')
    expect(c.jourAjuste).toBe(true)
  })

  it('un jour hors bornes ne produit aucun contrôle', () => {
    expect(controlerJourDePaiement({ jourDuMois: 0 })).toBeNull()
    expect(controlerJourDePaiement({ jourDuMois: 32 })).toBeNull()
    expect(controlerJourDePaiement({ jourDuMois: 'abc' })).toBeNull()
  })
})

/*  ═══════════════════════════════════════════════════════════════════════════
    LA SEMAINE À CHEVAL — juin 2026, le vrai cas.
    Le lundi 29 juin ouvre une semaine qui finit le dimanche 5 juillet.
    ═══════════════════════════════════════════════════════════════════════════ */
const JUIN = [
  { dateStr: '2026-06-24', totalSeconds: 8 * 3600 },
  { dateStr: '2026-06-25', totalSeconds: 8 * 3600 },
  { dateStr: '2026-06-26', totalSeconds: 8 * 3600 },
  // semaine du 29/06 — à cheval
  { dateStr: '2026-06-29', totalSeconds: 9 * 3600 },
  { dateStr: '2026-06-30', totalSeconds: 9 * 3600 },
  { dateStr: '2026-07-01', totalSeconds: 7 * 3600 },
  { dateStr: '2026-07-02', totalSeconds: 7 * 3600 },
  { dateStr: '2026-07-03', totalSeconds: 7 * 3600 },
]

const sommer = ({ jours }) => ({
  heuresSupp: jours.reduce((a, j) => a + (j.totalSeconds || 0), 0) / 3600,
})

describe('decouperLeMois — juin 2026', () => {
  it('trouve la semaine à cheval et la nomme', () => {
    const d = decouperLeMois({ jours: JUIN, mois: '2026-06', calculerSemaine: sommer })
    expect(d.semainesACheval).toHaveLength(1)
    expect(d.semainesACheval[0].lundi).toBe('2026-06-29')
    expect(d.semainesACheval[0].dimanche).toBe('2026-07-05')
  })

  it('les jours de juin de cette semaine sont PAYÉS, pas écartés', () => {
    //  ⚠️ Article 209 : le travail fourni se paie. On ne retire jamais une
    //     journée parce qu'elle appartient à une semaine inachevée.
    const d = decouperLeMois({ jours: JUIN, mois: '2026-06', calculerSemaine: sommer })
    expect(d.joursDuMois.map((j) => j.dateStr)).toContain('2026-06-29')
    expect(d.joursDuMois.map((j) => j.dateStr)).toContain('2026-06-30')
  })

  it('les jours de juillet sont signalés comme hors du mois', () => {
    const d = decouperLeMois({ jours: JUIN, mois: '2026-06', calculerSemaine: sommer })
    const cheval = d.semainesACheval[0]
    expect(cheval.joursHorsMois.sort()).toEqual(['2026-07-01', '2026-07-02', '2026-07-03'])
    expect(cheval.joursDansLeMois.sort()).toEqual(['2026-06-29', '2026-06-30'])
  })

  it('la semaine complète et la semaine partielle sont TOUTES DEUX rendues', () => {
    //  ⚠️ C'est la matière du rappel : le mois prochain compare ce qui a été
    //     payé au titre du provisoire et ce que la semaine entière a produit.
    const d = decouperLeMois({ jours: JUIN, mois: '2026-06', calculerSemaine: sommer })
    const cheval = d.semainesACheval[0]
    expect(cheval.heuresSuppPartielle).toBe(18) // 9 + 9, juin seulement
    expect(cheval.heuresSuppComplete).toBe(39) // 18 (juin) + 7 + 7 + 7 (juillet)
    expect(cheval.calculable).toBe(false)
  })

  it('un mois sans semaine à cheval se déclare complet', () => {
    const fevrier = [
      { dateStr: '2026-02-02', totalSeconds: 3600 },
      { dateStr: '2026-02-03', totalSeconds: 3600 },
    ]
    const d = decouperLeMois({ jours: fevrier, mois: '2026-02', calculerSemaine: sommer })
    expect(d.complet).toBe(true)
    expect(d.semainesACheval).toHaveLength(0)
  })

  it('porte la mention d’interprétation', () => {
    const d = decouperLeMois({ jours: JUIN, mois: '2026-06', calculerSemaine: sommer })
    expect(d.interpretation).toBe(INTERPRETATION)
  })

  it('un mois illisible rend null', () => {
    expect(decouperLeMois({ jours: JUIN, mois: 'n’importe quoi' })).toBeNull()
  })
})

describe('calculerRappel', () => {
  const semaine = {
    lundi: '2026-06-29',
    dimanche: '2026-07-05',
    heuresSuppComplete: 39,
  }

  it('la semaine a produit 39 h : le rappel est la différence', () => {
    const r = calculerRappel({ semaine, dejaPaye: 18 })
    expect(r.difference).toBe(21)
    expect(r.nature).toBe('rappel')
    expect(r.aVerser).toBe(true)
  })

  it('rien n’a été payé : tout est rappel', () => {
    const r = calculerRappel({ semaine, dejaPaye: 0 })
    expect(r.difference).toBe(39)
  })

  it('tout a été payé : le solde est nul, il n’y a pas de ligne à écrire', () => {
    const r = calculerRappel({ semaine, dejaPaye: 39 })
    expect(r.difference).toBe(0)
    expect(r.nature).toBe('solde')
    expect(r.aVerser).toBe(false)
  })

  it('une différence NÉGATIVE est une RETENUE, pas un rappel', () => {
    //  ⚠️ Le provisoire a payé plus que la semaine ne le justifiait. Ce n'est
    //     pas la même chose qu'un rappel, et ça n'obéit pas au même régime :
    //     le produit le nomme, il ne le fond pas dans le total.
    const r = calculerRappel({ semaine, dejaPaye: 45 })
    //  39 - 45 = -6 : le provisoire a payé six heures de trop.
    expect(r.difference).toBe(-6)
    expect(r.nature).toBe('retenue')
    expect(r.aVerser).toBe(false)
  })

  it('sans semaine, aucun rappel — et ce n’est pas zéro', () => {
    expect(calculerRappel({ semaine: null })).toBeNull()
  })

  it('sans heures complètes calculables, aucun rappel', () => {
    expect(calculerRappel({ semaine: { lundi: '2026-06-29' } })).toBeNull()
  })
})

describe('etatDeCloture', () => {
  it('une semaine en attente rend le bulletin PROVISOIRE', () => {
    const d = decouperLeMois({ jours: JUIN, mois: '2026-06', calculerSemaine: sommer })
    const e = etatDeCloture({ decoupage: d })
    expect(e.etat).toBe('provisoire')
    expect(e.semainesEnAttente).toHaveLength(1)
    expect(e.motif).toContain('sera soldé')
  })

  it('aucune semaine en attente rend le bulletin DÉFINITIF', () => {
    const d = decouperLeMois({
      jours: [{ dateStr: '2026-02-02', totalSeconds: 3600 }],
      mois: '2026-02',
      calculerSemaine: sommer,
    })
    expect(etatDeCloture({ decoupage: d }).etat).toBe('complet')
  })

  it('sans découpage, l’état est INCONNU — pas complet', () => {
    //  ⚠️ La distinction est le cœur du fichier : « je ne sais pas » ne doit
    //     jamais s'afficher comme « c'est bon ».
    const e = etatDeCloture({ decoupage: null })
    expect(e.etat).toBe('inconnu')
  })
})

describe('INTERPRETATION — la mention que le produit doit porter', () => {
  it('dit que ce n’est pas un texte', () => {
    expect(INTERPRETATION).toContain('interprétation')
    expect(INTERPRETATION).toContain('pas un texte')
  })

  it('cite les deux articles en conflit', () => {
    expect(INTERPRETATION).toContain('147')
    expect(INTERPRETATION).toContain('222')
  })
})

/*  ═══════════════════════════════════════════════════════════════════════════
    🚧 LE DIAGNOSTIC D'ÉCRAN — « le 15 » n'est pas « le 5 ».
    ═══════════════════════════════════════════════════════════════════════════ */
describe('diagnosticJourDePaiement', () => {
  it('le 5 : aucune alerte, les deux lectures sont conformes', () => {
    const d = diagnosticJourDePaiement({ jourDuMois: 5, mois: '2026-06' })
    expect(d.alerte).toBeNull()
    expect(d.conformeDansLeMois).toBe(true)
    expect(d.conformeDansLeMoisSuivant).toBe(true)
    expect(d.explication).toContain('2026-07-08')
  })

  it('le 8 : dernière journée sans alerte — c’est le dernier jour permis', () => {
    expect(diagnosticJourDePaiement({ jourDuMois: 8, mois: '2026-06' }).alerte).toBeNull()
  })

  it('le 9 : ALERTE AMBIGUË — conforme dans le mois, hors délai le mois suivant', () => {
    //  ⚠️ C'est le cas piégeux : le produit ne sait pas de quel mois parle le
    //     champ. Il prévient sans accuser, et dit quelle lecture passe.
    const d = diagnosticJourDePaiement({ jourDuMois: 9, mois: '2026-06' })
    expect(d.alerte).toBe('ambigu')
    expect(d.conformeDansLeMois).toBe(true)
    expect(d.conformeDansLeMoisSuivant).toBe(false)
    expect(d.explication).toContain('ne peut pas trancher')
  })

  it('le 15 : le cas réel, hors délai si le jour désigne le mois suivant', () => {
    const d = diagnosticJourDePaiement({ jourDuMois: 15, mois: '2026-06' })
    expect(d.alerte).toBe('ambigu')
    expect(d.payeLeDansLeMoisSuivant).toBe('2026-07-15')
    expect(d.limite).toBe('2026-07-08')
  })

  it('le 28 : conforme dans le mois, hors délai le mois suivant', () => {
    //  ⚠️ Le défaut du produit est 28. Il n'est PAS illégal : il l'est
    //     seulement si l'entreprise l'applique au mois suivant. D'où l'alerte
    //     ambiguë plutôt qu'un refus — on ne peut pas savoir.
    const d = diagnosticJourDePaiement({ jourDuMois: 28, mois: '2026-06' })
    expect(d.alerte).toBe('ambigu')
    expect(d.conformeDansLeMois).toBe(true)
  })

  it('février ne rend jamais une date que le calendrier n’a pas', () => {
    const d = diagnosticJourDePaiement({ jourDuMois: 31, mois: '2026-02' })
    expect(d.payeLeDansLeMois).toBe('2026-02-28')
    expect(d.jourAjuste).toBe(true)
  })

  it('le mois de décembre franchit l’année', () => {
    const d = diagnosticJourDePaiement({ jourDuMois: 5, mois: '2026-12' })
    expect(d.limite).toBe('2027-01-08')
    expect(d.payeLeDansLeMoisSuivant).toBe('2027-01-05')
    expect(d.alerte).toBeNull()
  })

  it('un jour illisible ne produit rien', () => {
    expect(diagnosticJourDePaiement({ jourDuMois: 0 })).toBeNull()
    expect(diagnosticJourDePaiement({ jourDuMois: 32 })).toBeNull()
    expect(diagnosticJourDePaiement({ jourDuMois: '' })).toBeNull()
  })

  it('l’explication cite toujours l’article', () => {
    for (const jour of [3, 9, 31]) {
      const d = diagnosticJourDePaiement({ jourDuMois: jour, mois: '2026-06' })
      expect(d.article).toBe('art. 222')
    }
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 🔴 ROUND 198 — UNE DETTE NON CHIFFRÉE INTERDIT LE MOT « DÉFINITIF »
// ═══════════════════════════════════════════════════════════════════════════
// ⚠️ Ces tests ne vérifient pas un calcul : ils vérifient qu'un bulletin ne
//    peut plus se déclarer soldé en laissant derrière lui des heures dues.
describe('etatDeCloture — la dette d’heures complémentaires', () => {
  const MOIS_SIMPLE = {
    jours: [{ dateStr: '2026-02-02', totalSeconds: 3600 }],
    mois: '2026-02',
    calculerSemaine: sommer,
  }

  it('⚠️ sans dette, le bulletin reste DÉFINITIF — le comportement d’avant est intact', () => {
    const d = decouperLeMois(MOIS_SIMPLE)
    expect(etatDeCloture({ decoupage: d }).etat).toBe('complet')
    expect(etatDeCloture({ decoupage: d, dette: null }).etat).toBe('complet')
  })

  it('⚠️ avec une dette, il devient PROVISOIRE — même sans semaine à cheval', () => {
    //  C'est LE défaut du round 197 : aucune semaine ne débordait, donc le
    //  bulletin se disait « définitif » alors que des heures restaient dues.
    const d = decouperLeMois(MOIS_SIMPLE)
    const e = etatDeCloture({ decoupage: d, dette: { heuresEnAttente: 7 } })
    expect(e.etat).toBe('provisoire')
    expect(e.heuresEnAttente).toBe(7)
  })

  it('le motif dit combien d’heures restent, et qu’elles sont dues', () => {
    const d = decouperLeMois(MOIS_SIMPLE)
    const e = etatDeCloture({ decoupage: d, dette: { heuresEnAttente: 7 } })
    expect(e.motif).toContain('7 h')
    expect(e.motif).toMatch(/restent à valoriser/i)
    expect(e.motif).toMatch(/dues/i)
    expect(e.motif).toMatch(/pas un solde/i)
  })

  it('la cause est nommée : ce n’est pas une semaine à cheval', () => {
    const d = decouperLeMois(MOIS_SIMPLE)
    const e = etatDeCloture({ decoupage: d, dette: { heuresEnAttente: 7 } })
    expect(e.causeProvisoire).toBe('heures_complementaires_non_valorisees')
    expect(e.semainesEnAttente).toEqual([])
  })

  it('⚠️ le mot « définitif » disparaît du motif', () => {
    const d = decouperLeMois(MOIS_SIMPLE)
    const e = etatDeCloture({ decoupage: d, dette: { heuresEnAttente: 3 } })
    expect(e.motif).not.toMatch(/définitif/i)
  })

  it('une valorisation `payable: false` est lue sans adaptation', () => {
    //  ⚠️ On accepte les DEUX formes : les heures en clair, ou la valorisation.
    //     L'appelant ne doit pas avoir à connaître le vocabulaire de la clôture.
    const d = decouperLeMois(MOIS_SIMPLE)
    const e = etatDeCloture({
      decoupage: d,
      dette: { payable: false, heures: 12 },
    })
    expect(e.etat).toBe('provisoire')
    expect(e.heuresEnAttente).toBe(12)
  })

  it('une valorisation payable ne bloque rien', () => {
    const d = decouperLeMois(MOIS_SIMPLE)
    const e = etatDeCloture({ decoupage: d, dette: { payable: true, heures: 12 } })
    expect(e.etat).toBe('complet')
  })

  it('⚠️ sans découpage ET avec une dette : INCONNU, mais la dette est dite', () => {
    const e = etatDeCloture({ decoupage: null, dette: { heuresEnAttente: 5 } })
    expect(e.etat).toBe('inconnu')
    //  On ne prétend pas connaître l'état du mois, mais on ne cache pas la dette.
    expect(e.motif).toContain('5 h')
    expect(e.heuresEnAttente).toBe(5)
  })

  it('zéro heure en attente n’est PAS une dette', () => {
    const d = decouperLeMois(MOIS_SIMPLE)
    expect(etatDeCloture({ decoupage: d, dette: { heuresEnAttente: 0 } }).etat).toBe('complet')
  })
})
