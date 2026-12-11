// src/services/__tests__/sauvegardeNeReecritPasLeSeuil.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 ROUND 186 — LE `|| 8` NE DOIT PLUS REVENIR PAR LA SAUVEGARDE
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ LE DÉFAUT, ET POURQUOI IL EST PLUS GRAVE QU'IL N'Y PARAÎT.
//
//    `construirePayloadOvertimeSettings` écrivait
//        daily_threshold: parseFloat(settings.daily_threshold) || 8
//    à CHAQUE sauvegarde. Un formulaire qui ne portait pas le champ écrivait
//    donc 8, et le 8 devenait indiscernable d'un choix. Le rapport 185 appelle
//    ça « le seuil invisible et immuable » : invisible parce qu'aucun écran ne
//    l'éditait, immuable parce que la sauvegarde le ramenait à 8.
//
// ⚠️ CE QUE CES TESTS VERROUILLENT, ET RIEN DE PLUS.
//    · une clé absente du formulaire n'est PAS écrite ;
//    · une clé transmise est écrite telle quelle ;
//    · un `null` ou un vide n'écrit rien — la colonne est NOT NULL en base, et
//      un `null` ferait échouer la sauvegarde ENTIÈRE, donc perdre aussi les
//      taux et le plafond enregistrés dans le même geste.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import FeatureService from '../featureService'

const construire = (settings, maintenant) =>
  FeatureService.construirePayloadOvertimeSettings(
    'ent-1',
    settings,
    maintenant || new Date('2026-10-24T10:00:00Z'),
  )

describe('construirePayloadOvertimeSettings — les seuils journaliers', () => {
  it('n’écrit PAS daily_threshold quand le formulaire ne le porte pas', () => {
    //  ⚠️ C'est LE test du round 186. Avant, cette ligne valait 8.
    const payload = construire({ rate_normal: 12, rate_major: 35 })
    expect(payload).not.toHaveProperty('daily_threshold')
  })

  it('n’écrit PAS daily_threshold_major quand le formulaire ne le porte pas', () => {
    const payload = construire({ rate_normal: 12, rate_major: 35 })
    expect(payload).not.toHaveProperty('daily_threshold_major')
  })

  it('écrit le seuil quand il est RÉELLEMENT transmis', () => {
    const payload = construire({ daily_threshold: 10, daily_threshold_major: 12 })
    expect(payload.daily_threshold).toBe(10)
    expect(payload.daily_threshold_major).toBe(12)
  })

  it('écrit un seuil décimal sans l’arrondir', () => {
    const payload = construire({ daily_threshold: 7.5 })
    expect(payload.daily_threshold).toBe(7.5)
  })

  it('un seuil à zéro ou négatif n’est pas écrit', () => {
    //  0 h de travail contractuel n'a pas de sens ; 0 est refusé par le check
    //  de la colonne. On n'écrit rien plutôt que de faire échouer la sauvegarde.
    expect(construire({ daily_threshold: 0 })).not.toHaveProperty('daily_threshold')
    expect(construire({ daily_threshold: -2 })).not.toHaveProperty('daily_threshold')
  })

  it('un seuil illisible n’est pas écrit — mais ne casse pas le reste', () => {
    const payload = construire({ daily_threshold: 'huit', rate_normal: 12 })
    expect(payload).not.toHaveProperty('daily_threshold')
    expect(payload.rate_normal).toBe(12)
  })

  it('un seuil VIDE n’écrit rien (la colonne est NOT NULL)', () => {
    //  ⚠️ Un `''` est une intention d'effacement qu'on ne peut pas honorer.
    //     Écrire `null` ferait échouer l'UPDATE entier en base. On laisse la
    //     valeur : un effacement exige une migration, pas un formulaire.
    expect(construire({ daily_threshold: '' })).not.toHaveProperty('daily_threshold')
    expect(construire({ daily_threshold: null })).not.toHaveProperty('daily_threshold')
  })
})

describe('construirePayloadOvertimeSettings — ce qui doit continuer d’être écrit', () => {
  it('les taux partent toujours', () => {
    const payload = construire({})
    expect(payload.rate_normal).toBe(25)
    expect(payload.rate_major).toBe(50)
  })

  it('le plafond journalier reste sur décision explicite', () => {
    //  ⚠️ Le plafond, lui, PEUT être effacé : sa colonne est nullable, et `null`
    //     veut dire « revenir au plafond du pays ». C'est la différence de
    //     nature entre un plafond et un seuil qui justifie deux traitements.
    expect(construire({ plafond_journalier_heures: null }))
      .toHaveProperty('plafond_journalier_heures', null)
    expect(construire({ plafond_journalier_heures: 10 }))
      .toHaveProperty('plafond_journalier_heures', 10)
    expect(construire({})).not.toHaveProperty('plafond_journalier_heures')
  })

  it('les seuils hebdomadaires suivent la même règle qu’avant', () => {
    expect(construire({})).not.toHaveProperty('weekly_threshold')
    expect(construire({ weekly_threshold: 44 })).toHaveProperty('weekly_threshold', 44)
  })

  it('l’entreprise et la date restent dans le corps', () => {
    const payload = construire({})
    expect(payload.enterprise_id).toBe('ent-1')
    expect(payload.updated_at).toBe('2026-10-24T10:00:00.000Z')
  })
})

