import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useEntrepriseActiveOptionnel } from '../contexts/EntrepriseActiveContext'
import { listerEmployesEtPaysRh } from '../services/employeeHrDocuments'
import EnterpriseHrVaultModal from '../components/EnterpriseHrVaultModal'

/** Un seul modal : cet adaptateur dessert l'URL et la fiche individuelle.
 * Aucun deuxième formulaire, aucune seconde couche de dialogue. */
export default function EmployeeHrDocumentsHub({
  enterpriseId: enterpriseIdProp = null,
  initialEmployeeId = '',
  initialTab = null,
  adminId: adminIdProp = null,
  onClose: onCloseProp = null,
  enterpriseCountryCode: countryCodeProp = null,
  canWrite = true, canDelete,
} = {}) {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { entrepriseId: activeEnterpriseId } = useEntrepriseActiveOptionnel()
  const enterpriseId = enterpriseIdProp || searchParams.get('entreprise') || activeEnterpriseId
  const employeeId = initialEmployeeId || searchParams.get('employee') || ''
  const requestedTab = initialTab || searchParams.get('onglet') || 'company'
  const tab = ['documents', 'corrections'].includes(requestedTab) ? requestedTab : 'vault'
  const [context, setContext] = useState({ enterpriseId: null, employees: [], countryCode: null, loading: true, error: '' })
  const [refresh, setRefresh] = useState(0)
  const close = useCallback(() => {
    if (onCloseProp) onCloseProp()
    else navigate('/employes', { replace: true })
  }, [navigate, onCloseProp])
  let storedAdmin = {}
  try { storedAdmin = JSON.parse(localStorage.getItem('admin') || '{}') || {} }
  catch { /* Une session incomplète ne donne aucun droit supplémentaire. */ }
  const adminId = adminIdProp || storedAdmin.id || null

  useEffect(() => {
    let active = true
    if (!enterpriseId) return () => { active = false }
    listerEmployesEtPaysRh(enterpriseId).then((data) => {
      if (active) setContext({ enterpriseId, employees: data.employees, countryCode: data.countryCode, loading: false, error: '' })
    }).catch((err) => {
      if (active) setContext({ enterpriseId, employees: [], loading: false, error: err.message })
    })
    return () => { active = false }
  }, [enterpriseId, refresh])

  const current = context.enterpriseId === enterpriseId
  return <EnterpriseHrVaultModal
    key={enterpriseId || 'no-enterprise'}
    enterpriseId={enterpriseId}
    employees={current ? context.employees : []}
    initialEmployeeId={employeeId}
    initialTab={tab}
    adminId={adminId}
    onClose={close}
    contextLoading={Boolean(enterpriseId) && (!current || context.loading)}
    contextError={!enterpriseId ? 'Choisissez une entreprise dans la navigation avant d’ouvrir les documents RH.' : current ? context.error : ''}
    onRetryContext={() => setRefresh((value) => value + 1)}
    enterpriseCountryCode={countryCodeProp || (current ? context.countryCode : null)}
    canWrite={canWrite}
    canDelete={canDelete ?? storedAdmin.role === 'super_admin'}
  />
}
