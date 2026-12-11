// src/pages/employee/EmployeeHeures.jsx

import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Clock, TrendingUp, Calendar, ChevronLeft, ChevronRight, AlertCircle } from 'lucide-react'
import { db } from '../../lib/db'
import EmployeeAuthService from '../../services/employeeAuthService'
import FeatureService from '../../services/featureService'
import HolidayService from '../../services/holidayService'
import EmployeeLayout from '../../components/EmployeeLayout'
import MesPausesSection from '../../components/employee/MesPausesSection'
import { formaterHeureLocaleShort } from '../../utils/timezoneUtils'
import { chargerSeuilsPointage } from '../../services/seuilsPointage'
import { minutesTravailleesParJour } from '../../services/minuteJournee'
import './EmployeeHeures.css'

// ═══════════════════════════════════════════════════════════
// ✅ UTILITAIRES UTC
// ═══════════════════════════════════════════════════════════
function getMonthBoundsUTC(date) {
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth()
  const firstDay = new Date(Date.UTC(year, month, 1, 0, 0, 0))
  const lastDay = new Date(Date.UTC(year, month + 1, 0, 23, 59, 59, 999))
  return {
    start: firstDay.toISOString(),
    end: lastDay.toISOString(),
  }
}

function getUTCDay(dateStr) {
  return new Date(dateStr + 'T12:00:00Z').getUTCDay()
}

function formatUTCDayLabel(dateStr) {
  const date = new Date(dateStr + 'T12:00:00Z')
  return date.toLocaleDateString('fr-FR', {
    weekday: 'short',
    timeZone: 'UTC',
  })
}

function formatUTCDateShort(dateStr) {
  const date = new Date(dateStr + 'T12:00:00Z')
  return date.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
}

// ═══════════════════════════════════════════════════════════
// ⚠️ SUPPRIMÉ : calculateContractualSecondsFromEmployeeSchedule
//    → Cette logique est maintenant dans FeatureService.calculateOvertimeForEmployeeDay()
// ═══════════════════════════════════════════════════════════

