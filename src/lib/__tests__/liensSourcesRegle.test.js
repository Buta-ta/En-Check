import { describe, it, expect } from 'vitest'
import { evaluerLiensSourcesRegle } from '../liensSourcesRegle'

const base = {
  sourceId: 's1', countryCode: 'BJ', role: 'fondement', article: 'art. 147',
  sourceVersion: '98-004', proofStatus: 'text_read', applicability: 'established',
  supportType: 'official_copy', independenceStatus: 'unknown', versionStatus: 'in_force_confirmed',
  effectiveFrom: '2026-01-01', effectiveTo: null, amendmentStatus: 'none_confirmed',
  humanReviewStatus: 'approved_for_scope', reviewedBy: 'reviewer-fixture',
  reviewedAt: '2026-01-02', reviewScope: 'fixture seulement',
}

describe('évaluation fail-closed des sources attachées à une règle', () => {
  it('accepte un fondement unique et explicitement applicable', () => {
    expect(evaluerLiensSourcesRegle([base], { countryCode: 'BJ' }).ok).toBe(true)
  })
  it('refuse les sources manquantes ou les UUID non résolus', () => {
    expect(evaluerLiensSourcesRegle([], { countryCode: 'BJ' }).code).toBe('sources_manquantes')
    expect(evaluerLiensSourcesRegle([{ ...base, sourceId: null }], { countryCode: 'BJ' }).code).toBe('uuid_manquant')
  })
  it('refuse une référence catalogue absente et les liens pays incohérents', () => {
    expect(evaluerLiensSourcesRegle([base], { countryCode: 'BJ', sourceIds: new Set() }).code).toBe('source_absente')
    expect(evaluerLiensSourcesRegle([{ ...base, countryCode: 'TG' }], { countryCode: 'BJ' }).code).toBe('pays_incoherent')
  })
  it('refuse corroboration seule et plusieurs fondements sans arbitrage', () => {
    expect(evaluerLiensSourcesRegle([{ ...base, role: 'corroboration' }], { countryCode: 'BJ' }).code).toBe('fondement_absent')
    expect(evaluerLiensSourcesRegle([base, { ...base, sourceId: 's2' }], { countryCode: 'BJ' }).code).toBe('fondements_en_conflit')
  })
  it('refuse support secondaire sans indépendance, notice seule, version inconnue, texte modifié et revue absente', () => {
    expect(evaluerLiensSourcesRegle([{ ...base, supportType: 'secondary_reproduction', independenceStatus: 'unknown' }], { countryCode: 'BJ' }).code).toBe('independance_inconnue')
    expect(evaluerLiensSourcesRegle([{ ...base, supportType: 'bibliographic_notice' }], { countryCode: 'BJ' }).code).toBe('notice_seule')
    expect(evaluerLiensSourcesRegle([{ ...base, versionStatus: 'unknown' }], { countryCode: 'BJ' }).code).toBe('version_non_en_vigueur')
    expect(evaluerLiensSourcesRegle([{ ...base, versionStatus: 'amended', amendmentStatus: 'unknown' }], { countryCode: 'BJ' }).code).toBe('version_non_en_vigueur')
    expect(evaluerLiensSourcesRegle([{ ...base, amendmentStatus: 'unknown' }], { countryCode: 'BJ' }).code).toBe('historique_modifications_inconnu')
    expect(evaluerLiensSourcesRegle([{ ...base, humanReviewStatus: 'not_reviewed' }], { countryCode: 'BJ' }).code).toBe('revue_humaine_absente')
    expect(evaluerLiensSourcesRegle([{ ...base, effectiveFrom: null }], { countryCode: 'BJ' }).code).toBe('periode_version_invalide')
  })

  it('refuse preuve non lue, applicabilité inconnue, version ou article absents', () => {
    expect(evaluerLiensSourcesRegle([{ ...base, proofStatus: 'not_read' }], { countryCode: 'BJ' }).code).toBe('preuve_insuffisante')
    expect(evaluerLiensSourcesRegle([{ ...base, applicability: 'unknown' }], { countryCode: 'BJ' }).code).toBe('applicabilite_inconnue')
    expect(evaluerLiensSourcesRegle([{ ...base, sourceVersion: null }], { countryCode: 'BJ' }).code).toBe('version_ou_article_absent')
    expect(evaluerLiensSourcesRegle([{ ...base, sourceVersion: 'inconnue' }], { countryCode: 'BJ' }).code).toBe('version_ou_article_absent')
    expect(evaluerLiensSourcesRegle([{ ...base, article: null }], { countryCode: 'BJ' }).code).toBe('version_ou_article_absent')
  })
})
