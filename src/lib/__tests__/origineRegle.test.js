/**
 * L'ORIGINE D'UNE RÈGLE — PAYS, COPIE OU PERSONNALISÉE
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * LE DÉFAUT MESURÉ LE 9/12/2026
 * ----------------------------
 * La base a déjà une colonne `origine` sur `enterprise_payroll_contributions`
 * et `enterprise_tax_brackets` :
 *
 *     origine varchar DEFAULT 'pays'
 *     CHECK (origine IN ('pays', 'personnalisee'))
 *
 * Et l'écran d'ajout manuel (`ConfigurationFiscale.jsx`, l. 548-566) ne renseigne
 * JAMAIS `origine`. La base applique donc son défaut : **'pays'**.
 *
 * Conséquence, pour une entreprise qui ajoute sa propre cotisation :
 *
 *     encheck_remplacer_par_modele_pays()
 *       → delete from enterprise_payroll_contributions where origine = 'pays'
 *       → la cotisation MAISON est supprimée, sans un mot
 *
 * Le seul moyen de la sauver est de mettre `origine = 'personnalisee'` à la
 * main en base. Autement dit : l'entreprise ne peut PAS exercer le droit que
 * la base lui donne. C'est exactement le défaut que l'utilisateur a décrit :
 * « l'entreprise doit pouvoir créer ses propres règles ».
 *
 * CE QUE CES TESTS EXIGENT
 * ------------------------
 *   1. ce que l'on ajoute à la main est une PERSONNALISATION, pas un pays ;
 *   2. ce qui est MODIFIÉ depuis le pays devient une SURCHARGE qui garde
 *      mémoire de sa valeur d'origine ;
 *   3. ce qui n'a pas changé est reconnu comme non modifié — donc effaçable
 *      sans perte au changement de pays ;
 *   4. le verrou : une règle marquée non modifiable refuse l'écriture ;
 *   5. ce qui n'a pas d'origine connue est traité avec prudence, jamais
 *      supprimé en silence.
 */

import { describe, it, expect } from 'vitest'
import {
  origineDEcriture,
  surchargeDepuisLePays,
  aChangeParRapportAuPays,
  refusVerrou,
  ORIGINES,
  CATALOGUE_VERROU,
  entreeCatalogue,
  estCotisationLegale,
  ecartEnClair,
  resumeEcarts,
} from '../origineRegle'

//  Une cotisation du pays, telle que la base la stocke.
const CNSS_PAYS = {
  contribution_code: 'CNSS',
  contribution_name: 'Caisse nationale de sécurité sociale',
  paid_by: 'both',
  rate_employee: 3.6,
  rate_employer: 15.4,
  calculation_method: 'percentage',
  calculation_base: 'gross_salary',
  origine: 'pays',
}

describe('1. Ajouter à la main = personnaliser, jamais « pays »', () => {
  it('une cotisation ajoutée sans origine explicite est une PERSONNALISATION', () => {
    const ecrite = origineDEcriture({ contribution_code: 'MUTUELLE_MAISON', rate_employee: 1 })
    expect(ecrite.origine).toBe(ORIGINES.PERSONNALISEE)
  })

  it('on ne peut pas prétendre qu’une ligne inventée vient du pays', () => {
    //  ⚠️ Un client qui enverrait origine='pays' sur une ligne qu'il crée
    //     ferait supprimer sa propre règle au prochain changement de pays.
    const ecrite = origineDEcriture({ contribution_code: 'X', origine: 'pays' }, { creeParEntreprise: true })
    expect(ecrite.origine).toBe(ORIGINES.PERSONNALISEE)
  })

  it('modifier une cotisation du pays la transforme en SURCHARGE, pas en pays', () => {
    const ecrite = origineDEcriture(
      { ...CNSS_PAYS, rate_employee: 5 },
      { valeurPays: CNSS_PAYS, creeParEntreprise: false },
    )
    expect(ecrite.origine).toBe(ORIGINES.SURCHARGE)
    //  ⚠️ On garde la valeur du pays : sans elle, impossible de dire à
    //     l'écran « vous appliquez 5 % là où la loi dit 3,6 % ».
    expect(ecrite.valeur_pays).toMatchObject({ rate_employee: 3.6, rate_employer: 15.4 })
  })

  it('une ligne du pays enregistrée à l’identique RESTE une ligne du pays', () => {
    //  C'est ce qui distingue « j'ai regardé et validé » de « j'ai décidé
    //  autre chose ». Sans cette distinction, tout devient une surcharge et
    //  plus rien ne peut être remplacé au changement de pays.
    const ecrite = origineDEcriture({ ...CNSS_PAYS }, { valeurPays: CNSS_PAYS, creeParEntreprise: false })
    expect(ecrite.origine).toBe(ORIGINES.PAYS)
    expect(ecrite.valeur_pays).toBeNull()
  })
})

