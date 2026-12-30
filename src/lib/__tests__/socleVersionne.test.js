// src/lib/__tests__/socleVersionne.test.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ LE SOCLE VERSIONNÉ — mesurer l'écart, ne jamais le corriger
//
// Ce que ces tests protègent :
//   1. le module LIT la vraie fiche béninoise (42 règles numériques, mesurées) ;
//   2. une différence d'UNITÉ n'est pas une différence de chiffre ;
//   3. une règle absente d'un côté n'est pas une règle fausse ;
//   4. l'âge de la preuve se dit en mots, et « inconnu » n'est pas « 0 » ;
//   5. l'écriture est refusée AVANT l'aller-retour, avec le motif exact.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it } from 'vitest'
import {
  ageDeLaPreuve, comparerSocle, LIBELLE_ETAT, phraseImpact,
  reglesNumeriques, verifierEcriture,
} from '../socleVersionne'
import { OBLIGATIONS_BJ } from '../../data/pays/bj'

describe('1. Le module lit la fiche réelle', () => {
  it('il aplatit les 42 règles numériques du Bénin — mesurées, pas estimées', () => {
    //  ⚠️ 41 → 42 AU ROUND 190. La règle ajoutée est
    //     `heures_complementaires_plafond` = 1/10 de la durée contractuelle
    //     (arrêté n° 469 du 31/12/2004, art. 5). C'est la SEULE nouvelle
    //     valeur numérique du lot : les deux autres règles du même arrêté
    //     sont un renvoi à la convention (aucun taux) et un mur en heures
    //     légales (pas un chiffre). Un compteur qui monte sans son histoire
    //     ne dit rien ; celui-ci dit lequel, d'où, et pourquoi.
    const regles = reglesNumeriques(OBLIGATIONS_BJ)
    expect(regles).toHaveLength(42)
    expect(regles.some((r) => r.cle === 'heures_complementaires_plafond')).toBe(true)
  })

  it('chaque règle porte son domaine, sa clé, son unité et son article', () => {
    for (const r of reglesNumeriques(OBLIGATIONS_BJ)) {
      expect(r.domaine, `domaine de ${r.cle}`).toBeTruthy()
      expect(r.cle, 'clé').toBeTruthy()
      expect(r.unite, `unité de ${r.cle}`).toBeTruthy()
      expect(Number.isFinite(r.valeur), `valeur de ${r.cle}`).toBe(true)
    }
  })

  it('aucune clé numérique n’est dupliquée dans la fiche — sinon la base en écraserait une', () => {
    const cles = reglesNumeriques(OBLIGATIONS_BJ).map((r) => r.cle)
    expect(new Set(cles).size).toBe(cles.length)
  })

  it('les règles non numériques restent dans la fiche et ne sont PAS aplaties', () => {
    const cles = reglesNumeriques(OBLIGATIONS_BJ).map((r) => r.cle)
    //  « verbal_ou_ecrit » est une chaîne : elle n'a pas sa place dans une colonne numeric.
    expect(cles).not.toContain('forme_contrat')
    expect(cles).not.toContain('decompte')
  })

  it('la durée légale hebdomadaire y est bien, avec son article', () => {
    const r = reglesNumeriques(OBLIGATIONS_BJ).find((x) => x.cle === 'duree_hebdomadaire')
    expect(r.valeur).toBe(40)
    expect(r.unite).toBe('heures')
    expect(r.article).toBe('art. 142')
  })

  it('les durées d’essai restent rattachées explicitement à la CCT, avec preuve de support distincte et applicabilité à établir', () => {
    const regles = reglesNumeriques(OBLIGATIONS_BJ)
    for (const cle of ['essai_occasionnel_saisonnier', 'essai_execution', 'essai_maitrise_cadre']) {
      const r = regles.find((x) => x.cle === cle)
      expect(r.sourcesRegle).toHaveLength(1)
      expect(r.sourcesRegle[0].sourceKey).toBe('cct_2005')
      expect(r.sourcesRegle[0].role).toBe('fondement_conventionnel_propose')
      expect(r.sourcesRegle[0].preuveSupport).toBe('transcription_secondaire_consultee_rapportee')
      expect(r.applicabilite).toBe('a_etablir')
    }
  })

  it('les 42 entrées numériques ont des liens documentaires explicites, sans attribuer les sources parentes par défaut', () => {
    const regles = reglesNumeriques(OBLIGATIONS_BJ)
    expect(regles).toHaveLength(42)
    for (const r of regles) {
      expect(r.sourcesRegle.length, r.cle).toBeGreaterThan(0)
      expect(r.sourcesRegle.every((lien) => lien.sourceKey && lien.role && lien.article), r.cle).toBe(true)
      expect(r.applicabilite, r.cle).toBe('a_etablir')
    }
    const tauxHs = regles.filter((r) => r.cle.startsWith('majoration_'))
    expect(tauxHs).toHaveLength(5)
    expect(tauxHs.every((r) => r.sourcesRegle.some((lien) => lien.role === 'corroboration' && lien.sourceKey === 'cct_2005' && lien.article === 'art. 66'))).toBe(true)
    for (const r of regles) {
      const numero = String(r.article).match(/art(?:icle)?\.?\s*(\d+)/i)?.[1]
      if (!numero) continue
      for (const lien of r.sourcesRegle) {
        const attendu = lien.role === 'corroboration' && lien.sourceKey === 'cct_2005' ? 'art. 66' : `art. ${numero}`
        expect(lien.article, `${r.cle} → ${lien.sourceKey}`).toBe(attendu)
      }
    }
    expect(regles.filter((r) => r.sourcesRegle.some((lien) => lien.statutAttribution === 'candidat_documentaire')))
      .toHaveLength(34)
  })

  it('les contrôles documentaires D2–D4 sont rattachés à leurs articles précis, sans trancher les questions ouvertes', () => {
    const regles = reglesNumeriques(OBLIGATIONS_BJ)
    const cas = [
      ['temps_partiel_seuil', 'art. 14', 'controle_documentaire_rapporte_D2'],
      ['modification_delai_reflexion', 'art. 24', 'controle_documentaire_rapporte_D3'],
      ['delai_de_reflexion_modification', 'art. 24', 'controle_documentaire_rapporte_D3'],
      ['indemnite_irregulier_forme', 'art. 29', 'controle_documentaire_rapporte_D4'],
    ]
    for (const [cle, article, preuveSupport] of cas) {
      const r = regles.find((x) => x.cle === cle)
      expect(r.sourcesRegle[0]).toMatchObject({
        sourceKey: 'loi_2017_05', role: 'fondement', article, preuveSupport,
      })
      expect(r.applicabilite).toBe('a_etablir')
    }
    expect(regles.find((x) => x.cle === 'temps_partiel_seuil').noteRattachement).toContain('légale ou conventionnelle')
  })

  it('une source explicitement attachée à une règle ne se confond pas avec celles de son obligation parente', () => {
    const r = reglesNumeriques(OBLIGATIONS_BJ).find((x) => x.cle === 'heures_complementaires_plafond')
    expect(r.sourcesRegle).toEqual([
      { sourceKey: 'arrete_temps_partiel_2004', role: 'fondement', article: 'art. 5', preuve: 'RESUME_SEULEMENT' },
    ])
    expect(r.applicabilite).toBe('a_etablir')
    expect(r.sources).toEqual(['loi_2017_05', 'cct_2005'])
    expect(r.sourceId).toBe('loi_2017_05') // legacy field; not the rule-level attribution
  })
})

