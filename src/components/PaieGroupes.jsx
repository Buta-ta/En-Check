// ═══════════════════════════════════════════════════════════════════════════
// 🏢 LE GROUPE, À L'ÉCRAN — consolider sans jamais mélanger deux monnaies
//
// DÉCISION DU FONDATEUR, 9 DÉCEMBRE 2026
// « Je choisis la règle "société par pays" et non établissement. »
//
// Conséquence directe sur cet écran : un groupe n'a PAS de pays. Il a des
// sociétés, et chaque société a le sien. On affiche donc le pays PAR LIGNE,
// jamais un « pays du groupe » qui n'existerait pas.
//
// ⚠️ TROIS FAÇONS DE MENTIR, QUE CET ÉCRAN ÉVITE
//
//   ① Additionner deux devises. La base rend la devise de chaque ligne ; on
//      regroupe par devise (voir `totauxParDevise`). Un total unique n'est
//      affiché que s'il n'y a qu'une devise.
//
//   ② Proposer une synthèse qu'on n'a pas le droit de lire. La fonction SQL
//      refuse si l'on n'administre pas TOUTES les sociétés. L'écran lit
//      `administreTout` AVANT le clic et dit pourquoi, au lieu de laisser
//      cliquer pour se faire refuser.
//
//   ③ Laisser croire qu'un groupe change la paie. Il ne touche à aucune
//      règle : il lit des bulletins. C'est écrit dans l'écran, pas seulement
//      dans le code.
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Building2, Plus, RefreshCw, AlertTriangle, Check, Link2, Unlink, Layers } from 'lucide-react'
import toast from 'react-hot-toast'
import { palettePaie } from '../styles/paieTheme'
import {
  listerGroupes, creerGroupe, rattacherSociete, syntheseGroupe, totauxParDevise,
} from '../services/groupeService'
import TaxationService from '../services/taxationService'

const argent = (montant, devise) => TaxationService.formatMoney(montant || 0, devise)