describe('2. Ce qui a changé par rapport au pays', () => {
  it('un taux différent est un changement', () => {
    expect(aChangeParRapportAuPays({ ...CNSS_PAYS, rate_employee: 5 }, CNSS_PAYS)).toBe(true)
  })

  it('un libellé différent seul est aussi un changement — et il se voit', () => {
    expect(aChangeParRapportAuPays({ ...CNSS_PAYS, contribution_name: 'CNSS (maison)' }, CNSS_PAYS)).toBe(true)
  })

  it('même valeurs = pas de changement', () => {
    expect(aChangeParRapportAuPays({ ...CNSS_PAYS }, CNSS_PAYS)).toBe(false)
  })

  it('les nombres venus du JSON (chaînes) ne créent pas un faux changement', () => {
    //  ⚠️ PostgREST peut rendre « 3.60 » là où l'on a écrit 3.6. Comparer
    //     naïvement ferait croire à une personnalisation à chaque aller-retour.
    expect(aChangeParRapportAuPays({ ...CNSS_PAYS, rate_employee: '3.60' }, CNSS_PAYS)).toBe(false)
  })

  it('une ligne sans valeur pays de référence est un changement (on ne sait pas)', () => {
    expect(aChangeParRapportAuPays({ rate_employee: 5 }, null)).toBe(true)
  })
})

describe('3. La surcharge garde la trace de ce qu’elle remplace', () => {
  it('la surcharge expose les DEUX valeurs pour l’écran', () => {
    const s = surchargeDepuisLePays({ ...CNSS_PAYS, rate_employee: 5 }, CNSS_PAYS)
    expect(s.applique.rate_employee).toBe(5)
    expect(s.pays.rate_employee).toBe(3.6)
  })

  it('sans valeur pays, la surcharge le dit au lieu d’inventer', () => {
    const s = surchargeDepuisLePays({ rate_employee: 5 }, null)
    expect(s.pays).toBeNull()
    expect(s.inconnu).toBe(true)
  })
})

describe('4 bis. Le catalogue du verrou dit les DEUX côtés', () => {
  it('le barème de l’impôt est verrouillé', () => {
    expect(CATALOGUE_VERROU.bareme_its.modifiable).toBe(false)
  })

  it('les taux de cotisations légales sont verrouillés', () => {
    expect(CATALOGUE_VERROU.taux_cotisations_legales.modifiable).toBe(false)
  })

  it('l’abattement et les arrondis restent MODIFIABLES', () => {
    //  ⚠️ Un catalogue qui ne verrouille que d'un côté est un catalogue
    //     incomplet : il laisse croire que tout le reste est interdit.
    expect(CATALOGUE_VERROU.abattement.modifiable).toBe(true)
    expect(CATALOGUE_VERROU.arrondis.modifiable).toBe(true)
  })

  it('chaque entrée porte un motif — un verrou sans raison est arbitraire', () => {
    for (const e of Object.values(CATALOGUE_VERROU)) {
      expect(e.motif).toBeTruthy()
      expect(e.libelle).toBeTruthy()
    }
  })

  it('entreeCatalogue retrouve une règle, et rend null pour l’inconnue', () => {
    expect(entreeCatalogue('bareme_its')).toBe(CATALOGUE_VERROU.bareme_its)
    expect(entreeCatalogue('regle_qui_n_existe_pas')).toBeNull()
  })
})

