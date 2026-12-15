// Résolution pure partagée avec la paie et le traitement serveur.
export function resoudreFeries(holidays, targetYear, overrideMap) {
    const resolved = []

    holidays.forEach(holiday => {
      // Appliquer l'override s'il existe
      const override = overrideMap.get(holiday.id)

      // Désactivé par l'enterprise ?
      if (override && override.is_enabled === false) return

      // Résoudre la date
      const originalDate = new Date(holiday.date + 'T12:00:00Z')
      const originalYear = originalDate.getUTCFullYear()

      let resolvedDateStr
      if (holiday.is_recurring) {
        // Projeter sur l'année cible (même mois/jour)
        const month = String(originalDate.getUTCMonth() + 1).padStart(2, '0')
        const day   = String(originalDate.getUTCDate()).padStart(2, '0')
        resolvedDateStr = `${targetYear}-${month}-${day}`
      } else {
        // Date fixe : seulement si dans l'année cible
        if (originalYear !== targetYear) return
        resolvedDateStr = holiday.date
      }

      // Une récurrence du 29 février ne devient pas le 1er mars : même
      // validation civile que le registre, sans inventer une date de report.
      const projected = new Date(`${resolvedDateStr}T12:00:00Z`)
      if (Number.isNaN(projected.getTime()) || projected.toISOString().slice(0, 10) !== resolvedDateStr) return

      // Appliquer les surcharges de l'override
      resolved.push({
        ...holiday,
        date: resolvedDateStr,
        // Surcharges appliquées si définies
        name: override?.custom_name || holiday.name,
        overtime_rate: override?.custom_overtime_rate ?? holiday.overtime_rate,
        is_worked: override?.custom_is_worked ?? holiday.is_worked,
        // Méta
        is_global: holiday.enterprise_id === null,
        has_override: !!override,
        //  La dérogation porte-t-elle SUR LE TAUX ? Renommer un férié crée un
        //  override sans toucher au taux : sans ce drapeau, le moteur prendrait
        //  le taux par défaut (100) pour une décision d'entreprise et pourrait
        //  bloquer une paie à cause d'un simple changement de libellé.
        has_custom_rate: override?.custom_overtime_rate !== undefined
          && override?.custom_overtime_rate !== null,
      })
    })

    return resolved
  }

export function fusionnerFeries(globals, owned) {
    const map = new Map()

    // 1. Insérer les globaux
    globals.forEach(h => map.set(h.date, h))

    // 2. Les propres écrasent
    owned.forEach(h => map.set(h.date, h))

    // 3. Trier par date
    return [...map.values()].sort((a, b) => a.date.localeCompare(b.date))
  }
