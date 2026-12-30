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
  CITATIONS_BJ,
  ETATS,
  LIMITES_BJ,
  MOTIFS_REFUS,
  REGIMES,
  REGLES,
  bilanParEtat,
  comparerMontants,
  messageRefus,
  peutFinaliserBulletin,
  regleApplicable,
  regleApplicableAvecHierarchie,
  refuserConventionSansPlancherLegal,
  reglesDuPays,
} from '../../lib/reglesPays'

// ───────────────────────────────────────────────────────────────────────────
describe('un pays n’est exploitable que s’il est prouvé — jamais par défaut', () => {
  it('le bilan ne compte VERIFIE que les pays dont le texte a été LU', () => {
    //  ⚠️ Round 149 : le Bénin est passé de « rien d'utilisable » à deux
    //  règles prouvées — la convention de 2005 (art. 66 lu intégralement,
    //  donc `VERIFIE`) et le plancher légal de l'art. 147 (`PLANCHE_LEGAL`).
    //  Le reste des 22 pays reste refusé : rien n'a été déverrouillé en bloc.
    const bilan = bilanParEtat()
    //  Un pays est compté dans son MEILLEUR état : le Bénin a une règle
    //  VERIFIE (convention 2005) et une PLANCHE_LEGAL (art. 147) — il ne
    //  compte donc QU'UNE fois, à VERIFIE.
    expect(bilan.VERIFIE).toBe(1)
    expect(bilan.PLANCHE_LEGAL).toBe(0)
    expect(bilan.exploitables).toBe(1)
    //  Et les 21 autres pays sont TOUJOURS refusés.
    expect(bilan.total - bilan.exploitables).toBe(21)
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

  it('LE BÉNIN PRODUIT SES VRAIS TAUX — le plancher légal, pas un chiffre inventé', () => {
    //  ⚠️ Round 149 — l'ancien test affirmait l'inverse. Il vérifiait
    //  « aucun calcul, ni 0 % ni 35 % ». Or l'art. 147 du Code du travail
    //  FIXE ce 35 % comme plancher : refuser de le payer, c'était refuser
    //  d'appliquer la loi. Ce qui reste interdit, c'est d'INVENTER un taux.
    const { regle, motif } = regleApplicable({
      pays: 'BJ',
      date: '2026-10-24',
    })
    expect(motif).toBeNull()
    expect(regle).toBeTruthy()
    expect(regle.montant.paliers).toEqual([
      { jusqu_a_h: 48, majoration_pct: 12 },
      { jusqu_a_h: null, majoration_pct: 35 },
    ])
  })

  it('un bulletin béninois peut être finalisé — sur le plancher légal', () => {
    expect(peutFinaliserBulletin({ pays: 'BJ', date: '2026-10-24' })).toBe(true)
  })

  it('les 21 pays non prouvés restent refusés — aucun n’a été débloqué en bloc', () => {
    const refus = []
    for (const pays of new Set(REGLES.map((r) => r.pays))) {
      if (pays === 'BJ') continue
      const ok = peutFinaliserBulletin({ pays, date: '2026-10-24' })
      if (!ok) refus.push(pays)
    }
    expect(refus).toHaveLength(21)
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

  it('une règle non prouvée est signalée NON_VALIDEE, jamais utilisée', () => {
    //  Le Cameroun est `A_CONFIRMER` : ses chiffres sont des candidats,
    //  pas des preuves. Il doit refuser, et dire lequel des deux motifs.
    const { regle, motif } = regleApplicable({ pays: 'CM', date: '2026-10-24' })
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
describe('Bénin : le taux EST tranché, et le 30 % est écarté sur preuve', () => {
  const bene = reglesDuPays('BJ')

  it('les deux régimes existent séparément', () => {
    const legal = bene.find((r) => r.regime === REGIMES.LEGAL)
    const convention = bene.find((r) => r.regime === REGIMES.CONVENTIONNEL)
    expect(legal).toBeTruthy()
    expect(convention).toBeTruthy()
  })

  it('la règle légale porte le PLANCHER LÉGAL, pas un conflit', () => {
    //  Art. 147 : le Code ne fixe pas un tarif, il fixe un minimum et
    //  délègue le taux à la convention. Sans convention, il s'applique seul.
    const legal = bene.find((r) => r.regime === REGIMES.LEGAL)
    expect(legal.etat).toBe(ETATS.PLANCHE_LEGAL)
  })

  it('la convention de 2005 est VERIFIEE : son art. 66 a été lu', () => {
    const convention = bene.find(
      (r) =>
        r.regime === REGIMES.CONVENTIONNEL &&
        r.champ === 'temps_plein_non_agricole',
    )
    expect(convention.etat).toBe(ETATS.VERIFIE)
    expect(convention.source_article).toContain('art. 66')
    expect(convention.date_texte).toBe('2005-12-30')
  })

  it('les quatre lectures sont conservées, et le 30 % est marqué ÉCARTÉ', () => {
    const legal = bene.find((r) => r.regime === REGIMES.LEGAL)
    const taux = legal.variantes.map((v) => v.au_dela_de_48_h_pct)
    expect(taux).toContain(35)
    //  On ne supprime pas la source qui a dit 30 % : on dit pourquoi elle
    //  est écartée. Une variante effacée ne se vérifie plus.
    expect(taux).toContain(30)
    const rejetee = legal.variantes.find((v) => v.au_dela_de_48_h_pct === 30)
    expect(rejetee.retenue).toBe(false)
    //  Les trois textes primaires disent 35 %.
    const retenues = legal.variantes.filter((v) => v.retenue === true)
    expect(retenues).toHaveLength(3)
    expect(retenues.every((v) => v.au_dela_de_48_h_pct === 35)).toBe(true)
  })

  it('le commentaire dit pourquoi 35 %, pas « refus de calcul »', () => {
    const legal = bene.find((r) => r.regime === REGIMES.LEGAL)
    expect(legal.commentaire).toContain('PLANCHER LÉGAL')
    expect(legal.commentaire).not.toContain('Refus de calcul')
  })

  it('les taux nuit / dimanche / férié suivent l’art. 147, pas une inversion', () => {
    //  L'ancienne fiche portait dimanche = null et ferie = 100 %.
    //  L'art. 147 : jour du dimanche ou d'un férié = 50 %, NUIT = 100 %.
    const legal = bene.find((r) => r.regime === REGIMES.LEGAL)
    expect(legal.montant.nuit_pct).toBe(50)
    expect(legal.montant.dimanche_pct).toBe(50)
    expect(legal.montant.ferie_pct).toBe(50)
    expect(legal.montant.nuit_ferie_pct).toBe(100)
  })
})

// ───────────────────────────────────────────────────────────────────────────
describe('les branches : l’exception décale le SEUIL, jamais le taux', () => {
  it('les employés de maison déclenchent à la 51e heure, pas à la 41e', () => {
    //  Arrêté 026/MFPTRA du 14/04/1998 : 200 h/mois pour 173,33 h effectives,
    //  soit 50 h/semaine par équivalence.
    const maison = reglesDuPays('BJ').find((r) => r.champ === 'employes_de_maison')
    expect(maison).toBeTruthy()
    expect(maison.declenchement.seuil_hebdo_h).toBe(50)
    //  Pas de seuil journalier dans l'arrêté : `null`, jamais 8.
    expect(maison.declenchement.seuil_jour_h).toBeNull()
  })

  it('la branche ne baisse AUCUN taux par rapport au plancher légal', () => {
    const maison = reglesDuPays('BJ').find((r) => r.champ === 'employes_de_maison')
    const legal = reglesDuPays('BJ').find((r) => r.regime === REGIMES.LEGAL)
    expect(maison.montant.paliers.at(-1).majoration_pct).toBe(35)
    expect(maison.montant.nuit_pct).toBe(legal.montant.nuit_pct)
    expect(maison.montant.nuit_ferie_pct).toBe(legal.montant.nuit_ferie_pct)
  })

  it('la branche n’est PAS utilisée pour le champ général', () => {
    //  Deux champs différents ne doivent pas se confondre : un salarié
    //  ordinaire ne relève pas de l'arrêté domestique.
    const general = regleApplicable({
      pays: 'BJ',
      date: '2026-10-24',
      champ: 'temps_plein_non_agricole',
    })
    expect(general.regle.declenchement.seuil_hebdo_h).toBe(40)
  })
})

// ───────────────────────────────────────────────────────────────────────────
describe('la hiérarchie des normes : le légal est un plancher', () => {
  it('la loi et la convention béninoises donnent le MÊME taux', () => {
    //  C'est le point qui rendait le « conflit » stérile : la convention de
    //  2005 recopie l'art. 147. La question « y a-t-il une convention ? »
    //  ne change donc rien au montant.
    const resolution = regleApplicableAvecHierarchie({
      paysEntreprise: 'BJ',
      date: '2026-10-24',
    })
    const { regle, surcharge } = resolution
    expect(resolution.paysEntreprise).toBe('BJ')
    expect(resolution.plancherLegal.regime).toBe(REGIMES.LEGAL)
    expect(resolution.candidatConventionnel.regime).toBe(REGIMES.CONVENTIONNEL)
    expect(resolution.limites.legal).toEqual(resolution.plancherLegal.alerte)
    expect(regle.montant.paliers.at(-1).majoration_pct).toBe(35)
    expect(regle.montant.nuit_ferie_pct).toBe(100)
    //  À égalité, la convention l'emporte : elle est plus spécifique.
    expect(surcharge).toBe(true)
  })

  it('refuse une convention connue tant que le plancher légal du pays n’est pas établi', () => {
    const conventionnelle = { regle: { montant: { paliers: [{ majoration_pct: 80 }] } }, candidats: [{ id: 'convention-fixture' }] }
    const refus = refuserConventionSansPlancherLegal({ regle: null, motif: MOTIFS_REFUS.NON_VALIDEE, candidats: [] }, conventionnelle)
    expect(refus.regle).toBeNull()
    expect(refus.motif).toBe(MOTIFS_REFUS.PLANCHER_ABSENT)
    expect(refus.candidatConventionnel).toBe(conventionnelle.regle)
    expect(refuserConventionSansPlancherLegal({ regle: { montant: {} } }, conventionnelle)).toBeNull()
  })

  it('un pays sans règle utilisable refuse, même en hiérarchie', () => {
    const { regle } = regleApplicableAvecHierarchie({ pays: 'CM', date: '2026-10-24' })
    expect(regle).toBeNull()
  })

  it('comparerMontants ne confond pas null et 0', () => {
    //  « non établi » n'est pas « ne paie rien ». Si ce n'était pas le cas,
    //  une convention muette sur la nuit passerait pour plus favorable.
    expect(comparerMontants({ nuit_pct: null }, { nuit_pct: 0 })).toBe(-1)
    expect(comparerMontants({ nuit_pct: 0 }, { nuit_pct: null })).toBe(1)
    expect(comparerMontants({ nuit_pct: 50 }, { nuit_pct: 50 })).toBe(0)
    expect(comparerMontants({ nuit_pct: 60 }, { nuit_pct: 50 })).toBe(1)
  })

  it('une convention plus favorable est retenue, une moins favorable écartée', () => {
    const plancher = { paliers: [{ jusqu_a_h: null, majoration_pct: 35 }], nuit_pct: 50 }
    const mieux = { paliers: [{ jusqu_a_h: null, majoration_pct: 50 }], nuit_pct: 50 }
    const moins = { paliers: [{ jusqu_a_h: null, majoration_pct: 20 }], nuit_pct: 50 }
    expect(comparerMontants(mieux, plancher)).toBe(1)
    expect(comparerMontants(moins, plancher)).toBe(-1)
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

// ───────────────────────────────────────────────────────────────────────────
describe('les textes sont cités, pas résumés', () => {
  it('chaque taux de la règle béninoise a son article cité', () => {
    const legal = reglesDuPays('BJ').find((r) => r.regime === REGIMES.LEGAL)
    expect(legal.citations).toContain('art. 147')
    for (const cle of legal.citations) {
      expect(CITATIONS_BJ[cle]).toBeTruthy()
      expect(CITATIONS_BJ[cle].texte.length).toBeGreaterThan(80)
    }
  })

  it('l’art. 147 est cité VERBATIM, pas paraphrasé', () => {
    //  La phrase qui fonde l'état `PLANCHE_LEGAL` : la loi ne fixe pas un
    //  tarif, elle fixe un minimum et délègue le taux à la convention.
    const t147 = CITATIONS_BJ['art. 147'].texte
    expect(t147).toContain('ne peut être inférieur')
    expect(t147).toContain('fixé par voie de convention')
    expect(t147).toContain('41e à la 48e heure')
    expect(t147).toContain('35 pour cent')
    expect(t147).toContain('21 heures et 5 heures')
  })

  it('les plafonds viennent des art. 145 et 146, et en disent le sens', () => {
    expect(CITATIONS_BJ['art. 146'].texte).toContain('soixante heures par semaine')
    expect(CITATIONS_BJ['art. 146'].texte).toContain('douze heures par jour')
    //  ⚠️ 240 h n'est PAS une interdiction : l'art. 145 subordonne le
    //  dépassement à une autorisation de l'inspecteur.
    expect(CITATIONS_BJ['art. 145'].texte).toContain('autorisation préalable')
  })

  it('LE BARÈME IVOIRIEN N’ENTRE PAS AU BÉNIN', () => {
    //  15 % / 50 % / 60 % et « 75 h par trimestre » ont été publiés pour le
    //  Bénin par deux sources secondaires. C'est le décret ivoirien 2024-898.
    //  Ce test est la garde : si quelqu'un « met à jour » nos taux avec ces
    //  chiffres, il échoue.
    const legal = reglesDuPays('BJ').find((r) => r.regime === REGIMES.LEGAL)
    const taux = legal.montant.paliers.map((p) => p.majoration_pct)
    expect(taux).not.toContain(15)
    expect(taux).not.toContain(50)
    expect(taux).toEqual([12, 35])
    expect(legal.montant.nuit_pct).not.toBe(60)
    expect(legal.montant.dimanche_pct).not.toBe(60)
  })

  it('ce que la loi NE dit PAS reste null — jamais inventé', () => {
    expect(LIMITES_BJ.seuil_journalier_legal).toBeNull()
    expect(LIMITES_BJ.limite_hebdo_heures_sup).toBeNull()
    expect(LIMITES_BJ.decompte_legal).toBe('hebdomadaire')
    //  Et le fichier dit d'où viennent les chiffres qui traînent.
    expect(LIMITES_BJ.source_des_chiffres_ivoiriens).toContain('2024-898')
  })
})
