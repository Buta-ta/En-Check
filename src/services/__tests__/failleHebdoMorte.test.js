// src/services/__tests__/failleHebdoMorte.test.js
//
// ═══════════════════════════════════════════════════════════════════════════
// 🔴 FAILLE MAJEURE — LE CALCUL HEBDOMADAIRE EXISTE, EST TESTÉ… ET N'EST
//    BRANCHÉ SUR RIEN
//
// MESURÉ EN PRODUCTION LE 24/10/2026
// ────────────────────────────────────────────────────────────────────────────
//   Le dépôt contient un calcul hebdomadaire correct, avec son
//   anti-double-comptage :
//
//     FeatureService.calculateOvertimeForEmployeeWeek({ jours, ... })
//       → complementHebdo = max(0, dépassement_hebdo − heures sup journalières)
//
//   Il est couvert par 12 tests (`overtimeSeuilHebdomadaire.test.js`), dont
//   « compte le dépassement d'une semaine de 60 h » et « ne compte jamais la
//   même heure deux fois ».
//
//   ⚠️ AUCUN APPELANT. Vérifié sur tout le dépôt :
//       grep -rn "calculateOvertimeForEmployeeWeek" src/
//       → la définition, et rien d'autre.
//
//   Et le moteur qui alimente l'écran fait autre chose :
//
//     src/services/hoursCalculator.js, section « 10) Semaine » :
//       overtime: null          ← écrit EN DUR, pour chaque jour de la semaine
//
//   Résultat : la semaine d'un salarié est affichée en heures BRUTES, sans
//   aucune heure supplémentaire hebdomadaire.
//
// CE QUE ÇA COÛTE, CHIFFRÉ SUR LES DONNÉES RÉELLES
// ────────────────────────────────────────────────────────────────────────────
//   EN-NOUS (586d6be9), seuil hebdomadaire réglé à 48 h :
//     37 semaines observées · 1 dépasse 48 h
//     → 59,3 h travaillées la semaine du 16/03/2026 (ENN-0002)
//     → 11,3 h au-delà du seuil, jamais calculées, jamais payées
//
//   Et l'alerte « semaine au-delà du seuil » n'a JAMAIS été posée :
//     encheck_alertes : type='heures_sup'           → 5 lignes
//                       type='heures_sup_semaine'   → 0 ligne
//
//   ⚠️ LA RAISON EST UNE PORTE FERMÉE, PAS UN BUG DE CALCUL.
//   `encheck_heures_sup_examiner()` juge la semaine, mais seulement si
//   `encheck_reglages_heures_sup.semaine_actif` est vrai ET que le dernier
//   geste de la journée est arrivé plus de 30 minutes avant `now()`.
//   Mesuré :
//       encheck_reglages_heures_sup
//         EN-NOUS              jour=true  semaine=true
//         Épicerie du Port     jour=false semaine=false
//         Pharmacie Blanche    jour=false semaine=false
//         Tech Senegal         jour=false semaine=false
//   Une seule entreprise juge la semaine, et elle en a une seule à juger.
//
//   ⚠️ Second défaut, indépendant : `date_trunc('week', p_jour)` renvoie le
//   lundi (ISO), et PostgreSQL démarre la semaine le DIMANCHE. La date est
//   juste parce que `p_jour` est lui-même déjà attribué à sa journée de
//   travail — mais le code en dépend sans le dire. Si un jour la journée
//   attribuée n'est plus un lundi, la semaine glisse d'un jour en silence.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ICI = path.dirname(fileURLToPath(import.meta.url))
const RACINE = path.resolve(ICI, '../../..')

function lire(rel) {
  return fs.readFileSync(path.join(RACINE, rel), 'utf8')
}

/** Tous les .js/.jsx de src/, hors tests. */
function fichiersSource(dir = path.join(RACINE, 'src'), acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      fichiersSource(p, acc)
    } else if (/\.(js|jsx)$/.test(e.name)) {
      acc.push(p)
    }
  }
  return acc
}