describe('2. Comparer : cinq états, aucun déguisé', () => {
  const code = [
    { domaine: 'temps_travail', cle: 'a', valeur: 40, unite: 'heures' },
    { domaine: 'temps_travail', cle: 'b', valeur: 12, unite: 'heures' },
    { domaine: 'conges', cle: 'c', valeur: 24, unite: 'jours' },
  ]

  it('même valeur, même unité → identique', () => {
    const { lignes, resume } = comparerSocle({
      duCode: [code[0]],
      deLaBase: [{ domaine: 'temps_travail', cle: 'a', valeur: 40, unite: 'heures' }],
    })
    expect(lignes[0].etat).toBe('identique')
    expect(resume.identique).toBe(1)
    expect(resume.aReprendre).toBe(0)
  })

  it('même valeur en texte (« 40.00 ») → identique quand même', () => {
    const { lignes } = comparerSocle({
      duCode: [code[0]],
      deLaBase: [{ domaine: 'temps_travail', cle: 'a', valeur: '40.00', unite: 'heures' }],
    })
    expect(lignes[0].etat).toBe('identique')
  })

  it('valeur différente → divergent, et les deux valeurs sont rendues', () => {
    const { lignes } = comparerSocle({
      duCode: [code[0]],
      deLaBase: [{ domaine: 'temps_travail', cle: 'a', valeur: 39, unite: 'heures' }],
    })
    expect(lignes[0].etat).toBe('divergent')
    expect(lignes[0].valeur).toBe(40)
    expect(lignes[0].valeurBase).toBe(39)
  })

  it('⚠️ même chiffre, unités différentes → PAS « identique »', () => {
    //  40 heures par semaine n'est pas 40 heures par mois. Le dire identique
    //  serait la faute de calcul la plus coûteuse du produit.
    const { lignes } = comparerSocle({
      duCode: [code[0]],
      deLaBase: [{ domaine: 'temps_travail', cle: 'a', valeur: 40, unite: 'heures par mois' }],
    })
    expect(lignes[0].etat).toBe('unite_differente')
    expect(lignes[0].etat).not.toBe('identique')
  })

  it('présente dans le code seulement → « absente de la base »', () => {
    const { lignes } = comparerSocle({ duCode: [code[1]], deLaBase: [] })
    expect(lignes[0].etat).toBe('code_seul')
    expect(lignes[0].valeurBase).toBeNull()
  })

  it('présente en base seulement → « absente de la fiche », et on ne devine pas laquelle a raison', () => {
    const { lignes } = comparerSocle({
      duCode: [],
      deLaBase: [{ domaine: 'conges', cle: 'z', valeur: 30, unite: 'jours' }],
    })
    expect(lignes[0].etat).toBe('base_seule')
    expect(lignes[0].valeur).toBeNull()
    expect(lignes[0].valeurBase).toBe(30)
  })

  it('le résumé compte tout, et « à reprendre » n’est pas « en erreur »', () => {
    const { resume } = comparerSocle({
      duCode: code,
      deLaBase: [
        { domaine: 'temps_travail', cle: 'a', valeur: 40, unite: 'heures' },
        { domaine: 'temps_travail', cle: 'b', valeur: 10, unite: 'heures' },
        { domaine: 'conges', cle: 'z', valeur: 30, unite: 'jours' },
      ],
    })
    expect(resume).toMatchObject({
      total: 4, identique: 1, divergent: 1, base_seule: 1, code_seul: 1, unite_differente: 0,
    })
    expect(resume.aReprendre).toBe(3)
  })

  it('l’ordre est stable : même entrée, même sortie, quel que soit l’ordre reçu', () => {
    const a = comparerSocle({ duCode: code, deLaBase: [] }).lignes.map((l) => l.cle)
    const b = comparerSocle({ duCode: [...code].reverse(), deLaBase: [] }).lignes.map((l) => l.cle)
    expect(a).toEqual(b)
    //  ⚠️ Tri par DOMAINE puis par clé : 'conges' passe avant 'temps_travail',
    //  donc ['c','a','b'] — et non l'ordre alphabétique des seules clés. Mon
    //  premier test comparait à `[...a].sort()` et se trompait de tri, pas le code.
    expect(a).toEqual(['c', 'a', 'b'])
  })

  it('une ligne de base sans clé est ignorée — elle ne désigne rien', () => {
    const { lignes } = comparerSocle({
      duCode: [],
      deLaBase: [{ domaine: 'temps_travail', cle: null, valeur: 1 }],
    })
    expect(lignes).toHaveLength(0)
  })

  it('toutes les entrées vides ne lèvent pas', () => {
    expect(() => comparerSocle()).not.toThrow()
    expect(comparerSocle().resume.total).toBe(0)
    expect(comparerSocle({ duCode: null, deLaBase: null }).resume.total).toBe(0)
  })
})

