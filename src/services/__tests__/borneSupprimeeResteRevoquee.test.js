// ═══════════════════════════════════════════════════════════
// 🕳️ SUPPRIMER UNE BORNE RENDAIT-ELLE LA PAROLE À SA TABLETTE ?
//
// Le défaut, trouvé le 8 décembre en suivant la base et non l'écran :
//
//   révoquer coupe bien le pointage  →  mais « Supprimer » est actif
//   juste à côté, sur la même ligne. Une fois la ligne `pointage_bornes`
//   partie, plus aucun `device_alias` ne relie la tablette à quoi que ce
//   soit : `encheck_borne_revoquee_pour` répond faux, le déclencheur
//   laisse passer, la tablette repointe.
//
//   La révocation s'évaporait au moment le plus naturel : le nettoyage.
//
// Ces épreuves lisent la migration, parce que le bac à sable n'a pas de
// PostgreSQL. Elles ne remplacent pas l'essai en base : elles vérifient
// que le souvenir est écrit, qu'il ne contient aucun secret, qu'il se
// transmet à la suppression, et qu'il existe un chemin pour en sortir.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'

const CHEMIN =
  'supabase/migrations/20261209000001_borne_supprimee_reste_revoquee.sql'
const SQL = existsSync(CHEMIN) ? readFileSync(CHEMIN, 'utf8') : ''

//  ⚠️ L'EFFACEMENT DE LA DETTE A DÉMÉNAGÉ.
//  Il vivait dans 000001, qui redéfinissait `lier_appareil` avec TROIS
//  arguments. Or `create or replace` ne remplace que les fonctions de même
//  signature : la version à quatre arguments est restée, et l'orpheline à
//  trois s'est ajoutée à côté — c'est elle que le client appelait, sans les
//  gardes du 8 décembre. 000002 retire l'orpheline et reporte l'effacement
//  dans la bonne fonction. C'est donc CE fichier qui porte le comportement.
const CHEMIN_LIER =
  'supabase/migrations/20261209000002_lier_une_seule_version.sql'
const SQL_LIER = existsSync(CHEMIN_LIER) ? readFileSync(CHEMIN_LIER, 'utf8') : ''

//  Le corps d'une fonction, du `create ... function` jusqu'au `$$;` qui la
//  ferme. Sert à ne PAS confondre deux fonctions qui parlent du même sujet.
function corps(nom) {
  const debut = SQL.indexOf(`function public.${nom}(`)
  if (debut === -1) return ''
  const fin = SQL.indexOf('$$;', debut)
  return fin === -1 ? SQL.slice(debut) : SQL.slice(debut, fin + 3)
}

