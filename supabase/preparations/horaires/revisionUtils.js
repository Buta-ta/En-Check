// Les identifiants bigint restent des chaînes : un nombre JavaScript pourrait
// avoir déjà perdu de la précision avant même la comparaison.
export function revisionValide(revision, source) {
  const type = source === 'exception' ? 'exception'
    : source === 'modele' ? 'modele'
      : ['personnel', 'general'].includes(source) ? 'semaine' : null
  return !!type && revision?.type === type && typeof revision.id === 'string' && /^[1-9]\d*$/.test(revision.id)
}
