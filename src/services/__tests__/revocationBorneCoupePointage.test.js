// ═══════════════════════════════════════════════════════════
// 🔒 LA RÉVOCATION D'UNE BORNE COUPE-T-ELLE VRAIMENT LE POINTAGE ?
//
// C'était le défaut du 7 décembre : l'écran affichait « Révoquer la
// borne », la borne passait au rouge, son heartbeat s'arrêtait — et la
// tablette continuait de pointer. Parce que `encheck_borne_revoquer`
// pose `revoque_le` sur `pointage_bornes`, que `encheck_punch` ne lit
// JAMAIS, et que les deux noms de l'appareil n'étaient pas reliés.
//
// Ces épreuves lisent la migration, parce que le bac à sable n'a pas de
// PostgreSQL. Elles ne remplacent pas l'essai en base : elles vérifient
// que le dispositif est écrit, qu'il garde la TABLE et non une fonction,
// et qu'il ne peut pas être contourné par une liaison approximative.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'

const CHEMIN = 'supabase/migrations/20261208000002_borne_lien_appareil_et_revocation.sql'
const SQL = existsSync(CHEMIN) ? readFileSync(CHEMIN, 'utf8') : ''

describe('la révocation d’une borne coupe le pointage', () => {
  it('la migration existe et porte son constat mesuré', () => {
    expect(SQL).not.toBe('')
    //  Le défaut doit être raconté dans le fichier : dans six mois, celui
    //  qui lit doit comprendre POURQUOI ce déclencheur existe.
    expect(SQL).toContain('encheck_punch')
    expect(SQL).toContain('ne lit JAMAIS')
    expect(SQL).toContain('télémétrie, pas le pointage')
  })

  it('le lien borne ↔ appareil existe, et ne se devine pas', () => {
    //  Sans ce lien, révoquer ne peut rien couper : la borne s'appelle
    //  « Borne 1 » et la PWA écrit sous un UUID.
    expect(SQL).toContain('add column if not exists device_alias')
    //  Un même appareil ne peut pas être deux bornes.
    expect(SQL).toContain('pointage_bornes_alias_unique')
    //  Et la liaison est un geste humain : super-admin + MFA + motif.
    expect(SQL).toContain('encheck_borne_lier_appareil')
    expect(SQL).toContain('encheck_borne_admin_guard()')
    expect(SQL).toContain("raise exception 'Motif requis.'")
  })

  it('la liaison refuse un appareil déjà rattaché ailleurs', () => {
    //  Sinon révoquer une borne couperait la tablette d'une autre : on
    //  remplace un mensonge par un dégât.
    expect(SQL).toContain("'appareil_deja_lie'")
    expect(SQL).toContain('and b.id <> p_borne_id')
  })

  it('le garde-fou tient la TABLE, pas une fonction', () => {
    //  ⚠️ LE POINT DÉCISIF. `encheck_punch` n'est pas le seul écrivain de
    //  `attendances`. Un contrôle posé dans une seule fonction laisserait
    //  passer les autres chemins — et ne survivrait pas à un changement
    //  de client. Un déclencheur garde la table, quel que soit l'appelant.
    expect(SQL).toContain('create trigger attendances_borne_revoquee')
    expect(SQL).toContain('before insert on public.attendances')
    expect(SQL).toContain('for each row')
    expect(SQL).toContain('encheck_refuser_pointage_borne_revoquee')
  })

  it('le refus se prononce sur l’état RÉEL de la borne', () => {
    //  Révoquée OU dont le bail est expiré : les deux ferment l'accès.
    expect(SQL).toContain('b.revoque_le is not null or b.expire_le <= now()')
    //  Et il ne se déclenche que pour une borne LIÉE : un appareil
    //  ordinaire, qui n'est pas une borne, garde son pointage.
    expect(SQL).toContain('where b.device_alias = btrim(coalesce(p_device_id')
  })

  it('le refus dit quoi faire, et ne divulgue pas la borne', () => {
    //  Un message qui nommerait la borne dirait à un appareil non autorisé
    //  qu'il EST une borne, et laquelle.
    expect(SQL).toContain('Cet appareil a été révoqué')
    expect(SQL).toContain('Voyez votre administration')
    expect(SQL).not.toMatch(/raise exception[^;]*device_id/i)
  })

  it('la lecture du lien ne donne aucun droit au public', () => {
    //  Ces fonctions portent la sécurité du dispositif : `anon` n'a rien
    //  à y faire, et la liaison est réservée aux admins authentifiés.
    expect(SQL).toContain('revoke all on function public.encheck_borne_par_appareil(text) from public')
    expect(SQL).toContain(
      'revoke all on function public.encheck_borne_lier_appareil(uuid, text, text) from public',
    )
    expect(SQL).toContain(
      'revoke all on function public.encheck_refuser_pointage_borne_revoquee() from public',
    )
    expect(SQL).toContain(
      'revoke all on function public.encheck_borne_revoquee_pour(text) from public',
    )
  })

  it('la migration n’ajoute aucune écriture anonyme', () => {
    //  Règle de la maison depuis le 5 décembre : `anon` n'écrit rien.
    const grantsAnon = SQL.match(/grant[^;]*\bto\b[^;]*\banon\b/gi) || []
    expect(grantsAnon).toHaveLength(0)
  })
})