describe('supprimer une borne ne rouvre pas le pointage', () => {
  it('le constat est écrit dans la migration, pas seulement dans un ticket', () => {
    expect(SQL).not.toBe('')
    //  Dans six mois, celui qui lit doit comprendre POURQUOI cette table
    //  existe. Un correctif sans son récit se fait « nettoyer » un jour.
    expect(SQL).toContain('LAISSE PASSER')
    expect(SQL).toContain("s'évaporait")
    expect(SQL).toContain('supprimer ne rend pas la parole')
  })

  it('le souvenir garde l’identifiant de la tablette', () => {
    //  C'EST LA SEULE CHOSE QUI COMPTE. Pas le nom de la borne : l'UUID que
    //  la PWA envoie. Sans lui, rien n'est reconnaissable après suppression.
    expect(SQL).toContain('create table if not exists public.pointage_bornes_revoquees')
    expect(SQL).toContain('device_alias   text        primary key')
    expect(SQL).toContain('enterprise_id  uuid        not null references public.enterprises(id)')
  })

  it('le souvenir ne contient aucun secret, aucune empreinte', () => {
    //  Règle de l'écran Bornes : aucun secret ni empreinte de jeton à
    //  l'écran. Ici, la table ne doit même pas pouvoir en stocker — une
    //  empreinte de jeton suffirait à rejouer une session.
    const table = SQL.slice(
      SQL.indexOf('create table if not exists public.pointage_bornes_revoquees'),
      SQL.indexOf('comment on table'),
    )
    expect(table).not.toMatch(/secret/i)
    expect(table).not.toMatch(/jeton/i)
    expect(table).not.toMatch(/hash/i)
  })

  it('la table du souvenir est interdite au public, à anon, aux connectés', () => {
    //  Comme les trois tables du parc : elle se lit par fonction, jamais
    //  directement. Une table de révocation lisible serait une carte des
    //  appareils d'une entreprise.
    expect(SQL).toContain('enable row level security')
    expect(SQL).toMatch(
      /revoke all on public\.pointage_bornes_revoquees\s+from public, anon, authenticated/,
    )
  })

  it('le refus consulte le souvenir, en plus des bornes vivantes', () => {
    //  ⚠️ LE CŒUR DU CORRECTIF. Sans la seconde branche, supprimer suffit
    //  à rouvrir le pointage : c'est le défaut du 8 décembre.
    const refus = corps('encheck_borne_revoquee_pour')
    expect(refus).toContain('from public.pointage_bornes b')
    expect(refus).toContain('b.revoque_le is not null or b.expire_le <= now()')
    expect(refus).toContain('from public.pointage_bornes_revoquees r')
    //  Et les deux branches se joignent par un OU, pas par un ET : la borne
    //  supprimée n'existe plus dans la première, la vivante pas dans la
    //  seconde. Un ET ne refuserait jamais rien.
    expect(refus).toMatch(/\)\s*or\s+exists/)
  })

  it('une borne expirée puis supprimée laisse aussi son refus', () => {
    //  Le défaut ne parlait que de révocation, mais l'expiration coupe le
    //  pointage pour la même raison. Supprimer une borne expirée ne doit
    //  pas rouvrir ce que l'expiration avait fermé.
    expect(SQL).toContain('refus_depuis')
    expect(SQL).toContain('coalesce(b.revoque_le, b.expire_le)')
  })

  it('la suppression transmet le souvenir avant de détruire la ligne', () => {
    const sup = corps('encheck_borne_supprimer')
    const transmission = sup.indexOf('insert into public.pointage_bornes_revoquees')
    const destruction = sup.indexOf('delete from public.pointage_bornes where id = p_borne_id')
    expect(transmission).toBeGreaterThan(-1)
    expect(destruction).toBeGreaterThan(-1)
    //  L'ordre n'est pas cosmétique : après le DELETE, plus de `device_alias`
    //  à transmettre. Le souvenir doit être posé AVANT.
    expect(transmission).toBeLessThan(destruction)
    //  Et seulement si la borne avait un identifiant de tablette relié.
    expect(sup).toContain('if b.device_alias is not null then')
  })

  it('la suppression ne s’élargit pas : même garde, même refus d’une borne active', () => {
    //  On ne profite pas du correctif pour changer le geste. Super-admin +
    //  MFA, motif exigé, et pas de suppression d'une borne qui pourrait
    //  encore servir.
    const sup = corps('encheck_borne_supprimer')
    expect(sup).toContain('public.encheck_borne_admin_guard()')
    expect(sup).toContain("raise exception 'Motif requis.'")
    expect(sup).toContain('encore active')
    expect(SQL).toContain(
      'revoke execute on function public.encheck_borne_supprimer(uuid, text)\n  from anon, public',
    )
  })

  it('relier de nouveau le même appareil efface la dette', () => {
    //  ⚠️ SANS CETTE SORTIE, on aurait fabriqué la borne éternellement
    //  maudite : une tablette réinstallée pointerait dans le vide pour
    //  toujours, et le premier réflexe serait de purger la table à la main
    //  — ce qui ramènerait exactement le défaut.
    const lier = SQL_LIER.slice(
      SQL_LIER.indexOf('function public.encheck_borne_lier_appareil('),
    )
    expect(lier).toContain(
      'delete from public.pointage_bornes_revoquees where device_alias = v_alias',
    )
    //  Même garde que la liaison elle-même : ce n'est pas une porte dérobée.
    expect(lier).toContain('public.encheck_borne_admin_guard()')
    //  Et l'effacement vient APRÈS la pose du lien : si l'UPDATE échoue, on
    //  préfère un refus de trop qu'un pointage qu'on croyait fermé.
    const pose = lier.indexOf('set device_alias = v_alias')
    const efface = lier.indexOf('delete from public.pointage_bornes_revoquees')
    expect(pose).toBeGreaterThan(-1)
    expect(efface).toBeGreaterThan(pose)
  })

  it('la migration n’ouvre aucune écriture anonyme', () => {
    //  Règle de la maison depuis le 5 décembre : `anon` n'écrit rien.
    const grantsAnon = SQL.match(/grant[^;]*\bto\b[^;]*\banon\b/gi) || []
    expect(grantsAnon).toHaveLength(0)
    //  Et la table du souvenir n'a aucun droit direct pour les connectés.
    expect(SQL).not.toMatch(/grant[^;]*pointage_bornes_revoquees/i)
  })
})