describe('le `|| 8` a quitté le code, pas seulement le test', () => {
  const lire = (chemin) => readFileSync(resolve(process.cwd(), chemin), 'utf8')

  it('featureService.js ne contient plus `|| 8` sur le seuil journalier', () => {
    /*  ⚠️ ON LIT LE CODE, PAS LES COMMENTAIRES.
           Ma première version de ce test lisait le fichier entier et échouait
           sur mon propre commentaire qui cite la ligne supprimée. Un test qui
           interdit de NOMMER un défaut est un test qu'on finit par contourner
           en n'expliquant plus rien. On ne garde donc que les lignes de code :
           celles qui ne commencent pas par un commentaire. */
    /*  ⚠️ ON SUIT L'ÉTAT « DANS UN COMMENTAIRE », on ne devine pas au préfixe.
           Ma première tentative ratait les lignes d'un bloc de commentaire qui
           ne commencent pas par une étoile — la citation du défaut commence par
           « ⚠️ ». Un filtre approximatif sur un fichier de 2 600 lignes finit
           toujours par laisser passer ce qu'il devait retirer. */
    const sansCommentaires = []
    let dansBloc = false
    for (const ligne of lire('src/services/featureService.js').split('\n')) {
      const t = ligne.trim()
      if (dansBloc) {
        if (t.includes('*/')) dansBloc = false
        continue
      }
      if (t.startsWith('/*')) {
        if (!t.includes('*/')) dansBloc = true
        continue
      }
      if (t.startsWith('//')) continue
      sansCommentaires.push(ligne)
    }
    const code = sansCommentaires.join('\n')

    //  ⚠️ La signature exacte du défaut. Si elle revient, le round 186 est
    //     annulé sans que personne ne s'en aperçoive.
    expect(code).not.toContain('parseFloat(settings.daily_threshold) || 8')
    expect(code).not.toContain('parseFloat(settings.daily_threshold_major) || 10')
  })

  it('l’écran retire ces clés du payload pour un pays à décompte hebdomadaire', () => {
    //  ⚠️ Le formulaire porte TOUJOURS ces clés : la lecture le remplit avec les
    //     défauts fusionnés. Les retirer de l'affichage ne suffit donc pas — il
    //     faut les retirer du corps envoyé, sinon le `|| 8` revient par là.
    const page = lire('src/pages/HeuresSupplementaires.jsx')
    expect(page).toContain('chargeUtile')
    expect(page).toContain("cle !== 'daily_threshold'")
    expect(page).toContain("cle !== 'daily_threshold_major'")
  })

  it('l’écran ne montre plus le champ « Déclenchement » au jour pour un pays hebdo', () => {
    const page = lire('src/pages/HeuresSupplementaires.jsx')
    expect(page).toContain('decompteHebdoPays')
    /*  ⚠️ La phrase est coupée par un retour à la ligne JSX entre « seuil » et
           « hebdomadaire ». Chercher la phrase entière échouerait sur une mise
           en forme, pas sur un comportement — c'est le test qui serait faux. */
    expect(page).toMatch(/déclenchement est le seuil\s+hebdomadaire/)
    //  Et le champ au jour a bien disparu de la branche hebdomadaire.
    const brancheHebdo = page.slice(
      page.indexOf('decompteHebdoPays ? ('),
      page.indexOf(') : (', page.indexOf('decompteHebdoPays ? (')),
    )
    expect(brancheHebdo).not.toContain('ot-overtime_major_after_hours')
  })

  it('l’exemple de répartition ne code plus 8 h en dur', () => {
    //  ⚠️ « 0h → 8h = temps contractuel » était faux pour tout pays dont le
    //     seuil n'est pas 8. Il lit désormais le seuil enregistré.
    const page = lire('src/pages/HeuresSupplementaires.jsx')
    //  La phrase peut apparaître dans un commentaire qui explique le défaut ;
    //  ce qu'on interdit, c'est qu'elle soit RENDUE. On cherche donc le texte
    //  JSX, pas la citation.
    expect(page).not.toMatch(/<p>\s*0h → 8h = temps contractuel/)
    expect(page).toContain('seuil enregistré : {seuilJour} h')
  })
})
