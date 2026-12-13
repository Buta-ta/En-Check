// ═══════════════════════════════════════════════════════════
// 🔧 UNE SEULE `encheck_borne_lier_appareil`, PAS DEUX
//
// Le 9 décembre, la base portait DEUX fonctions de ce nom :
//
//   (uuid, text, text)            ← celle que le client appelle
//   (uuid, text, text, boolean)   ← celle qui porte les gardes du 8/12
//
// PostgreSQL choisit la plus spécifique pour un appel à trois arguments :
// c'est donc l'orpheline qui répondait — sans refuser le nom d'une borne,
// sans avertir d'un identifiant jamais observé. Deux gardes du 8 décembre
// étaient redevenues décoratives.
//
// ⚠️ LA CAUSE : `create or replace` ne remplace que les fonctions de MÊME
//    SIGNATURE. Changer d'arité sans `drop` crée une seconde fonction.
//    La migration 000004 l'avait fait correctement ; la mienne, non.
//
// ⚠️ POURQUOI AUCUN TEST NE L'AVAIT VU : ceux du 8 décembre lisent les
//    FICHIERS de migration. Ils restent verts quoi qu'il arrive dans la
//    base. Ce fichier-ci vérifie les fichiers aussi — mais il vérifie
//    surtout qu'AUCUN fichier ne recrée l'orpheline, et que le rejeu
//    complet sur une base neuve arrive au bon état.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const DOSSIER = 'supabase/migrations'
const REPARATION = join(DOSSIER, '20261209000002_lier_une_seule_version.sql')
const SQL = existsSync(REPARATION) ? readFileSync(REPARATION, 'utf8') : ''

//  Toutes les migrations, dans l'ordre des noms — c'est l'ordre de rejeu.
function toutesLesMigrations() {
  return readdirSync(DOSSIER)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => ({ nom: f, sql: readFileSync(join(DOSSIER, f), 'utf8') }))
}

//  La liste des signatures que le rejeu complet laisse derrière lui.
//  On simule le catalogue de PostgreSQL : un `create or replace function`
//  AJOUTE une signature si elle n'existe pas ; un `drop function` la retire.
function signaturesFinales() {
  const signatures = new Map()
  const motifCreation =
    /create\s+or\s+replace\s+function\s+public\.encheck_borne_lier_appareil\s*\(([^)]*)\)/gi
  const motifDrop =
    /drop\s+function\s+if\s+exists\s+public\.encheck_borne_lier_appareil\s*\(([^)]*)\)/gi

  for (const { nom, sql } of toutesLesMigrations()) {
    for (const m of sql.matchAll(motifDrop)) {
      signatures.delete(normaliser(m[1]))
    }
    for (const m of sql.matchAll(motifCreation)) {
      signatures.set(normaliser(m[1]), nom)
    }
  }
  return signatures
}

//  « p_borne_id uuid, p_device_id text, p_motif text, p_confirme boolean
//  default false » → « uuid,text,text,boolean ». C'est ce que PostgreSQL
//  considère comme la signature : les noms et les défauts n'en font pas
//  partie.
function normaliser(args) {
  return args
    .split(',')
    .map((a) =>
      a
        .trim()
        .replace(/^p_\w+\s+/, '')
        .replace(/\s+default\s+.*$/i, '')
        .trim()
        .toLowerCase(),
    )
    .filter(Boolean)
    .join(',')
}

