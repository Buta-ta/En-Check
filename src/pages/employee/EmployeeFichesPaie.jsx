// src/pages/employee/EmployeeFichesPaie.jsx
// ══════════════════════════════════════════════════════════════════════════════════
// 💰 ESPACE EMPLOYÉ — MES FICHES DE PAIE
// Style brut adouci, double feutres (charte D) : toutes les couleurs sont des
// jetons --charte-… dans EmployeeFichesPaie.css (aucune valeur en dur, C1).
// ══════════════════════════════════════════════════════════════════════════════════

import { useState, useEffect } from 'react'
import CurrencyService from '../../services/currencyService'
import { useNavigate } from 'react-router-dom'
import {
  Wallet,
  Calendar,
  Download,
  ChevronDown,
  FileText,
  Clock,
  Shield,
  Percent,
  Receipt,
  CheckCircle2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import { db } from '../../lib/db'
import { provenanceBulletin } from '../../lib/provenanceBulletin'
import { bulletinsAVoir } from '../../lib/bulletinsAVoir'
import EmployeeAuthService from '../../services/employeeAuthService'
import PayrollService from '../../services/payrollService'
import EmployeeLayout from '../../components/EmployeeLayout'
import NotificationPermissionPrompt from '../../components/NotificationPermissionPrompt'
import useEmployeeRealtimeNotifications from '../../hooks/useEmployeeRealtimeNotifications'
import toast from 'react-hot-toast'
import './EmployeeFichesPaie.css'

export default function EmployeeFichesPaie() {
  const [employee, setEmployee] = useState(null)
  const [payslips, setPayslips] = useState([])
  const [loading, setLoading] = useState(true)
  const [expandedId, setExpandedId] = useState(null)
  const navigate = useNavigate()
  useEmployeeRealtimeNotifications(employee)

  useEffect(() => {
    const emp = EmployeeAuthService.getEmployee()
    if (!emp) {
      navigate('/employee/login')
      return
    }
    setEmployee(emp)
    loadPayslips(emp)
  }, [navigate])

  const loadPayslips = async (emp) => {
    try {
      const { data, error } = await db()
        .from('employee_payslips')
        .select('*')
        .eq('employee_id', emp.id)
        .or('is_deleted.is.null,is_deleted.eq.false')
        .order('period_start', { ascending: false })

      if (error) throw error
      /*  ⚠️ UNE SEULE LIGNE PAR PÉRIODE — LA RECTIFICATION REMPLACE À L'ÉCRAN.
          Mesure du 10/12/2026 : depuis la migration `rectification_bulletins`,
          une rectification existe À CÔTÉ de son original (l'original garde
          `est_vivant = true`). Sans ce filtre, le salarié voyait DEUX
          bulletins pour avril — 241 985 F sans prise en charge, et
          241 985 F avec 9 854 F. Deux nets identiques, deux histoires
          différentes : illisible, et propre à faire croire à un doublon.
          La règle est une FONCTION PURE, testée à part : voir
          `lib/bulletinsAVoir.js`. */
      setPayslips(bulletinsAVoir(data))
    } catch (err) {
      console.error('Erreur chargement fiches:', err)
      toast.error('Impossible de charger vos fiches de paie')
    }
    setLoading(false)
  }

  const fmt = (amount, currency = null) => {
    // Délègue au service devise (aucune unité inventée).
    return CurrencyService.format(amount, currency)
  }

  const handleDownloadPDF = async (slip) => {
    try {
      const details = slip.details || {}
      const row = {
        employee: employee,
        profile: details.profile || {},
        earnings: details.earnings || [],
        deductions: details.deductions || [],
        grossSalary: slip.gross_salary,
        netSalary: slip.net_salary,
        totalEarnings: slip.total_earnings,
        totalDeductions: slip.total_deductions,
        taxation: details.taxation || null,
        sources: details.sources || {},
      }

      const settings = details.settings_snapshot || {}

      const enterpriseData = {
        name: details.enterprise_name || 'Entreprise',
        currency: employee?.enterprise?.currency || slip.currency || details?.currency || null,
        country_code: employee?.enterprise?.country_code || null,
      }

      const ok = await PayrollService.generatePayrollSlipPDF(
        row,
        settings,
        details.enterprise_name || 'Entreprise',
        slip.period_start,
        slip.period_end,
        enterpriseData
      )

      if (ok) {
        toast.success('Fiche de paie téléchargée')
      } else {
        toast.error('Impossible de générer le bulletin PDF')
      }
    } catch (err) {
      console.error(err)
      toast.error('Erreur lors du téléchargement')
    }
  }

  const formatPeriod = (start, end) => {
    const s = new Date(start)
    const e = new Date(end)
    const monthNames = [
      'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
      'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
    ]

    if (s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear()) {
      return `${monthNames[s.getMonth()]} ${s.getFullYear()}`
    }

    return `${s.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })} → ${e.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })}`
  }

  if (!employee) return null

  return (
    <>
      <NotificationPermissionPrompt userType="employee" />
      <EmployeeLayout tableau employeeTableau={employee}>
        <div className="ef-page">
          {/* ── En-tête de page ── */}
          <header className="ef-entete">
            <div className="ef-entete-papier">
              <div className="ef-entete-icone" aria-hidden="true">
                <Wallet size={24} className="ef-icone" />
              </div>
              <div>
                <h1 className="ef-titre">Mes fiches de paie</h1>
                <p className="ef-sous-titre">
                  Consultez, détaillez et téléchargez vos bulletins de salaire
                </p>
              </div>
            </div>
          </header>

          {loading ? (
            <div className="ef-etat-chargement" role="status" aria-label="Chargement">
              <Clock size={32} className="ef-icone" />
              <span>Chargement de vos fiches de paie…</span>
            </div>
          ) : payslips.length === 0 ? (
            <div className="ef-etat-vide">
              <FileText size={40} className="ef-icone" aria-hidden="true" />
              <h2 className="ef-titre-vide">Aucune fiche de paie</h2>
              <p className="ef-texte-vide">
                Vos fiches de paie apparaîtront ici une fois que votre employeur les aura générées et publiées.
              </p>
            </div>
          ) : (
            <ul className="ef-liste" aria-label="Vos fiches de paie">
              {payslips.map((slip, index) => {
                const isExpanded = expandedId === slip.id
                const details = slip.details || {}
                const taxation = details.taxation || null
                const currency = slip.currency || details?.currency || null

                return (
                  <li key={slip.id} className="ef-carte">
                    <div
                      className="ef-carte-en-tete"
                      onClick={() => setExpandedId(isExpanded ? null : slip.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => { if (e.key === 'Enter') setExpandedId(isExpanded ? null : slip.id) }}
                      aria-expanded={isExpanded}
                      aria-label={`Détails de la fiche ${formatPeriod(slip.period_start, slip.period_end)}`}
                    >
                      <div className="ef-carte-gauche">
                        <div className="ef-badge-periode" aria-hidden="true">
                          <Calendar size={16} className="ef-icone" />
                        </div>
                        <div>
                          <h3 className="ef-periode">{formatPeriod(slip.period_start, slip.period_end)}</h3>
                          <p className="ef-date-pub">
                            Publiée le {new Date(slip.created_at).toLocaleDateString('fr-FR', {
                              day: '2-digit',
                              month: 'long',
                              year: 'numeric',
                            })}
                          </p>
                        </div>
                      </div>

                      <div className="ef-carte-droite">
                        <span className="ef-montant-net">{fmt(slip.net_salary, currency)}</span>
                        <ChevronDown size={18} className={`ef-chevron ${isExpanded ? 'ef-chevron--ouvert' : ''}`} aria-hidden="true" />
                      </div>
                    </div>

                    {/* Statistiques rapides : brut / retenues / net */}
                    <div className="ef-stats">
                      <div className="ef-stat">
                        <span className="ef-stat-label">Brut</span>
                        <span className="ef-stat-valeur">{fmt(slip.gross_salary, currency)}</span>
                      </div>

                      <div className="ef-stat">
                        <span className="ef-stat-label">Retenues</span>
                        <span className="ef-stat-valeur retenues">- {fmt(slip.total_deductions, currency)}</span>
                      </div>

                      <div className="ef-stat">
                        <span className="ef-stat-label">Net à payer</span>
                        <span className="ef-stat-valeur net">{fmt(slip.net_salary, currency)}</span>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="ef-details">
                        {/* Gains */}
                        <div className="ef-section">
                          <div className="ef-section-ligne">
                            <TrendingUp size={16} className="ef-icone" aria-hidden="true" />
                            <h4 className="ef-section-titre">Gains</h4>
                          </div>
                          {details.earnings && details.earnings.length > 0 ? (
                            details.earnings.map((e, i) => (
                              <div key={i} className="ef-ligne">
                                <span className="ef-label">{e.label || e.name}</span>
                                <span className="ef-valeur">{fmt(e.amount, currency)}</span>
                              </div>
                            ))
                          ) : (
                            <div className="ef-ligne">
                              <span className="ef-label">Aucun gain détaillé</span>
                              <span className="ef-valeur">—</span>
                            </div>
                          )}
                        </div>

                        {/* Retenues */}
                        <div className="ef-section">
                          <div className="ef-section-ligne">
                            <TrendingDown size={16} className="ef-icone" aria-hidden="true" />
                            <h4 className="ef-section-titre">Retenues</h4>
                          </div>
                          {details.deductions && details.deductions.length > 0 ? (
                            details.deductions.map((d, i) => (
                              <div key={i} className="ef-ligne">
                                <span className="ef-label">{d.label || d.name}</span>
                                <span className="ef-valeur retenues">- {fmt(d.amount, currency)}</span>
                              </div>
                            ))
                          ) : (
                            <div className="ef-ligne">
                              <span className="ef-label">Aucune retenue</span>
                              <span className="ef-valeur">—</span>
                            </div>
                          )}
                        </div>

                        {/* Fiscalité */}
                        {taxation && (
                          <div className="ef-bloc-fiscalite">
                            <div className="ef-section-ligne">
                              <Shield size={16} className="ef-icone" aria-hidden="true" />
                              <h4 className="ef-section-titre">Fiscalité &amp; cotisations</h4>
                            </div>

                            <div className="ef-grille-fiscale">
                              <div className="ef-mini">
                                <span className="ef-mini-label">Revenu imposable</span>
                                <span className="ef-mini-valeur">
                                  {fmt(taxation.taxableIncome || taxation.tax?.taxableIncome || 0, currency)}
                                </span>
                              </div>

                              <div className="ef-mini">
                                <span className="ef-mini-label">Impôt IRPP</span>
                                <span className="ef-mini-valeur retenues">
                                  {fmt(taxation.tax?.totalTax || 0, currency)}
                                </span>
                              </div>

                              <div className="ef-mini">
                                <span className="ef-mini-label">Taux effectif</span>
                                <span className="ef-mini-valeur">
                                  {taxation.tax?.effectiveRate || 0}%
                                </span>
                              </div>

                              <div className="ef-mini">
                                <span className="ef-mini-label">Cotisations salariales</span>
                                <span className="ef-mini-valeur">
                                  {fmt(taxation.contributions?.totalEmployee || 0, currency)}
                                </span>
                              </div>
                            </div>

                            {taxation.contributions?.employee?.length > 0 && (
                              <div className="ef-sous-section">
                                <div className="ef-sous-section-ligne">
                                  <Receipt size={14} className="ef-icone" aria-hidden="true" />
                                  <span className="ef-sous-section-titre">Cotisations salariales</span>
                                </div>

                                {taxation.contributions.employee.map((contrib, idx) => (
                                  <div key={idx} className="ef-ligne">
                                    <span className="ef-label">
                                      {contrib.name}
                                      {contrib.rate ? ` (${contrib.rate}%)` : ''}
                                    </span>
                                    <span className="ef-valeur">{fmt(contrib.amount, currency)}</span>
                                  </div>
                                ))}
                              </div>
                            )}

                            {taxation.tax?.details?.length > 0 && (
                              <div className="ef-sous-section">
                                <div className="ef-sous-section-ligne">
                                  <Percent size={14} className="ef-icone" aria-hidden="true" />
                                  <span className="ef-sous-section-titre">Détail du barème fiscal</span>
                                </div>

                                {taxation.tax.details.map((item, idx) => (
                                  <div key={idx} className="ef-ligne">
                                    <span className="ef-label">
                                      {item.bracket} • {item.rate}%
                                    </span>
                                    <span className="ef-valeur">{fmt(item.tax, currency)}</span>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/*  ⚠️ LA PROVENANCE, SOUS LES CHIFFRES.
                                  Les tranches ci-dessus disent CE QUI a été
                                  appliqué ; cette ligne dit DE QUELLE VERSION.
                                  Elle ne modifie aucun montant et n'accuse
                                  aucun bulletin passé : un bulletin antérieur
                                  au 10/12/2026 n'a simplement pas la trace. */}
                            {(() => {
                              const prov = provenanceBulletin(taxation.config_utilisee)
                              return (
                                <p className={`ef-provenance is-${prov.etat}`}>
                                  <strong>{prov.titre}</strong> — {prov.detail}
                                </p>
                              )
                            })()}

                            {/*  ⚠️ LA PRISE EN CHARGE SE DIT, ELLE NE SE DEVINE PAS.
                                    Décision du 10/12/2026 : l'écart d'impôt d'un
                                    bulletin mal paramétré est assumé par
                                    l'employeur, et le net du salarié ne bouge
                                    pas. Sans cette ligne, le bulletin affiche
                                    un net que l'addition ne justifie pas — le
                                    salarié croit à une erreur, ou à un cadeau. */}
                            {Number(slip.prise_en_charge_employeur || 0) > 0 && (
                              <p className="ef-provenance is-prise-en-charge">
                                <strong>Écart d’impôt assumé par l’employeur</strong> —{' '}
                                {fmt(slip.prise_en_charge_employeur, currency)} payés par l’entreprise
                                pour que votre net reste inchangé. Ce montant n’est pas déduit de votre salaire.
                              </p>
                            )}
                          </div>
                        )}

                        {/* Totaux */}
                        <div className="ef-totaux">
                          <div className="ef-total">
                            <span className="ef-total-label">Salaire brut</span>
                            <span className="ef-total-valeur">{fmt(slip.gross_salary, currency)}</span>
                          </div>

                          <div className="ef-total">
                            <span className="ef-total-label">Total retenues</span>
                            <span className="ef-total-valeur retenues">- {fmt(slip.total_deductions, currency)}</span>
                          </div>

                          <div className="ef-total ef-total--net">
                            <span className="ef-total-label net">Net à payer</span>
                            <span className="ef-total-valeur net">{fmt(slip.net_salary, currency)}</span>
                          </div>
                        </div>

                        <button
                          type="button"
                          className="ef-bouton-download"
                          onClick={() => handleDownloadPDF(slip)}
                        >
                          <Download size={16} className="ef-icone" aria-hidden="true" />
                          <span>Télécharger le bulletin PDF</span>
                        </button>

                        <div className="ef-note-publiee" aria-hidden="true">
                          <CheckCircle2 size={14} className="ef-icone" />
                          <span>Ce bulletin a été publié par votre employeur.</span>
                        </div>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </EmployeeLayout>
    </>
  )
}
