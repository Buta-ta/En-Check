import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  BORNES_SEUILS_CHARGE,
  SEUILS_CHARGE_USAGE,
  validerSeuilsCharge,
} from '../seuilsPointage'

// ─────────────────────────────────────────────────────────────────────────────
// Les bornes du taux de charge — faille n°5
//
// Le commentaire de `20261124000004` promettait qu'on pouvait les régler.
// Ces tests vérifient le SÉRÉ de l'écran, et surtout sa COHÉRENCE avec la
// migration, lue ici comme un texte : si l'un bouge sans l'autre, ça casse.
// ─────────────────────────────────────────────────────────────────────────────

const MIGRATION_F4 = readFileSync(
  'supabase/migrations/20261124000004_bornes_charge_reglables.sql',
  'utf8',
)
const MIGRATION_F5 = readFileSync(
  'supabase/migrations/20261130000004_seuils_taux_charge_reglables.sql',
  'utf8',
)

describe('📊 Bornes du taux de charge — valeurs d’usage', () => {
  it('les valeurs d’usage sont 110 et 70, celles que F4 a semées', () => {
    expect(SEUILS_CHARGE_USAGE.surcharge).toBe(110)
    expect(SEUILS_CHARGE_USAGE.sousUtilisation).toBe(70)
    //  La migration F4 les sème : 110 et 70 doivent y être écrits.
    expect(MIGRATION_F4).toMatch(/'surcharge_pourcent',\s*'110'/)
    expect(MIGRATION_F4).toMatch(/'sous_utilisation_pourcent',\s*'70'/)
  })

  it('elles ne sont PAS présentées comme légales', () => {
    //  Une borne de lecture n'est pas une norme. Le fichier doit le dire.
    expect(MIGRATION_F4).toMatch(/PAS DE PAIE|pas une norme|LECTURE/i)
  })

  it('les bornes de l’écran sont celles de la migration : 1 → 1000 %', () => {
    expect(BORNES_SEUILS_CHARGE.surchargePourcent).toMatchObject({ min: 1, max: 1000 })
    expect(BORNES_SEUILS_CHARGE.sousUtilisationPourcent).toMatchObject({ min: 1, max: 1000 })
    //  Miroir de `encheck_seuil_borne`.
    expect(MIGRATION_F5).toMatch(/surcharge_pourcent' THEN[\s\S]{0,200}entre 1 et 1000/)
    expect(MIGRATION_F5).toMatch(/sous_utilisation_pourcent' THEN[\s\S]{0,200}entre 1 et 1000/)
  })
})

describe('📊 Bornes du taux de charge — validation avant l’aller-retour', () => {
  it('accepte les valeurs d’usage', () => {
    const v = validerSeuilsCharge({ surchargePourcent: 110, sousUtilisationPourcent: 70 })
    expect(v.ok).toBe(true)
    expect(v.valeurs).toEqual({ surchargePourcent: 110, sousUtilisationPourcent: 70 })
  })

  it('refuse un champ vidé au lieu de le lire comme 0', () => {
    //  ⚠ `Number('')` vaut 0 : sans ce garde-fou, vider le champ écraserait
    //  le réglage par « 0 % », et tout serait en surcharge.
    const v = validerSeuilsCharge({ surchargePourcent: '', sousUtilisationPourcent: 70 })
    expect(v.ok).toBe(false)
    expect(v.erreur).toMatch(/doit être renseigné/)
  })

  it('refuse un nombre à virgule et un non-nombre', () => {
    expect(validerSeuilsCharge({ surchargePourcent: 110.5, sousUtilisationPourcent: 70 }).ok).toBe(false)
    expect(validerSeuilsCharge({ surchargePourcent: 'abc', sousUtilisationPourcent: 70 }).ok).toBe(false)
  })

  it('refuse hors de 1 → 1000 %, en nommant la borne', () => {
    const bas = validerSeuilsCharge({ surchargePourcent: 0, sousUtilisationPourcent: 70 })
    expect(bas.ok).toBe(false)
    expect(bas.erreur).toMatch(/1 et 1000/)

    const haut = validerSeuilsCharge({ surchargePourcent: 110, sousUtilisationPourcent: 1001 })
    expect(haut.ok).toBe(false)
    expect(haut.erreur).toMatch(/1 et 1000/)
  })

  it('refuse sous-utilisation ≥ surcharge, et dit pourquoi', () => {
    const egal = validerSeuilsCharge({ surchargePourcent: 80, sousUtilisationPourcent: 80 })
    expect(egal.ok).toBe(false)
    expect(egal.erreur).toMatch(/rester sous le seuil de surcharge/)

    const inverse = validerSeuilsCharge({ surchargePourcent: 50, sousUtilisationPourcent: 90 })
    expect(inverse.ok).toBe(false)
  })

  it('la migration impose la MÊME cohérence : l’écran ne promet rien de plus que la base', () => {
    expect(MIGRATION_F5).toMatch(/v_sous >= v_sur/)
    expect(MIGRATION_F5).toMatch(/doit rester sous le seuil de surcharge/)
  })

  it('la migration trace les deux champs séparément, avec l’auteur', () => {
    expect(MIGRATION_F5).toMatch(/encheck_journal_tracer/)
    expect(MIGRATION_F5).toMatch(/surcharge_pourcent : /)
    expect(MIGRATION_F5).toMatch(/sous_utilisation_pourcent : /)
    expect(MIGRATION_F5).toMatch(/maj_par/)
  })

  it('la migration n’ouvre pas l’écriture à `anon`', () => {
    expect(MIGRATION_F5).toMatch(/REVOKE ALL[\s\S]{0,120}FROM PUBLIC, anon/)
  })
})
