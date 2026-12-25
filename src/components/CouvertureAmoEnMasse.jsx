/**
 * COUVERTURE AMO — LA SAISIE EN SÉRIE
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * POURQUOI CET ÉCRAN REMPLACE LE FORMULAIRE À L'UNITÉ
 * ---------------------------------------------------
 * L'écran précédent demandait SEPT champs puis « Enregistrer », salarié par
 * salarié. Pour six salariés : quarante-deux saisies, dont l'assureur et la
 * référence de police — les mêmes pour tout le monde.
 *
 * Un formulaire à l'unité pour un travail en série n'est pas une maladresse
 * d'ergonomie : c'est ce qui fait qu'une échéance légale n'est pas tenue.
 * L'article 23 du décret 2025-672 tombe le 29 octobre 2026.
 *
 * CE QUE FAIT CET ÉCRAN
 * ---------------------
 *   · les valeurs COMMUNES une seule fois : assureur, police, date, part ;
 *   · un TABLEAU : une ligne par salarié, avec ses ayants droit et sa prime ;
 *   · « appliquer le tarif de référence » remplit la colonne prime ;
 *   · tout est écrit en UN SEUL geste, par un seul enregistrement groupé.
 *
 * CE QU'IL REFUSE DE FAIRE — c'est la partie qui compte
 * -----------------------------------------------------
 *   1. ÉCRASER UNE PRIME NÉGOCIÉE. Un salarié déjà chiffré est exclu du lot
 *      par défaut. Le reprendre demande une case explicite, et l'écran
 *      annonce alors les remplacements AVANT d'écrire.
 *   2. RÉPARER EN SILENCE. 70 % de part, 9 ayants droit, prime négative : le
 *      lot est refusé avec sa raison. Borner à 80 ou à 4 produirait une
 *      donnée que personne n'a saisie.
 *   3. INVENTER UNE DATE. La date d’effet est demandée pour chaque version.
 *   4. INVENTER UN PRIX. La prime du tarif de référence est PROPOSÉE ; elle
 *      n'est écrite que si l'utilisateur la demande, et elle est nommée pour
 *      ce qu'elle est : un ordre de grandeur, pas un montant dû.
 */

