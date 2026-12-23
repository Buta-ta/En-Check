// Tableau de bord en widgets (maquette « widgets iOS ») : accueil photo,
// présence en direct, équipe pointée, boîte de réception et semaine.
// Les chiffres viennent uniquement des données déjà chargées par Dashboard ;
// rien n'est inventé : sans donnée, le widget affiche « — ».
import { useEffect, useMemo, useState } from 'react'
import { Bell, Settings, Clock, BarChart3, Mail, CheckCircle2, CalendarDays } from 'lucide-react'
import { supabase } from '../lib/supabase'
import EnCheckBrandMark from './EnCheckBrandMark'
import { coutMensuelRemuneration } from '../services/coutMensuelRemuneration'
import './DashboardWidgets.css'

const JOURS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']

function initiales(emp) {
  const a = (emp?.first_name || '').trim().charAt(0)
  const b = (emp?.last_name || '').trim().charAt(0)
  return (a + b).toUpperCase() || '?'
}

function heureCourte(valeur) {
  if (!valeur) return ''
  const d = new Date(valeur)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
}

const nombreFr = (n) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.round(n))

export default function DashboardWidgets({ admin, enterpriseId, stats, recentActivity = [], demandesEnAttente = 0, conflitsEnAttente = 0 }) {
  // masse salariale et équipe : salariés actifs de l'entreprise affichée
  const [equipeActive, setEquipeActive] = useState(null)
  const [masse, setMasse] = useState(null)
  useEffect(() => {
    if (!enterpriseId) return undefined
    let annule = false
    Promise.all([
      supabase.from('employees').select('id, first_name, last_name, photo_url').eq('enterprise_id', enterpriseId).eq('is_active', true).order('last_name'),
      supabase.from('employee_payroll_profiles').select('*').eq('enterprise_id', enterpriseId).eq('is_active', true),
    ]).then(([resEmp, resProfils]) => {
      if (annule) return
      if (resEmp.error || resProfils.error) {
        setEquipeActive([])
        setMasse(null)
        return
      }
      const employes = resEmp.data || []
      const profilsParEmploye = {}
      ;(resProfils.data || []).forEach((p) => { profilsParEmploye[p.employee_id] = p })
      setEquipeActive(employes)
      setMasse(employes.reduce((acc, e) => acc + coutMensuelRemuneration(profilsParEmploye[e.id]), 0))
    })
    return () => { annule = true }
  }, [enterpriseId])

  const prenom = admin?.first_name || admin?.name || admin?.email?.split('@')[0] || 'vous'
  const aujourdhui = new Date()
  const jourIndex = (aujourdhui.getDay() + 6) % 7
  const presents = Number(stats?.presentsToday) || 0
  const total = Number(stats?.employes) || 0
  const taux = Math.max(0, Math.min(100, Number(stats?.tauxPresence) || 0))
  const rayon = 40
  const circonference = 2 * Math.PI * rayon

  // équipe pointée aujourd'hui : une photo par employé, sans doublon
  const equipe = useMemo(() => {
    const vus = new Map()
    recentActivity.forEach((a) => {
      const id = a.employee?.id || a.employee_id
      if (id && !vus.has(id)) vus.set(id, a.employee)
    })
    return [...vus.values()].filter(Boolean)
  }, [recentActivity])

  const messages = recentActivity.slice(0, 2)
  const badge = demandesEnAttente + conflitsEnAttente

  const dateLongue = aujourdhui.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
  const moisCourant = aujourdhui.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
  const heure = heureCourte(aujourdhui)

  return (
    <section className="dw-root" aria-label="Tableau de bord">
      <div className="dw-barre">
        <span className="dw-heure">{heure}</span>
      </div>

      <header className="dw-entete">
        <div className="dw-marque">
          <span className="dw-logo"><EnCheckBrandMark size={28} /></span>
          <strong>En-Check</strong>
        </div>
        <div className="dw-actions">
          <button type="button" className="dw-rond" aria-label="Notifications"><Bell size={18} />{badge > 0 && <span className="dw-pastille">{badge}</span>}</button>
          <button type="button" className="dw-rond" aria-label="Réglages"><Settings size={18} /></button>
        </div>
      </header>

      <article className="dw-carte dw-accueil">
        <div className="dw-accueil-photo">
          <img src="/images/dashboard-attendance.jpg" alt="" />
        </div>
        <div className="dw-accueil-texte">
          <h2>Bonjour, {prenom}</h2>
          <p>Vous êtes connecté • Il est {heure} • {dateLongue}</p>
        </div>
        <span className="dw-en-ligne"><i aria-hidden="true" /> En ligne</span>
      </article>

      <div className="dw-grille">
        <article className="dw-carte dw-presence">
          <header><h3>Présence en direct</h3><span className="dw-icone"><Clock size={18} /></span></header>
          <div className="dw-presence-corps">
            <div>
              <p className="dw-grand">{presents}<small> / {total}</small></p>
              <p className="dw-legende">employés présents aujourd'hui</p>
              <p className="dw-sous"><span className="dw-brut-label">Brut estimé</span></p>
              <p className="dw-brut">—</p>
            </div>
            <svg className="dw-anneau" viewBox="0 0 100 100" aria-label={`${taux} % de présence`} role="img">
              <circle cx="50" cy="50" r={rayon} className="dw-anneau-fond" />
              <circle cx="50" cy="50" r={rayon} className="dw-anneau-val" strokeDasharray={circonference} strokeDashoffset={circonference * (1 - taux / 100)} transform="rotate(-90 50 50)" />
              <text x="50" y="55" textAnchor="middle" className="dw-anneau-txt">{taux}%</text>
            </svg>
          </div>
        </article>

        <article className="dw-carte dw-equipe">
          <header><h3>Équipe pointée</h3><span className="dw-icone"><BarChart3 size={18} /></span></header>
          <p className="dw-grand">{equipe.length}<small> pointage(s) distinct(s)</small></p>
          <p className="dw-legende">sur les pointages du jour</p>
          <div className="dw-photos">
            {equipe.slice(0, 5).map((emp, i) => (
              <span key={emp.id || i} className="dw-photo" title={`${emp.first_name || ''} ${emp.last_name || ''}`.trim()}>
                {emp.photo_url ? <img src={emp.photo_url} alt="" /> : <span className="dw-initiales">{initiales(emp)}</span>}
              </span>
            ))}
            {equipe.length > 5 && <span className="dw-plus">+{equipe.length - 5}</span>}
          </div>
        </article>

        <article className="dw-carte dw-masse">
          <header><h3>Masse salariale</h3><span className="dw-icone"><BarChart3 size={18} /></span></header>
          <p className="dw-grand">{masse == null ? '—' : nombreFr(masse)}<small> FCFA</small></p>
          <p className="dw-legende">total mensuel des contrats · {moisCourant}</p>
          <div className="dw-photos">
            {(equipeActive || []).slice(0, 5).map((emp) => (
              <span key={emp.id} className="dw-photo" title={`${emp.first_name || ''} ${emp.last_name || ''}`.trim()}>
                {emp.photo_url ? <img src={emp.photo_url} alt="" /> : <span className="dw-initiales">{initiales(emp)}</span>}
              </span>
            ))}
            {(equipeActive || []).length > 5 && <span className="dw-plus">+{equipeActive.length - 5}</span>}
          </div>
        </article>

        <article className="dw-carte dw-boite">
          <header>
            <span className="dw-icone dw-icone-bleu"><Mail size={18} /></span>
            <h3>Boîte de réception</h3>
            {badge > 0 && <span className="dw-badge">{badge}</span>}
          </header>
          <ul>
            {messages.length === 0 && <li className="dw-vide">Rien à traiter pour l'instant.</li>}
            {messages.map((m) => (
              <li key={m.id}>
                <span className="dw-msg-icone"><CheckCircle2 size={16} /></span>
                <span>
                  <strong>{m.isLate ? 'Retard signalé' : m.type === 'in' ? 'Arrivée enregistrée' : 'Sortie enregistrée'}</strong>
                  <small>{m.employee ? `${m.employee.first_name || ''} ${m.employee.last_name || ''}`.trim() : '—'} • {heureCourte(m.time)}</small>
                </span>
              </li>
            ))}
          </ul>
        </article>

        <article className="dw-carte dw-semaine">
          <header><h3>Cette semaine</h3><span className="dw-icone dw-icone-orange"><CalendarDays size={18} /></span></header>
          <div className="dw-jours">
            {JOURS.map((j, i) => (
              <span key={i} className={i === jourIndex ? 'dw-jour dw-jour-actif' : 'dw-jour'}>{j}</span>
            ))}
          </div>
          <p className="dw-legende">{demandesEnAttente} demande(s) de planning à traiter</p>
        </article>
      </div>
    </section>
  )
}
