// src/services/__tests__/reglesTempsTravail.test.js
//
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ LE MODÈLE DE RÈGLES REFUSE DE PAYER CE QU'IL NE SAIT PAS
//
// Retour de l'IA fiscaliste (24/10/2026), quatre exigences devenues des tests :
//
//   1. « Séparer trois décisions » : déclenchement, montant, alerte.
//   2. « Ne pas utiliser le tableau large comme modèle de calcul » : une
//      ligne par RÈGLE, pas une ligne par pays. Le Cameroun a TROIS paliers.
//   3. « Ni 0 % ni 15 % par défaut. » Un pays sans règle validée doit REFUSER,
//      pas produire un taux plausible.
//   4. « Un plafond dépassé ne doit pas effacer du pointage les heures
//      réellement effectuées. »
//
// ET LA CORRECTION QUI CHANGE LE CALCUL
// ────────────────────────────────────────────────────────────────────────────
//   Le décret ivoirien 96-203 du 7 mars 1996 est ABROGÉ par le décret 2024-898
//   du 16 octobre 2024 (art. 36), en vigueur depuis le 7 février 2025.
//   Le contingent annuel passe de 75 h à 120 h.
//
//   Conséquence testée ici : le moteur ne doit JAMAIS appliquer une bascule
//   conventionnelle à 48 h qui paierait les 47e et 48e heures moins que le
//   minimum réglementaire de 46 h.
//
// CE QUE CES TESTS NE FONT PAS
// ────────────────────────────────────────────────────────────────────────────
//   Ils ne vérifient AUCUN montant de bulletin. Aucun pays n'est `VERIFIE` :
//   c'est exact, c'est volontaire, et c'est ce que la plupart des tests
//   ci-dessous vérifient — que le refus est net.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it } from 'vitest'

import {
  ETATS,
  MOTIFS_REFUS,
  REGIMES,
  REGLES,
  bilanParEtat,
  messageRefus,
  peutFinaliserBulletin,
  regleApplicable,
  reglesDuPays,
} from '../../lib/reglesPays'

// ───────────────────────────────────────────────────────────────────────────
describe('aucun pays n’est validé — donc aucun calcul ne passe', () => {
  it('le bilan ne compte AUCUN pays VERIFIE', () => {
    const bilan = bilanParEtat()
    expect(bilan.VERIFIE).toBe(0)
  })

  it('les 22 pays de la page paie sont tous représentés', () => {
    const pays = new Set(REGLES.map((r) => r.pays))
    expect(pays.size).toBe(22)
  })

  it('le Bénin est en BJ, jamais en BEN', () => {
    const pays = new Set(REGLES.map((r) => r.pays))
    expect(pays.has('BJ')).toBe(true)
    expect(pays.has('BEN')).toBe(false)
  })

  it('le Bénin ne produit aucun calcul, ni 0 % ni 35 %', () => {
    const { regle, motif } = regleApplicable({
      pays: 'BJ',
      date: '2026-10-24',
    })
    expect(regle).toBeNull()
    expect(motif).toBe(MOTIFS_REFUS.NON_VALIDEE)
  })

  it('un bulletin béninois ne peut pas être finalisé', () => {
    expect(peutFinaliserBulletin({ pays: 'BJ', date: '2026-10-24' })).toBe(false)
  })

  it('aucun pays de la page paie ne peut être finalisé', () => {
    for (const pays of new Set(REGLES.map((r) => r.pays))) {
      expect(peutFinaliserBulletin({ pays, date: '2026-10-24' })).toBe(false)
    }
  })
})

// ───────────────────────────────────────────────────────────────────────────
describe('les refus disent POURQUOI', () => {
  it('un pays sans règle est signalé ABSENTE', () => {
    const { regle, motif } = regleApplicable({ pays: 'ZZ' })
    expect(regle).toBeNull()
    expect(motif).toBe(MOTIFS_REFUS.ABSENTE)
  })

  it('un pays vide est signalé PAYS_VIDE', () => {
    const { motif } = regleApplicable({ pays: null })
    expect(motif).toBe(MOTIFS_REFUS.PAYS_VIDE)
  })

  it('une règle en conflit est signalée AMBIGUE ou NON_VALIDEE, jamais utilisée', () => {
    const { regle, motif } = regleApplicable({ pays: 'BJ', date: '2026-10-24' })
    expect(regle).toBeNull()
    expect([MOTIFS_REFUS.NON_VALIDEE, MOTIFS_REFUS.AMBIGUE]).toContain(motif)
  })

  it('le message affiché ne contient aucun taux', () => {
    const texte = messageRefus({
      pays: 'BJ',
      motif: MOTIFS_REFUS.NON_VALIDEE,
      date: '2026-10-24',
    })
    expect(texte).toContain('non validées')
    expect(texte).not.toMatch(/\d+\s*%/)
  })

  it('le message nomme le pays concerné', () => {
    const texte = messageRefus({ pays: 'CM', motif: MOTIFS_REFUS.NON_VALIDEE })
    expect(texte).toContain('CM')
  })
})

