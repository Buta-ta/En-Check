// Observation de configuration pays, sans résoudre une loi applicable ni
// certifier le remplissage historique initial. Les règles ne sont pas payables.
function dateValide(d) {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false
  const ms = Date.parse(`${d}T00:00:00Z`)
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === d
}
export function observerConfigurationPaysSnapshot(config, fin) {
  if (!dateValide(fin) || config?.etat !== 'couverture_passee_non_certifiee' ||
      !(config.pays === null || (typeof config.pays === 'string' && config.pays.trim().length > 0)) ||
      !Array.isArray(config.versions) || config.versions.length > 1000 || (config.pays === null && config.versions.length)) throw new Error('Configuration pays indisponible')
  const vus = new Set()
  for (const v of config.versions) {
    if (typeof v?.id !== 'string' || !v.id || vus.has(v.id) || typeof v.version !== 'string' || !v.version.trim() ||
        !dateValide(v.effective_date) || v.effective_date > fin || !Array.isArray(v.tax_brackets) || !Array.isArray(v.contributions) ||
        !v.calculation_rules || typeof v.calculation_rules !== 'object' || Array.isArray(v.calculation_rules) ||
        !(v.currency === null || typeof v.currency === 'string') || !(v.source === null || typeof v.source === 'string')) throw new Error('Configuration pays indisponible')
    vus.add(v.id)
  }
  return { etat: config.etat, pays: config.pays, versions_lues: config.versions.length }
}