describe('3. L’âge de la preuve se dit en mots', () => {
  it('moins d’un mois : des jours', () => {
    expect(ageDeLaPreuve(3)).toEqual({ texte: 'relue il y a 3 j', ton: 'ok' })
  })

  it('moins d’un an : des mois', () => {
    expect(ageDeLaPreuve(137).texte).toBe('relue il y a 4 mois')
    expect(ageDeLaPreuve(137).ton).toBe('ok')
  })

  it('plus d’un an : le mot « non revérifiée », et le ton change', () => {
    const r = ageDeLaPreuve(430)
    expect(r.texte).toMatch(/^non revérifiée depuis 1 an et 2 mois$/)
    expect(r.ton).toBe('attention')
  })

  it('⚠️ une date inconnue n’est pas « relue il y a 0 jour »', () => {
    expect(ageDeLaPreuve(null).ton).toBe('inconnu')
    expect(ageDeLaPreuve(undefined).texte).toBe('date de lecture inconnue')
    expect(ageDeLaPreuve(-5).ton).toBe('inconnu')
    expect(ageDeLaPreuve(0).ton).toBe('ok') //  zéro jour EST une information
  })
})

describe('4. L’écriture est vérifiée avant l’aller-retour', () => {
  const valide = { valeur: 39, article: 'art. 142', sourceId: 'x', motif: 'lecture du texte officiel', dateEffet: '2027-01-01' }

  it('une saisie complète passe', () => {
    expect(verifierEcriture(valide)).toEqual({ ok: true, manques: [] })
  })

  it('sans valeur : refusé, et la raison dit pourquoi', () => {
    const r = verifierEcriture({ ...valide, valeur: '' })
    expect(r.ok).toBe(false)
    expect(r.manques[0].champ).toBe('valeur')
  })

  it('une valeur négative ne règle rien', () => {
    expect(verifierEcriture({ ...valide, valeur: -1 }).manques[0].champ).toBe('valeur')
  })

  it('une valeur qui n’est pas un nombre reste dans la fiche pays', () => {
    const r = verifierEcriture({ ...valide, valeur: 'quarante' })
    expect(r.ok).toBe(false)
    expect(r.manques[0].texte).toMatch(/reste dans la fiche pays/)
  })

  it('« voir le code » n’est pas une citation', () => {
    const r = verifierEcriture({ ...valide, article: 'voir le code' })
    expect(r.ok).toBe(false)
    expect(r.manques[0].champ).toBe('article')
  })

  it('sans source, refusé', () => {
    expect(verifierEcriture({ ...valide, sourceId: null }).manques[0].champ).toBe('source')
  })

  it('un motif de trois lettres ne suffit pas', () => {
    const r = verifierEcriture({ ...valide, motif: 'maj' })
    expect(r.ok).toBe(false)
    expect(r.manques[0].champ).toBe('motif')
  })

  it('sans date d’effet, refusé', () => {
    expect(verifierEcriture({ ...valide, dateEffet: null }).manques[0].champ).toBe('dateEffet')
  })

  it('tous les manques sont rendus d’un coup, pas un par essai', () => {
    const r = verifierEcriture({})
    expect(r.manques).toHaveLength(5)
  })
})

