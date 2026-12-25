/**
 * DÉCLARATION AMO À LA CNSS — état daté, signable, imprimable
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * POURQUOI CET ÉCRAN EXISTE
 * -------------------------
 * L'article 23 du décret 2025-672 impose de transmettre les POLICES à la CNSS
 * dans les douze mois suivant la publication — 29 octobre 2026. Le produit
 * savait saisir une couverture et afficher sa part ; il ne produisait aucun
 * document transmissible. Un employeur en règle sur le calcul restait hors la
 * loi sur la transmission.
 *
 * ⚠️ CE QUE CET ÉCRAN NE PRÉTEND PAS FAIRE
 *
 *   Il N'ENVOIE RIEN à la CNSS. Le décret impose la transmission des polices ;
 *   il ne définit pas de dépôt électronique, et aucun canal n'est ouvert dans
 *   le produit. L'écran produit un état daté, qui se signe et s'envoie.
 *   Écrire « déclaration déposée » serait un mensonge vérifiable.
 *
 * ⚠️ LES TROIS LISTES NE SE MÉLANGENT PAS
 *
 *   Chiffrées     → ce qui se déclare.
 *   Sans prime    → la couverture existe, le prix est inconnu. NON chiffré.
 *   Sans couverture → manquement, 200 000 F par salarié (art. 25).
 */

import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { FileText, Printer, AlertTriangle, ShieldCheck, RefreshCw, Info } from 'lucide-react'
import { supabase } from '../lib/supabase'
import {
  construireDeclaration,
  avertissementsDeclaration,
} from '../lib/declarationAmo'
import { useTheme } from '../contexts/ThemeContext'
import { palettePaie } from '../styles/paieTheme'

const N = (t) => String(t ?? '').replace(/[\u00a0\u202f\u2009]/g, ' ')
const euro = (n) => `${Math.round(Number(n) || 0).toLocaleString('fr-FR')} F`