describe('4 ter. Légale ou maison : où passe la frontière', () => {
  it('les caisses de sécurité sociale sont légales', () => {
    for (const c of ['CNSS', 'CNPS', 'CSS', 'PVID', 'cnps_employee', 'css_employee']) {
      expect(estCotisationLegale(c)).toBe(true)
    }
  })

  it('la santé obligatoire est légale', () => {
    for (const c of ['AMO', 'CAMU']) expect(estCotisationLegale(c)).toBe(true)
  })

  it('les impôts et redevances assis sur le salaire sont légaux', () => {
    for (const c of ['ITS', 'IRPP', 'IPM', 'FNE', 'CRTV', 'TOL', 'VPS']) {
      expect(estCotisationLegale(c)).toBe(true)
    }
  })

  it('une cotisation maison reste LIBRE — le verrou ne doit pas surprendre', () => {
    //  ⚠️ Si le verrou attrapait une mutuelle maison, l'entreprise
    //     contournerait le logiciel au lieu de l'utiliser.
    for (const c of ['MUTUELLE_MAISON', 'PRIME_ANCIENNETE', 'AVANTAGE_LOGEMENT']) {
      expect(estCotisationLegale(c)).toBe(false)
    }
  })

  it('« CNSS_SAL » est légal — et ce code n’existe pas en base, ce qui est normal', () => {
    //  Le motif reconnaît la FAMILLE, pas un code exact : c'est ce qui lui
    //  permet de tenir quand les codes réels changent (CNSS, cnps_employee…).
    expect(estCotisationLegale('CNSS_SAL')).toBe(true)
    expect(estCotisationLegale('AMO_SAL')).toBe(true)
  })

  it('ne confond pas un code qui CONTIENT le motif avec un code qui commence par lui', () => {
    expect(estCotisationLegale('MA_MUTUELLE_CNSS')).toBe(false)
    expect(estCotisationLegale('FOND_CONS')).toBe(false)
  })

  it('is_mandatory=true fait foi, même sur un code inconnu', () => {
    expect(estCotisationLegale('MAISON_OBLIGATOIRE', { is_mandatory: true })).toBe(true)
  })

  it('un code vide n’est pas légal', () => {
    expect(estCotisationLegale('')).toBe(false)
    expect(estCotisationLegale(null)).toBe(false)
  })
})

describe('4. Le verrou : certaines règles ne se modifient pas', () => {
  it('un barème d’impôt non modifiable refuse l’écriture', () => {
    const r = refusVerrou({ regle: 'bareme_its', modifiable: false }, 'entreprise')
    expect(r).not.toBeNull()
    expect(r.message).toMatch(/loi/i)
  })

  it('le verrou tombe AVANT l’écriture, avec le nom de la règle', () => {
    const r = refusVerrou({ regle: 'taux_cnss', modifiable: false }, 'entreprise')
    expect(r.message).toContain('taux_cnss')
  })

  it('une règle modifiable passe', () => {
    expect(refusVerrou({ regle: 'abattement', modifiable: true }, 'entreprise')).toBeNull()
  })

  it('un verrou absent ne bloque pas : l’absence n’est pas une interdiction', () => {
    //  ⚠️ Le contraire — présumer verrouillé par défaut — empêcherait toute
    //     personnalisation sur les 22 pays qui n'ont pas encore de drapeau.
    expect(refusVerrou({ regle: 'abattement' }, 'entreprise')).toBeNull()
  })

  it('une règle de pays qui n’existe pas dans le catalogue est modifiable', () => {
    expect(refusVerrou(null, 'entreprise')).toBeNull()
  })
})

describe('5. Le verrou ne s’applique que si le PAYS fournit la règle', () => {
  it('le barème est refusé quand le pays fournit un barème', () => {
    const r = refusVerrou(entreeCatalogue('bareme_its'), 'entreprise', { paysFournit: true })
    expect(r).not.toBeNull()
  })

  it('le barème est LIBRE quand le pays n’en fournit aucun', () => {
    //  ⚠️ Mesuré le 9/12/2026 : 10 pays sur 22 (CF, CV, FR, GN, GQ, ML, NE,
    //     NG, TD, TG) n'ont aucune tranche au modèle. Un verrou inconditionnel
    //     y interdisait toute saisie — la paie devenait impossible, et le
    //     message renvoyait vers une « configuration du pays » qui n'avait
    //     rien à corriger. On ne protège pas une loi qui n'existe pas.
    expect(refusVerrou(entreeCatalogue('bareme_its'), 'entreprise', { paysFournit: false })).toBeNull()
  })

  it('par défaut, le verrou s’applique — le silence ne désarme pas la loi', () => {
    //  L'appelant qui ne dit rien n'obtient pas l'exemption par omission.
    expect(refusVerrou(entreeCatalogue('bareme_its'), 'entreprise')).not.toBeNull()
  })

  it('le refus nomme la règle en français et son motif, pas son code technique', () => {
    const r = refusVerrou(entreeCatalogue('bareme_its'), 'entreprise')
    expect(r.message).toContain('impôt sur les traitements et salaires')
    expect(r.message).toContain('loi de finances')
  })

  it('une règle modifiable reste libre même si le pays la fournit', () => {
    expect(refusVerrou(entreeCatalogue('abattement'), 'entreprise', { paysFournit: true })).toBeNull()
  })
})

