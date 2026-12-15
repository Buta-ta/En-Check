// src/components/paie/PaieDashboard.jsx
// ═══════════════════════════════════════════════════════════════════════════════
// TABLEAU DE BORD PAIE & FISCALITÉ — guide de complétude & conformité
// Zéro saisie : lit les données des fiches employé et employeur.
// Génère les bulletins uniquement quand le profil est complet (100 %).
// Design : cartes, jauges, symboles Balance (droit) et Horloge (calcul),
// messages pédagogiques pour un utilisateur novice.
// ══════════════════════════════════════════════════════════════════════════════

import { useEffect, useState, useMemo } from 'react'
import { supabase } from '../../lib/supabase'
import {
  FileText, Users, ShieldCheck, Landmark, Download, ChevronRight,
  ShieldAlert, Clock
} from 'lucide-react'
import { useTheme } from '../../contexts/ThemeContext'
import { Balance } from '../MarqueurDroit'
import { Horloge } from '../MarqueurCalcul'

// ══════════════════════════════════════════════════════════════════════════════
// CHAMPS DE COMPLÉTUDE — même liste que FicheEmployeModal (point d'entrée unique)
// ══════════════════════════════════════════════════════════════════════════════

const CHAMPS_BASE = [
  { cle: 'first_name', label: 'Prénom', obligatoire: true, droit: true },
  { cle: 'last_name', label: 'Nom', obligatoire: true, droit: true },
  { cle: 'date_of_birth', label: 'Date de naissance', obligatoire: true, droit: true },
  { cle: 'nationality', label: 'Nationalité', obligatoire: true, droit: true },
  { cle: 'hire_date', label: 'Date d’embauche', obligatoire: true, droit: true },
  { cle: 'contract_type', label: 'Type de contrat', obligatoire: true, droit: true },
]

const CHAMPS_PAR_PAYS = {
  BJ: [
    { cle: 'cnps_number', label: 'N° CNPS', obligatoire: true, droit: true },
    { cle: 'salaire_base', label: 'Salaire de base', obligatoire: true, calcul: true },
  ],
}

const CHAMPS_COMMUNS = [
  { cle: 'iban_mobile', label: 'IBAN ou Mobile Money', obligatoire: false, calcul: true },
]

// ═══════════════════════════════════════════════════════════════════════════════
// RÈGLES FISCALES PAR PAYS — pédagogie, pas jargon
// ══════════════════════════════════════════════════════════════════════════════

const REGLES_FISCALES_PAR_PAYS = {
  BJ: [
    {
      nom: 'IRPP',
      libelle: 'Impôt sur les Revenus des Personnes Physiques',
      quoi: "C'est l'impôt sur le salaire de votre employé.",
      ou: "À déclarer chaque mois dans la fiche de paie.",
    },
    {
      nom: 'CNSS',
      libelle: 'Caisse Nationale de Sécurité Sociale',
      quoi: "C'est la couverture sociale du salarié (maladie, retraite, famille).",
      ou: "À déclarer chaque mois, avec le numéro CNPS de l'employé.",
    },
    {
      nom: 'VPS',
      libelle: 'Vérification de Présence et de Salaire',
      quoi: "C'est la preuve que l'employé a bien travaillé le mois passé.",
      ou: "À déclarer mensuellement auprès des services compétents.",
    },
    {
      nom: 'ORTB',
      libelle: 'Office de Radiodiffusion et Télévision du Bénin',
      quoi: "C'est la contribution à l'audiovisuel public.",
      ou: "Prélevée sur le bulletin de paie.",
    },
  ],
}