export default function PaieGroupes({
  entreprises = [],
  entrepriseCouranteId = null,
  darkMode = true,
  onChange = () => {},
}) {
  const P = palettePaie(darkMode)
  const [groupes, setGroupes] = useState(null)
  const [erreur, setErreur] = useState('')
  const [enCours, setEnCours] = useState(false)

  const [nouveauNom, setNouveauNom] = useState('')
  const [nouvelleDevise, setNouvelleDevise] = useState('')
  const [creationOuverte, setCreationOuverte] = useState(false)

  const [groupeOuvert, setGroupeOuvert] = useState(null)
  const [synthese, setSynthese] = useState(null)
  const [erreurSynthese, setErreurSynthese] = useState('')

  /*  Chargement — et le drapeau `vivant`, qui n'est pas décoratif : la coque
      remonte cette page à chaque changement de société, et une réponse qui
      arrive après le démontage repeindrait l'écran d'à côté. */
  const chargement = useRef(0)

  const charger = useCallback(async () => {
    const jeton = ++chargement.current
    try {
      const liste = await listerGroupes()
      if (jeton !== chargement.current) return
      setErreur('')
      setGroupes(liste)
    } catch (e) {
      if (jeton !== chargement.current) return
      setGroupes([])
      setErreur(e.message)
    }
  }, [])

  useEffect(() => {
    let vivant = true
    ;(async () => {
      try {
        const liste = await listerGroupes()
        if (!vivant) return
        setErreur('')
        setGroupes(liste)
      } catch (e) {
        if (!vivant) return
        setGroupes([])
        setErreur(e.message)
      }
    })()
    return () => { vivant = false }
  }, [])

  //  Quelle société est rattachée à quel groupe, d'après la liste déjà
  //  chargée par la coque. On ne refait pas une requête pour ça.
  const rattachement = useMemo(() => {
    const m = new Map()
    for (const e of entreprises || []) m.set(e.id, e.groupe_id || null)
    return m
  }, [entreprises])

  const creer = async () => {
    if (!nouveauNom.trim()) {
      toast.error('Le nom du groupe est obligatoire')
      return
    }
    setEnCours(true)
    try {
      await creerGroupe(nouveauNom.trim(), {
        devise: nouvelleDevise.trim().toUpperCase() || null,
        pays: entreprises.find(e => e.id === entrepriseCouranteId)?.country_code || null,
      })
      setNouveauNom('')
      setNouvelleDevise('')
      setCreationOuverte(false)
      await charger()
      onChange()
      toast.success('Groupe créé — il est vide : rattachez ensuite vos sociétés')
    } catch (e) {
      toast.error(e.message)
    }
    setEnCours(false)
  }

  const basculer = async (groupeId, entrepriseId, rattacher) => {
    setEnCours(true)
    try {
      const message = await rattacherSociete(groupeId, entrepriseId, rattacher)
      await charger()
      onChange()
      toast.success(message)
    } catch (e) {
      //  ⚠️ Le refus vient de la BASE et il est en français : on le montre
      //     tel quel. Le reformuler ici perdrait le nom de la société et la
      //     raison exacte.
      toast.error(e.message, { duration: 8000 })
    }
    setEnCours(false)
  }

  const ouvrirSynthese = async (groupe) => {
    setGroupeOuvert(groupe)
    setSynthese(null)
    setErreurSynthese('')
    if (!groupe.administreTout) {
      //  ⚠️ On n'appelle même pas : la base refuserait, et le message serait
      //     plus sec que l'explication qu'on peut donner ici.
      setErreurSynthese(
        'Vous n’administrez pas toutes les sociétés de ce groupe. La synthèse '
        + 'refuse de rendre un total partiel : il aurait l’air complet. '
        + 'Demandez l’accès aux sociétés manquantes, ou retirez-les du groupe.',
      )
      return
    }
    try {
      setSynthese(await syntheseGroupe(groupe.id))
    } catch (e) {
      setErreurSynthese(e.message)
    }
  }

  const totaux = useMemo(() => totauxParDevise(synthese || []), [synthese])

  const C = {
    carte: {
      background: P.surface, border: `1px solid ${P.contour}`, borderRadius: 16,
      padding: 20, marginBottom: 16,
    },
    bouton: {
      display: 'inline-flex', alignItems: 'center', gap: 7, padding: '9px 14px',
      borderRadius: 10, border: `1px solid ${P.contour}`, background: P.surface2,
      color: P.texte, cursor: 'pointer', font: 'inherit', fontSize: 13,
    },
    champ: {
      padding: '9px 12px', borderRadius: 9, border: `1px solid ${P.contour}`,
      background: P.surface, color: P.texte, font: 'inherit', fontSize: 13,
    },
    th: { textAlign: 'left', fontSize: 10, letterSpacing: '.09em', color: P.texteDoux2, padding: '6px 8px' },
    td: { fontSize: 13, padding: '8px', borderTop: `1px solid ${P.contour}` },
  }

  if (groupes === null) {
    return <div style={C.carte}>Chargement des groupes…</div>
  }

  return (
    <section aria-labelledby="titre-groupes">
      <div style={C.carte}>
        <header style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span style={{ display: 'grid', placeItems: 'center', width: 38, height: 38, borderRadius: 12, background: P.indigo8, color: P.indigo }}>
            <Layers size={19} />
          </span>
          <div style={{ flex: 1, minWidth: 200 }}>
            <h2 id="titre-groupes" style={{ margin: 0, fontSize: 16, color: P.texte }}>Groupes de sociétés</h2>
            <p style={{ margin: '3px 0 0', fontSize: 12, color: P.texteDoux2 }}>
              Consolider est une <strong>lecture</strong> : un groupe ne change aucune règle de paie
              et n’impose aucun pays. Chaque société garde le sien.
            </p>
          </div>
          <button style={C.bouton} onClick={() => setCreationOuverte(v => !v)} disabled={enCours}>
            <Plus size={15} /> Créer un groupe
          </button>
          <button style={C.bouton} onClick={charger} disabled={enCours} aria-label="Recharger les groupes">
            <RefreshCw size={15} />
          </button>
        </header>

        {erreur && (
          <p role="alert" style={{ marginTop: 14, padding: '10px 12px', borderRadius: 10, background: P.ambre12, color: P.ambre, fontSize: 12.5, lineHeight: 1.5 }}>
            <AlertTriangle size={14} style={{ verticalAlign: '-2px', marginRight: 6 }} />
            {erreur}
          </p>
        )}

        {creationOuverte && (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 16 }}>
            <input
              style={{ ...C.champ, flex: '2 1 220px' }}
              placeholder="Nom du groupe (ex: Groupe Mayele)"
              value={nouveauNom}
              onChange={e => setNouveauNom(e.target.value)}
              aria-label="Nom du groupe"
            />
            <input
              style={{ ...C.champ, flex: '0 1 140px' }}
              placeholder="Devise (XOF)"
              value={nouvelleDevise}
              onChange={e => setNouvelleDevise(e.target.value.toUpperCase())}
              maxLength={3}
              aria-label="Devise de consolidation"
            />
            <button style={C.bouton} onClick={creer} disabled={enCours || !nouveauNom.trim()}>
              <Check size={15} /> Créer
            </button>
          </div>
        )}

        {groupes.length === 0 && !erreur && (
          <p style={{ marginTop: 16, fontSize: 13, color: P.texteDoux2 }}>
            Aucun groupe pour l’instant. Vos {entreprises.length} sociétés sont indépendantes —
            c’est l’état normal, et il ne change rien à leur paie.
          </p>
        )}
      </div>

      {groupes.map(g => (
        <div key={g.id} style={C.carte}>
          <header style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Building2 size={17} color={P.indigo} />
            <strong style={{ fontSize: 14.5, color: P.texte, flex: 1, minWidth: 140 }}>{g.nom}</strong>
            <span style={{ fontSize: 11.5, color: P.texteDoux2 }}>
              {g.societes} société{g.societes > 1 ? 's' : ''}
              {g.deviseConsolidation ? ` · consolidation en ${g.deviseConsolidation}` : ' · sans devise de consolidation'}
            </span>
            <button style={C.bouton} onClick={() => ouvrirSynthese(g)} disabled={enCours}>
              {g.administreTout ? 'Voir la synthèse' : 'Synthèse indisponible'}
            </button>
          </header>

          {/* ── Le rattachement, société par société ─────────────────── */}
          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12 }}>
            <thead>
              <tr>
                <th style={C.th}>SOCIÉTÉ</th>
                <th style={C.th}>PAYS</th>
                <th style={C.th}>DEVISE</th>
                <th style={C.th} aria-label="Action" />
              </tr>
            </thead>
            <tbody>
              {(entreprises || []).map(e => {
                const dansCeGroupe = rattachement.get(e.id) === g.id
                const ailleurs = rattachement.get(e.id) && rattachement.get(e.id) !== g.id
                return (
                  <tr key={e.id}>
                    <td style={C.td}>
                      {e.name}
                      {dansCeGroupe && <Check size={13} color={P.vert} style={{ marginLeft: 6, verticalAlign: '-2px' }} />}
                    </td>
                    <td style={{ ...C.td, color: P.texteDoux2 }}>{e.country_code || '—'}</td>
                    <td style={{ ...C.td, color: P.texteDoux2 }}>{e.currency || '—'}</td>
                    <td style={{ ...C.td, textAlign: 'right' }}>
                      {dansCeGroupe ? (
                        <button style={C.bouton} onClick={() => basculer(g.id, e.id, false)} disabled={enCours}>
                          <Unlink size={14} /> Détacher
                        </button>
                      ) : (
                        <button
                          style={{ ...C.bouton, opacity: ailleurs ? 0.55 : 1 }}
                          onClick={() => basculer(g.id, e.id, true)}
                          disabled={enCours}
                          title={ailleurs ? 'Cette société appartient déjà à un autre groupe : détachez-la d’abord' : 'Rattacher au groupe'}
                        >
                          <Link2 size={14} /> {ailleurs ? 'Déjà dans un autre groupe' : 'Rattacher'}
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>

          {/* ── La synthèse ─────────────────────────────────────────── */}
          {groupeOuvert?.id === g.id && (
            <div style={{ marginTop: 18, paddingTop: 16, borderTop: `1px dashed ${P.contour}` }}>
              {erreurSynthese && (
                <p role="alert" style={{ padding: '10px 12px', borderRadius: 10, background: P.ambre12, color: P.ambre, fontSize: 12.5, lineHeight: 1.55 }}>
                  <AlertTriangle size={14} style={{ verticalAlign: '-2px', marginRight: 6 }} />
                  {erreurSynthese}
                </p>
              )}

              {synthese && synthese.length === 0 && (
                <p style={{ fontSize: 13, color: P.texteDoux2 }}>
                  Aucune société rattachée : il n’y a rien à consolider.
                </p>
              )}

              {synthese && synthese.length > 0 && (
                <>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr>
                        <th style={C.th}>SOCIÉTÉ</th>
                        <th style={C.th}>EFFECTIF</th>
                        <th style={C.th}>MASSE BRUTE</th>
                        <th style={C.th}>COT. SALARIALES</th>
                        <th style={C.th}>COT. PATRONALES</th>
                        <th style={C.th}>COÛT EMPLOYEUR</th>
                      </tr>
                    </thead>
                    <tbody>
                      {synthese.map(l => (
                        <tr key={l.entrepriseId}>
                          <td style={C.td}>{l.entreprise} <span style={{ color: P.texteDoux2, fontSize: 11 }}>({l.pays})</span></td>
                          <td style={C.td}>{l.effectif}</td>
                          <td style={C.td}>{argent(l.masseSalarialeBrute, l.devise)}</td>
                          <td style={C.td}>{argent(l.cotisationsSalariales, l.devise)}</td>
                          <td style={C.td}>{argent(l.cotisationsPatronales, l.devise)}</td>
                          <td style={{ ...C.td, fontWeight: 600 }}>{argent(l.coutEmployeur, l.devise)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {/*  ⚠️ UN TOTAL PAR DEVISE, JAMAIS UN TOTAL MÉLANGÉ. */}
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 14 }}>
                    {totaux.map(t => (
                      <div key={t.devise} style={{ flex: '1 1 200px', background: P.surface2, border: `1px solid ${P.contour}`, borderRadius: 12, padding: 14 }}>
                        <div style={{ fontSize: 10, letterSpacing: '.1em', color: P.texteDoux2 }}>
                          TOTAL {t.devise} · {t.societes} SOCIÉTÉ{t.societes > 1 ? 'S' : ''} · {t.effectif} SALARIÉ{t.effectif > 1 ? 'S' : ''}
                        </div>
                        <div style={{ fontSize: 19, fontWeight: 700, marginTop: 6, color: P.texte }}>
                          {argent(t.coutEmployeur, t.devise)}
                        </div>
                        <div style={{ fontSize: 11.5, color: P.texteDoux2 }}>
                          masse brute {argent(t.masseSalarialeBrute, t.devise)}
                        </div>
                      </div>
                    ))}
                  </div>

                  {totaux.length > 1 && (
                    <p style={{ marginTop: 10, fontSize: 12, color: P.ambre, lineHeight: 1.5 }}>
                      <AlertTriangle size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                      Ces sociétés ne tiennent pas leur paie dans la même devise : les totaux sont
                      rendus <strong>par devise</strong> et ne sont pas additionnés. Un taux de change
                      inventé produirait un chiffre faux que personne ne pourrait vérifier.
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      ))}
    </section>
  )
}
