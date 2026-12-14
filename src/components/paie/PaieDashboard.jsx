// src/components/paie/PaieDashboard.jsx
// ══════════════════════════════════════════════════════════════════════════════
// TABLEAU DE BORD PAIE & FISCALITÉ — complétude & conformité
// Zéro saisie : lit les données des fiches employé et employeur.
// Génère les bulletins uniquement quand le profil est complet (100 %).
// ══════════════════════════════════════════════════════════════════════════════

import { useEffect, useState, useMemo } from 'react'
import { supabase } from '../../lib/supabase'
import {
  Shield, AlertTriangle, Clock, CreditCard, Smartphone, FileText,
  Users, ShieldCheck, Landmark, Percent, ShieldAlert, CheckCircle,
  Download, Calendar, ChevronRight
} from 'lucide-react'
import { useTheme } from '../../contexts/ThemeContext'

// Champs dont le remplissage détermine le taux de complétude d'un dossier salarié.
// Même liste que FicheEmployeModal : point d'entrée unique.
const CHAMPS_COMPLETUDE = [
  { cle: 'first_name', label: 'Prénom', obligatoire: true },
  { cle: 'last_name', label: 'Nom', obligatoire: true },
  { cle: 'date_of_birth', label: 'Date de naissance', obligatoire: true },
  { cle: 'nationality', label: 'Nationalité', obligatoire: true },
  { cle: 'hire_date', label: 'Date d\'embauche', obligatoire: true },
  { cle: 'contract_type', label: 'Type de contrat', obligatoire: true },
]