describe('6. La tranche fiscale sait d’où elle vient, comme la cotisation', () => {
  const B = { bracket_name: 'Jusqu’à 60 000', min_amount: 0, max_amount: 60000, tax_rate: 0, bracket_order: 1 }

  it('une tranche créée par l’entreprise est PERSONNELLE', () => {
    //  ⚠️ L'écran de tranche n'écrivait AUCUNE origine au 133 : la base mettait
    //     son défaut. Avant le 133 c'était 'pays' (la tranche maison était
    //     effacée au changement de pays) ; depuis, 'personnalisee' (la copie du
    //     pays survivait à tort). Les deux sont faux, chacun dans un sens.
    const e = origineDEcriture(B, { creeParEntreprise: true })
    expect(e.origine).toBe(ORIGINES.PERSONNALISEE)
    expect(e.valeur_pays).toBeNull()
  })

  it('une tranche identique au pays reste une tranche du pays', () => {
    const e = origineDEcriture({ ...B }, { valeurPays: B, creeParEntreprise: false })
    expect(e.origine).toBe(ORIGINES.PAYS)
  })

  it('une tranche dont le taux change est une SURCHARGE qui garde le taux du pays', () => {
    const e = origineDEcriture({ ...B, tax_rate: 5 }, { valeurPays: B, creeParEntreprise: false })
    expect(e.origine).toBe(ORIGINES.SURCHARGE)
    expect(e.valeur_pays.tax_rate).toBe(0)
    expect(e.origine_base).toBe('personnalisee')
  })
})

