import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  SENS_ECART,
  reglePays,
  lienRegleUtilisable,
  comparerMajorationAuPlancher,
  decompteConforme,
  contingent,
  baremePays,
  controlerConfiguration,
  controlerConges,
  nonFixeParLaLoi,
  DOMAINE_HS,
  DOMAINE_TEMPS,
  DOMAINE_CONGES,
} from '../conformiteTempsTravail'
import { obligationPays, fichePays } from '../../data/pays'
import { validerObligation } from '../socleJuridique'

/**
 * LA CONFORMITÉ DU TEMPS DE TRAVAIL — les textes contre les réglages
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ CE QUE CES TESTS PROTÈGENT
 *
 *   1. LE MODULE NE PORTE AUCUN CHIFFRE BÉNINOIS. Les majorations viennent de
 *      la fiche. Un `50` écrit ici serait un jour faux pour un autre pays —
 *      et c'est exactement le défaut qu'on a passé quatre rounds à corriger.
 *
 *   2. LE SENS DE LA COMPARAISON. Une majoration de 60 % quand la loi en
 *      exige 50 n'est pas une infraction : elle est plus favorable. Confondre
 *      les deux ferait crier au scandale sur une entreprise généreuse.
 *
 *   3. LE PLAFOND S'INVERSE. 10 h sous un plafond de 12 h est conforme ;
 *      14 h ne l'est pas. Le même comparateur ne peut pas servir aux deux.
 *
 *   4. UN PAYS SANS RÈGLE N'EST PAS UN PAYS CONFORME. C'est le défaut le plus
 *      grave trouvé en montant le cas réel : zéro infraction sur zéro règle
 *      ressortait « conforme ».
 *
 *   5. L'ÉCART D'UN DROIT NON VÉRIFIABLE VAUT `null`, PAS `0`.
 */

const ICI = dirname(fileURLToPath(import.meta.url))
const codeSeul = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')

// ── Les réglages RÉELS d'En-Nous, lus dans `overtime_settings` le 24/10/2026 ──
const CONFIG_EN_NOUS = {
  rate_normal: 12.0,
  rate_major: 35.0,
  rate_sunday: 60.0,
  rate_holiday: 60.0,
  calculation_mode: 'daily',
  daily_threshold: 8.0,
  daily_threshold_major: 10.0,
  weekly_threshold: 48.0,
  weekly_threshold_major: 48.0,
  include_weekends: true,
  auto_calculate: true,
  require_approval: false,
}

// ── Les deux salariés réels d'En-Nous ────────────────────────────────────────
const SALARIES_EN_NOUS = [
  { id: 's1', first_name: 'Hippo', last_name: 'BIYOKILA', hire_date: '2026-01-01' },
  { id: 's2', first_name: 'Emma', last_name: 'BAYLE', hire_date: null },
]
const SOLDES_EN_NOUS = {
  s1: { acquired: 24, taken: 0 },
  s2: { acquired: 24, taken: 0 },
}

describe('0. Aucun chiffre ne devient vérifié par une preuve globale de domaine', () => {
  it('refuse les candidats actuels tant que UUID, version et applicabilité ne sont pas établis', () => {
    expect(lienRegleUtilisable('BJ', DOMAINE_TEMPS, 'duree_hebdomadaire').ok).toBe(false)
    expect(lienRegleUtilisable('BJ', DOMAINE_TEMPS, 'duree_hebdomadaire').code).toBe('uuid_non_resolu')
  })

  it('ne traite pas une clé absente comme un lien utilisable', () => {
    expect(lienRegleUtilisable('BJ', DOMAINE_TEMPS, 'cle_inexistante').code).toBe('sources_manquantes')
  })
})