// ───────────────────────────────────────────────────────────────────────────
describe('les trois décisions sont séparées', () => {
  it('une règle porte déclenchement, montant et alerte distinctement', () => {
    const bene = reglesDuPays('BJ')[0]
    expect(bene.declenchement).toBeTruthy()
    expect(bene.montant).toBeTruthy()
    expect(bene.alerte).toBeTruthy()
    //  Ce sont trois objets séparés : un plafond ne vit pas dans le montant.
    expect(bene.declenchement).not.toBe(bene.montant)
    expect(bene.alerte).not.toBe(bene.montant)
  })

  it('le plafond de 240 h n’est PAS marqué comme un plafond absolu', () => {
    //  L'art. 145 subordonne le dépassement à une autorisation préalable de
    //  l'inspecteur : ce n'est pas une interdiction.
    const bene = reglesDuPays('BJ')[0]
    expect(bene.alerte.contingent_annuel_h).toBe(240)
    expect(bene.alerte.contingent_est_un_plafond).toBe(false)
    expect(bene.alerte.autorisation_requise).toBe(true)
  })

  it('les plafonds vivent dans l’alerte, pas dans le montant', () => {
    for (const r of REGLES) {
      if (!r.montant) continue
      expect(r.montant.plafond_jour_h).toBeUndefined()
      expect(r.montant.plafond_semaine_h).toBeUndefined()
    }
  })
})

// ───────────────────────────────────────────────────────────────────────────
describe('deux paliers ne suffisent pas — le Cameroun en a trois', () => {
  const cameroun = reglesDuPays('CM')[0]

  it('le modèle accepte trois tranches', () => {
    expect(cameroun.montant.paliers).toHaveLength(3)
  })

  it('la dernière tranche est ouverte', () => {
    const derniere = cameroun.montant.paliers.at(-1)
    expect(derniere.jusqu_a_h).toBeNull()
  })

  it('les tranches sont croissantes et ne se chevauchent pas', () => {
    const bornes = cameroun.montant.paliers.map((p) => p.jusqu_a_h)
    expect(bornes[0]).toBe(48)
    expect(bornes[1]).toBe(56)
    expect(bornes[2]).toBeNull()
    expect(bornes[0]).toBeLessThan(bornes[1])
  })
})

// ───────────────────────────────────────────────────────────────────────────
describe('nuit, dimanche et férié sont des champs séparés', () => {
  it('aucune règle n’écrase le croisement nuit × férié dans un seul champ', () => {
    for (const r of REGLES) {
      if (!r.montant) continue
      //  Le croisement a son propre champ. S'il est absent, il vaut null —
      //  jamais la valeur du férié de jour.
      expect(r.montant).toHaveProperty('nuit_ferie_pct')
      expect(r.montant).toHaveProperty('nuit_pct')
      expect(r.montant).toHaveProperty('ferie_pct')
    }
  })

  it('la Côte d’Ivoire distingue les quatre cas', () => {
    const ci = reglesDuPays('CI')[0]
    expect(ci.montant.nuit_pct).toBe(75)
    expect(ci.montant.ferie_pct).toBe(75)
    expect(ci.montant.nuit_ferie_pct).toBe(100)
  })
})

// ───────────────────────────────────────────────────────────────────────────
describe('Côte d’Ivoire : le décret de 1996 est abrogé', () => {
  const ci = reglesDuPays('CI')[0]

  it('la règle porte la date d’effet du décret de 2024, pas de 1996', () => {
    expect(ci.date_debut).toBe('2025-02-07')
    expect(ci.date_texte).toBe('2024-10-16')
  })

  it('la source est le décret 2024-898', () => {
    expect(ci.source_article).toContain('2024-898')
    expect(ci.source_article).not.toContain('96-203')
  })

  it('le contingent annuel est 120 h, plus 75 h', () => {
    //  Le 75 h venait du décret abrogé. Le reprendre paierait une heure
    //  supplémentaire que le texte actuel interdit sans autorisation.
    expect(ci.alerte.contingent_annuel_h).toBe(120)
    expect(ci.alerte.contingent_annuel_h).not.toBe(75)
  })

  it('les 47e et 48e heures restent payées au palier de 46 h', () => {
    //  ⚠️ LE POINT LE PLUS COÛTEUX DU DOSSIER.
    //  Décret 2024-898 : +15 % de la 41e à la 46e, +50 % AU-DELÀ de la 46e.
    //  Une convention qui bascule à 48 h paierait donc les 47e et 48e heures
    //  à 0 % de majoration supplémentaire, SOUS le minimum réglementaire.
    const paliers = ci.montant.paliers
    const premier = paliers[0]
    expect(premier.jusqu_a_h).toBe(46)
    expect(premier.majoration_pct).toBe(15)
    expect(paliers[1].jusqu_a_h).toBeNull()
    expect(paliers[1].majoration_pct).toBe(50)

    //  Simulation d'une semaine de 48 h : les heures 47 et 48 tombent dans la
    //  seconde tranche, donc à 50 %.
    const heures = 48
    const heuresTranche1 = Math.min(heures, premier.jusqu_a_h) - 40
    const heuresTranche2 = Math.max(0, heures - premier.jusqu_a_h)
    expect(heuresTranche1).toBe(6) // 41e à 46e
    expect(heuresTranche2).toBe(2) // 47e et 48e
    expect(heuresTranche2 * paliers[1].majoration_pct).toBe(100) // 2 h × 50 %
  })

  it('le régime agricole a son propre seuil', () => {
    const agricole = reglesDuPays('CI').find((r) => r.champ === 'agricole')
    expect(agricole).toBeTruthy()
    expect(agricole.declenchement.seuil_hebdo_h).toBe(48)
    //  Et il ne se confond pas avec le non agricole.
    expect(ci.declenchement.seuil_hebdo_h).toBe(40)
  })
})