export default function EmployeeHeures() {
  const [employee, setEmployee] = useState(null)
  const [dailyData, setDailyData] = useState([])
  const [loading, setLoading] = useState(true)
  const [currentMonth, setCurrentMonth] = useState(() => { const now = new Date(); return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)) })
  const [loadError, setLoadError] = useState(false)
  const requestRef = useRef(0)

  const navigate = useNavigate()

  useEffect(() => {
    const emp = EmployeeAuthService.getEmployee()
    if (!emp) { navigate('/employee/login'); return }
    if (!emp.features?.heures_supplementaires) { navigate('/employee/dashboard'); return }
    setEmployee(emp)
  }, [navigate])

  useEffect(() => {
    if (!employee) return undefined
    const requestId = ++requestRef.current
    loadData(employee, currentMonth, requestId)
    return () => { requestRef.current++ }
  }, [employee, currentMonth])

  const loadData = async (emp, month, requestId) => {
    setLoading(true)
    setLoadError(false)
    try {
      const { data: empScheduleData, error: scheduleError } = await db()
        .from('employee_schedules')
        .select('*, work_schedules(*)')
        .eq('employee_id', emp.id)
        .eq('is_active', true)
        .maybeSingle()
      if (scheduleError) throw scheduleError

      //  ⚖️ ROUND 184 — le seuil d'appariement vient de la base, comme sur la
      //  page Pointages et comme en paie. Le « <= 16 » qui vivait ici était une
      //  quatrième valeur pour la même règle.
      const [settings, loadedSchedules, seuilsPointage] = await Promise.all([
        FeatureService.getOvertimeSettings(emp.enterprise_id, { strict: true }),
        FeatureService.loadSchedules(emp.enterprise_id, { strict: true }),
        chargerSeuilsPointage(emp.enterprise_id).catch(() => null),
      ])

      const { start, end } = getMonthBoundsUTC(month)
      const startDate = start.split('T')[0]
      const endDate = end.split('T')[0]

      const [attendancesResult, holidays] = await Promise.all([
        db()
          .from('attendances')
          .select('check_time, check_type')
          .eq('employee_id', emp.id)
          .gte('check_time', start)
          .lte('check_time', end)
          .order('check_time', { ascending: true }),
        HolidayService.getHolidaysForRange(emp.enterprise_id, startDate, endDate, { strict: true }),
      ])

      if (attendancesResult.error) throw attendancesResult.error

      const holidayMap = HolidayService.buildHolidayMap(holidays)

      //  ⚠️ La requête ne ramène que `check_time` et `check_type`. Le module
      //  partagé filtre par personne : on remet l'identité, sans quoi il ne
      //  verrait aucun pointage.
      const allAttendances = (attendancesResult.data || [])
        .map(a => ({ ...a, employee_id: emp.id }))

      const daily = []
      const year = month.getUTCFullYear()
      const monthIndex = month.getUTCMonth()
      const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()

      for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`

        const startOfDay = new Date(`${dateStr}T00:00:00Z`)
        const endOfNextDay = new Date(startOfDay)
        endOfNextDay.setUTCDate(endOfNextDay.getUTCDate() + 1)
        endOfNextDay.setUTCHours(14, 0, 0, 0)

        const relevantAttendances = allAttendances.filter(att => {
          const t = new Date(att.check_time)
          return t >= startOfDay && t <= endOfNextDay
        })

        if (relevantAttendances.length === 0) continue

        /*  ⚖️ ROUND 184 — LA DURÉE DU JOUR VIENT DU MODULE PARTAGÉ.
            ⚠️ Avant : une boucle d'appariement recopiée ici, avec « <= 16 » en
               dur. Une 4e valeur pour la même règle, et la même garde de nuit
               (16 h 53 le 10/12) valait zéro ici comme au bulletin.

            ⚠️ Ce qui reste sur place ne calcule RIEN : ce sont les heures
               affichées à l'écran (entrée / sortie), lues sur les badges. */
        const totalSeconds = (minutesTravailleesParJour({
          attendances: allAttendances,
          employeeId: emp.id,
          seuils: seuilsPointage,
          jourSeulement: dateStr,
        })[dateStr] || 0) * 60

        const premierIn = relevantAttendances.find(att => att.check_type === 'in')
        const dernierOut = [...relevantAttendances].reverse().find(att => att.check_type === 'out')
        const firstCheckIn = premierIn ? new Date(premierIn.check_time) : null
        const lastCheckOut = dernierOut ? new Date(dernierOut.check_time) : null

        //  ⚠️ LE 1er NOVEMBRE N'EST PAS UNE JOURNÉE TRAVAILLÉE.
        //
        //  ⚠️ Sans cette garde, la fenêtre de lecture de la veille (J-1 → J+1
        //     14:00 UTC) ramenait l'entrée du 02/11 dans la journée du 01/11 :
        //     le module répondait « 0 minute » et l'écran affichait pourtant
        //     une ligne « 0h00 / 8h00 prévu » — un jour fantôme, avec un
        //     horaire prévu et aucun travail.
        //
        //  ⚠️ `firstCheckIn` ne suffit pas à prouver le travail : c'est un
        //     badge VU DANS LA FENÊTRE, pas un badge du jour. Seule la durée
        //     compte. Un jour férié réellement pointé garde ses minutes et
        //     reste affiché ; un jour sans minute n'existe pas.
        if (totalSeconds <= 0) continue

        const holiday = holidayMap.get(dateStr) || null
        const isHoliday = !!holiday

        // ═══════════════════════════════════════════════════════════
        // ✅ APPEL UNIQUE AU MOTEUR CENTRAL — REMPLACE TOUT LE BLOC
        // ═══════════════════════════════════════════════════════════
        const overtime = FeatureService.calculateOvertimeForEmployeeDay({
          totalWorkedSeconds: totalSeconds,
          employeeSchedule: empScheduleData || null,
          enterpriseId: emp.enterprise_id,
          dateStr,
          allSchedules: loadedSchedules || [],
          overtimeSettings: settings,
          holiday: holiday || null,
        })

        const contractualSecondsDisplay = overtime.contractualSeconds || 0

        daily.push({
          date: dateStr,
          totalSeconds,
          checkIn: firstCheckIn
            ? formaterHeureLocaleShort(firstCheckIn.toISOString())
            : null,
          checkOut: lastCheckOut
            ? formaterHeureLocaleShort(lastCheckOut.toISOString())
            : null,
          isHoliday,
          holidayName: holiday?.name || null,
          holidayRate: holiday?.overtime_rate || null,
          ...overtime,
          contractualSeconds: contractualSecondsDisplay,
        })
      }

      if (requestId === requestRef.current) setDailyData(daily.reverse())
    } catch (err) {
      console.error('Erreur chargement heures:', err)
      if (requestId === requestRef.current) { setDailyData([]); setLoadError(true) }
    } finally {
      if (requestId === requestRef.current) setLoading(false)
    }
  }

  // ═══════════════════════════════════════════════════════════
  // ⚠️ SUPPRIMÉ : calculateOvertimeFromThreshold
  //    → Cette logique est maintenant dans FeatureService
  // ═══════════════════════════════════════════════════════════

  const formatTime = (seconds) => {
    if (!seconds || seconds <= 0) return '0h00'
    const h = Math.floor(seconds / 3600)
    const m = Math.floor((seconds % 3600) / 60)
    return `${h}h${m.toString().padStart(2, '0')}`
  }

  const prevMonth = () => {
    setLoading(true)
    setCurrentMonth(prev => {
      const d = new Date(prev)
      d.setUTCDate(1)
      d.setUTCMonth(d.getUTCMonth() - 1)
      return d
    })
  }

  const nextMonth = () => {
    const next = new Date(currentMonth)
    next.setUTCDate(1)
    next.setUTCMonth(next.getUTCMonth() + 1)
    const now = new Date()
    if (next <= now) { setLoading(true); setCurrentMonth(next) }
  }

  const isNextMonthDisabled = () => {
    const next = new Date(currentMonth)
    next.setUTCDate(1)
    next.setUTCMonth(next.getUTCMonth() + 1)
    return next > new Date()
  }

  const monthLabel = currentMonth.toLocaleDateString('fr-FR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })

  const totalOvertime = dailyData.reduce((s, d) => s + (d.totalOvertimeSeconds || 0), 0)
  const totalWorked = dailyData.reduce((s, d) => s + (d.totalSeconds || 0), 0)
  const daysWithOvertime = dailyData.filter(d => d.hasOvertime).length
  const daysWorked = dailyData.length

  if (!employee) return null

  const cards = [
    { icon: Clock, value: formatTime(totalWorked), label: 'Total travaillé' },
    { icon: TrendingUp, value: totalOvertime > 0 ? `+${formatTime(totalOvertime)}` : '—', label: 'Heures sup' },
    { icon: Calendar, value: daysWorked, label: 'Jours travaillés' },
    { icon: TrendingUp, value: daysWithOvertime, label: 'Jours avec h.sup' },
  ]
  return <EmployeeLayout tableau employeeTableau={employee}>
    <div className="eh-page">
      <header className="eh-entete"><div className="eh-bande" aria-hidden="true" /><div className="eh-entete-papier"><div><p className="eh-surtitre">Espace employé</p><h1>Heures supplémentaires</h1><p>Suivi mensuel de vos heures travaillées</p></div><nav className="eh-mois" aria-label="Choisir un mois"><button type="button" onClick={prevMonth} aria-label="Mois précédent"><ChevronLeft size={20} /></button><span aria-live="polite"><Calendar size={16} /> {monthLabel}</span><button type="button" onClick={nextMonth} disabled={isNextMonthDisabled()} aria-label="Mois suivant"><ChevronRight size={20} /></button></nav></div></header>
      <section className="eh-resume" aria-label="Résumé du mois">{cards.map(({ icon: Icon, label, value }) => <div className="eh-carte" key={label}><Icon size={20} aria-hidden="true" /><div><h2>{label}</h2><strong>{loading ? 'Chargement…' : loadError ? 'Indisponible' : value}</strong></div></div>)}</section>
      <section className="eh-section" aria-labelledby="eh-detail"><h2 id="eh-detail">Détail mensuel</h2>
        {loading ? <div className="eh-etat" role="status">Chargement des pointages…</div> : loadError ? <div className="eh-etat" role="alert"><p>Impossible de charger les données du mois.</p><button className="eh-bouton" type="button" onClick={() => { const id = ++requestRef.current; loadData(employee, currentMonth, id) }}>Réessayer</button></div> : dailyData.length === 0 ? <div className="eh-etat"><AlertCircle size={28} aria-hidden="true" /><h3>Aucun pointage</h3><p>Aucune donnée pour {monthLabel}</p></div> : <div className="eh-table-conteneur" tabIndex="0" role="region" aria-label="Détail mensuel des heures"><table className="eh-table"><thead><tr><th scope="col">Date</th><th scope="col">Arrivée</th><th scope="col">Départ</th><th scope="col">Travaillé</th><th scope="col">H.Sup</th></tr></thead><tbody>{dailyData.map(day => {
          const dow = getUTCDay(day.date)
          const isWeekend = dow === 0 || dow === 6
          return <tr key={day.date}><th scope="row"><span className="eh-date">{formatUTCDayLabel(day.date)} {formatUTCDateShort(day.date)}</span>{isWeekend && <span className="eh-badge">Week-end</span>}{day.isHoliday && <span className="eh-badge">{day.holidayName || 'Férié'}</span>}</th><td>{day.checkIn || '—'}</td><td>{day.checkOut || '—'}</td><td>{formatTime(day.totalSeconds)}{day.contractualSeconds > 0 && <small> / {formatTime(day.contractualSeconds)} prévu</small>}</td><td>{day.hasOvertime ? <><strong>{FeatureService.formatOvertimeDisplay(day.totalOvertimeSeconds)}</strong>{day.rateApplied > 0 && <small> +{day.rateApplied} %</small>}</> : '—'}</td></tr>
        })}</tbody><tfoot><tr><th scope="row">Total ({daysWorked} jour{daysWorked > 1 ? 's' : ''})</th><td></td><td></td><td>{formatTime(totalWorked)}</td><td>{totalOvertime > 0 ? `+${formatTime(totalOvertime)}` : '—'}</td></tr></tfoot></table></div>}
      </section>
      <p className="eh-note"><Clock size={14} aria-hidden="true" /> Jours regroupés en UTC · heures affichées dans le fuseau actif</p>
      <MesPausesSection />
    </div>
  </EmployeeLayout>
}