describe('7. L’écart se dit en français — c’est lui qui manquait en avril', () => {
  //  ⚠️ LE CAS RÉEL, MESURÉ LE 10/12/2026.
  //     Bulletin d'avril d'EN-NOUS : une seule tranche, 50 % de 200 000 à
  //     300 000, au lieu du barème camerounais 10/15/25/35. Impôt retenu
  //     16 806 F, impôt légal 27 008 F. Aucun écran ne le disait.
  const TRANCHE_PAYS_CMR = { bracket_name: 'Tranche 2', min_amount: 166666.75, max_amount: 250000, tax_rate: 15, bracket_order: 2 }
  const TRANCHE_MAISON = { bracket_name: 'Tranche maison', min_amount: 200000, max_amount: 300000, tax_rate: 50, bracket_order: 2 }

  it('le barème maison d’avril est signalé comme ÉCART, avec les deux taux', () => {
    const e = ecartEnClair(TRANCHE_MAISON, TRANCHE_PAYS_CMR, { unite: 'pourcent' })
    expect(e.niveau).toBe('ecart')
    expect(e.detail).toContain('50 %')
    expect(e.detail).toContain('15 %')
  })

  it('une tranche identique au pays est dite CONFORME, et effaçable', () => {
    const e = ecartEnClair({ ...TRANCHE_PAYS_CMR }, TRANCHE_PAYS_CMR, { unite: 'pourcent' })
    expect(e.niveau).toBe('conforme')
    expect(e.detail).toMatch(/remplacée/)
  })

  it('sans référence pays, on dit INCONNU — pas « conforme », pas « écart »', () => {
    //  ⚠️ « Conforme » sans référence serait un mensonge rassurant ;
    //     « écart » alarmerait pour une règle qui n'a rien à voir avec le pays.
    const e = ecartEnClair(TRANCHE_MAISON, null, { unite: 'pourcent' })
    expect(e.niveau).toBe('inconnu')
    expect(e.detail).toMatch(/vient de l’entreprise/)
  })

  it('un écart de cotisation nomme le taux salarial et patronal', () => {
    const e = ecartEnClair(
      { ...CNSS_PAYS, rate_employee: 5 },
      CNSS_PAYS,
      { unite: 'pourcent' },
    )
    expect(e.niveau).toBe('ecart')
    expect(e.detail).toContain('Taux salarial')
    expect(e.detail).toContain('5 %')
    expect(e.detail).toContain('3,6 %')
  })

  it('l’écart dit ce qui se passe ensuite : la règle survit au pays', () => {
    const e = ecartEnClair({ ...CNSS_PAYS, rate_employee: 5 }, CNSS_PAYS, { unite: 'pourcent' })
    expect(e.detail).toMatch(/restera si le pays change/)
  })

  it('un montant fixe qui change est signalé en francs, pas en taux', () => {
    const pays = { contribution_code: 'MUT', calculation_method: 'fixed', fixed_amount: 2000 }
    const e = ecartEnClair({ ...pays, fixed_amount: 5000 }, pays)
    expect(e.niveau).toBe('ecart')
    //  ⚠️ `toLocaleString('fr-FR')` rend une ESPACE FINE INSÉCABLE
    //     (U+202F), pas une espace ordinaire. C'est la typographie
    //     française correcte ; on normalise donc avant de comparer, plutôt
    //     que d'exiger une espace fausse dans le code.
    const plat = e.detail.replace(/\u202f|\u00a0/g, ' ')
    expect(plat).toContain('5 000')
    expect(plat).toContain('2 000')
  })

  it('les nombres venus de la base (« 3.60 ») ne créent pas un faux écart', () => {
    const e = ecartEnClair({ ...CNSS_PAYS, rate_employee: '3.60' }, CNSS_PAYS, { unite: 'pourcent' })
    expect(e.niveau).toBe('conforme')
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// LA MÉMOIRE DE LA SURCHARGE, EN UNE LIGNE
//
// Mesure du 10/12/2026 : sur EN-NOUS, il fallait ouvrir onze cartes pour
// découvrir qu'un barème maison remplaçait celui du pays. Le résumé doit
// répondre à « y a-t-il quelque chose à regarder ? » sans qu'on ouvre rien.
//
// ⚠️ LES TROIS ÉTATS NE SE FONDENT PAS. Additionner conformes + inconnus
//    ferait passer une vérification IMPOSSIBLE pour une vérification réussie.
// ═══════════════════════════════════════════════════════════════════════════

describe('resumeEcarts', () => {
  const pays = [
    { contribution_code: 'CNSS_SAL', rate_employee: 3.6 },
    { contribution_code: 'CNSS_PAT', rate_employer: 15.4 },
    { contribution_code: 'ITS', rate_employee: 15 },
  ]

  it('compte séparément conformes, écarts et sans-référence', () => {
    const lignes = [
      { contribution_code: 'CNSS_SAL', rate_employee: 3.6 },   // conforme
      { contribution_code: 'CNSS_PAT', rate_employer: 20 },    // écart
      { contribution_code: 'MAISON', rate_employee: 5 },       // sans référence
    ]
    const r = resumeEcarts(lignes, pays, { unite: () => 'pourcent' })
    expect(r).toMatchObject({ total: 3, conformes: 1, ecarts: 1, inconnus: 1 })
    expect(r.aRegarder).toBe(true)
  })

  it('« sans référence » n’est PAS compté comme un écart à regarder', () => {
    //  ⚠️ Une cotisation maison n'est pas une faute : c'est le modèle pays
    //     qui ne la connaît pas. L'appeler « écart » alarmerait à tort.
    const r = resumeEcarts([{ contribution_code: 'MAISON', rate_employee: 5 }], pays)
    expect(r.inconnus).toBe(1)
    expect(r.ecarts).toBe(0)
    expect(r.aRegarder).toBe(false)
  })

  it('la phrase nomme les trois états dans l’ordre du danger', () => {
    const r = resumeEcarts(
      [
        { contribution_code: 'CNSS_PAT', rate_employer: 20 },
        { contribution_code: 'MAISON', rate_employee: 5 },
        { contribution_code: 'CNSS_SAL', rate_employee: 3.6 },
      ],
      pays,
      { unite: () => 'pourcent' },
    )
    expect(r.phrase).toMatch(/^1 règle s’écarte du pays · 1 sans référence pays · 1 conforme\.$/)
  })

  it('le cas réel d’avril : une seule tranche maison à 50 % est UN écart', () => {
    const tranchesPays = [
      { bracket_order: 1, tax_rate: 10 },
      { bracket_order: 2, tax_rate: 15 },
      { bracket_order: 3, tax_rate: 25 },
      { bracket_order: 4, tax_rate: 35 },
    ]
    const maison = [{ bracket_order: 1, tax_rate: 50 }]
    const r = resumeEcarts(maison, tranchesPays, { unite: () => 'pourcent' })
    expect(r.ecarts).toBe(1)
    expect(r.total).toBe(1)
  })

  it('aucune règle : la phrase le dit, sans division ni zéro trompeur', () => {
    const r = resumeEcarts([], pays)
    expect(r.total).toBe(0)
    expect(r.phrase).toBe('Aucune règle à comparer pour l’instant.')
  })

  it('une règle conforme au pluriel s’accorde', () => {
    const r = resumeEcarts(
      [
        { contribution_code: 'CNSS_SAL', rate_employee: 3.6 },
        { contribution_code: 'CNSS_PAT', rate_employer: 15.4 },
      ],
      pays,
      { unite: () => 'pourcent' },
    )
    expect(r.phrase).toMatch(/^2 conformes\.$/)
  })
})