// ───────────────────────────────────────────────────────────────────────────
describe('Bénin : le code est tranché, le taux ne l’est pas', () => {
  const bene = reglesDuPays('BJ')

  it('les deux régimes existent séparément', () => {
    const legal = bene.find((r) => r.regime === REGIMES.LEGAL)
    const convention = bene.find((r) => r.regime === REGIMES.CONVENTIONNEL)
    expect(legal).toBeTruthy()
    expect(convention).toBeTruthy()
  })

  it('la règle légale est en CONFLIT, pas en A_CONFIRMER', () => {
    const legal = bene.find((r) => r.regime === REGIMES.LEGAL)
    expect(legal.etat).toBe(ETATS.CONFLIT)
  })

  it('les trois lectures du +35 % sont conservées, aucune n’est effacée', () => {
    const legal = bene.find((r) => r.regime === REGIMES.LEGAL)
    expect(legal.variantes.length).toBeGreaterThanOrEqual(3)
    const taux = legal.variantes.map((v) => v.au_dela_de_48_h_pct)
    expect(taux).toContain(35)
    expect(taux).toContain(30)
  })

  it('le conflit est visible dans le commentaire, pas caché', () => {
    const legal = bene.find((r) => r.regime === REGIMES.LEGAL)
    expect(legal.commentaire).toContain('Refus de calcul')
  })
})

// ───────────────────────────────────────────────────────────────────────────
describe('les quatorze pays sans donnée ne portent AUCUNE valeur', () => {
  const sansDonnee = ['BF', 'CV', 'CF', 'GA', 'GM', 'GH', 'GN', 'GQ', 'GW', 'ML', 'NE', 'NG', 'SL', 'TD']

  it('ils sont tous présents au catalogue', () => {
    for (const pays of sansDonnee) {
      expect(reglesDuPays(pays).length).toBeGreaterThan(0)
    }
  })

  it('aucun ne porte de montant ni d’alerte', () => {
    for (const pays of sansDonnee) {
      const [r] = reglesDuPays(pays)
      expect(r.etat).toBe(ETATS.INCONNU)
      expect(r.montant).toBeNull()
      expect(r.alerte).toBeNull()
      expect(r.declenchement).toBeNull()
    }
  })
})

// ───────────────────────────────────────────────────────────────────────────
describe('la période d’effet est respectée', () => {
  it('une date antérieure au décret de 2024 n’utilise pas ses règles', () => {
    const { regle } = regleApplicable({
      pays: 'CI',
      date: '2024-01-01', // avant le 07/02/2025
    })
    expect(regle).toBeNull()
  })

  it('une date postérieure est bien couverte', () => {
    const { motif } = regleApplicable({ pays: 'CI', date: '2026-10-24' })
    //  Couverte par la période — mais non validée. Ce n'est pas HORS_PERIODE.
    expect(motif).not.toBe(MOTIFS_REFUS.HORS_PERIODE)
  })
})

// ───────────────────────────────────────────────────────────────────────────
describe('le catalogue ne se modifie pas par accident', () => {
  it('les règles sont figées', () => {
    expect(Object.isFrozen(REGLES[0])).toBe(true)
  })

  it('chaque règle porte tous ses champs, même vides', () => {
    const champs = [
      'pays', 'regime', 'champ', 'date_debut', 'date_fin', 'etat',
      'declenchement', 'montant', 'alerte', 'variantes',
      'source_url', 'source_article', 'date_texte', 'commentaire',
    ]
    for (const r of REGLES) {
      for (const champ of champs) {
        expect(r).toHaveProperty(champ)
      }
    }
  })

  it('tout pays non VERIFIE et sans montant porte un commentaire', () => {
    for (const r of REGLES) {
      if (r.etat === ETATS.INCONNU) {
        expect(r.commentaire.length).toBeGreaterThan(0)
      }
    }
  })
})
