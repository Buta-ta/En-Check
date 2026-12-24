/**
 * SIMULATEUR DE PAIE — l'écran
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Remplace l'« Aperçu de simulation » qui ne calculait ni l'ORTB (le mois de
 * paie n'était pas passé) ni la ventilation patronale, et qui n'affichait
 * aucun écart.
 *
 * TROIS PRINCIPES, tenus par le code et pas seulement par le texte :
 *
 *   1. LE TAUX DE RISQUES N'EST PAS UN CHOIX. Il est saisi, ou le calcul
 *      patronal est signalé incomplet. Jamais de valeur par défaut.
 *   2. CHAQUE CHOIX AFFICHE SON ÉCART. Quand l'écart est nul, l'écran dit
 *      POURQUOI — sans quoi l'utilisateur croit que son choix est neutre.
 *   3. SIMULER NE TOUCHE PAS LA PAIE. « Appliquer » est un geste distinct,
 *      et ne vaut que pour les bulletins suivants.
 */

import { useMemo, useState, useCallback } from 'react'

/**
 * L'état local du taux ne doit pas être synchronisé par un `useEffect` :
 * cela provoque un rendu en cascade (règle react-hooks/set-state-in-effect).
 * On garde donc la VALEUR PROPOSÉE et un éventuel BROUILLON, et on affiche
 * l'un ou l'autre — sans effet, sans rendu supplémentaire.
 */
const valeurAffichee = (brouillon, proposee) =>
  brouillon !== undefined ? brouillon : (proposee ?? '')
import {
  AlertTriangle, Check, Info, Calculator, ShieldAlert, ArrowRight,
} from 'lucide-react'

import {
  VARIANTES_BENIN,
  calculerBulletin,
  choixParDefaut,
  tauxRisquesValide,
  MESSAGE_RISQUES_MANQUANT,
  amoCalculeeDepuis,
} from '../lib/simulateurPaie'
import { ecartsDesVariantes, resumeEcarts } from '../lib/ecartsDesOptions'
import { enregistrerTauxRisques, appliquerChoix } from '../services/simulateurPaieService'
import { conserverChoixPaiement } from '../services/appliquerChoixPaiement'

const MOIS = [
  [1, 'Janvier'], [2, 'Février'], [3, 'Mars'], [4, 'Avril'], [5, 'Mai'], [6, 'Juin'],
  [7, 'Juillet'], [8, 'Août'], [9, 'Septembre'], [10, 'Octobre'], [11, 'Novembre'], [12, 'Décembre'],
]

const f = (n) => `${Math.round(Number(n) || 0).toLocaleString('fr-FR')} F`