describe('1. Le module ne porte aucun chiffre béninois', () => {
  const code = codeSeul(readFileSync(resolve(ICI, '../conformiteTempsTravail.js'), 'utf8'))

  it('aucune majoration écrite en dur', () => {
    //  ⚠️ On cible les VALEURS de loi, pas tout nombre : `let majorationDue = 0`
    //     est un accumulateur de calcul, parfaitement légitime. Ce qui serait
    //     fautif, c'est un `valeur: 50` ou un `majorations: [{ jours: 2 }]`.
    expect(code).not.toMatch(/valeur\s*:\s*(12|35|50|100)\b/)
    expect(code).not.toMatch(/majorations\s*:\s*\[/)
    expect(code).not.toMatch(/majoration\w*\s*:\s*\{?\s*(12|35|50|100)\b/)
  })

  it('aucun contingent annuel en dur', () => {
    expect(code).not.toMatch(/\b240\b/)
  })

  it('aucune plage de nuit en dur', () => {
    expect(code).not.toMatch(/21\s*h\s*[→-]\s*5/)
  })

  it('aucun seuil d’ancienneté de congé en dur', () => {
    expect(code).not.toMatch(/apres_annees\s*:\s*\d/)
  })

  it('mais il lit bien la fiche', () => {
    expect(code).toContain('obligationPays')
    expect(code).toContain('regles')
  })
})

describe('2. Le plancher vient de la fiche, et il est lu', () => {
  it('la 41e-48e heure sort à 12 % pour le Bénin', () => {
    const r = reglePays('BJ', DOMAINE_HS, 'majoration_41_48')
    expect(r.valeur).toBe(12)
    expect(r.article).toBe('art. 147')
  })

  it('au-delà de la 48e, 35 %', () => {
    expect(reglePays('BJ', DOMAINE_HS, 'majoration_au_dela_48').valeur).toBe(35)
  })

  it('le dimanche de jour, 50 %', () => {
    expect(reglePays('BJ', DOMAINE_HS, 'majoration_dimanche_ferie_jour').valeur).toBe(50)
  })

  it('la nuit du dimanche, 100 %', () => {
    expect(reglePays('BJ', DOMAINE_HS, 'majoration_nuit_dimanche_ferie').valeur).toBe(100)
  })

  it('une clé inexistante rend null, jamais 0', () => {
    //  ⚠️ Un plancher à 0 rendrait TOUTE majoration conforme.
    expect(reglePays('BJ', DOMAINE_HS, 'majoration_inventee')).toBeNull()
  })

  it('un pays sans règle rend null aussi', () => {
    expect(reglePays('CG', DOMAINE_HS, 'majoration_41_48')).toBeNull()
  })
})

describe('3. Le sens de la comparaison décide de la formulation', () => {
  const plancher = { libelle: 'test', valeur: 50, article: 'art. X' }

  it('30 % contre un plancher de 50 % est une INFRACTION', () => {
    const v = comparerMajorationAuPlancher(30, plancher)
    expect(v.sens).toBe(SENS_ECART.INFRACTION)
    expect(v.ecart).toBe(-20)
    expect(v.texte).toContain('INFÉRIEUR')
  })

  it('50 % est le PLANCHER, exactement', () => {
    const v = comparerMajorationAuPlancher(50, plancher)
    expect(v.sens).toBe(SENS_ECART.PLANCHER)
    expect(v.ecart).toBe(0)
  })

  it('60 % est FAVORABLE, et ce n’est pas une infraction', () => {
    const v = comparerMajorationAuPlancher(60, plancher)
    expect(v.sens).toBe(SENS_ECART.FAVORABLE)
    expect(v.ecart).toBe(10)
    expect(v.texte).toContain('AU-DESSUS')
    expect(v.texte).toContain('légal')
  })

  it('une valeur absente n’est pas zéro : c’est NON_RÈGLE', () => {
    const v = comparerMajorationAuPlancher(null, plancher)
    expect(v.sens).toBe(SENS_ECART.NON_REGLE)
    expect(v.texte).toContain("Ce n'est pas zéro")
  })

  it('un plancher non déclaré ne se compare pas', () => {
    const v = comparerMajorationAuPlancher(60, null)
    expect(v.sens).toBe(SENS_ECART.NON_DECLARE)
    expect(v.ecart).toBeNull()
  })
})

describe('4. Le décompte journalier n’est pas le décompte légal', () => {
  it('la loi béninoise décompte à la SEMAINE', () => {
    expect(reglePays('BJ', DOMAINE_HS, 'decompte').valeur).toBe('hebdomadaire')
  })

  it('⚠️ En-Nous décompte au JOUR : un ÉCART à la loi, pas une faveur', () => {
    //  ⚠️ ROUND 169 — CHANGEMENT DE QUALIFICATION, SUR DÉCISION DU FONDATEUR.
    //
    //     Le test précédent rangeait ce cas sous « FAVORABLE ». C'était une
    //     erreur de hiérarchie : ranger un écart sous « favorable » revient à
    //     faire passer la règle d'entreprise AVANT la loi.
    //
    //     La règle posée est explicite : la loi d'abord ; si la loi est vide,
    //     la convention ; si les deux sont vides, l'entreprise établit sa
    //     règle. Un décompte journalier n'est donc PAS « la loi appliquée » —
    //     même s'il est admis.
    const v = decompteConforme('BJ', 'daily')
    expect(v.sens).toBe(SENS_ECART.ECART_A_LA_LOI)
    expect(v.texte).toContain('PAS la loi')
    //  Et il continue de dire que ce n'est pas une infraction : la nuance
    //  n'est pas de durcir, elle est de ne pas confondre.
    expect(v.texte).toContain("Ce n'est pas une infraction")
    expect(v.texte).toContain('la loi d\'abord')
  })

  it('un décompte hebdomadaire est le plancher', () => {
    expect(decompteConforme('BJ', 'hebdomadaire').sens).toBe(SENS_ECART.PLANCHER)
  })

  it('un mode absent est NON_RÈGLE, pas conforme', () => {
    expect(decompteConforme('BJ', null).sens).toBe(SENS_ECART.NON_REGLE)
  })
})

describe('5. Le contingent n’est PAS un plafond', () => {
  it('240 heures, et le module le dit', () => {
    const c = contingent('BJ')
    expect(c.valeur).toBe(240)
    expect(c.est_un_plafond).toBe(false)
  })

  it('le texte parle d’AUTORISATION, pas d’interdiction', () => {
    const c = contingent('BJ')
    expect(c.texte).toContain('AUTORISATION')
    expect(c.texte).toContain("Ce n'est pas un plafond")
  })

  it('le Congo ne déclare aucun contingent', () => {
    expect(contingent('CG')).toBeNull()
  })
})

describe('6. Ce que la loi ne fixe PAS est déclaré comme tel', () => {
  it('l’amplitude journalière n’est pas fixée par le code béninois', () => {
    const non = nonFixeParLaLoi('BJ', DOMAINE_TEMPS)
    const amplitude = non.find(x => x.cle === 'amplitude_journaliere')
    expect(amplitude).toBeTruthy()
    //  ⚠️ Le motif a CHANGÉ au round 158, et c'est le fond du travail : la
    //     première version disait « aucun décret n'a été lu ». Depuis, le
    //     décret 98-368 a été lu — et il ne fixe QUE la répartition. Le motif
    //     devait donc dire « rien ne la fixe », pas « on ne l'a pas trouvé ».
    expect(amplitude.motif).toContain('AUCUN texte lu ne fixe')
  })

  it('le cumul nuit + majoration n’est pas tranché', () => {
    const non = nonFixeParLaLoi('BJ', DOMAINE_HS)
    expect(non.some(x => x.cle === 'cumul_nuit_et_majoration')).toBe(true)
  })

  it('la contrepartie en repos du travail de nuit n’existe pas au Bénin', () => {
    const non = nonFixeParLaLoi('BJ', 'travail_nuit')
    const c = non.find(x => x.cle === 'contrepartie_nuit')
    expect(c.motif).toContain('MAJORATION SALARIALE')
    expect(c.motif).toContain('PAS')
  })
})

describe('7. La configuration réelle d’En-Nous est conforme et plus favorable', () => {
  const c = controlerConfiguration('BJ', CONFIG_EN_NOUS)

  it('aucune infraction', () => {
    expect(c.infractions).toHaveLength(0)
    expect(c.conforme).toBe(true)
    expect(c.complet).toBe(true)
  })

  it('les deux planchers de base sont atteints exactement', () => {
    const v = c.controles.filter(x => x.sens === SENS_ECART.PLANCHER)
    expect(v.map(x => x.cle)).toContain('rate_normal')
    expect(v.map(x => x.cle)).toContain('rate_major')
  })

  it('dimanche et jour férié sont plus favorables que la loi', () => {
    const favorables = c.favorables.map(x => x.cle)
    expect(favorables).toContain('rate_sunday')
    expect(favorables).toContain('rate_holiday')
  })

  it('le verdict le dit sans flatter', () => {
    expect(c.verdict).toContain('2 réglage(s) plus favorable(s)')
  })

  it('et 10 h reste sous le plafond de 12 h', () => {
    const jour = c.controles.find(x => x.cle === 'daily_threshold_major')
    expect(jour.sens).toBe(SENS_ECART.PLANCHER)
    expect(jour.plancher).toBe(12)
  })
})

describe('8. Une entreprise sous le plancher est signalée', () => {
  it('12 % ramené à 10 % devient une infraction', () => {
    const c = controlerConfiguration('BJ', { ...CONFIG_EN_NOUS, rate_normal: 10 })
    expect(c.conforme).toBe(false)
    expect(c.infractions).toHaveLength(1)
    expect(c.infractions[0].cle).toBe('rate_normal')
    expect(c.verdict).toContain('SOUS le plancher')
  })
})

describe('9. Un plafond journalier dépassé est une infraction', () => {
  it('14 h dépasse les 12 h de l’article 146', () => {
    const c = controlerConfiguration('BJ', { ...CONFIG_EN_NOUS, daily_threshold_major: 14 })
    const jour = c.controles.find(x => x.cle === 'daily_threshold_major')
    expect(jour.sens).toBe(SENS_ECART.INFRACTION)
    expect(jour.texte).toContain('DÉPASSE')
  })

  it('et le même comparateur ne sert pas aux deux sens', () => {
    //  ⚠️ 14 h est au-dessus du plafond (infraction) alors que 60 % est
    //     au-dessus du plancher (favorable). Si les deux passaient par le
    //     même comparateur, l'un des deux serait faux.
    const plafond = controlerConfiguration('BJ', { ...CONFIG_EN_NOUS, daily_threshold_major: 14 })
    const majoration = controlerConfiguration('BJ', { ...CONFIG_EN_NOUS, rate_sunday: 60 })
    expect(plafond.controles.find(x => x.cle === 'daily_threshold_major').sens)
      .toBe(SENS_ECART.INFRACTION)
    expect(majoration.controles.find(x => x.cle === 'rate_sunday').sens)
      .toBe(SENS_ECART.FAVORABLE)
  })
})

describe('10. Un pays sans règle n’est PAS un pays conforme', () => {
  const c = controlerConfiguration('CG', CONFIG_EN_NOUS)

  it('le verdict est NON VÉRIFIABLE', () => {
    expect(c.verdict).toContain('NON VÉRIFIABLE')
    expect(c.verdict).toContain('ignorance')
  })

  it('conforme vaut null, ni vrai ni faux', () => {
    //  ⚠️ C'était le défaut : `true`, parce que zéro infraction sur zéro règle.
    expect(c.conforme).toBeNull()
  })

  it('aucun contrôle n’a de plancher lu', () => {
    expect(c.non_declares.length).toBe(c.controles.length)
  })

  it('aucune infraction n’est inventée non plus', () => {
    expect(c.infractions).toHaveLength(0)
  })
})

describe('11. Les congés d’En-Nous : un droit qu’on ne peut pas vérifier', () => {
  const c = controlerConges('BJ', SALARIES_EN_NOUS, SOLDES_EN_NOUS)

  it('Hippo, embauché le 01/01/2026, a 24 jours : conforme', () => {
    const h = c.lignes.find(l => l.salarie.includes('BIYOKILA'))
    expect(h.attendu).toBe(24)
    expect(h.acquis).toBe(24)
    expect(h.ecart).toBe(0)
    expect(h.manques).toHaveLength(0)
  })

  it('Emma n’a PAS de date d’embauche : son écart vaut null, pas 0', () => {
    const e = c.lignes.find(l => l.salarie.includes('BAYLE'))
    expect(e.embauche).toBeNull()
    expect(e.ecart).toBeNull()
    expect(e.manques).toHaveLength(1)
    expect(e.manques[0].cle).toBe('date_embauche')
  })

  it('et son manque dit pourquoi cela compte', () => {
    const e = c.lignes.find(l => l.salarie.includes('BAYLE'))
    expect(e.manques[0].texte).toContain('période de référence')
    expect(e.manques[0].texte).toContain('hypothèse')
  })

  it('le verdict nomme le salarié non vérifiable, pas une conformité', () => {
    expect(c.verdict).toContain('ne peut pas être vérifié')
    expect(c.verdict).not.toContain('conformes')
  })
})

describe('12. Les paliers d’ancienneté sont 20 / 25 / 30 ans — le texte, pas les blogs', () => {
  it('le pays déclare bien ces trois paliers', () => {
    const c = controlerConges('BJ', [], {})
    expect(c.majorations_declarees.map(m => m.apres_annees)).toEqual([20, 25, 30])
  })

  it('un salarié de 22 ans d’ancienneté doit 24 + 2 = 26 jours', () => {
    const c = controlerConges('BJ',
      [{ id: 'v', last_name: 'ANCIEN', first_name: 'Vieux', hire_date: '2004-01-01' }],
      { v: { acquired: 24 } })
    expect(c.lignes[0].majoration_due).toBe(2)
    expect(c.lignes[0].attendu).toBe(26)
  })

  it('et 24 jours acquis deviennent un écart négatif de 2', () => {
    const c = controlerConges('BJ',
      [{ id: 'v', last_name: 'ANCIEN', first_name: 'Vieux', hire_date: '2004-01-01' }],
      { v: { acquired: 24 } })
    expect(c.lignes[0].ecart).toBe(-2)
    expect(c.en_ecart).toHaveLength(1)
  })

  it('⚠️ un salarié de 22 ans ne doit RIEN de plus si les paliers étaient 15/20/25', () => {
    //  Ce test est le garde-fou : avec les seuils faux annoncés par plusieurs
    //  sites, il aurait dû 4 jours (palier 20 ans) au lieu de 2. Le texte dit
    //  20/25/30, donc le palier de 25 ans n'est pas atteint à 22 ans.
    const c = controlerConges('BJ',
      [{ id: 'v', last_name: 'ANCIEN', first_name: 'Vieux', hire_date: '2004-01-01' }],
      { v: { acquired: 24 } })
    expect(c.lignes[0].majoration_due).not.toBe(4)
    expect(c.lignes[0].majoration_due).toBe(2)
  })
})

describe('13. Le barème d’un pays se lit, il ne s’écrit pas', () => {
  it('le Bénin rend un barème complet', () => {
    const b = baremePays('BJ')
    expect(b.declare).toBe(true)
    expect(b.duree.hebdomadaire.valeur).toBe(40)
    expect(b.majorations).toHaveLength(5)
    expect(b.nuit.plage.valeur).toBe('21 h → 5 h')
    expect(b.conges.acquisition_mensuelle.valeur).toBe(2)
  })

  it('le Bénin déclare ce qu’il ne fixe pas', () => {
    const b = baremePays('BJ')
    expect(b.duree.non_fixe.map(x => x.cle)).toContain('amplitude_journaliere')
    expect(b.nuit.non_fixe.map(x => x.cle)).toContain('contrepartie_nuit')
  })

  it('le Congo rend un barème VIDE, pas un barème à zéro', () => {
    const b = baremePays('CG')
    expect(b.declare).toBe(false)
    expect(b.majorations).toHaveLength(0)
    expect(b.contingent).toBeNull()
    expect(b.conges).toBeNull()
  })

  it('et sa preuve est la loi NON LUE, pas une absence de source', () => {
    //  ⚠️ Le module ne rend pas `null` : il rend la source congolaise en
    //     `NON_LU`. C'est plus utile que rien — « voici le texte, je ne l'ai
    //     pas ouvert ». Ce qui serait faux, c'est de la rendre `LU`.
    const b = baremePays('CG')
    expect(b.preuve).not.toBeNull()
    expect(b.preuve.preuve).toBe('NON_LU')
    expect(b.declare).toBe(false)
  })
})

describe('14. La maternité béninoise : 14 semaines, mais pas 6 + 8 dans tous les cas', () => {
  const o = () => obligationPays('BJ', 'femmes_enceintes')
  const regle = (cle) => o().forme.regles.find(r => r.cle === cle)

  it('l’obligation est utilisable et ses 15 règles sont sourcées', () => {
    expect(o().etat).toBe('PLANCHER_LEGAL')
    expect(o().forme.regles).toHaveLength(15)
    expect(o().forme.regles.filter(r => !r.article)).toHaveLength(0)
  })

  it('six semaines avant, huit après, quatorze au total', () => {
    expect(regle('conges_maternite_avant').valeur).toBe(6)
    expect(regle('conges_maternite_apres').valeur).toBe(8)
    expect(regle('conges_maternite_total').valeur).toBe(14)
  })

  it('⚠️ un accouchement AVANT la date présumée proroge jusqu’à 14 semaines accomplies', () => {
    //  Un calcul qui fait toujours 6 + 8 donnerait la même chose ici par
    //  hasard, mais le texte pose un PLANCHER ABSOLU : la nature de la règle
    //  doit le dire, sinon rien n'empêche de la traiter comme un simple total.
    expect(regle('conges_maternite_total').nature)
      .toBe('plancher_absolu_quel_que_soit_le_calendrier')
  })

  it('⚠️ un accouchement APRÈS la date présumée impose 8 semaines après, pas 6 + 8', () => {
    const r = regle('conge_prenatal_si_accouchement_tardif')
    expect(r.valeur).toBe(8)
    expect(r.note).toContain('APRÈS')
    expect(r.note).toContain('déjà pris plus de six semaines')
  })

  it('quatre semaines de prorogation, et elles ne s’ajoutent pas au total', () => {
    expect(regle('prorogation').valeur).toBe(4)
    expect(regle('prorogation').cumul_avec_total).toBe(false)
  })

  it('le salaire est « total » mais versé selon les modalités de la CNSS', () => {
    const r = regle('salaire_pendant_le_conge')
    expect(r.valeur).toBe('totalité')
    //  ⚠️ Sans cette précision, on facture la totalité à l'employeur.
    expect(r.modalite).toContain('caisse de sécurité sociale')
  })

  it('la faute lourde doit être ÉTRANGÈRE à la grossesse', () => {
    const r = regle('licenciement_interdit_motif')
    expect(r.unite).toContain('NON LIÉE')
    expect(r.precision).toContain('ÉTRANGÈRE')
  })

  it('douze mois de salaire minimum en cas de licenciement irrégulier', () => {
    expect(regle('dommages_interets_minimum').valeur).toBe(12)
    expect(regle('dommages_interets_minimum').unite).toContain('mois de salaire')
  })

  it('l’allaitement : une heure par jour pendant quinze mois', () => {
    expect(regle('allaitement_duree').valeur).toBe(1)
    expect(regle('allaitement_duree').unite).toContain('par journée de travail')
    expect(regle('allaitement_periode').valeur).toBe(15)
  })

  it('⚠️ les travaux interdits ne sont PAS dans la loi : elle renvoie à un arrêté', () => {
    const non = o().forme.non_fixe_par_la_loi.find(x => x.cle === 'travaux_interdits')
    expect(non.motif).toContain('art. 168'.replace('art. 168', 'article 168'))
    expect(non.motif).toContain("n'a PAS été lu")
  })

  it('et aucun délai administratif n’est inventé sur une grossesse', () => {
    //  ⚠️ Coller les 15 jours de justification comme « délai » d'obligation
    //     ferait croire à une formalité à déposer. Il n'y en a pas.
    expect(o().delai).toBeNull()
    expect(o().destinataires).toHaveLength(0)
  })

  it('l’obligation est valide au sens du socle', () => {
    expect(validerObligation(o()).ok).toBe(true)
  })
})

describe('15. Les heures d’équivalence — la dérogation qui n’en est pas une', () => {
  const regle = () => obligationPays('BJ', 'temps_travail').forme.regles
    .find(r => r.cle === 'heures_equivalence')

  it('les sept secteurs du décret 98-368 sont enregistrés', () => {
    expect(regle()).toBeTruthy()
    //  Le décret énumère 7 lignes mais l'hôtellerie en porte deux (cuisiniers
    //  et autres) : 8 entrées pour 7 secteurs.
    expect(regle().secteurs).toHaveLength(8)
  })

  it('les valeurs du décret sont exactes', () => {
    const parSecteur = Object.fromEntries(regle().secteurs.map(s => [s.heures, s.secteur]))
    expect(regle().secteurs.map(s => s.heures)).toEqual([48, 45, 42, 46, 46, 45, 50, 56])
    expect(parSecteur[56]).toContain('Gardiens')
    expect(parSecteur[50]).toContain('coiffure')
  })

  it('⚠️ ce n’est PAS une dérogation : 48 h d’hôtellerie ne font pas 8 h sup', () => {
    expect(regle().nature).toBe('equivalence_et_non_derogation')
  })

  it('et le texte dit ce qui se passe AU-DELÀ de l’équivalence', () => {
    expect(regle().au_dela).toContain('heures supplémentaires')
  })

  it('l’avantage acquis joue dans l’autre sens', () => {
    expect(regle().avantage_acquis).toContain('INFÉRIEURE')
    expect(regle().avantage_acquis).toContain('plafond, pas un objectif')
  })

  it('le décret est une source LU de l’obligation temps de travail', () => {
    expect(obligationPays('BJ', 'temps_travail').sources).toContain('decret_98_368')
    const src = fichePays('BJ').sources.find(s => s.cle === 'decret_98_368')
    expect(src.preuve).toBe('LU')
  })

  it('⚠️ l’amplitude reste non fixée, et le motif dit pourquoi', () => {
    //  Le décret est LU, et il ne fixe QUE la répartition (art. 6). Dire
    //  « aucun décret n'a été lu » serait devenu faux.
    const non = obligationPays('BJ', 'temps_travail').forme.non_fixe_par_la_loi
    const amplitude = non.find(x => x.cle === 'amplitude_journaliere')
    expect(amplitude.motif).toContain('AUCUN texte lu ne fixe')
    expect(amplitude.motif).toContain("l'appréciation du chef d'entreprise")
    expect(amplitude.motif).not.toContain("n'a été lu")
  })
})

describe('16. Le bulletin de paie — les quinze mentions de l’arrêté', () => {
  const o = () => obligationPays('BJ', 'bulletin_paie')

  it('le dixième domaine est désormais PROUVÉ', () => {
    expect(o().etat).toBe('PROUVE')
  })

  it('quinze mentions viennent de l’arrêté, et pas une de moins', () => {
    const ar = o().forme.mentions.filter(m => m.autorite === 'ARRETE')
    expect(ar).toHaveLength(15)
    expect(ar.every(m => m.article === 'art. 3')).toBe(true)
  })

  it('les quatre mentions conventionnelles restent identifiées comme telles', () => {
    const cv = o().forme.mentions.filter(m => m.autorite === 'CONVENTION')
    expect(cv).toHaveLength(4)
    expect(cv.every(m => m.source === 'cct_2005')).toBe(true)
  })

  it('⚠️ l’arrêté ne fixe AUCUN modèle graphique', () => {
    const src = fichePays('BJ').sources.find(s => s.cle === 'bulletin_paie_2003')
    expect(src.preuve).toBe('LU')
    expect(src.ne_dit_pas.some(t => t.includes('AUCUN modèle graphique'))).toBe(true)
  })

  it('l’émargement est un ACTE, pas une mention', () => {
    const f = o().forme.formalites
    expect(f.map(x => x.cle)).toContain('emargement')
    expect(f.find(x => x.cle === 'emargement').nature).toBe('acte_a_tracer')
  })

  it('⚠️ un bulletin non émargé ne prouve pas le paiement (art. 226)', () => {
    const j = o().jurisprudence[0]
    expect(j.reference).toContain('Article 226')
    expect(j.charge_de_la_preuve).toContain('IRRÉFRAGABLE')
    expect(j.portee).toContain('ne vaut pas renonciation')
  })

  it('⚠️ aucune donnée de santé n’a sa place sur un bulletin', () => {
    expect(o().avertissements.some(t => t.includes('donnée de santé'))).toBe(true)
    const mentions = o().forme.mentions.map(m => m.cle).join(' ')
    expect(mentions).not.toMatch(/grossesse|genre|enceinte/)
  })

  it('la « situation matrimoniale » n’est pas le genre', () => {
    expect(o().forme.mentions.some(m => m.cle === 'situation_matrimoniale')).toBe(true)
    expect(o().forme.mentions.some(m => m.cle === 'genre')).toBe(false)
  })

  it('l’obligation est valide au sens du socle', () => {
    expect(validerObligation(o()).ok).toBe(true)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
//  ROUND 169 — LA HIÉRARCHIE : LOI, PUIS CONVENTION, PUIS ENTREPRISE
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ RÈGLE POSÉE PAR LE FONDATEUR (24/10/2026) :
//
//     « on applique toujours ce que dit la loi ; si la loi est vide, on
//       regarde les conventions ; si les conventions sont vides, c'est à
//       l'entreprise d'établir sa règle. »
//
//  Conséquence directe : un réglage d'entreprise qui s'écarte de la loi ne
//  peut PAS être présenté comme « conforme ». Il est admis, il n'est pas
//  légal — et l'écran doit le dire dans ces termes.

describe('La hiérarchie des sources, appliquée au décompte', () => {
  it('⚠️ la loi béninoise décompte à la semaine — elle n’est pas vide', () => {
    //  ⚠️ C'est le premier étage de la hiérarchie. L'art. 147 dit « de la 41e
    //     à la 48e heure », donc à la semaine. Tant que ce texte existe, une
    //     entreprise béninoise n'a PAS de latitude pour décompter autrement.
    const r = reglePays('BJ', DOMAINE_HS, 'decompte')
    expect(r.valeur).toBe('hebdomadaire')
    expect(r.article).toContain('147')
  })

  it('un décompte journalier est un ÉCART, jamais rangé avec les faveurs', () => {
    const c = controlerConfiguration('BJ', { ...CONFIG_EN_NOUS, calculation_mode: 'daily' })
    const cles = c.ecarts.map((e) => e.cle)
    expect(cles).toContain('calculation_mode')
    //  ⚠️ Et il ne doit surtout PAS se retrouver dans les favorables.
    expect(c.favorables.map((f) => f.cle)).not.toContain('calculation_mode')
  })

  it('⚠️ le verdict nomme l’écart au lieu de le fondre dans un « conforme »', () => {
    const c = controlerConfiguration('BJ', { ...CONFIG_EN_NOUS, calculation_mode: 'daily' })
    expect(c.verdict).toContain('écart')
    //  La formulation exacte peut évoluer ; ce qui ne doit pas évoluer, c'est
    //  que le verdict NOMME la règle de décompte plutôt que de se taire.
    expect(c.ecarts[0].texte).toContain('hebdomadaire')
  })

  it('⚠️ « weekly » et « hebdomadaire » sont le MÊME mode', () => {
    //  ⚠️ BUG TROUVÉ PAR CES TESTS, PAS PAR UNE RELECTURE.
    //     La fiche dit « hebdomadaire » (français, comme le texte), le réglage
    //     dit « weekly » (anglais, comme la colonne en base). La comparaison
    //     de chaînes classait donc « weekly » en écart à la loi — l'écran
    //     aurait signalé une faute à une entreprise parfaitement en règle.
    expect(decompteConforme('BJ', 'weekly').sens).toBe(SENS_ECART.PLANCHER)
    expect(decompteConforme('BJ', 'hebdomadaire').sens).toBe(SENS_ECART.PLANCHER)
    expect(decompteConforme('BJ', 'daily').sens).toBe(SENS_ECART.ECART_A_LA_LOI)
  })

  it('un décompte conforme à la loi ne produit aucun écart', () => {
    const c = controlerConfiguration('BJ', { ...CONFIG_EN_NOUS, calculation_mode: 'weekly' })
    expect(c.ecarts.map((e) => e.cle)).not.toContain('calculation_mode')
  })

  it('l’écart n’est pas une infraction : les deux compteurs restent séparés', () => {
    const c = controlerConfiguration('BJ', { ...CONFIG_EN_NOUS, calculation_mode: 'daily' })
    expect(c.infractions.map((i) => i.cle)).not.toContain('calculation_mode')
  })
})

describe('Le contingent et les plafonds sont affichables', () => {
  it('⚠️ 240 h n’est PAS un plafond — c’est un seuil d’autorisation', () => {
    //  ⚠️ Présenter 240 h comme un maximum ferait refuser des heures légales.
    //     L'art. 145 ne les interdit pas : il exige l'accord de l'inspecteur.
    const q = contingent('BJ')
    expect(q.valeur).toBe(240)
    expect(q.est_un_plafond).toBe(false)
    expect(q.texte).toContain('AUTORISATION')
    expect(q.texte).toContain("Ce n'est pas un plafond")
  })

  it('⚠️ les plafonds absolus de l’art. 146 sont lus, pas écrits en dur', () => {
    //  ⚠️ Un composant qui écrirait « 12 h » en dur deviendrait faux pour un
    //     autre pays le jour où on en branche un.
    const jour = reglePays('BJ', DOMAINE_TEMPS, 'plafond_journalier')
    const semaine = reglePays('BJ', DOMAINE_TEMPS, 'plafond_hebdomadaire')
    expect(jour.valeur).toBe(12)
    expect(semaine.valeur).toBe(60)
    expect(jour.article).toContain('146')
  })

  it('le panneau affiche le contingent et les plafonds', () => {
    //  Le test vit dans `src/lib/__tests__/` : trois niveaux remontent à `src/`.
    const ICI = dirname(fileURLToPath(import.meta.url))
    const panneau = readFileSync(
      resolve(ICI, '../../components/ConformiteTempsTravail.jsx'), 'utf8',
    )
    expect(panneau).toContain('contingent')
    expect(panneau).toContain('plafond_journalier')
    expect(panneau).toContain('plafond_hebdomadaire')
  })
})