describe('une seule version de encheck_borne_lier_appareil', () => {
  it('le rejeu complet laisse UNE fonction, pas deux', () => {
    //  ⚠️ C'EST LE DÉFAUT, EN UNE ASSERTION. Deux signatures = une
    //  orpheline qui répond au client sans les gardes.
    const signatures = signaturesFinales()
    expect(
      [...signatures.keys()],
      `signatures laissées par le rejeu : ${[...signatures.entries()]
        .map(([s, f]) => `${s} (${f})`)
        .join(' | ')}`,
    ).toEqual(['uuid,text,text,boolean'])
  })

  it('la signature finale garde le quatrième paramètre', () => {
    //  Le client appelle avec trois paramètres : c'est le `default false`
    //  qui rend l'appel valide SANS changer de fonction.
    const sql = signaturesFinales()
    expect([...sql.values()]).toContain('20261209000002_lier_une_seule_version.sql')
    expect(SQL).toContain('p_confirme boolean default false')
  })

  it('la réparation retire explicitement l’orpheline', () => {
    //  Recréer la bonne version ne suffit pas : sans ce `drop`, les deux
    //  coexistent et l'ambiguïté revient au premier appel.
    expect(SQL).toContain(
      'drop function if exists public.encheck_borne_lier_appareil(uuid, text, text);',
    )
  })

  it('la fonction unique porte les DEUX comportements', () => {
    //  Les gardes du 8 décembre…
    expect(SQL).toContain('est le nom de cette borne')
    expect(SQL).toContain("'appareil_inconnu'")
    //  …et l'effacement de la dette du 9 décembre.
    expect(SQL).toContain(
      'delete from public.pointage_bornes_revoquees where device_alias = v_alias',
    )
  })

  it('l’effacement vient APRÈS la pose du lien', () => {
    //  Si l'UPDATE échoue, on préfère un refus de trop qu'un pointage
    //  qu'on croyait fermé.
    const pose = SQL.indexOf('set device_alias = v_alias')
    const efface = SQL.indexOf('delete from public.pointage_bornes_revoquees')
    expect(pose).toBeGreaterThan(-1)
    expect(efface).toBeGreaterThan(pose)
  })

  it('toute création à trois arguments est suivie de son retrait', () => {
    //  ⚠️ LA CAUSE, VÉRIFIÉE À LA SOURCE.
    //  Créer la version à trois arguments est légitime la PREMIÈRE fois
    //  (c'est la migration 000002, le 7 décembre) — puis 000004 la retire
    //  exprès avant de changer d'arité. Ce qui est fautif, c'est de la
    //  créer SANS la retirer : elle reste alors à côté de sa remplaçante.
    //
    //  On vérifie donc l'appariement, pas la simple présence.
    const migrations = toutesLesMigrations()
    const sansCommentaires = (sql) =>
      sql
        .split('\n')
        .map((ligne) => ligne.replace(/--.*$/, ''))
        .join('\n')

    const creations = []
    const retraits = []
    migrations.forEach(({ nom, sql }, index) => {
      const nu = sansCommentaires(sql)
      if (
        /create\s+or\s+replace\s+function\s+public\.encheck_borne_lier_appareil\s*\(\s*p_borne_id\s+uuid\s*,\s*p_device_id\s+text\s*,\s*p_motif\s+text\s*\)/i.test(
          nu,
        )
      ) {
        creations.push({ nom, index })
      }
      if (
        /drop\s+function\s+if\s+exists\s+public\.encheck_borne_lier_appareil\s*\(\s*uuid\s*,\s*text\s*,\s*text\s*\)/i.test(
          nu,
        )
      ) {
        retraits.push({ nom, index })
      }
    })

    //  La création ORIGINELLE est légitime : c'est la migration du
    //  7 décembre, quand la version à quatre arguments n'existait pas
    //  encore. 000004 la retire exprès juste avant de changer d'arité.
    //
    //  ⚠️ TOUTE AUTRE CRÉATION EST UNE RECHUTE. Recréer la version à trois
    //  arguments APRÈS que la version à quatre existe, c'est la laisser
    //  vivre à côté d'elle — et c'est elle, la plus spécifique, que
    //  PostgreSQL choisirait pour un appel à trois paramètres.
    const ORIGINELLE = '20261208000002_borne_lien_appareil_et_revocation.sql'
    const autres = creations.filter((c) => c.nom !== ORIGINELLE)
    expect(
      autres.map((c) => c.nom),
      'une migration recrée encheck_borne_lier_appareil(uuid, text, text) après la version à quatre arguments : elle coexistera avec elle et c’est l’orpheline qui répondra.',
    ).toEqual([])

    //  Et la création d'origine doit bien avoir son retrait.
    const origine = creations.find((c) => c.nom === ORIGINELLE)
    if (origine) {
      const retire = retraits.some((r) => r.index > origine.index)
      expect(retire, 'la version à trois arguments du 7 décembre n’est jamais retirée.').toBe(true)
    }
  })

  it('`anon` ne peut plus poser la sonde de révocation', () => {
    //  `encheck_borne_revoquee_pour` répond « cet identifiant est-il une
    //  borne révoquée ? ». Un visiteur non connecté y lisait oui/non.
    //  Le déclencheur, lui, continue : il l'appelle en SECURITY DEFINER.
    expect(SQL).toMatch(
      /revoke execute on function public\.encheck_borne_revoquee_pour\(text\) from anon/,
    )
  })

  it('les droits de la fonction unique n’oublient pas anon', () => {
    //  Mesuré le 7 décembre : `from public` NE SUFFIT PAS, Supabase
    //  accorde explicitement à `anon`. On le nomme.
    expect(SQL).toMatch(
      /revoke execute on function public\.encheck_borne_lier_appareil\(uuid, text, text, boolean\)\s+from anon/,
    )
  })
})