describe('5. La phrase d’impact ne promet rien qu’elle ne sache', () => {
  it('une nouvelle règle le dit', () => {
    expect(phraseImpact({ regle: null, valeur: 39 })).toMatch(/Nouvelle règle/)
  })

  it('un changement annonce l’ancienne ET la nouvelle valeur', () => {
    const p = phraseImpact({
      regle: { valeur: 40, unite: 'heures', etat: 'identique', valeurBase: 40 },
      valeur: 39,
      dateEffet: '2027-01-01',
    })
    expect(p).toContain('40')
    expect(p).toContain('39')
    expect(p).toContain('2027-01-01')
  })

  it('une valeur inchangée ne fait pas croire à un changement de chiffre', () => {
    const p = phraseImpact({
      regle: { valeur: 40, unite: 'heures', etat: 'identique', valeurBase: 40 },
      valeur: 40,
      dateEffet: '2027-01-01',
    })
    expect(p).toMatch(/ne change pas/)
  })
})

describe('6. Les états portent leur mot', () => {
  it('chaque état a un libellé lisible, jamais une couleur seule', () => {
    for (const cle of ['identique', 'code_seul', 'base_seule', 'divergent', 'unite_differente']) {
      expect(LIBELLE_ETAT[cle], `libellé de ${cle}`).toBeTruthy()
      //  ⚠️ « identique » se dit « identique » : c'est déjà du français.
      //  Ce qu'on interdit, c'est de laisser passer une clé TECHNIQUE
      //  (`code_seul`, `unite_differente`) telle quelle à l'écran.
      expect(LIBELLE_ETAT[cle]).not.toMatch(/_/)
    }
  })
})