const S = {
  carte: {
    background: 'var(--pw-surface, #fff)',
    border: '1px solid var(--pw-border, #e3e6ee)',
    borderRadius: 14,
    padding: 20,
    marginBottom: 18,
  },
  titre: { margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--pw-texte, #1b2136)' },
  sousTitre: { margin: '4px 0 0', fontSize: 12.5, color: 'var(--pw-texte-doux, #6b7488)', lineHeight: 1.5 },
  label: { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--pw-texte-doux, #6b7488)', marginBottom: 6 },
  input: {
    width: '100%', padding: '9px 11px', borderRadius: 9, fontSize: 14,
    border: '1px solid var(--pw-border, #d7dbe6)', background: 'var(--pw-champ, #fff)',
    color: 'var(--pw-texte, #1b2136)', boxSizing: 'border-box',
  },
  ligne: { display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0', fontSize: 13.5 },
  ligneTotal: {
    display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 0 4px',
    fontSize: 15, fontWeight: 700, borderTop: '2px solid var(--pw-border, #e3e6ee)', marginTop: 6,
  },
  regle: { padding: '11px 0', borderBottom: '1px solid var(--pw-border-doux, #eef0f5)' },
  puce: { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer', marginRight: 14 },
  note: { display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, lineHeight: 1.5, marginTop: 6, color: 'var(--pw-texte-doux, #6b7488)' },
  bandeau: {
    display: 'flex', gap: 9, alignItems: 'flex-start', padding: '11px 13px',
    borderRadius: 9, fontSize: 12.5, lineHeight: 1.5, marginBottom: 12,
  },
}

export default function SimulateurPaieComplet({
  entrepriseId,
  config = {},
  /*  Les règles fiscales TELLES QU'ELLES SONT en base (`custom_tax_rules`).
      Elles servent de point de départ à l'écriture : c'est l'instantané que
      l'écrivain unique compare, et c'est ce qui empêche deux rédacteurs de
      s'écraser. Un `undefined` fait échouer l'écriture exprès. */
  reglesFiscales = null,
  tauxRisques = null,
  amo = null,
  onTauxRisquesEnregistre = null,
  adminId = null,
  onBusyChange = null,
  onClose = null,
  devise = 'FCFA',
}) {
  const [brut, setBrut] = useState(250000)
  const [elements, setElements] = useState([
    { id: 'transport', type: 'prime', libelle: 'Prime de transport', montant: '', fixe: true },
    { id: 'rendement', type: 'prime', libelle: 'Prime de rendement', montant: '', fixe: true },
    { id: 'heures', type: 'heures', libelle: 'Heures supplémentaires', montant: '', fixe: true },
    { id: 'retenue', type: 'retenue', libelle: 'Retenue / avance', montant: '', fixe: true },
  ])
  const [confirmerApplication, setConfirmerApplication] = useState(false)
  const [confirmerTaux, setConfirmerTaux] = useState(false)
  const totalGains = elements.filter(e => e.type !== 'retenue').reduce((n, e) => n + Math.max(0, Number(e.montant) || 0), 0)
  const totalRetenues = elements.filter(e => e.type === 'retenue').reduce((n, e) => n + Math.max(0, Number(e.montant) || 0), 0)
  const [mois, setMois] = useState(new Date().getMonth() + 1)
  const [choix, setChoix] = useState(choixParDefaut())
  const [situation, setSituation] = useState('')
  const [enfants, setEnfants] = useState(0)
  // `undefined` = l'utilisateur n'a rien touché : on affiche la valeur proposée.
  const [brouillonTaux, setBrouillonTaux] = useState(undefined)
  const [piece, setPiece] = useState('')
  const [erreurTaux, setErreurTaux] = useState('')
  const [messageApplique, setMessageApplique] = useState(null)
  const [applicationEnCours, setApplicationEnCours] = useState(false)

  const tauxSaisi = valeurAffichee(brouillonTaux, tauxRisques)
  const taux = tauxSaisi === '' ? null : Number(tauxSaisi)
  const tauxOk = tauxRisquesValide(taux)

  const params = useMemo(() => ({
    brut: Number(brut) + totalGains,
    mois: Number(mois),
    config,
    tauxRisques: tauxOk ? taux : null,
    amo,
    employe: { marital_status: situation, dependents_count: enfants },
  }), [brut, totalGains, mois, config, tauxOk, taux, amo, situation, enfants])

  const bulletin = useMemo(() => calculerBulletin({ ...params, choix }), [params, choix])

  // ⚠️ LE DÉFAUT CORRIGÉ ICI, VU À L'ÉCRAN LE 24/10/2026.
  //    L'ancienne version ne mesurait que l'écart du choix ACTIF contre la
  //    recommandation. Comme les deux sont identiques par défaut, l'écart
  //    valait 0 — et l'écran affichait « Aucune différence à ce salaire »
  //    sous CHACUNE des trois règles, quelle que soit l'option cochée.
  //    Or à 250 000 F, les 6 tranches changent 24 000 F et le VPS 5 000 F.
  //    On mesure désormais l'écart de CHAQUE variante, contre le choix actif.
  const ecarts = useMemo(() => {
    const out = {}
    for (const cle of Object.keys(VARIANTES_BENIN)) {
      out[cle] = ecartsDesVariantes(params, choix, cle)
    }
    return out
  }, [params, choix])

  const choisir = useCallback((cle, valeur) => {
    const v = VARIANTES_BENIN[cle].find(x => x.valeur === valeur)
    setChoix(prev => ({
      ...prev,
      [cle]: { valeur, etat: v.etat, source: v.source, choisi: true },
    }))
    setMessageApplique(null)
  }, [])

  const enregistrerTaux = async () => {
    if (!tauxOk || !piece.trim()) return
    setErreurTaux('')
    setConfirmerTaux(false)
    onBusyChange?.(true)
    try {
      await enregistrerTauxRisques(entrepriseId, taux, { piece: piece.trim() })
      // La valeur enregistrée devient la référence : on abandonne le brouillon.
      setBrouillonTaux(undefined)
      if (onTauxRisquesEnregistre) onTauxRisquesEnregistre(Number(taux))
    } catch (e) {
      setErreurTaux(e.message)
    } finally {
      onBusyChange?.(false)
    }
  }

  const appliquer = async () => {
    setConfirmerApplication(false)
    setApplicationEnCours(true)
    onBusyChange?.(true)
    setMessageApplique(null)
    try {
      const enriched = {}
      for (const cle of Object.keys(choix)) {
        enriched[cle] = {
          ...choix[cle],
          ecart: {
            ecartIts: ecarts[cle]?.ecartIts ?? 0,
            ecartNet: ecarts[cle]?.ecartNet ?? 0,
            ecartCout: ecarts[cle]?.ecartCout ?? 0,
            brutReference: Number(brut) + totalGains,
            moisReference: Number(mois),
          },
        }
      }
      /*  ⚠️ L'ORDRE COMPTE, ET C'EST LUI QUI REND LA PROMESSE VRAIE.
          `appliquerChoix` trace le choix dans `payroll_rule_choices` — le
          registre d'audit, relu par le registre mais par AUCUN service de
          paie. Une trace n'est pas une application. C'est `conserverChoixPaiement`
          qui l'écrit là où la paie le lit (`custom_tax_rules`). On conserve
          donc D'ABORD, et on n'annonce les bulletins suivants que si
          l'écriture a réellement eu lieu. */
      const conservation = await conserverChoixPaiement({
        entrepriseId,
        choix: enriched,
        reglesActuelles: reglesFiscales,
        contributions: config.contributions || [],
      })

      //  Une écriture refusée (conflit de version) remonte : on ne trace pas
      //  une décision qui n'a pas été écrite.
      const r = await appliquerChoix(entrepriseId, enriched, adminId)

      const texteTracage = r.erreurs.length
        ? ` Trace partielle : ${r.erreurs.map(e => e.message).join(' · ')}`
        : ''

      /*  ⚠️ DEUX PHRASES, DEUX NATURES.
          - « Aucun bulletin déjà remis n'a été recalculé » est TOUJOURS vraie :
            on n'écrit jamais dans un bulletin, quelle que soit la branche. On
            la dit donc toujours.
          - « s'applique aux bulletins SUIVANTS » n'est vraie que si
            l'écriture a eu lieu : c'est `conservation.message` qui en décide,
            et lui seul. */
      const RASSURANCE = ' Aucun bulletin déjà remis n’a été recalculé.'
      /*  ⚠️ UN AVERTISSEMENT N'EST PAS UNE RÉUSSITE PROPRE.
          Choisir une base « usage » l'applique vraiment désormais. Si on
          l'affichait en vert, l'entreprise croirait avoir pris une décision
          sourcée. On le laisse en tête, en orange, avec son montant. */
      const enTete = conservation.avertissement ? conservation.avertissement + ' ' : ''
      setMessageApplique(
        conservation.ecrit
          ? { ok: !conservation.avertissement, texte: enTete + conservation.message + RASSURANCE + texteTracage }
          : {
            ok: !conservation.avertissement,
            texte: (conservation.avertissement || conservation.message) + RASSURANCE + texteTracage,
          },
      )
    } catch (e) {
      setMessageApplique({ ok: false, texte: e.message })
    }
    setApplicationEnCours(false)
    onBusyChange?.(false)
  }



  return (
    <div className="simulation-grille">
      <div className="simulation-colonne simulation-colonne-saisie">
      {/* ── ENTRÉES ─────────────────────────────────────────────────── */}
      <div className="simulation-entrees" style={S.carte}>
        <h3 style={S.titre}>Simuler ma paie</h3>
        <p className="simulation-legende">Renseignez les éléments du scénario. Les montants sont recalculés au fil de votre saisie.</p>
        <div className="simulation-champs">
          <div>
            <label style={S.label} htmlFor="sim-brut">Salaire de base brut mensuel ({devise})</label>
            <input
              id="sim-brut" type="number" style={S.input} value={brut}
              onChange={e => setBrut(e.target.value)} min="0" step="1000"
            />
          </div>
          <div>
            <label style={S.label} htmlFor="sim-mois">Mois de PAIE</label>
            <select id="sim-mois" style={S.input} value={mois} onChange={e => setMois(e.target.value)}>
              {MOIS.map(([n, nom]) => <option key={n} value={n}>{nom}</option>)}
            </select>
          </div>
          <div>
            <label style={S.label} htmlFor="sim-sit">Situation de famille</label>
            <select id="sim-sit" style={S.input} value={situation} onChange={e => setSituation(e.target.value)}>
              <option value="">—</option>
              <option value="single">Célibataire</option>
              <option value="married">Marié(e)</option>
              <option value="divorced">Divorcé(e)</option>
              <option value="widowed">Veuf(ve)</option>
            </select>
          </div>
          <div>
            <label style={S.label} htmlFor="sim-enf">Enfants à charge</label>
            <input
              id="sim-enf" type="number" style={S.input} value={enfants}
              onChange={e => setEnfants(parseInt(e.target.value, 10) || 0)} min="0" max="20"
            />
          </div>
        </div>
        <p className="simulation-note-mois"><Info size={14} aria-hidden="true" /> Le mois de paie détermine notamment l’ORTB (mars et juin).</p>
        <div className="sim-elements"><div className="simulation-section-titre"><h4>Éléments de rémunération</h4><span>Montants mensuels</span></div>
          <div className="simulation-elements-fixes">{elements.filter(e => e.fixe).map(e => <label className="simulation-element-fixe" key={e.id}><span>{e.libelle}</span><span className="simulation-montant"><input type="number" min="0" step="any" aria-label={e.libelle} placeholder="0" value={e.montant} onChange={ev => setElements(es => es.map(x => x.id === e.id ? { ...x, montant: ev.target.value } : x))} /><small>{devise}</small></span></label>)}</div>
          {elements.filter(e => !e.fixe).map((e, i) => <div className="sim-ligne" key={e.id}>
            <label>Type<select aria-label={`Type élément ${i + 1}`} value={e.type} onChange={ev => setElements(es => es.map(x => x.id === e.id ? { ...x, type: ev.target.value } : x))}><option value="prime">Prime</option><option value="heures">Heures supplémentaires</option><option value="autre">Autre gain</option><option value="retenue">Retenue sur net</option></select></label>
            <label>Libellé<input aria-label={`Libellé élément ${i + 1}`} value={e.libelle} onChange={ev => setElements(es => es.map(x => x.id === e.id ? { ...x, libelle: ev.target.value } : x))} /></label>
            <label>Montant<input type="number" min="0" aria-label={`Montant élément ${i + 1}`} value={e.montant} onChange={ev => setElements(es => es.map(x => x.id === e.id ? { ...x, montant: ev.target.value } : x))} /></label>
            <button className="sim-action simulation-supprimer" type="button" aria-label={`Supprimer élément ${i + 1}`} onClick={() => setElements(es => es.filter(x => x.id !== e.id))}>×</button>
          </div>)}
          <button type="button" className="sim-action sim-ajouter" onClick={() => setElements(es => [...es, { id: crypto.randomUUID(), type: 'prime', libelle: '', montant: '' }])}>+ Ajouter un élément</button>
          <p className="sim-precision">Montants déjà calculés : les gains sont soumis aux mêmes assiettes que le brut et les retenues déduites du net. Les exonérations, plafonds propres et majorations d’heures ne sont pas calculés ici.</p>
        </div>
      </div>

      {/* ── LE TAUX DE RISQUES : SAISIE, PAS CHOIX ───────────────────── */}
      <div className="simulation-risques" style={S.carte}>
        <div style={{ display: 'flex', gap: 9, alignItems: 'center', marginBottom: 4 }}>
          <ShieldAlert size={17} color="#c77d00" />
          <h3 style={S.titre}>Taux de risques professionnels</h3>
        </div>
        <p style={S.sousTitre}>
          Attribué par la CNSS selon votre activité, et attaché à votre numéro
          employeur. Il ne se choisit pas : entre 1 % et 4 %.
        </p>

        {!tauxOk && (
          <div className="simulation-alerte simulation-alerte-attention" style={{ ...S.bandeau, background: '#fff5e6', border: '1px solid #f0c987', color: '#7a5200', marginTop: 12 }}>
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{MESSAGE_RISQUES_MANQUANT}</span>
          </div>
        )}

        <div className="simulation-risque-champs">
          <div>
            <label style={S.label} htmlFor="sim-taux">Taux (%)</label>
            <input
              id="sim-taux" type="number" step="0.1" min="1" max="4" style={S.input}
              value={tauxSaisi} onChange={e => { setBrouillonTaux(e.target.value); setErreurTaux('') }}
              placeholder="1 à 4"
            />
          </div>
          <div>
            <label style={S.label} htmlFor="sim-piece">Référence de la notification CNSS</label>
            <input
              id="sim-piece" type="text" style={S.input} value={piece}
              onChange={e => setPiece(e.target.value)} placeholder="N° de notification"
            />
          </div>
          <button
            type="button" className="paie-btn" onClick={() => setConfirmerTaux(true)} disabled={!tauxOk || !piece.trim()}
            style={{ height: 38, opacity: tauxOk ? 1 : 0.5 }}
          >
            Enregistrer
          </button>
        </div>
        {confirmerTaux && <div className="sim-confirmation" role="alert"><p>Enregistrer le taux attribué de {taux} % et la référence « {piece} » dans la configuration de l’entreprise ? Cette action modifie les données de paie.</p><button type="button" className="sim-action" onClick={enregistrerTaux}>Confirmer l’enregistrement</button> <button type="button" className="sim-action" onClick={() => setConfirmerTaux(false)}>Annuler</button></div>}
        {erreurTaux && <div style={{ ...S.note, color: '#c0392b' }}><span>{erreurTaux}</span></div>}
      </div>

      </div>
      <div className="simulation-colonne simulation-colonne-resultat">
      {/* ── LE RÉSULTAT ──────────────────────────────────────────────── */}
      <div className="simulation-resultat" style={S.carte}>
        {bulletin.bloque ? <p role="alert">{bulletin.message}</p> : <>
        <h3 style={S.titre}>Résultat estimatif</h3>
        <p className="simulation-resultat-sous-titre">Estimation indicative, à vérifier avant toute paie réelle.</p>
        <div className="simulation-resultat-lignes" style={{ marginTop: 12 }}>
          <div style={S.ligne}><span>Brut</span><span>{f(bulletin.brut)}</span></div>
          <div style={S.ligne}><span>− CNSS salarié</span><span>−{f(bulletin.social.totalEmployee)}</span></div>
          <div style={S.ligne}><span>− ITS</span><span>−{f(bulletin.impot)}</span></div>
          {bulletin.redevance > 0 && (
            <div style={S.ligne}><span>− ORTB (redevance du mois)</span><span>−{f(bulletin.redevance)}</span></div>
          )}
          {totalRetenues > 0 && <div style={S.ligne}><span>− Retenues sur net</span><span>−{f(totalRetenues)}</span></div>}
          <div style={S.ligneTotal}><span>= Net estimé à payer</span><span>{f(bulletin.net - totalRetenues)}</span></div>
        </div>

        <div className="simulation-cout"><span>Coût employeur{bulletin.ventilation.risquesNonRenseigne ? ' (incomplet)' : ''}</span><strong>{f(bulletin.coutEmployeur)}</strong></div>
        <details className="simulation-detail-employeur">
          <summary>Détail des charges employeur</summary>
          <div style={{ ...S.label, margin: '12px 0 8px' }}>Côté employeur</div>
          <div style={S.ligne}>
            <span>Retraite 6,4 %</span><span>{f(bulletin.ventilation.retraite)}</span>
          </div>
          <div style={S.ligne}>
            <span>Prestations familiales 9 %</span><span>{f(bulletin.ventilation.prestationsFamiliales)}</span>
          </div>
          {(bulletin.ventilation.autres > 0
            && bulletin.ventilation.retraite === 0
            && bulletin.ventilation.prestationsFamiliales === 0) && (
            <div style={{ ...S.note, marginTop: 2, marginBottom: 8 }}>
              <Info size={12} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                Votre configuration ne détaille pas la CNSS patronale : elle est
                enregistrée en une seule ligne à 15,4 %, sans séparation entre
                retraite (6,4 %) et prestations familiales (9 %). Les deux postes
                ci-dessus sont donc à 0 F, et le montant réel apparaît en
                « CNSS patronale ». Le total, lui, est exact.
              </span>
            </div>
          )}
          <div style={S.ligne}>
            <span>
              Risques professionnels
              {bulletin.ventilation.risquesNonRenseigne && (
                <span style={{ color: '#c0392b', marginLeft: 6 }}>⛔ non renseigné</span>
              )}
            </span>
            <span>{bulletin.ventilation.risquesNonRenseigne ? '—' : f(bulletin.ventilation.risques)}</span>
          </div>
          <div style={S.ligne}><span>VPS</span><span>{f(bulletin.ventilation.vps)}</span></div>
          {bulletin.ventilation.amo > 0 && (
            <div style={S.ligne}><span>AMO — part employeur</span><span>{f(bulletin.ventilation.amo)}</span></div>
          )}
          {/* ⚠️ LA LIGNE QUI MANQUAIT, VUE À L'ÉCRAN LE 24/10/2026.
              La base réelle ne contient qu'UNE ligne patronale « CNSS » à
              15,4 % — la ventilation la classe en « autres ». Sans cette
              ligne, l'écran affichait Retraite 0 F, Prestations familiales 0 F,
              et sautait 38 500 F sur 250 000 F de salaire. Le total était
              juste, mais trois lignes sur cinq mentaient par omission. */}
          {bulletin.ventilation.autres > 0 && (
            <div style={S.ligne}>
              <span>CNSS patronale (ligne agrégée)</span>
              <span>{f(bulletin.ventilation.autres)}</span>
            </div>
          )}
        </details>

        {bulletin.ventilation.risquesNonRenseigne && (
          <div className="simulation-alerte simulation-alerte-erreur" style={{ ...S.bandeau, background: '#fdecea', border: '1px solid #f5b7b1', color: '#922b21', marginTop: 14 }}>
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              Le coût employeur est <strong>incomplet</strong> : il manque la cotisation
              de risques professionnels. Le montant affiché est donc un minimum.
            </span>
          </div>
        )}

        {bulletin.impot_a_verifier && bulletin.avertissement && (
          <div className="simulation-alerte simulation-alerte-attention" style={{ ...S.bandeau, background: '#fff5e6', border: '1px solid #f0c987', color: '#7a5200', marginTop: 10 }}>
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{bulletin.avertissement}</span>
          </div>
        )}
        </>}
      </div>

      {/* ── LES RÈGLES CHOISISSABLES ─────────────────────────────────── */}
      <div className="simulation-regles" style={S.carte}>
        <h3 style={S.titre}>Règles appliquées à cette simulation</h3>
        <p style={S.sousTitre}>
          Les variantes proposées au départ ne reflètent pas nécessairement les décisions enregistrées. Consultez le registre. L’écart est
          chiffré sur ce salaire. Un choix ne s’enregistre qu’en bas de l’écran.
        </p>
        {/* ⚠️ Une phrase de synthèse, parce que trois « aucune différence »
            alignées faisaient croire que le choix était sans conséquence. */}
        <p style={{ ...S.note, fontWeight: 600, marginTop: 4 }}>
          <Info size={12} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{resumeEcarts(ecarts)}</span>
        </p>

        {['its_tranches', 'its_base', 'vps_taux'].map(cle => {
          const variantes = ecarts[cle] || []
          // Le plus grand écart de la règle : c'est lui qui dit s'il faut
          // regarder. S'il est nul partout, la règle n'a pas d'enjeu ici.
          const enjeu = Math.max(
            0,
            ...variantes.filter(v => !v.actif && !v.indisponible)
              .map(v => Math.abs(cle === 'vps_taux' ? v.ecartCout || 0 : v.ecartIts || 0)),
          )
          return (
            <div key={cle} style={S.regle}>
              <div style={{ display: 'grid', gap: 6 }}>
                {variantes.map(v => (
                  <label
                    key={v.valeur}
                    style={{
                      ...S.puce,
                      justifyContent: 'space-between',
                      borderColor: v.actif ? '#c9a227' : undefined,
                      fontWeight: v.actif ? 600 : 400,
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <input
                        type="radio" name={`regle-${cle}`} value={v.valeur}
                        checked={v.actif}
                        onChange={() => choisir(cle, v.valeur)}
                      />
                      <span>{v.libelle}</span>
                      {v.etat === 'sourcee' && (
                        <span style={{ fontSize: 10, padding: '1px 5px', borderRadius: 4, background: '#e8f5e9', color: '#256e35' }}>
                          sourcé
                        </span>
                      )}
                      {v.etat === 'usage' && (
                        <span style={{ fontSize: 10, padding: '1px 5px', borderRadius: 4, background: '#fff5e6', color: '#7a5200' }}>
                          usage
                        </span>
                      )}
                    </span>
                    {/* ⚠️ L'ÉCART SOUS CHAQUE OPTION, PAS SOUS LA RÈGLE.
                        C'est ce qui manquait : l'utilisateur lisait « aucune
                        différence » sous la règle entière et croyait que rien
                        ne pouvait changer, alors que le VPS valait 5 000 F. */}
                    <span
                      style={{
                        fontSize: 11,
                        whiteSpace: 'nowrap',
                        color: v.actif ? 'var(--charte-texte)'
                          : v.indisponible ? 'var(--charte-douce)'
                          : (Math.abs(cle === 'vps_taux' ? v.ecartCout || 0 : v.ecartIts || 0) > 0 ? 'var(--charte-erreur)' : 'var(--charte-douce)'),
                        fontWeight: v.actif ? 700 : 600,
                      }}
                    >
                      {v.texte}
                    </span>
                  </label>
                ))}
              </div>
              <div style={S.note}>
                <Info size={12} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  {enjeu > 0
                    ? `Choisir ici change la paie de jusqu'à ${new Intl.NumberFormat('fr-FR').format(enjeu)} F à ce salaire. `
                      + (choix[cle]?.source || '')
                    : (choix[cle]?.source || '')}
                </span>
              </div>
            </div>
          )
        })}

        {/* L'AMO : présente, non désactivable. */}
        <div style={{ ...S.regle, borderBottom: 'none' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 13 }}>Assurance Maladie Obligatoire</strong>
            <span style={{ fontSize: 10, padding: '1px 5px', borderRadius: 4, background: '#e8eefc', color: '#2f4b8f' }}>
              due — non désactivable
            </span>
          </div>
          <div style={S.note}>
            <Info size={12} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              {amo && amoCalculeeDepuis(amo)
                ? `Prime connue : ${f(amoCalculeeDepuis(amo).part_employeur_mensuelle)} employeur · `
                  + `${f(amoCalculeeDepuis(amo).part_salariale_mensuelle)} salarié, par mois.`
                : 'Prime du contrat non renseignée. Décret 2025-672 : au moins 80 % à la charge '
                  + 'de l’employeur, le solde retenu à la source. 200 000 F d’amende par salarié non affilié.'}
            </span>
          </div>
        </div>
      </div>

      </div>
      {/* ── APPLIQUER : un geste distinct ────────────────────────────── */}
      <div className="simulation-appliquer" style={S.carte}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          {onClose && <button type="button" className="sim-action simulation-annuler" onClick={onClose} disabled={applicationEnCours}>Fermer</button>}
          <button
            type="button" className="paie-btn simulation-bouton-principal" aria-label="Appliquer ces règles aux prochaines paies" onClick={() => setConfirmerApplication(true)}
            disabled={applicationEnCours || bulletin.bloque}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
          >
            <ArrowRight size={15} />
            {applicationEnCours ? 'Enregistrement…' : 'Appliquer ces règles'}
          </button>
          <span className="simulation-pied-note">Aucun bulletin n’est créé ou recalculé. Seule la base ITS peut modifier les prochaines paies ; les autres choix sont tracés.</span>
        </div>

        {confirmerApplication && <div className="sim-confirmation" role="alert"><p>Confirmer l’enregistrement ? Seul le choix de base ITS peut modifier les prochaines paies ; les autres variantes sont tracées mais ne modifient pas leur calcul. Aucun bulletin remis ne sera recalculé. Vérifiez les sources et les écarts ci-dessus.</p><button type="button" className="sim-action" onClick={appliquer} disabled={applicationEnCours}>Confirmer l’application</button> <button type="button" className="sim-action" onClick={() => setConfirmerApplication(false)}>Annuler</button></div>}
        {messageApplique && (
          <div
            style={{
              ...S.bandeau,
              marginTop: 12,
              background: messageApplique.ok ? '#e8f5e9' : '#fdecea',
              border: `1px solid ${messageApplique.ok ? '#a5d6a7' : '#f5b7b1'}`,
              color: messageApplique.ok ? '#256e35' : '#922b21',
            }}
            role={messageApplique.ok ? 'status' : 'alert'}
          >
            {messageApplique.ok ? <Check size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              : <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />}
            <span>{messageApplique.texte}</span>
          </div>
        )}
      </div>
    </div>
  )
}