export default function DeclarationAmo({ entrepriseId, entrepriseNom = null, devise = 'FCFA' }) {
  const documentRef = useRef(null)
  const { darkMode } = useTheme()
  const P = palettePaie(darkMode)

  const [salaries, setSalaries] = useState([])
  const [amo, setAmo] = useState({})
  const [couverturesInconnues, setCouverturesInconnues] = useState([])
  const [debut, setDebut] = useState('')
  const [fin, setFin] = useState('')
  const [chargement, setChargement] = useState(true)
  const [erreur, setErreur] = useState(null)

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

      // L'état présente les couvertures applicables aujourd'hui, pas les
      // dernières saisies lorsqu'une version future a déjà été enregistrée.
      const aujourdhui = new Date().toISOString().slice(0, 10)
      const lectures = await Promise.all((employes || []).map(async e => {
        const { data, error } = await supabase.rpc('encheck_amo_pour_mois', { p_employee_id: e.id, p_mois: aujourdhui })
        if (error) throw new Error(`Couvertures illisibles : ${error.message}`)
        if (!data || !['connue', 'inconnue'].includes(data.etat)) throw new Error('Réponse de couverture AMO invalide.')
        return [e.id, data]
      }))
      const parSalarie = {}
      for (const [id, resultat] of lectures) {
        if (resultat.etat === 'connue' && resultat.version) parSalarie[id] = resultat.version
      }

      setCouverturesInconnues(lectures.filter(([, resultat]) => resultat.etat === 'inconnue').map(([id]) => id))
      setSalaries(employes || [])
      setAmo(parSalarie)
    } catch (e) {
      setErreur(e?.message || 'Lecture impossible')
    } finally {
      setChargement(false)
    }
  }, [entrepriseId])

  useEffect(() => { charger() }, [charger])

  const etat = useMemo(
    () => construireDeclaration(salaries, amo, { entreprise: entrepriseNom, debut, fin }),
    [salaries, amo, entrepriseNom, debut, fin],
  )
  const alertes = useMemo(() => avertissementsDeclaration(etat), [etat])

  function imprimer() {
    if (!documentRef.current) return
    // Un dialog dans la top layer peut produire un PDF vide. On imprime une
    // copie isolée, sans démonter l’aperçu ni exposer la page sous la modale.
    document.querySelectorAll('.amo-print-root').forEach(n => n.remove())
    const copie = documentRef.current.cloneNode(true)
    copie.classList.add('amo-print-root')
    document.body.appendChild(copie)
    document.body.classList.add('amo-impression-active')
    const nettoyer = () => {
      copie.remove()
      document.body.classList.remove('amo-impression-active')
      window.removeEventListener('afterprint', nettoyer)
    }
    window.addEventListener('afterprint', nettoyer, { once: true })
    try { window.print() } catch (error) { nettoyer(); throw error }
  }

  const styles = {
    carte: {
      background: P.surface, border: `1px solid ${P.bordure}`,
      borderRadius: 14, padding: 16, marginBottom: 12,
    },
    label: { display: 'block', fontSize: 12, fontWeight: 600, color: P.texte, marginBottom: 4 },
    input: {
      width: '100%', padding: '9px 11px', borderRadius: 9,
      border: `1px solid ${P.bordure}`, background: P.surface2,
      color: P.texte, fontSize: 13, boxSizing: 'border-box',
    },
    th: {
      textAlign: 'left', fontSize: 11, fontWeight: 700, color: P.texte2,
      padding: '8px 10px', borderBottom: `1px solid ${P.bordure}`, whiteSpace: 'nowrap',
    },
    td: {
      fontSize: 12, color: P.texte, padding: '8px 10px',
      borderBottom: `1px solid ${P.bordure}`, whiteSpace: 'nowrap',
    },
  }

  if (chargement) {
    return (
      <div style={{ padding: 24, color: P.texte2, fontSize: 13 }}>
        <RefreshCw size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
        Lecture des couvertures…
      </div>
    )
  }

  if (erreur) {
    return (
      <div role="alert" style={{ padding: 16, borderRadius: 12, background: P.rouge11, border: `1px solid ${P.rouge3}`, color: P.rouge, fontSize: 13 }}>
        <AlertTriangle size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />{erreur}
        <button onClick={charger} style={{ marginLeft: 10, padding: '5px 10px', borderRadius: 8, border: `1px solid ${P.rouge3}`, background: 'transparent', color: P.rouge, cursor: 'pointer', fontSize: 12 }}>
          Réessayer
        </button>
      </div>
    )
  }

  return (
    <div ref={documentRef} className="amo-declaration-imprimable">
      {/* ── EN-TÊTE ─────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <FileText size={16} color={P.bleu} />
        <h3 style={{ margin: 0, fontSize: 15, color: P.texte, fontWeight: 700 }}>
          État de déclaration AMO — CNSS
        </h3>
      </div>
      <p className="amo-declaration-identite"><strong>Entreprise :</strong> {entrepriseNom || 'Non renseignée'}</p>
      <p style={{ margin: '4px 0 14px', fontSize: 12, color: P.texte2, lineHeight: 1.55 }}>
        Décret 2025-672, article 23 : les <strong>polices</strong> doivent être transmises à la
        CNSS dans les douze mois suivant la publication, soit le 29 octobre 2026.
        Cet état est daté et destiné à être <strong>signé puis envoyé</strong> :
        aucun dépôt n'est effectué par cet écran. Les données affichées sont les couvertures actuelles, pas un historique certifié pour la période choisie.
      </p>

      {couverturesInconnues.length > 0 && <p role="alert">Pour {couverturesInconnues.length} salarié(s), la couverture applicable aujourd’hui n’est pas établie : une donnée manquante ou future ne prouve pas l’absence de couverture. Vérifiez leurs fiches avant transmission.</p>}

      {/* ── PÉRIODE ─────────────────────────────────────────────────── */}
      <div style={{ ...styles.carte, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
        <div>
          <label style={styles.label} htmlFor="decl-debut">Début de période</label>
          <input id="decl-debut" type="date" value={debut} onChange={e => setDebut(e.target.value)} style={styles.input} />
        </div>
        <div>
          <label style={styles.label} htmlFor="decl-fin">Fin de période</label>
          <input id="decl-fin" type="date" value={fin} onChange={e => setFin(e.target.value)} style={styles.input} />
        </div>
        <div style={{ display: 'flex', alignItems: 'flex-end' }}>
          <button
            onClick={imprimer}
            disabled={!etat.exportable}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 7,
              padding: '9px 16px', borderRadius: 9, border: 'none',
              background: etat.exportable ? P.bleu : P.texte2, color: '#fff',
              fontSize: 13, fontWeight: 600, cursor: etat.exportable ? 'pointer' : 'not-allowed',
            }}
          >
            <Printer size={14} /> Imprimer l'état
          </button>
        </div>
      </div>

      <p className="amo-declaration-periode-impression">Période indiquée : {debut || 'non renseignée'} au {fin || 'non renseignée'}.</p>
      <p style={{ fontSize: 12, color: P.texte2 }}>Les parts annuelles sont calculées sur la prime annuelle. Les montants mensuels de paie sont arrondis séparément et peuvent différer sur douze mois.</p>
      {/* ── AVERTISSEMENTS ──────────────────────────────────────────── */}
      {alertes.length > 0 && (
        <div style={styles.carte}>
          {alertes.map((a, i) => (
            <p
              key={i}
              role={a.gravite === 'manquement' ? 'alert' : undefined}
              style={{
                margin: i ? '10px 0 0' : 0, fontSize: 12, lineHeight: 1.55,
                color: a.gravite === 'manquement' ? P.rouge : a.gravite === 'incomplet' ? P.ambre : P.texte2,
              }}
            >
              <AlertTriangle size={13} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              {N(a.texte)}
            </p>
          ))}
        </div>
      )}

      {/* ── TOTAUX ──────────────────────────────────────────────────── */}
      <div style={{ ...styles.carte, borderColor: P.vert3 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'baseline' }}>
          <span style={{ fontSize: 13, color: P.texte }}>
            <strong style={{ fontSize: 18 }}>{etat.totaux.declarables}</strong>
            <span style={{ color: P.texte2 }}> / {etat.totaux.effectif} couvertures chiffrées</span>
          </span>
          <span style={{ fontSize: 13, color: P.texte2 }}>
            Prime annuelle : <strong style={{ color: P.texte }}>{euro(etat.totaux.prime_annuelle)}</strong>
          </span>
          <span style={{ fontSize: 13, color: P.texte2 }}>
            Part employeur : <strong style={{ color: P.texte }}>{euro(etat.totaux.part_employeur_annuelle)}</strong> / an
          </span>
          <span style={{ fontSize: 13, color: P.texte2 }}>
            Part salarié : <strong style={{ color: P.texte }}>{euro(etat.totaux.part_salariale_annuelle)}</strong> / an
          </span>
        </div>
        {etat.totaux.primesNonRenseignees > 0 && (
          <p style={{ margin: '10px 0 0', fontSize: 12, color: P.ambre, lineHeight: 1.5 }}>
            <Info size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
            Les {etat.totaux.primesNonRenseignees} couverture(s) sans prime saisie ne sont
            <strong> pas comprises</strong> dans ces totaux. Leur montant est inconnu, pas nul.
          </p>
        )}
      </div>

      {/* ── LES LIGNES CHIFFRÉES ────────────────────────────────────── */}
      {etat.lignes.length === 0 ? (
        <p style={{ fontSize: 12, color: P.texte2 }}>
          Aucune couverture chiffrée visible : vérifiez les données avant toute transmission.
        </p>
      ) : (
        <div style={{ ...styles.carte, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <caption style={{ captionSide: 'top', textAlign: 'left', fontSize: 12, color: P.texte2, paddingBottom: 8 }}>
              Salariés couverts, avec leur police et leurs deux parts.
            </caption>
            <thead>
              <tr>
                <th style={styles.th}>Salarié</th>
                <th style={styles.th}>Matricule</th>
                <th style={styles.th}>Assureur</th>
                <th style={styles.th}>Police</th>
                <th style={styles.th}>Effet</th>
                <th style={styles.th}>Ayants</th>
                <th style={styles.th}>Prime / an</th>
                <th style={styles.th}>Part employeur</th>
                <th style={styles.th}>Part salarié</th>
              </tr>
            </thead>
            <tbody>
              {etat.lignes.map(l => (
                <tr key={l.id}>
                  <td style={styles.td}>{l.nom}</td>
                  <td style={styles.td}>{l.matricule || '—'}</td>
                  <td style={styles.td}>{l.organisme || '—'}</td>
                  <td style={{ ...styles.td, color: l.police_reference ? P.texte : P.ambre }}>
                    {l.police_reference || 'à compléter'}
                  </td>
                  <td style={styles.td}>{l.date_effet || '—'}</td>
                  <td style={styles.td}>{l.nb_ayants_droit}</td>
                  <td style={styles.td}>{euro(l.prime_annuelle)}</td>
                  <td style={styles.td}>{euro(l.part_employeur_mensuelle)} / mois</td>
                  <td style={styles.td}>{euro(l.part_salariale_mensuelle)} / mois</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ── LES DEUX LISTES QUI NE SE CONFONDENT PAS ────────────────── */}
      {etat.primeNonRenseignee.length > 0 && (
        <div style={{ ...styles.carte, borderColor: P.ambre3 }}>
          <p style={{ margin: 0, fontSize: 12, fontWeight: 700, color: P.ambre }}>
            Couverts, mais au montant non renseigné ({etat.primeNonRenseignee.length})
          </p>
          <p style={{ margin: '5px 0 0', fontSize: 11, color: P.texte2, lineHeight: 1.5 }}>
            La couverture existe — ils ne sont donc <strong>pas</strong> des manquements. Le prix
            de leur police manque : à compléter dans la fiche employeur ou salarié avant transmission.
          </p>
          <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 12, color: P.texte }}>
            {etat.primeNonRenseignee.map(s => (
              <li key={s.id}>
                {s.nom}{s.matricule ? ` (${s.matricule})` : ''} — police {s.police_reference || 'non renseignée'}
              </li>
            ))}
          </ul>
        </div>
      )}

      {etat.sansCouverture.length > 0 && (
        <div style={{ ...styles.carte, borderColor: P.rouge3 }}>
          <p style={{ margin: 0, fontSize: 12, fontWeight: 700, color: P.rouge }}>
            Sans couverture enregistrée — à vérifier ({etat.sansCouverture.length})
          </p>
          <p style={{ margin: '5px 0 0', fontSize: 11, color: P.texte2, lineHeight: 1.5 }}>
            L’absence de donnée enregistrée ne prouve pas l’absence de couverture. Vérifiez chaque situation.
          </p>
          <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 12, color: P.texte }}>
            {etat.sansCouverture.map(s => (
              <li key={s.id}>{s.nom}{s.matricule ? ` (${s.matricule})` : ''}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="amo-declaration-signature"><p>Fait à : .................................................... Le : ....................................................</p><p>Nom et signature du représentant légal / cachet :</p><div aria-hidden="true" /></div>
      <p style={{ fontSize: 11, color: P.texte2, lineHeight: 1.5, marginTop: 12 }}>
        <ShieldCheck size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
        Document établi le {new Date().toLocaleDateString('fr-FR')} — devise {devise}.
        À signer par le représentant légal avant transmission à la CNSS.
      </p>
    </div>
  )
}
