import { diagnostiquerPointagesCnss } from './diagnosticPointagesCnss'
import { qualifierGainsConnusCnss } from './ventilationCnss'
import { qualiteSourcesCnss } from './qualiteSourcesCnss'

// Ajoute les traces CNSS à la paie sans modifier le bulletin calculé.
export function enrichirBulletinCnss({ slip, sourceData, profilObserve, employeeId }) {
  const diagnosticPointages = sourceData.countryCode === 'BJ' ? diagnostiquerPointagesCnss({
    attendances: sourceData.lecturePointagesCnss === 'reussie' ? sourceData.attendances : null,
    employeeId, seuils: sourceData.seuilsPointage,
  }) : null
  return {
    ...slip,
    earnings: qualifierGainsConnusCnss(slip.earnings, sourceData.countryCode),
    sources: { ...slip.sources, cnss_qualite: qualiteSourcesCnss({
      pointages: sourceData.lecturePointagesCnss, profilObserve: Boolean(profilObserve), diagnosticPointages,
    }) },
  }
}
