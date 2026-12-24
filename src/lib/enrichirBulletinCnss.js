import { diagnostiquerPointagesCnss } from './diagnosticPointagesCnss'
import { qualifierGainsConnusCnss } from './ventilationCnss'
import { qualiteSourcesCnss } from './qualiteSourcesCnss'
import { rapprocherTempsCnss } from './rapprochementTempsCnss'

// Ajoute les traces CNSS à la paie sans modifier le bulletin calculé.
export function enrichirBulletinCnss({ slip, sourceData, profilObserve, employeeId }) {
  const diagnosticPointages = sourceData.countryCode === 'BJ' ? diagnostiquerPointagesCnss({
    attendances: sourceData.lecturePointagesCnss === 'reussie' ? sourceData.attendances : null,
    employeeId, seuils: sourceData.seuilsPointage,
  }) : null
  const rapprochementTemps = sourceData.countryCode === 'BJ' ? rapprocherTempsCnss({
    attendances: sourceData.lecturePointagesCnss === 'reussie' ? sourceData.attendances : null, absences: sourceData.absences,
    employeeId, seuils: sourceData.seuilsPointage, encheck: slip.sources?.encheck,
  }) : null
  return {
    ...slip,
    earnings: qualifierGainsConnusCnss(slip.earnings, sourceData.countryCode),
    sources: { ...slip.sources, ...(rapprochementTemps ? { cnss_rapprochement_temps: rapprochementTemps } : {}), cnss_qualite: qualiteSourcesCnss({
      pointages: sourceData.lecturePointagesCnss, profilObserve: Boolean(profilObserve), diagnosticPointages,
    }) },
  }
}
