/**
 * REGISTRE DU PERSONNEL — l'écran qui précède le PDF
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * POURQUOI CET ÉCRAN EXISTE
 * -------------------------
 * Le produit affiche des salariés partout ; il ne produisait aucun document
 * qui les recense. Le registre du personnel est la pièce qu'un inspecteur du
 * travail demande en premier.
 *
 * ⚠️ CE QUE L'ÉCRAN DIT AVANT DE LAISSER IMPRIMER
 *
 *    Sur la base réelle (EN-NOUS, 24/10/2026) : 5 salariés sur 6 sans numéro
 *    CNPS, 3 sans type de contrat. Un registre imprimé sans le dire aurait
 *    l'air complet — et c'est exactement ce qu'un contrôle cherche.
 *
 *    L'écran compte donc les manques, les NOMME, et rappelle où les corriger
 *    (la fiche salarié, onglet « État civil et CNPS »). Il n'empêche PAS
 *    d'imprimer : un registre incomplet reste exigible, et refuser serait
 *    pire que signaler. Il refuse seulement d'imprimer un registre vide.
 */

import { useState, useEffect, useMemo, useCallback } from 'react'
import {
  BookOpen, AlertTriangle, Download, Loader2, RefreshCw, Info,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { construireRegistre, avertissementsRegistre, ABSENT } from '../lib/registrePersonnel'
import { telechargerRegistrePdf } from '../lib/registrePersonnelPdf'
import { useTheme } from '../contexts/ThemeContext'
import { palettePaie } from '../styles/paieTheme'
import './RegistrePersonnel.css'

const N = (t) => String(t ?? '').replace(/[\u00a0\u202f\u2009]/g, ' ')

export default function RegistrePersonnel({ entrepriseId, entrepriseNom = null, onCorriger = null, inclureInactifsInitial = false, onInclureInactifsChange = null }) {
  const { darkMode } = useTheme()
  const P = palettePaie(darkMode)

  const [salaries, setSalaries] = useState([])
  const [inclureInactifs, setInclureInactifs] = useState(inclureInactifsInitial)
  const [chargement, setChargement] = useState(true)
  const [erreur, setErreur] = useState(null)
  const [edition, setEdition] = useState(false)

  const charger = useCallback(async () => {
    if (!entrepriseId) return
    setChargement(true)
    setErreur(null)
    try {
      const { data, error } = await supabase
        .from('employees')
        .select('id, first_name, last_name, matricule, position, contract_type, contract_end_date, cnps_number, hire_date, is_active')
        .eq('enterprise_id', entrepriseId)
        .order('last_name')
      if (error) throw new Error(`Salariés illisibles : ${error.message}`)
      setSalaries(data || [])
    } catch (e) {
      setErreur(e?.message || 'Lecture impossible')
    } finally {
      setChargement(false)
    }
  }, [entrepriseId])

  useEffect(() => { charger() }, [charger])

  const registre = useMemo(
    () => construireRegistre(salaries, {
      entreprise: entrepriseNom,
      // ⚠️ La date d'édition est celle du JOUR, jamais une constante : un
      //    registre antidaté est un faux.
      edite_le: new Date().toISOString().slice(0, 10),
      inclureInactifs,
    }),
    [salaries, entrepriseNom, inclureInactifs],
  )
  const alertes = useMemo(() => avertissementsRegistre(registre), [registre])

  async function imprimer() {
    setEdition(true)
    try {
      telechargerRegistrePdf(registre)
    } finally {
      setEdition(false)
    }
  }

  const S = {
    carte: { background: P.surface, border: `1px solid ${P.bordure}`, borderRadius: 14, padding: 16, marginBottom: 12 },
    th: { textAlign: 'left', fontSize: 11, fontWeight: 700, color: P.texte2, padding: '7px 8px', borderBottom: `1px solid ${P.bordure}`, whiteSpace: 'nowrap' },
    td: { fontSize: 12, color: P.texte, padding: '6px 8px', borderBottom: `1px solid ${P.bordure}`, whiteSpace: 'nowrap' },
  }

  if (chargement) {
    return (
      <div style={{ padding: 24, color: P.texte2, fontSize: 13 }}>
        <Loader2 size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
        Lecture du personnel…
      </div>
    )
  }

  if (erreur) {
    return (
      <div role="alert" style={{ padding: 16, borderRadius: 12, background: P.rouge11, border: `1px solid ${P.rouge3}`, color: P.rouge, fontSize: 13 }}>
        <AlertTriangle size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />{erreur}
        <button onClick={charger} style={{ marginLeft: 10, padding: '5px 10px', borderRadius: 8, border: `1px solid ${P.rouge3}`, background: 'transparent', color: P.rouge, cursor: 'pointer', fontSize: 12 }}>
          <RefreshCw size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />Réessayer
        </button>
      </div>
    )
  }

  const cellule = (ligne, valeur, champ, libelle) => {
    const salarie = salaries.find(s => s.id === ligne._id)
    if (valeur !== ABSENT || !onCorriger || !salarie) return valeur
    return <button type="button" className="registre-lien" onClick={() => onCorriger(salarie, champ)} aria-label={`${libelle} non renseigné pour ${ligne.nom} — ouvrir la fiche${champ === 'matricule' ? ' (matricule en lecture seule)' : ''}`}>{valeur} ↗</button>
  }

  return (
    <div className="registre-personnel">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <BookOpen size={16} color={P.bleu} />
        <h3 style={{ margin: 0, fontSize: 15, color: P.texte, fontWeight: 700 }}>
          Registre du personnel
        </h3>
      </div>
      <p style={{ margin: '4px 0 14px', fontSize: 12, color: P.texte2, lineHeight: 1.55 }}>
        Qui est employé, sous quel contrat, depuis quand, sous quel numéro social.
        Classé par ancienneté : la première embauche ouvre le registre.
      </p>

      {/* ── CE QUI MANQUE, AVANT LE DOCUMENT ─────────────────────────── */}
      {alertes.length > 0 && (
        <div className="registre-carte registre-alertes" style={{ ...S.carte, borderColor: P.ambre3, background: P.ambre11 }}>
          {alertes.map((a, i) => (
            <p
              key={i}
              role={a.gravite === 'manquant' ? 'alert' : undefined}
              style={{ margin: i ? '10px 0 0' : 0, fontSize: 12, lineHeight: 1.55, color: a.gravite === 'manquant' ? P.ambre : P.texte2 }}
            >
              <AlertTriangle size={13} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              {N(a.texte)}
            </p>
          ))}
          {registre.totaux.sans_cnps > 0 || registre.totaux.sans_contrat > 0 ? (
            <p style={{ margin: '10px 0 0', fontSize: 11, color: P.texte2, lineHeight: 1.5 }}>
              <Info size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              Où compléter : <strong>Employés</strong> → ouvrir la fiche → onglet
              {' '}<strong>« État civil et CNPS »</strong> pour le numéro social,
              {' '}et la rubrique <strong>Contrat</strong> pour le type.
              Ces manques figurent aussi sur le PDF — un registre circule sans son écran.
              {onCorriger && ' Dans le tableau, ouvrez chaque donnée non renseignée pour accéder à la fiche.'}
            </p>
          ) : null}
        </div>
      )}

      {/* ── LA BARRE ─────────────────────────────────────────────────── */}
      <div className="registre-carte registre-barre" style={{ ...S.carte, display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center' }}>
        <span style={{ fontSize: 13, color: P.texte }}>
          <strong style={{ fontSize: 18 }}>{registre.totaux.effectif}</strong>
          <span style={{ color: P.texte2 }}> salarié(s) au registre</span>
        </span>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: P.texte, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={inclureInactifs}
            onChange={e => { setInclureInactifs(e.target.checked); onInclureInactifsChange?.(e.target.checked) }}
          />
          Inclure les salariés partis
        </label>
        <button
          onClick={imprimer}
          className="registre-telecharger"
          disabled={edition || !registre.imprimable}
          style={{
            marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 7,
            padding: '9px 16px', borderRadius: 9, border: 'none',
            background: edition || !registre.imprimable ? P.texte2 : P.bleu,
            color: '#fff', fontSize: 13, fontWeight: 600,
            cursor: edition ? 'wait' : (!registre.imprimable ? 'not-allowed' : 'pointer'),
          }}
        >
          {edition ? <Loader2 size={14} /> : <Download size={14} />}
          {edition ? 'Préparation…' : 'Télécharger le PDF'}
        </button>
      </div>

      {/* ── L'APERÇU DU DOCUMENT ─────────────────────────────────────── */}
      {registre.lignes.length === 0 ? (
        <p style={{ fontSize: 12, color: P.texte2 }}>
          Aucun salarié à recenser : il n'y a pas de registre à imprimer.
        </p>
      ) : (
        <div className="registre-carte registre-table-wrap" style={{ ...S.carte, overflowX: 'auto' }}>
          <table className="registre-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <caption style={{ captionSide: 'top', textAlign: 'left', fontSize: 12, color: P.texte2, paddingBottom: 8 }}>
              Aperçu du document — les mêmes lignes, dans le même ordre.
            </caption>
            <thead>
              <tr>
                <th style={S.th}>N°</th>
                <th style={S.th}>Nom et prénom</th>
                <th style={S.th}>Matricule</th>
                <th style={S.th}>Emploi</th>
                <th style={S.th}>Contrat</th>
                <th style={S.th}>Embauche</th>
                <th style={S.th}>Fin</th>
                <th style={S.th}>N° CNPS</th>
              </tr>
            </thead>
            <tbody>
              {registre.lignes.map(l => (
                <tr key={l.numero}>
                  <td style={S.td}>{l.numero}</td>
                  <td style={S.td}>{cellule(l, l.nom, 'first_name', 'Identité')}</td>
                  <td style={{ ...S.td, color: l.matricule === ABSENT ? P.ambre : P.texte }}>{cellule(l, l.matricule, 'matricule', 'Matricule')}</td>
                  <td style={{ ...S.td, color: l.emploi === ABSENT ? P.ambre : P.texte }}>{cellule(l, l.emploi, 'position', 'Emploi')}</td>
                  <td style={{ ...S.td, color: l.contrat === ABSENT ? P.ambre : P.texte, fontWeight: l.contrat === ABSENT ? 700 : 400 }}>{cellule(l, l.contrat, 'contract_type', 'Contrat')}</td>
                  <td style={{ ...S.td, color: l.embauche === ABSENT ? P.ambre : P.texte }}>{cellule(l, l.embauche, 'hire_date', 'Date d’embauche')}</td>
                  <td style={S.td}>{l.fin_contrat}</td>
                  <td style={{ ...S.td, color: l.cnps === ABSENT ? P.ambre : P.texte, fontWeight: l.cnps === ABSENT ? 700 : 400 }}>{cellule(l, l.cnps, 'cnps_number', 'Numéro social')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {Object.keys(registre.parContrat).length > 0 && (
        <p style={{ fontSize: 11, color: P.texte2, lineHeight: 1.5 }}>
          Répartition par contrat :{' '}
          {Object.entries(registre.parContrat)
            .sort((a, b) => b[1] - a[1])
            .map(([k, v]) => `${k} ${v}`)
            .join(' · ')}
          . Les salariés sans contrat sont comptés, pas écartés.
        </p>
      )}
    </div>
  )
}
