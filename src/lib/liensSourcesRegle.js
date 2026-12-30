/** Décision fail-closed sur les liens explicites attachés à une règle. */
export function evaluerLiensSourcesRegle(links, { countryCode, sourceIds } = {}) {
  if (!Array.isArray(links) || links.length === 0) {
    return { ok: false, code: 'sources_manquantes', motif: 'Aucun lien de source explicite pour cette règle.' }
  }
  const ids = new Set()
  for (const link of links) {
    if (!link || typeof link.sourceId !== 'string' || !link.sourceId.trim()) {
      return { ok: false, code: 'uuid_manquant', motif: 'Un lien ne possède pas d’UUID de source résolu.' }
    }
    if (ids.has(link.sourceId)) {
      return { ok: false, code: 'source_ambigue', motif: 'Plusieurs liens désignent la même source; résolution ambiguë.' }
    }
    ids.add(link.sourceId)
    if (!countryCode || link.countryCode !== countryCode) {
      return { ok: false, code: 'pays_incoherent', motif: 'Le pays du lien ne correspond pas au pays du calcul.' }
    }
    if (sourceIds && !sourceIds.has(link.sourceId)) {
      return { ok: false, code: 'source_absente', motif: 'L’UUID du lien ne figure pas dans le catalogue chargé.' }
    }
    if (!['fondement', 'corroboration', 'contexte'].includes(link.role)) {
      return { ok: false, code: 'role_inconnu', motif: 'Le rôle de la source est absent ou inconnu.' }
    }
  }
  const bases = links.filter((link) => link.role === 'fondement')
  if (bases.length === 0) {
    return { ok: false, code: 'fondement_absent', motif: 'Aucun lien de fondement; corroboration et contexte ne suffisent pas.' }
  }
  if (bases.length !== 1) {
    return { ok: false, code: 'fondements_en_conflit', motif: 'Plusieurs fondements exigent une décision explicite non fournie.' }
  }
  const base = bases[0]
  if (!['official_copy', 'secondary_reproduction', 'transcription', 'bibliographic_notice', 'other'].includes(base.supportType)) {
    return { ok: false, code: 'type_support_inconnu', motif: 'Le type de support consulté n’est pas qualifié.' }
  }
  if (base.supportType === 'bibliographic_notice') {
    return { ok: false, code: 'notice_seule', motif: 'Une notice bibliographique ne constitue pas la lecture du texte.' }
  }
  if (base.supportType === 'secondary_reproduction' && base.independenceStatus !== 'independent_confirmed') {
    return { ok: false, code: 'independance_inconnue', motif: 'L’indépendance de la reproduction secondaire n’est pas établie.' }
  }
  if (base.proofStatus !== 'text_read') {
    return { ok: false, code: 'preuve_insuffisante', motif: 'La preuve du fondement n’atteste pas une lecture suffisante.' }
  }
  if (!['in_force_confirmed', 'historical', 'repealed', 'amended', 'unknown'].includes(base.versionStatus)
    || base.versionStatus !== 'in_force_confirmed') {
    return { ok: false, code: 'version_non_en_vigueur', motif: 'Le statut de vigueur de la version n’est pas confirmé pour la période.' }
  }
  if (!base.effectiveFrom || (base.effectiveTo && base.effectiveTo < base.effectiveFrom)) {
    return { ok: false, code: 'periode_version_invalide', motif: 'Les dates d’effet de la version sont absentes ou incohérentes.' }
  }
  if (base.amendmentStatus !== 'none_confirmed' && base.amendmentStatus !== 'reviewed') {
    return { ok: false, code: 'historique_modifications_inconnu', motif: 'Les avenants et abrogations n’ont pas été qualifiés.' }
  }
  if (base.humanReviewStatus !== 'approved_for_scope' || !base.reviewedBy || !base.reviewedAt || !base.reviewScope) {
    return { ok: false, code: 'revue_humaine_absente', motif: 'Aucune revue humaine valide n’est enregistrée pour cette portée.' }
  }
  if (base.applicability !== 'established') {
    return { ok: false, code: 'applicabilite_inconnue', motif: 'L’applicabilité du fondement n’est pas établie.' }
  }
  const version = String(base.sourceVersion || '').trim().toLowerCase()
  const article = String(base.article || '').trim().toLowerCase()
  if (!version || ['unknown', 'inconnue', 'à établir', 'a etablir', 'non déterminée', 'non determinee'].includes(version)
    || !article || ['unknown', 'inconnue', 'à établir', 'a etablir', 'non déterminé', 'non determine'].includes(article)) {
    return { ok: false, code: 'version_ou_article_absent', motif: 'La version et l’article du fondement doivent être précisés.' }
  }
  return { ok: true, foundationId: base.sourceId }
}