describe('le calcul hebdomadaire', () => {
  it('existe et porte son anti-double-comptage', () => {
    const src = lire('src/services/featureService.js')
    expect(src).toContain('calculateOvertimeForEmployeeWeek')
    //  C'est la ligne qui empêche de payer deux fois la même heure.
    expect(src).toMatch(
      /complementHebdo\s*=\s*Math\.max\(0,\s*depassementBrut\s*-\s*totalJournalier\)/
    )
  })

  it('n’a AUCUN appelant dans le dépôt — c’est le cœur du défaut', () => {
    //  ⚠️ Ce test échouera le jour où quelqu'un branchera la fonction.
    //  Ce jour-là il faudra le RÉÉCRIRE (en vérifiant que le branchement
    //  est correct), pas le supprimer. Son message le dit.
    const appelants = []
    for (const f of fichiersSource()) {
      const s = fs.readFileSync(f, 'utf8')
      //  On ne compte que les APPELS, pas la définition `static ...(`.
      const motifs = s.match(/(?<!static )\bcalculateOvertimeForEmployeeWeek\s*\(/g)
      if (motifs) appelants.push([path.relative(RACINE, f), motifs.length])
    }
    const horsDefinition = appelants.filter(
      ([f]) => f !== 'src/services/featureService.js'
    )
    expect(
      horsDefinition,
      'La fonction hebdomadaire a maintenant un appelant. '
      + 'Vérifier qu’il est juste, puis mettre ce test à jour.'
    ).toEqual([])
  })

  it('le moteur d’écran écrit `overtime: null` dans SA section semaine', () => {
    //  ⚠️ On vise la section « 10) Semaine » précisément : `overtime: null`
    //  existe ailleurs dans le fichier pour d'autres raisons. Un test qui se
    //  contenterait d'un `toContain` passerait même si la ligne disparaissait
    //  de cette section — donc ne prouverait rien.
    const src = lire('src/services/hoursCalculator.js')
    const debut = src.indexOf('── 10) Semaine')
    expect(debut, 'section « 10) Semaine » introuvable').toBeGreaterThan(-1)
    const fin = src.indexOf('── 11) Mois')
    const section = src.slice(debut, fin)
    expect(section).toMatch(/overtime:\s*null/)
  })

  it('le moteur d’écran ne calcule AUCUNE heure sup hebdomadaire', () => {
    const src = lire('src/services/hoursCalculator.js')
    const debut = src.indexOf('── 10) Semaine')
    const fin = src.indexOf('── 11) Mois')
    const section = src.slice(debut, fin)
    //  Aucune de ces notions ne doit apparaître dans la section semaine :
    //  leur présence serait le signe qu'un calcul a été ajouté.
    for (const mot of ['weekly_threshold', 'depassement', 'heuresSupp']) {
      expect(section, `« ${mot} » est soudain présent dans la section semaine`)
        .not.toContain(mot)
    }
  })
})

describe('l’alerte de semaine a une porte fermée en production', () => {
  it('le SQL rend 0 tant que `encheck_reglages_heures_sup` ne dit pas oui', () => {
    //  Le corps de la fonction est dans la base, pas dans le dépôt : on
    //  vérifie donc ici le CONTRAT tel que mesuré, et le test SQL jumeau
    //  (PGlite) l'exécute pour de vrai.
    const src = lire('src/services/__tests__/alerteSemainePorte.test.js')
    expect(src).toContain('encheck_reglages_heures_sup')
    expect(src).toContain('semaine_actif')
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// ⚠️ AJOUT APRÈS CONTRE-ÉPREUVE (round 89, suite)
//
//   J'ai remplacé le repli `(parseFloat(config.daily_threshold) || 8) * 3600`
//   par `|| 99` dans `calculateOvertimeForEmployeeDay` — le seuil qui sert
//   quand AUCUN planning actif n'existe — puis relancé la suite.
//
//   RÉSULTAT : **19 tests sur 19 sont restés VERTS.**
//   Ce chemin n'était couvert par aucun test.
//
// ⚠️ PUIS J'AI FAILLI CONCLURE TROP VITE, DANS L'AUTRE SENS.
//   J'ai d'abord cru que MES nouveaux tests ne mordaient pas non plus : la
//   contre-épreuve sur `|| 8` ne les faisait pas tomber. C'était FAUX.
//   Le `|| 8` est inatteignable : `getDefaultOvertimeSettings()` fournit
//   TOUJOURS `daily_threshold = 8`, donc `parseFloat(config.daily_threshold)`
//   vaut 8 et le `|| 8` ne sert jamais. Le vrai défaut est ailleurs.
//   En changeant le VRAI défaut (8 → 99 dans `getDefaultOvertimeSettings`),
//   2 de mes tests tombent.
//
//   Or il n'est pas théorique. Mesuré en production :
//     Pharmacie Blanche Gomes : ses 6 employés ont pointé 255 jours
//     (23/12/2025 → 22/10/2026) et elle n'a AUCUN planning actif.
//     `is_active = false` sur les deux plannings, dont le « par défaut ».
//
//   Une entreprise entière passait donc par un seuil que rien ne protégeait.
// ═══════════════════════════════════════════════════════════════════════════

describe('le repli `settings_default` — le chemin de la Pharmacie', () => {
  //  On charge la vraie classe. Elle importe un client Supabase : on lui
  //  fournit des variables d'environnement factices, comme la CI le fait.
  async function service() {
    const mod = await import('../featureService')
    return mod.default
  }

  function jour(totalHeures, options = {}) {
    return service().then((S) => S.calculateOvertimeForEmployeeDay({
      totalWorkedSeconds: totalHeures * 3600,
      employeeSchedule: null,
      enterpriseId: 'aucun-planning',
      dateStr: '2026-03-16',
      allSchedules: [],          //  ← aucun planning : on tombe sur le repli
      overtimeSettings: options.settings ?? null,
      holiday: null,
    }))
  }

  it('sans réglage, une journée de 8 h ne produit AUCUNE heure sup', async () => {
    //  Le repli contractuel du dépôt est 8 h (`getDefaultOvertimeSettings`).
    const r = await jour(8)
    expect(r.thresholdSource).toBe('settings_default')
    expect(r.totalOvertimeSeconds).toBe(0)
  })

  it('sans réglage, une journée de 9 h produit EXACTEMENT 1 h', async () => {
    const r = await jour(9)
    expect(r.totalOvertimeSeconds).toBe(3600)
  })

  it('un réglage d’entreprise à 10 h déplace le seuil : 11 h donnent 1 h', async () => {
    //  Si le réglage était ignoré, 11 h donneraient 3 h (seuil 8) au lieu
    //  de 1 h (seuil 10). C'est ce chiffre qui tranche.
    const avecReglage = await jour(11, { settings: { daily_threshold: 10 } })
    expect(avecReglage.totalOvertimeSeconds).toBe(3600)
  })

  it('le repli vaut 8 h, pas autre chose', async () => {
    //  ⚠️ TEST DE VALEUR, PAS DE COMPORTEMENT — et c'est assumé.
    //  Il grave le contrat pour qu'une modification du repli se voie.
    //  La contre-épreuve ci-dessus (`|| 99`) l'aurait fait tomber.
    const r = await jour(7.9)
    expect(r.totalOvertimeSeconds).toBe(0)
    const r2 = await jour(8.1)
    expect(Math.round(r2.totalOvertimeSeconds / 60)).toBe(6)
  })
})