export default function PaieDashboard({ enterpriseId, enterprise }) {
  const { darkMode } = useTheme() || { darkMode: true }
  const codePays = enterprise?.country_code || ''
  const isBJ = codePays === 'BJ'

  const [employees, setEmployees] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  /*  Chargement des employés de l'entreprise.
      Toutes les infos viennent de la base (fiche employé déjà saisie) —
      aucune ressaisie ici. Les colonnes de paiement peuvent ne pas exister
      dans toutes les bases (migration BJ en attente) ; on ne sélectionne
      donc que les colonnes connues. ══════════════════════════════════════ */
  useEffect(() => {
    if (!enterpriseId) { setLoading(false); return }
    setLoading(true)
    setError('')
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
        if (err) {
          // Message clair pour un utilisateur novice, pas d'erreur SQL brute.
          setError(
            "Impossible de charger les dossiers salariés. " +
            "Vérifiez que l'entreprise est bien sélectionnée, ou contactez l'assistance En-Check."
          )
          setLoading(false)
          return
        }
        setEmployees(data || [])
        setLoading(false)
      })
  }, [enterpriseId])

  /*  Calcul du taux de complétude et des alertes par employé.
      Même logique que FicheEmployeModal (onglet 9). ══════════════════════ */
  const profils = useMemo(() => {
    return employees.map((emp) => {
      const champs = [
        ...CHAMPS_BASE,
        ...(CHAMPS_PAR_PAYS[codePays] || []),
        ...CHAMPS_COMMUNS,
      ]

      const remplis = champs.filter((c) => {
        if (c.cle === 'iban_mobile') return Boolean(emp.iban || emp.mobile_money_number)
        return Boolean(emp[c.cle] && String(emp[c.cle]).trim() !== '')
      }).length
      const total = champs.length
      const pct = total > 0 ? Math.round((remplis / total) * 100) : 0

      /* Alertes de conformité et de calcul — jamais de saisie, seulement de la lecture. */
      const alertes = []

      if (isBJ && !emp.cnps_number) {
        alertes.push({
          cle: 'cnss',
          label: 'N° CNPS manquant',
          explication:
            'Sans ce numéro, les cotisations sociales de ce salarié ne peuvent pas être déclarées à la CNSS.',
          symbole: 'droit', // Balance
        })
      }
      if (isBJ && !emp.salaire_base) {
        alertes.push({
          cle: 'salaire',
          label: 'Salaire de base manquant',
          explication:
            'Le salaire de base sert à calculer le net à payer et les cotisations. Sans lui, le bulletin ne peut pas être établi.',
          symbole: 'calcul', // Horloge
        })
      }
      if (!emp.iban && !emp.mobile_money_number) {
        alertes.push({
          cle: 'paiement',
          label: 'Aucun moyen de paiement',
          explication:
            "L'employé n'a ni IBAN ni numéro Mobile Money renseigné. Le salaire ne peut pas être viré.",
          symbole: 'calcul', // Horloge
        })
      }
      if (emp.contract_end_date && new Date(emp.contract_end_date) < new Date()) {
        alertes.push({
          cle: 'contrat_expire',
          label: 'Contrat expiré',
          explication: "Ce contrat est arrivé à terme. Le salarié ne peut plus être payé avec ce contrat.",
          symbole: 'droit', // Balance
        })
      } else if (emp.contract_end_date) {
        const jours = Math.ceil(
          (new Date(emp.contract_end_date) - new Date()) / (1000 * 60 * 60 * 24)
        )
        if (jours > 0 && jours <= 30) {
          alertes.push({
            cle: 'contrat_bientot',
            label: `Contrat dans ${jours} jour${jours > 1 ? 's' : ''}`,
            explication: "Le contrat arrive bientôt à échéance. Pensez à le renouveler avant la prochaine paie.",
            symbole: 'droit', // Balance
          })
        }
      }

      return { ...emp, completude: pct, alertes }
    })
  }, [employees, codePays, isBJ])

  const tauxMoyen =
    profils.length > 0
      ? Math.round(profils.reduce((s, p) => s + p.completude, 0) / profils.length)
      : 0

  const tousComplets =
    profils.length > 0 && profils.every((p) => p.completude === 100)
  const alertesCritiques = profils.flatMap((p) =>
    p.alertes.filter((a) => ['cnss', 'salaire', 'contrat_expire'].includes(a.cle))
  )
  const nbAlertesCritiques = alertesCritiques.length

  /*  Règles fiscales applicables selon le pays de l'entreprise.
      Lecture de country_code uniquement — pas de saisie ici. ════════════════ */
  const reglesFiscales = useMemo(() => {
    return REGLES_FISCALES_PAR_PAYS[codePays] || []
  }, [codePays])

  const handleGenererBulletins = () => {
    if (!tousComplets) return
    window.dispatchEvent(
      new CustomEvent('paie:generer-bulletins', { detail: { enterpriseId } })
    )
  }

  /* ── États de chargement et d'erreur ───────────────────────────────── */

  if (loading) {
    return (
      <div className="paie-dashboard paie-dashboard--empty">
        <div className="paie-dashboard-loader">
          <div className="paie-dashboard-loader-anneau" />
          <p>Chargement des dossiers salariés…</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="paie-dashboard paie-dashboard--error" role="alert">
        <ShieldAlert size={32} className="paie-dashboard-icone-erreur" aria-hidden="true" />
        <h2>Impossible d'afficher les dossiers</h2>
        <p>{error}</p>
      </div>
    )
  }

  /* ── Contenu principal ─────────────────────────────────────────────── */

  return (
    <div className="paie-dashboard">
      {/* ── En-tête : entreprise et pays fiscal ───────────────────────── */}
      <header className="paie-dashboard-header">
        <div className="paie-dashboard-header-gauche">
          <ShieldCheck size={26} className="paie-dashboard-icone-header" aria-hidden="true" />
          <div>
            <h1>Tableau de bord Paie & Fiscalité</h1>
            <p>
              {enterprise?.name || 'Entreprise'} ·
              {codePays || 'Pays non défini'} ·
              {profils.length} salarié{profils.length > 1 ? 's' : ''}
            </p>
          </div>
        </div>
        <div className="paie-dashboard-header-droite">
          <span className="paie-dashboard-pays">
            {codePays ? <span className="paie-dashboard-drapeau">{codePays === 'BJ' ? '🇧🇯' : '🏁'}</span> : '—'}
            {codePays || '—'}
          </span>
        </div>
      </header>

      {/* ── Barre d'étape : où en est-on ? ────────────────────────────── */}
      <section className="paie-dashboard-section">
        <div className="paie-dashboard-card paie-dashboard-card--etape">
          <div className="paie-dashboard-etape">
            <span className="paie-dashboard-etape-numero">1</span>
            <span className="paie-dashboard-etape-libelle">
              Vérifier les dossiers salariés
            </span>
            <span className="paie-dashboard-etape-detail">
              {tauxMoyen === 100
                ? 'Tous les dossiers sont complets.'
                : `${profils.length - profils.filter((p) => p.completude === 100).length} dossier${profils.length - profils.filter((p) => p.completude === 100).length > 1 ? 's' : ''} incomplet${profils.length - profils.filter((p) => p.completude === 100).length > 1 ? 's' : ''} sur ${profils.length}`}
            </span>
          </div>
          <div className="paie-dashboard-etape-action">
            <span className="paie-dashboard-etape-score">{tauxMoyen}%</span>
            <div className="paie-dashboard-etape-barre">
              <div
                className="paie-dashboard-etape-remplissage"
                style={{ width: `${tauxMoyen}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* ── Règles fiscales applicables ───────────────────────────────── */}
      {reglesFiscales.length > 0 && (
        <section className="paie-dashboard-section">
          <div className="paie-dashboard-card paie-dashboard-card--fiscal">
            <div className="paie-dashboard-card-tete">
              <Landmark size={16} className="paie-dashboard-icone-carte" aria-hidden="true" />
              <span>Règles fiscales applicables ({codePays})</span>
            </div>
            <p className="paie-dashboard-fiscal-intro">
              Ces règles s'appliquent automatiquement selon le pays de
              l'entreprise ({codePays}). Aucun formulaire à remplir ici.
            </p>
            <div className="paie-dashboard-regles">
              {reglesFiscales.map((r) => (
                <div key={r.nom} className="paie-dashboard-regle">
                  <div className="paie-dashboard-regle-nom">{r.nom}</div>
                  <div className="paie-dashboard-regle-corps">
                    <span className="paie-dashboard-regle-libelle">{r.libelle}</span>
                    <span className="paie-dashboard-regle-quoi">{r.quoi}</span>
                    <span className="paie-dashboard-regle-ou">{r.ou}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── Alertes de conformité et de calcul ────────────────────────── */}
      {nbAlertesCritiques > 0 && (
        <section className="paie-dashboard-section paie-dashboard-section--alertes">
          <div className="paie-dashboard-card paie-dashboard-card--alertes">
            <div className="paie-dashboard-card-tete">
              <Balance taille={18} epaisseur={2.5} className="paie-dashboard-icone-alerte" aria-hidden="true" />
              <span>
                {nbAlertesCritiques} point{nbAlertesCritiques > 1 ? 's' : ''} à régler avant la paie
              </span>
            </div>
            <ul className="paie-dashboard-alertes-liste">
              {alertesCritiques.map((a, i) => (
                <li key={i} className="paie-dashboard-alerte-item">
                  <div className="paie-dashboard-alerte-symbole">
                    {a.symbole === 'droit' ? (
                      <Balance taille={14} epaisseur={2} className="paie-dashboard-symbole-droit" aria-hidden="true" />
                    ) : (
                      <Horloge taille={14} epaisseur={2} className="paie-dashboard-symbole-calcul" aria-hidden="true" />
                    )}
                  </div>
                  <div className="paie-dashboard-alerte-contenu">
                    <span className="paie-dashboard-alerte-label">{a.label}</span>
                    <span className="paie-dashboard-alerte-explication">{a.explication}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* ── Liste des salariés ────────────────────────────────────────── */}
      <section className="paie-dashboard-section">
        <div className="paie-dashboard-card">
          <div className="paie-dashboard-card-tete">
            <Users size={16} className="paie-dashboard-icone-carte" aria-hidden="true" />
            <span>Dossiers salariés</span>
          </div>
          <div className="paie-dashboard-liste">
            {profils.map((emp) => (
              <div key={emp.id} className="paie-dashboard-employe">
                <div className="paie-dashboard-employe-gauche">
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
                <div className="paie-dashboard-employe-droite">
                  <div className="paie-dashboard-employe-score">
                    <div className="paie-dashboard-employe-barre">
                      <div
                        className={`paie-dashboard-employe-remplissage ${emp.completude === 100 ? 'paie-dashboard-remplissage--ok' : emp.completude >= 75 ? 'paie-dashboard-remplissage--moyen' : 'paie-dashboard-remplissage--faible'}`}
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
                          className={`paie-dashboard-alerte-puce paie-dashboard-alerte-puce--${a.symbole}`}
                          title={a.explication}
                        >
                          {a.symbole === 'droit' ? (
                            <Balance taille={11} epaisseur={1.5} aria-hidden="true" />
                          ) : (
                            <Horloge taille={11} epaisseur={1.5} aria-hidden="true" />
                          )}
                          <span>{a.label}</span>
                        </span>
                      ))}
                    </div>
                  )}
                  <ChevronRight size={14} className="paie-dashboard-employe-chevron" aria-hidden="true" />
                </div>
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
          <div className="paie-dashboard-card-tete">
            <FileText size={18} className="paie-dashboard-icone-carte" aria-hidden="true" />
            <span>Générer les bulletins de paie</span>
          </div>
          <p className="paie-dashboard-action-msg">
            {tousComplets
              ? "Tous les dossiers sont complets. Vous pouvez générer les bulletins de paie pour ce mois."
              : `Impossible de générer : ${profils.length - profils.filter((p) => p.completude === 100).length} dossier${profils.length - profils.filter((p) => p.completude === 100).length > 1 ? 's' : ''} incomplet${profils.length - profils.filter((p) => p.completude === 100).length > 1 ? 's' : ''}. Complétez les fiches employés d'abord.`}
          </p>
          <button
            type="button"
            className={`paie-dashboard-btn ${
              tousComplets ? 'paie-dashboard-btn--actif' : 'paie-dashboard-btn--bloque'
            }`}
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
                <Clock size={16} className="paie-dashboard-icone-bloque" aria-hidden="true" />
                Profils incomplets — bulletins bloqués
              </>
            )}
          </button>
        </div>
      </section>
    </div>
  )
}