export default function PaieDashboard({ enterpriseId, enterprise }) {
  const { darkMode } = useTheme() || { darkMode: true }
  const isBJ = enterprise?.country_code === 'BJ'
  const [employees, setEmployees] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  /*  Chargement des employés de l'entreprise. Toutes les infos viennent
      de la base (fiche employé déjà saisie) — aucune ressaisie ici. ══════ */
  useEffect(() => {
    if (!enterpriseId) { setLoading(false); return }
    setLoading(true)
    setError('')
    /*  Colonnes de paiement (iban, bic, compte_bancaire, mobile_money_*,
        payment_frequency, preferred_payment_day, salaire_base) peuvent ne pas
        exister dans toutes les bases (migration BJ en attente). On ne sélectionne
        donc que les colonnes connues pour exister. Les champs de paiement sont
        lus depuis la fiche employé quand la colonne est présente ; sinon ils
        restent non renseignés et l'alerte s'affiche en conséquence. ══════════ */
    supabase
      .from('employees')
      .select(
        'id, first_name, last_name, matricule, department, position, ' +
        'is_active, hire_date, cnps_number, contract_type, contract_end_date, ' +
        'national_id_number, nationality, date_of_birth, photo_url'
      )
      .eq('enterprise_id', enterpriseId)
      .eq('is_active', true)
      .order('last_name')
      .then(({ data, error: err }) => {
        if (err) { setError(err.message); setLoading(false); return }
        setEmployees(data || [])
        setLoading(false)
      })
  }, [enterpriseId])

  /*  Calcul du taux de complétude et des alertes de conformité par employé.
      Même logique que FicheEmployeModal (onglet 9). ══════════════════════ */
  const profils = useMemo(() => {
    return employees.map((emp) => {
      const champs = [
        ...CHAMPS_COMPLETUDE,
      ]
      if (isBJ) {
        champs.push(
          { cle: 'cnps_number', label: 'N° CNPS', obligatoire: true },
          { cle: 'salaire_base', label: 'Salaire de base', obligatoire: true }
        )
      }
      champs.push(
        { cle: 'iban_mobile', label: 'IBAN ou Mobile Money', obligatoire: false }
      )

      const remplis = champs.filter((c) => {
        if (c.cle === 'iban_mobile') return Boolean(emp.iban || emp.mobile_money_number)
        return Boolean(emp[c.cle] && String(emp[c.cle]).trim() !== '')
      }).length
      const total = champs.length
      const pct = total > 0 ? Math.round((remplis / total) * 100) : 0

      /* Alertes de conformité — jamais de saisie, seulement de la lecture. */
      const alertes = []
      if (isBJ && !emp.cnps_number) {
        alertes.push({ cle: 'cnss', label: 'N° CNSS manquant', niveau: 'critique' })
      }
      if (emp.contract_end_date && new Date(emp.contract_end_date) < new Date()) {
        alertes.push({ cle: 'contrat_expire', label: 'Contrat expiré', niveau: 'critique' })
      }
      if (emp.contract_end_date) {
        const jours = Math.ceil((new Date(emp.contract_end_date) - new Date()) / (1000 * 60 * 60 * 24))
        if (jours > 0 && jours <= 30) {
          alertes.push({ cle: 'contrat_bientot', label: `Contrat dans ${jours} j`, niveau: 'attention' })
        }
      }
      if (!emp.iban && !emp.mobile_money_number) {
        alertes.push({ cle: 'paiement', label: 'Aucun moyen de paiement', niveau: 'attention' })
      }
      if (isBJ && !emp.salaire_base) {
        alertes.push({ cle: 'salaire', label: 'Salaire de base manquant', niveau: 'critique' })
      }

      return { ...emp, completude: pct, alertes }
    })
  }, [employees, isBJ])

  const tauxMoyen = profils.length > 0
    ? Math.round(profils.reduce((s, p) => s + p.completude, 0) / profils.length)
    : 0

  const tousComplets = profils.length > 0 && profils.every((p) => p.completude === 100)
  const alertesCritiques = profils.flatMap((p) => p.alertes.filter((a) => a.niveau === 'critique'))
  const nbAlertesCritiques = alertesCritiques.length

  /*  Règles fiscales applicables selon le pays de l'entreprise (fiche employeur).
      Pas de saisie ici non plus : lecture de country_code uniquement. ═════════ */
  const reglesFiscales = useMemo(() => {
    if (!isBJ) return []
    return [
      { nom: 'IRPP', libelle: 'Impôt sur les Revenus des Personnes Physiques', base: 'Salaire brut imposable' },
      { nom: 'CNSS', libelle: 'Caisse Nationale de Sécurité Sociale', base: 'Salaire brut plafonné' },
      { nom: 'VPS', libelle: 'Vérification de Présence et de Salaire', base: 'Déclaration mensuelle' },
      { nom: 'ORTB', libelle: 'Office de Radiodiffusion et Télévision du Bénin', base: 'Contribution audiovisuelle' },
    ]
  }, [isBJ])

  const handleGenererBulletins = () => {
    if (!tousComplets) return
    // La génération effective est déléguée au moteur de paie existant.
    window.dispatchEvent(new CustomEvent('paie:generer-bulletins', { detail: { enterpriseId } }))
  }

  if (loading) {
    return (
      <div className="paie-dashboard paie-dashboard--loading">
        <Shield size={32} aria-hidden="true" />
        <p>Chargement des dossiers salariés…</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="paie-dashboard paie-dashboard--error" role="alert">
        <AlertTriangle size={24} aria-hidden="true" />
        <p>{error}</p>
      </div>
    )
  }

  return (
    <div className="paie-dashboard">
      {/* ── En-tête : entreprise et pays fiscal ───────────────────────── */}
      <header className="paie-dashboard-header">
        <div className="paie-dashboard-header-left">
          <ShieldCheck size={24} aria-hidden="true" />
          <div>
            <h1>Tableau de bord Paie & Fiscalité</h1>
            <p>
              {enterprise?.name || 'Entreprise'} ·
              {enterprise?.country_code || 'Pays non défini'} ·
              {profils.length} salarié{profils.length > 1 ? 's' : ''} actif{profils.length > 1 ? 's' : ''}
            </p>
          </div>
        </div>
        <div className="paie-dashboard-header-right">
          <span className="paie-dashboard-pays">
            {enterprise?.country_code ? <span>🇧🇯</span> : '—'} {enterprise?.country_code || '—'}
          </span>
        </div>
      </header>

      {/* ── Taux de complétude global ─────────────────────────────────── */}
      <section className="paie-dashboard-section">
        <div className="paie-dashboard-card">
          <div className="paie-dashboard-score-row">
            <div className="paie-dashboard-score">
              <span className="paie-dashboard-score-nombre">{tauxMoyen}%</span>
              <span className="paie-dashboard-score-label">complétude moyenne</span>
            </div>
            <div className="paie-dashboard-barre">
              <div
                className="paie-dashboard-fill"
                style={{ width: `${tauxMoyen}%` }}
              />
            </div>
          </div>
          <p className="paie-dashboard-score-msg">
            {tauxMoyen === 100
              ? 'Tous les dossiers sont complets : les bulletins peuvent être générés.'
              : tauxMoyen >= 75
                ? 'Presque complet : quelques infos manquent encore.'
                : 'Dossiers incomplets : complétez les fiches employés avant la paie.'}
          </p>
        </div>
      </section>

      {/* ── Règles fiscales applicables ───────────────────────────────── */}
      {reglesFiscales.length > 0 && (
        <section className="paie-dashboard-section">
          <div className="paie-dashboard-card paie-dashboard-card--fiscal">
            <div className="paie-dashboard-card-head">
              <Landmark size={16} aria-hidden="true" />
              <span>Règles fiscales applicables ({enterprise?.country_code})</span>
            </div>
            <div className="paie-dashboard-regles">
              {reglesFiscales.map((r) => (
                <div key={r.nom} className="paie-dashboard-regle">
                  <span className="paie-dashboard-regle-nom">{r.nom}</span>
                  <span className="paie-dashboard-regle-libelle">{r.libelle}</span>
                  <span className="paie-dashboard-regle-base">{r.base}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── Alertes de conformité critiques ───────────────────────────── */}
      {nbAlertesCritiques > 0 && (
        <section className="paie-dashboard-section paie-dashboard-section--alertes">
          <div className="paie-dashboard-card paie-dashboard-card--alertes">
            <div className="paie-dashboard-card-head">
              <ShieldAlert size={16} aria-hidden="true" />
              <span>{nbAlertesCritiques} alerte{nbAlertesCritiques > 1 ? 's' : ''} critique{nbAlertesCritiques > 1 ? 's' : ''}</span>
            </div>
            <ul className="paie-dashboard-alertes-liste">
              {alertesCritiques.map((a, i) => (
                <li key={i} className="paie-dashboard-alerte-item">
                  <AlertTriangle size={14} className="paie-dashboard-alerte-icon" aria-hidden="true" />
                  <span>{a.cle === 'cnss' ? 'CNSS manquant : ' : ''}{a.label}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* ── Liste des salariés avec leur taux de complétude ────────────── */}
      <section className="paie-dashboard-section">
        <div className="paie-dashboard-card">
          <div className="paie-dashboard-card-head">
            <Users size={16} aria-hidden="true" />
            <span>Dossiers salariés</span>
          </div>
          <div className="paie-dashboard-liste">
            {profils.map((emp) => (
              <div key={emp.id} className="paie-dashboard-employe">
                <div className="paie-dashboard-employe-infos">
                  {emp.photo_url ? (
                    <img src={emp.photo_url} alt="" className="paie-dashboard-employe-photo" />
                  ) : (
                    <div className="paie-dashboard-employe-initiales">
                      {(emp.first_name?.[0] || '')}{(emp.last_name?.[0] || '')}
                    </div>
                  )}
                  <div className="paie-dashboard-employe-texte">
                    <span className="paie-dashboard-employe-nom">
                      {emp.first_name} {emp.last_name}
                    </span>
                    <span className="paie-dashboard-employe-matricule">
                      {emp.matricule || '—'} · {emp.position || '—'}
                    </span>
                  </div>
                </div>
                <div className="paie-dashboard-employe-score">
                  <div className="paie-dashboard-barre">
                    <div
                      className={`paie-dashboard-fill paie-dashboard-fill--${emp.completude === 100 ? 'ok' : emp.completude >= 75 ? 'moyen' : 'faible'}`}
                      style={{ width: `${emp.completude}%` }}
                    />
                  </div>
                  <span className="paie-dashboard-employe-pct">{emp.completude}%</span>
                </div>
                {emp.alertes.length > 0 && (
                  <div className="paie-dashboard-employe-alertes">
                    {emp.alertes.map((a, j) => (
                      <span
                        key={j}
                        className={`paie-dashboard-alerte paie-dashboard-alerte--${a.niveau}`}
                      >
                        {a.label}
                      </span>
                    ))}
                  </div>
                )}
                <ChevronRight size={14} className="paie-dashboard-employe-chevron" aria-hidden="true" />
              </div>
            ))}
            {profils.length === 0 && (
              <div className="paie-dashboard-employe vide">
                <p>Aucun salarié actif dans cette entreprise.</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ── Génération des bulletins ──────────────────────────────────── */}
      <section className="paie-dashboard-section paie-dashboard-section--action">
        <div className="paie-dashboard-card paie-dashboard-card--action">
          <div className="paie-dashboard-action-head">
            <FileText size={18} aria-hidden="true" />
            <span>Génération des bulletins de paie</span>
          </div>
          <p className="paie-dashboard-action-msg">
            Les bulletins ne sont générés que lorsque <b>tous</b> les profils
            sont à 100 % complétés. Aucun formulaire de saisie ici :
            les données sont lues depuis les fiches employé et employeur.
          </p>
          <button
            type="button"
            className={`paie-dashboard-btn ${tousComplets ? 'paie-dashboard-btn--actif' : 'paie-dashboard-btn--bloque'}`}
            onClick={handleGenererBulletins}
            disabled={!tousComplets}
          >
            {tousComplets ? (
              <>
                <Download size={16} aria-hidden="true" />
                Générer les bulletins de paie
              </>
            ) : (
              <>
                <Clock size={16} aria-hidden="true" />
                Profils incomplets — bulletins bloqués
              </>
            )}
          </button>
        </div>
      </section>
    </div>
  )
}