import { useState, useEffect, useMemo, useCallback } from 'react'
import {
  ShieldCheck, AlertTriangle, Save, Loader2, CheckCircle2,
  RefreshCw, Info, TriangleAlert,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { enregistrerAmo } from '../services/simulateurPaieService'
import {
  ETATS_AMO, resumerCouverture, partager,
} from '../utils/couvertureAmoEmployeur'
import {
  etatDesSalaries, valeursCommunesDepuis, preparerLot, tarifReference,
  TARIF_ADULTE, TARIF_ENFANT, AYANTS_MAX,
} from '../lib/saisieAmoEnSerie'
import { useTheme } from '../contexts/ThemeContext'
import { palettePaie } from '../styles/paieTheme'

const AMENDE_PAR_SALARIE = 200000
const N = (t) => String(t ?? '').replace(/[\u00a0\u202f\u2009]/g, ' ')
const euro = (n) => `${Math.round(Number(n) || 0).toLocaleString('fr-FR')} F`

export default function CouvertureAmoEnMasse({ entrepriseId, devise = 'FCFA' }) {
  const { darkMode } = useTheme()
  const P = palettePaie(darkMode)

  const [salaries, setSalaries] = useState([])
  const [amoParSalarie, setAmoParSalarie] = useState({})
  const [chargement, setChargement] = useState(true)
  const [erreur, setErreur] = useState(null)
  const [message, setMessage] = useState(null)
  const [enregistrement, setEnregistrement] = useState(false)
  const [ecraser, setEcraser] = useState(false)

  // Valeurs communes — saisies UNE fois.
  const [communes, setCommunes] = useState({
    organisme: '', police_reference: '', date_effet: '', part_employeur_pct: '80',
  })

  // Une ligne par salarié : inclusion, ayants droit, prime.
  const [lignes, setLignes] = useState({})

  const charger = useCallback(async () => {
    if (!entrepriseId) return
    setChargement(true)
    setErreur(null)
    try {
      const { data: employes, error: e1 } = await supabase
        .from('employees')
        .select('id, first_name, last_name, matricule, is_active')
        .eq('enterprise_id', entrepriseId)
        .eq('is_active', true)
        .order('last_name')
      if (e1) throw new Error(`Salariés illisibles : ${e1.message}`)

      const { data: couvertures, error: e2 } = employes?.length ? await supabase
        .from('employee_amo')
        .select('employee_id, prime_annuelle, part_employeur_pct, nb_ayants_droit, organisme, police_reference, date_effet')
        .in('employee_id', employes.map(e => e.id)) : { data: [], error: null }
      if (e2) throw new Error(`Couvertures illisibles : ${e2.message}`)

      const ids = new Set((employes || []).map(e => e.id))
      const parSalarie = {}
      for (const c of couvertures || []) {
        if (ids.has(c.employee_id)) parSalarie[c.employee_id] = c
      }

      setSalaries(employes || [])
      setAmoParSalarie(parSalarie)
      setCommunes(valeursCommunesDepuis(employes || [], parSalarie))

      // Pré-remplissage : seuls les salariés à compléter sont cochés.
      const etats = etatDesSalaries(employes || [], parSalarie)
      const initial = {}
      for (const e of etats) {
        initial[e.id] = {
          inclusion: e.peutRecevoir,
          nb_ayants_droit: String(e.nb_ayants || 0),
          prime_annuelle: '',
        }
      }
      setLignes(initial)
    } catch (e) {
      setErreur(e?.message || 'Lecture impossible')
    } finally {
      setChargement(false)
    }
  }, [entrepriseId])

  useEffect(() => { charger() }, [charger])

  const etats = useMemo(() => etatDesSalaries(salaries, amoParSalarie), [salaries, amoParSalarie])
  const resume = useMemo(
    () => resumerCouverture(salaries.map(e => ({ id: e.id, amo: amoParSalarie[e.id] || null })), AMENDE_PAR_SALARIE),
    [salaries, amoParSalarie],
  )

  const lot = useMemo(() => preparerLot({
    communes,
    ecraser,
    amoParSalarie,
    lignes: etats.map(e => ({
      id: e.id,
      inclusion: !!lignes[e.id]?.inclusion,
      nb_ayants_droit: lignes[e.id]?.nb_ayants_droit ?? '0',
      prime_annuelle: lignes[e.id]?.prime_annuelle ?? '',
    })),
  }), [communes, ecraser, amoParSalarie, etats, lignes])

  const majLigne = (id, champ, valeur) =>
    setLignes(prev => ({ ...prev, [id]: { ...prev[id], [champ]: valeur } }))

  /** Remplit la prime de chaque ligne incluse par le tarif de référence. */
  function appliquerTarif() {
    setLignes(prev => {
      const suivant = { ...prev }
      for (const e of etats) {
        const l = prev[e.id]
        if (!l?.inclusion) continue
        suivant[e.id] = {
          ...l,
          prime_annuelle: String(tarifReference(Number(l.nb_ayants_droit) || 0)),
        }
      }
      return suivant
    })
  }

  function toutSelectionner(actif) {
    setLignes(prev => {
      const suivant = { ...prev }
      for (const e of etats) {
        // ⚠️ Une couverture déjà chiffrée n'est cochée que si « remplacer »
        //    est activé : décocher ne suffirait pas, l'utilisateur doit voir
        //    qu'il la reprend.
        if (e.ecraserait && !ecraser) continue
        suivant[e.id] = { ...prev[e.id], inclusion: actif }
      }
      return suivant
    })
  }

  async function enregistrer() {
    if (!communes.date_effet) {
      setMessage({ ton: 'erreur', texte: 'La date d’effet est obligatoire pour créer les versions AMO.' })
      return
    }
    if (!lot.ok) {
      setMessage({ ton: 'erreur', texte: lot.erreurs.join(' ') })
      return
    }
    setEnregistrement(true)
    setMessage(null)
    const faites = []
    try {
      // ⚠️ Un enregistrement par salarié, mais UN SEUL geste. Si l'un échoue,
      //    on s'arrête et on dit lequel : un lot à moitié écrit qu'on
      //    annoncerait « réussi » serait pire que pas de lot du tout.
      for (const e of lot.ecritures) {
        await enregistrerAmo(e.employee_id, e)
        faites.push(e.employee_id)
      }
      await charger()
      setMessage({
        ton: 'ok',
        texte: `${faites.length} couverture(s) enregistrée(s).`
          + (lot.remplacements.length ? ` ${lot.remplacements.length} remplacée(s).` : '')
          + ' Vérifiez les dates d’effet de chaque version.',
      })
    } catch (e) {
      setMessage({ ton: 'erreur', texte: `${faites.length} couverture(s) enregistrée(s) avant interruption. ${e?.message || 'Enregistrement refusé'} Relisez les fiches avant de réessayer.` })
      await charger()
    } finally {
      setEnregistrement(false)
    }
  }

  const S = {
    carte: { background: P.surface, border: `1px solid ${P.bordure}`, borderRadius: 14, padding: 16, marginBottom: 12 },
    label: { display: 'block', fontSize: 11, fontWeight: 600, color: P.texte2, marginBottom: 4 },
    input: {
      width: '100%', padding: '7px 9px', borderRadius: 8, border: `1px solid ${P.bordure}`,
      background: P.surface2, color: P.texte, fontSize: 12, boxSizing: 'border-box',
    },
    th: { textAlign: 'left', fontSize: 11, fontWeight: 700, color: P.texte2, padding: '7px 8px', borderBottom: `1px solid ${P.bordure}`, whiteSpace: 'nowrap' },
    td: { fontSize: 12, color: P.texte, padding: '6px 8px', borderBottom: `1px solid ${P.bordure}`, whiteSpace: 'nowrap' },
  }

  if (chargement) {
    return (
      <div style={{ padding: 24, color: P.texte2, fontSize: 13 }}>
        <Loader2 size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
        Lecture des couvertures…
      </div>
    )
  }

  if (erreur) {
    return (
      <div role="alert" style={{ padding: 16, borderRadius: 12, background: P.rouge11, border: `1px solid ${P.rouge3}`, color: P.rouge, fontSize: 13 }}>
        <AlertTriangle size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />{erreur}
        <button type="button" onClick={charger} style={{ marginLeft: 10, padding: '5px 10px', borderRadius: 8, border: `1px solid ${P.rouge3}`, background: 'transparent', color: P.rouge, cursor: 'pointer', fontSize: 12 }}>
          <RefreshCw size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />Réessayer
        </button>
      </div>
    )
  }

  return (
    <div>
      {/* ── EN-TÊTE + RÉSUMÉ ────────────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <ShieldCheck size={16} color={P.vert} />
        <h3 style={{ margin: 0, fontSize: 15, color: P.texte, fontWeight: 700 }}>
          Couverture AMO des salariés
        </h3>
      </div>
      <p style={{ margin: '4px 0 12px', fontSize: 12, color: P.texte2, lineHeight: 1.55 }}>
        Décret 2025-672 : vérifiez la couverture de chaque salarié et la part employeur. Une couverture non enregistrée ne prouve pas son absence ; vérifiez la situation avant toute conclusion.
      </p>

      <div
        style={{
          ...S.carte,
          borderColor: resume.sansCouverture > 0 ? P.ambre3 : P.vert3,
          background: resume.sansCouverture > 0 ? P.ambre11 : P.surface,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'baseline' }}>
          <span style={{ fontSize: 13, color: P.texte }}>
            <strong style={{ fontSize: 18 }}>{resume.couverts}</strong>
            <span style={{ color: P.texte2 }}> / {resume.total} couverts</span>
          </span>
          {resume.montantInconnu > 0 && (
            <span style={{ fontSize: 13, color: P.ambre }}>{resume.montantInconnu} sans montant</span>
          )}
          {resume.sansCouverture > 0 && (
            <span style={{ fontSize: 13, color: P.rouge, fontWeight: 600 }}>
              {resume.sansCouverture} sans couverture enregistrée — à vérifier
            </span>
          )}
        </div>
      </div>

      {salaries.length === 0 ? (
        <p style={{ fontSize: 12, color: P.texte2 }}>Aucun salarié actif dans cette entreprise.</p>
      ) : (
        <>
          {/* ── VALEURS COMMUNES, UNE SEULE FOIS ─────────────────────── */}
          <div style={S.carte}>
            <p style={{ margin: '0 0 12px', fontSize: 12, fontWeight: 700, color: P.texte }}>
              Commun à toutes les polices
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
              <div>
                <label style={S.label} htmlFor="masse-organisme">Assureur</label>
                <input id="masse-organisme" type="text" placeholder="NSIA, SUNU…" value={communes.organisme}
                  onChange={e => setCommunes(c => ({ ...c, organisme: e.target.value }))} style={S.input} />
              </div>
              <div>
                <label style={S.label} htmlFor="masse-police">Référence de police</label>
                <input id="masse-police" type="text" placeholder="N° du contrat collectif" value={communes.police_reference}
                  onChange={e => setCommunes(c => ({ ...c, police_reference: e.target.value }))} style={S.input} />
              </div>
              <div>
                <label style={S.label} htmlFor="masse-date">Date d'effet</label>
                <input id="masse-date" type="date" value={communes.date_effet}
                  onChange={e => setCommunes(c => ({ ...c, date_effet: e.target.value }))} style={S.input} />
              </div>
              <div>
                <label style={S.label} htmlFor="masse-part">Part employeur (%)</label>
                <input id="masse-part" type="number" min="80" max="100" step="0.5" value={communes.part_employeur_pct}
                  onChange={e => setCommunes(c => ({ ...c, part_employeur_pct: e.target.value }))} style={S.input} />
              </div>
            </div>
            <p style={{ margin: '8px 0 0', fontSize: 11, color: P.texte2, lineHeight: 1.5 }}>
              <Info size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              La date d’effet est obligatoire pour enregistrer une version ; les bulletins déjà établis ne sont pas modifiés.
              Une date fixée ne joue qu'à partir de ce <strong>mois</strong> de paie.
            </p>
          </div>

          {/* ── LE TABLEAU ───────────────────────────────────────────── */}
          <div style={S.carte}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 10 }}>
              <button type="button" onClick={() => toutSelectionner(true)} style={{ ...boutonDiscret(P), }}>
                Tout sélectionner
              </button>
              <button type="button" onClick={() => toutSelectionner(false)} style={boutonDiscret(P)}>
                Tout désélectionner
              </button>
              <button type="button" onClick={appliquerTarif} style={boutonDiscret(P)}>
                Appliquer le tarif de référence
              </button>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: P.texte, cursor: 'pointer', marginLeft: 'auto' }}>
                <input type="checkbox" checked={ecraser} onChange={e => setEcraser(e.target.checked)} />
                Remplacer les couvertures déjà chiffrées
              </label>
            </div>

            <p style={{ margin: '0 0 10px', fontSize: 11, color: P.texte2, lineHeight: 1.5 }}>
              Tarif de référence : {euro(TARIF_ADULTE)} par salarié + {euro(TARIF_ENFANT)} par
              ayant droit (maximum {AYANTS_MAX}). C'est un <strong>ordre de grandeur</strong> de
              contrat collectif, pas un montant dû : à remplacer par votre prime réelle.
            </p>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={S.th}>Inclure</th>
                    <th style={S.th}>Salarié</th>
                    <th style={S.th}>État</th>
                    <th style={S.th}>Ayants droit</th>
                    <th style={S.th}>Prime / an ({devise})</th>
                    <th style={S.th}>Part salarié / mois</th>
                  </tr>
                </thead>
                <tbody>
                  {etats.map(e => {
                    const l = lignes[e.id] || {}
                    const protege = e.ecraserait && !ecraser
                    const primeNum = l.prime_annuelle === '' ? null : Number(l.prime_annuelle)
                    const parts = primeNum && Number.isFinite(primeNum)
                      ? partager(primeNum, Number(communes.part_employeur_pct))
                      : null

                    return (
                      <tr key={e.id} style={{ opacity: protege ? 0.55 : 1 }}>
                        <td style={S.td}>
                          <input
                            type="checkbox"
                            aria-label={`Inclure ${e.nom}`}
                            checked={!!l.inclusion && !protege}
                            disabled={protege}
                            onChange={ev => majLigne(e.id, 'inclusion', ev.target.checked)}
                          />
                        </td>
                        <td style={S.td}>
                          {e.nom}
                          {e.matricule ? <span style={{ color: P.texte2 }}> ({e.matricule})</span> : null}
                        </td>
                        <td style={{ ...S.td, color: e.etat === ETATS_AMO.COUVERT ? P.vert : e.etat === ETATS_AMO.MONTANT_INCONNU ? P.ambre : P.rouge }}>
                          {e.etat === ETATS_AMO.COUVERT ? 'couvert' : e.etat === ETATS_AMO.MONTANT_INCONNU ? 'montant à saisir' : 'non renseignée'}
                        </td>
                        <td style={S.td}>
                          <input
                            type="number" min="0" max={AYANTS_MAX} step="1"
                            aria-label={`Ayants droit de ${e.nom}`}
                            value={l.nb_ayants_droit ?? '0'}
                            disabled={protege}
                            onChange={ev => majLigne(e.id, 'nb_ayants_droit', ev.target.value)}
                            style={{ ...S.input, width: 70 }}
                          />
                        </td>
                        <td style={S.td}>
                          <input
                            type="number" min="0" step="1"
                            aria-label={`Prime annuelle de ${e.nom}`}
                            placeholder="vide = inconnue"
                            value={l.prime_annuelle ?? ''}
                            disabled={protege}
                            onChange={ev => majLigne(e.id, 'prime_annuelle', ev.target.value)}
                            style={{ ...S.input, width: 130 }}
                          />
                        </td>
                        <td style={S.td}>
                          {parts ? euro(parts.part_salariale) : <span style={{ color: P.texte2 }}>—</span>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* ── CE QUI VA S'ÉCRIRE, ET CE QUI SERA REMPLACÉ ─────────── */}
          {lot.erreurs.length > 0 && lot.ecritures.length >= 0 && message?.ton !== 'ok' && (
            <div role="alert" style={{ ...S.carte, borderColor: P.rouge3 }}>
              {lot.erreurs.map((err, i) => (
                <p key={i} style={{ margin: i ? '8px 0 0' : 0, fontSize: 12, color: P.rouge, lineHeight: 1.5 }}>
                  <AlertTriangle size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />{N(err)}
                </p>
              ))}
            </div>
          )}

          {lot.remplacements.length > 0 && (
            <div style={{ ...S.carte, borderColor: P.ambre3 }}>
              <p style={{ margin: 0, fontSize: 12, fontWeight: 700, color: P.ambre }}>
                <TriangleAlert size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                {lot.remplacements.length} couverture(s) déjà chiffrée(s) vont être REMPLACÉES
              </p>
              <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 12, color: P.texte }}>
                {lot.remplacements.map(r => {
                  const nom = etats.find(e => e.id === r.id)?.nom || r.id
                  return (
                    <li key={r.id}>
                      {nom} : {euro(r.avant.prime_annuelle)} → {euro(r.apres.prime_annuelle)}
                      {' '}({r.avant.part_employeur_pct} % → {r.apres.part_employeur_pct} %)
                    </li>
                  )
                })}
              </ul>
            </div>
          )}

          {message && (
            <p
              role={message.ton === 'erreur' ? 'alert' : 'status'}
              style={{ margin: '0 0 10px', fontSize: 12, lineHeight: 1.5, color: message.ton === 'erreur' ? P.rouge : P.vert }}
            >
              {message.ton === 'erreur'
                ? <AlertTriangle size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                : <CheckCircle2 size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />}
              {message.texte}
            </p>
          )}

          <button
            type="button"
            onClick={enregistrer}
            disabled={enregistrement || !lot.ok}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 7,
              padding: '9px 16px', borderRadius: 9, border: 'none',
              background: enregistrement || !lot.ok ? P.texte2 : P.vert,
              color: '#fff', fontSize: 13, fontWeight: 600,
              cursor: enregistrement ? 'wait' : (!lot.ok ? 'not-allowed' : 'pointer'),
            }}
          >
            {enregistrement ? <Loader2 size={14} /> : <Save size={14} />}
            {enregistrement
              ? 'Enregistrement…'
              : `Enregistrer ${lot.ecritures.length} couverture${lot.ecritures.length > 1 ? 's' : ''}`}
          </button>
        </>
      )}
    </div>
  )
}

const boutonDiscret = (P) => ({
  padding: '6px 11px', borderRadius: 8, border: `1px solid ${P.bordure}`,
  background: P.surface2, color: P.texte, fontSize: 12, cursor: 'pointer',
})
