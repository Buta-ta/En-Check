/**
 * COUVERTURE AMO DES SALARIÉS — l'écran de saisie côté employeur
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * POURQUOI CET ÉCRAN EXISTE
 * -------------------------
 * Le service `enregistrerAmo` était écrit, testé… et branché sur RIEN. La
 * couverture AMO ne pouvait être créée que par une requête SQL à la main.
 * Conséquence mesurée sur la base réelle : 16 salariés, 0 couverture, donc
 * 0 F de cotisation et une exposition de 3 200 000 F au titre de l'article 25
 * du décret 2025-672. Un service que personne ne peut appeler n'est pas une
 * fonctionnalité.
 *
 * ⚠️ CE QUE L'ÉCRAN REFUSE DE FAIRE
 *
 *   1. INVENTER UNE PRIME. `prime_annuelle` reste vide si l'employeur ne la
 *      connaît pas. Le tarif de référence (16 000 F/an par adulte) n'est
 *      qu'un ordre de grandeur : l'appliquer d'office annoncerait une
 *      retenue que personne n'a signée. L'écran le PROPOSE, en le nommant,
 *      et n'écrit que ce qui a été coché.
 *
 *   2. MASQUER UN MANQUEMENT. « Aucune couverture » et « montant non
 *      renseigné » ne s'affichent pas pareil : le premier est une obligation
 *      non honorée, le second un champ vide. Confondre les deux, c'est soit
 *      crier au scandale, soit laisser croire qu'on est en règle.
 *
 *   3. ENREGISTRER SANS DIRE CE QUE ÇA CHANGE. Sous les champs, l'effet est
 *      chiffré en francs par mois : c'est ce que le salarié verra sur son net
 *      et ce que l'employeur paiera.
 */

import { useState, useEffect, useMemo, useCallback } from 'react'
import {
  ShieldCheck, AlertTriangle, HeartHandshake, Save, Loader2,
  CheckCircle2, Info, RefreshCw,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { enregistrerAmo, lireAmo } from '../services/simulateurPaieService'
import {
  ETATS_AMO, lireEtatAmo, partager, resumerCouverture,
} from '../utils/couvertureAmoEmployeur'
import { useTheme } from '../contexts/ThemeContext'
import { palettePaie } from '../styles/paieTheme'

/** Le tarif de référence, pour mémoire seulement. Jamais appliqué d'office. */
const TARIF_REFERENCE_ADULTE = 16000
const TARIF_REFERENCE_ENFANT = 9000
const AMENDE_PAR_SALARIE = 200000

const euro = (n) => `${Math.round(Number(n) || 0).toLocaleString('fr-FR')} F`

export default function CouvertureAmoEmployeur({ entrepriseId, devise = 'FCFA' }) {
  const { darkMode } = useTheme()
  const P = palettePaie(darkMode)

  const [salaries, setSalaries] = useState([])
  const [amoParSalarie, setAmoParSalarie] = useState({})
  const [chargement, setChargement] = useState(true)
  const [erreur, setErreur] = useState(null)
  const [selection, setSelection] = useState(null)
  const [enregistrement, setEnregistrement] = useState(false)
  const [message, setMessage] = useState(null)

  // ── Le formulaire. Tout est en CHAÎNE : un champ vide n'est pas un zéro.
  const [form, setForm] = useState({
    organisme: '',
    prime_annuelle: '',
    part_employeur_pct: '80',
    nb_ayants_droit: '0',
    police_reference: '',
    date_effet: '',
  })
  const [utiliserTarif, setUtiliserTarif] = useState(false)

  const charger = useCallback(async () => {
    if (!entrepriseId) return
    setChargement(true)
    setErreur(null)
    try {
      const { data: employes, error: errEmp } = await supabase
        .from('employees')
        .select('id, first_name, last_name, matricule, is_active')
        .eq('enterprise_id', entrepriseId)
        .eq('is_active', true)
        .order('last_name')

      if (errEmp) throw new Error(`Salariés illisibles : ${errEmp.message}`)

      const { data: lignes, error: errAmo } = await supabase
        .from('employee_amo')
        .select('employee_id, prime_annuelle, part_employeur_pct, nb_ayants_droit, organisme, police_reference, date_effet')

      if (errAmo) throw new Error(`Couvertures illisibles : ${errAmo.message}`)

      // On ne garde que les lignes des salariés de CETTE entreprise : la
      // requête ci-dessus ne filtre pas (pas de colonne enterprise_id), et
      // une jointure côté client évite d'afficher la prime d'un voisin.
      const idsValides = new Set((employes || []).map(e => e.id))
      const parSalarie = {}
      for (const ligne of lignes || []) {
        if (idsValides.has(ligne.employee_id)) parSalarie[ligne.employee_id] = ligne
      }

      setSalaries(employes || [])
      setAmoParSalarie(parSalarie)
      setSelection(prev => prev || employes?.[0]?.id || null)
    } catch (e) {
      setErreur(e?.message || 'Lecture impossible')
    } finally {
      setChargement(false)
    }
  }, [entrepriseId])

  useEffect(() => { charger() }, [charger])

  // Le formulaire suit le salarié sélectionné.
  useEffect(() => {
    if (!selection) return
    const ligne = amoParSalarie[selection] || null
    setForm({
      organisme: ligne?.organisme || '',
      prime_annuelle: ligne?.prime_annuelle == null ? '' : String(ligne.prime_annuelle),
      part_employeur_pct: String(ligne?.part_employeur_pct ?? 80),
      nb_ayants_droit: String(ligne?.nb_ayants_droit ?? 0),
      police_reference: ligne?.police_reference || '',
      date_effet: ligne?.date_effet || '',
    })
    setUtiliserTarif(false)
    setMessage(null)
  }, [selection, amoParSalarie])

  const salarie = salaries.find(e => e.id === selection) || null
  const ligneActuelle = selection ? amoParSalarie[selection] || null : null
  const etatActuel = lireEtatAmo(ligneActuelle)

  const resume = useMemo(
    () => resumerCouverture(salaries.map(e => ({ id: e.id, amo: amoParSalarie[e.id] || null })), AMENDE_PAR_SALARIE),
    [salaries, amoParSalarie],
  )

  // Ce que produirait la valeur du formulaire, avant d'enregistrer.
  const apercu = useMemo(() => {
    const prime = form.prime_annuelle === '' ? null : Number(form.prime_annuelle)
    if (prime === null || !Number.isFinite(prime) || prime <= 0) return null
    return partager(prime, Number(form.part_employeur_pct))
  }, [form.prime_annuelle, form.part_employeur_pct])

  /** Le tarif de référence proposé : adultes = le salarié lui-même, pas ses ayants droit. */
  const tarifPropose = useMemo(() => {
    const ayants = Number(form.nb_ayants_droit) || 0
    return TARIF_REFERENCE_ADULTE + ayants * TARIF_REFERENCE_ENFANT
  }, [form.nb_ayants_droit])

  async function enregistrer() {
    if (!selection) return
    setEnregistrement(true)
    setMessage(null)
    try {
      const prime = form.prime_annuelle === '' ? null : Number(form.prime_annuelle)
      await enregistrerAmo(selection, {
        organisme: form.organisme || null,
        prime_annuelle: prime,
        part_employeur_pct: Number(form.part_employeur_pct),
        nb_ayants_droit: Number(form.nb_ayants_droit) || 0,
        police_reference: form.police_reference || null,
        date_effet: form.date_effet || null,
      })
      // On relit : c'est la base qui fait foi, pas ce qu'on croit avoir écrit.
      const relu = await lireAmo(selection)
      setAmoParSalarie(prev => ({ ...prev, [selection]: relu }))
      setMessage({ ton: 'ok', texte: 'Couverture enregistrée. Elle est visible par le salarié dans « Ma couverture AMO ».' })
    } catch (e) {
      setMessage({ ton: 'erreur', texte: e?.message || 'Enregistrement refusé' })
    } finally {
      setEnregistrement(false)
    }
  }

  const styles = {
    carte: {
      background: P.surface, border: `1px solid ${P.bordure}`,
      borderRadius: 14, padding: 16, marginBottom: 12,
    },
    titre: { margin: 0, fontSize: 15, color: P.texte, fontWeight: 700 },
    sous: { margin: '4px 0 0', fontSize: 12, color: P.texte2, lineHeight: 1.55 },
    label: { display: 'block', fontSize: 12, fontWeight: 600, color: P.texte, marginBottom: 4 },
    input: {
      width: '100%', padding: '9px 11px', borderRadius: 9,
      border: `1px solid ${P.bordure}`, background: P.surface2,
      color: P.texte, fontSize: 13, boxSizing: 'border-box',
    },
    aide: { margin: '4px 0 0', fontSize: 11, color: P.texte2, lineHeight: 1.5 },
    grille: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 },
  }

  if (chargement) {
    return (
      <div style={{ padding: 24, color: P.texte2, fontSize: 13 }}>
        <Loader2 size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
        Lecture des couvertures AMO…
      </div>
    )
  }

  if (erreur) {
    return (
      <div
        role="alert"
        style={{ padding: 16, borderRadius: 12, background: P.rouge11, border: `1px solid ${P.rouge3}`, color: P.rouge, fontSize: 13 }}
      >
        <AlertTriangle size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
        {erreur}
        <button
          onClick={charger}
          style={{ marginLeft: 10, padding: '5px 10px', borderRadius: 8, border: `1px solid ${P.rouge3}`, background: 'transparent', color: P.rouge, cursor: 'pointer', fontSize: 12 }}
        >
          <RefreshCw size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />Réessayer
        </button>
      </div>
    )
  }

  return (
    <div>
      {/* ── EN-TÊTE ─────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <ShieldCheck size={16} color={P.vert} />
        <h3 style={styles.titre}>Couverture AMO des salariés</h3>
      </div>
      <p style={styles.sous}>
        Décret 2025-672. Chaque salarié est couvert sans seuil d'effectif ; l'employeur
        paie au moins 80 % de la prime, le reste est retenu sur le salaire. Sans
        couverture enregistrée, l'amende est de {euro(AMENDE_PAR_SALARIE)} par salarié.
      </p>

      {/* ── LE RÉSUMÉ : CE QUI RESTE À FAIRE ────────────────────────── */}
      <div
        style={{
          ...styles.carte,
          marginTop: 14,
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
            <span style={{ fontSize: 13, color: P.ambre }}>
              {resume.montantInconnu} couverture{resume.montantInconnu > 1 ? 's' : ''} sans montant
            </span>
          )}
          {resume.sansCouverture > 0 && (
            <span style={{ fontSize: 13, color: P.rouge, fontWeight: 600 }}>
              {resume.sansCouverture} sans couverture → {euro(resume.expositionAmendes)} d'exposition
            </span>
          )}
        </div>
        {resume.couverts > 0 && (
          <p style={{ ...styles.aide, marginTop: 8 }}>
            Cotisation mensuelle des salariés couverts : {euro(resume.totalPartPatronale)} employeur
            {' · '}{euro(resume.totalPartSalariale)} retenus aux salariés.
          </p>
        )}
      </div>

      {salaries.length === 0 ? (
        <p style={styles.sous}>Aucun salarié actif dans cette entreprise.</p>
      ) : (
        <div style={{ ...styles.carte, marginTop: 12 }}>
          {/* ── LE SALARIÉ ──────────────────────────────────────────── */}
          <div style={{ ...styles.grille, marginBottom: 14 }}>
            <div style={{ gridColumn: '1 / -1' }}>
              <label style={styles.label} htmlFor="amo-salarie">Salarié</label>
              <select
                id="amo-salarie"
                value={selection || ''}
                onChange={e => setSelection(e.target.value)}
                style={styles.input}
              >
                {salaries.map(e => {
                  const etat = lireEtatAmo(amoParSalarie[e.id] || null)
                  const marque = etat.etat === ETATS_AMO.AUCUNE
                    ? '⚠ sans couverture'
                    : etat.etat === ETATS_AMO.MONTANT_INCONNU
                      ? '· montant à saisir'
                      : '✓ couvert'
                  return (
                    <option key={e.id} value={e.id}>
                      {e.last_name} {e.first_name} ({e.matricule}) — {marque}
                    </option>
                  )
                })}
              </select>
              {salarie && (
                <p style={styles.aide}>
                  {etatActuel.etat === ETATS_AMO.AUCUNE && (
                    <span style={{ color: P.rouge }}>
                      Aucune couverture enregistrée : l'obligation n'est pas honorée pour ce salarié.
                    </span>
                  )}
                  {etatActuel.etat === ETATS_AMO.MONTANT_INCONNU && (
                    <span style={{ color: P.ambre }}>
                      Couverture déclarée, mais le montant de la prime manque. Le salarié voit
                      « montant non renseigné » — il n'est pas traité comme non couvert.
                    </span>
                  )}
                  {etatActuel.etat === ETATS_AMO.COUVERT && (
                    <span style={{ color: P.vert }}>
                      Couvert : {euro(etatActuel.part_employeur)} employeur et {euro(etatActuel.part_salariale)} salarié, par mois.
                    </span>
                  )}
                </p>
              )}
            </div>

            {/* ── LA PRIME ──────────────────────────────────────────── */}
            <div style={{ gridColumn: '1 / -1' }}>
              <label style={styles.label} htmlFor="amo-prime">Prime annuelle réelle ({devise})</label>
              <input
                id="amo-prime"
                type="number"
                min="0"
                step="1"
                placeholder="Laisser vide si inconnue"
                value={form.prime_annuelle}
                onChange={e => setForm(f => ({ ...f, prime_annuelle: e.target.value }))}
                style={styles.input}
              />
              <p style={styles.aide}>
                C'est le prix de votre contrat, pas un barème. Laissée vide, elle s'affiche
                « montant non renseigné » et <strong>aucune cotisation n'est appliquée</strong> —
                on n'invente pas une retenue.
              </p>

              {/* Le tarif de référence est PROPOSÉ, nommé, jamais appliqué seul. */}
              {form.prime_annuelle === '' && (
                <div
                  style={{
                    marginTop: 8, padding: '10px 12px', borderRadius: 9,
                    background: P.surface2, border: `1px dashed ${P.bordure}`,
                  }}
                >
                  <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, color: P.texte, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={utiliserTarif}
                      onChange={e => {
                        const coche = e.target.checked
                        setUtiliserTarif(coche)
                        if (coche) setForm(f => ({ ...f, prime_annuelle: String(tarifPropose) }))
                      }}
                      style={{ marginTop: 2 }}
                    />
                    <span>
                      Utiliser le <strong>tarif de référence</strong> : {euro(TARIF_REFERENCE_ADULTE)} pour
                      le salarié
                      {Number(form.nb_ayants_droit) > 0 && ` + ${form.nb_ayants_droit} × ${euro(TARIF_REFERENCE_ENFANT)} par ayant droit`}
                      {' '}= <strong>{euro(tarifPropose)}</strong> par an.
                      <br />
                      <span style={{ color: P.texte2 }}>
                        C'est un ordre de grandeur de contrat collectif, pas un montant dû.
                        Ne le cochez que si votre police ne dit rien de précis.
                      </span>
                    </span>
                  </label>
                </div>
              )}
            </div>

            <div>
              <label style={styles.label} htmlFor="amo-pct">Part employeur (%)</label>
              <input
                id="amo-pct"
                type="number"
                min="80"
                max="100"
                step="0.5"
                value={form.part_employeur_pct}
                onChange={e => setForm(f => ({ ...f, part_employeur_pct: e.target.value }))}
                style={styles.input}
              />
              <p style={styles.aide}>Plancher légal : 80 % (art. 10). Jamais moins.</p>
            </div>

            <div>
              <label style={styles.label} htmlFor="amo-ayants">Ayants droit</label>
              <input
                id="amo-ayants"
                type="number"
                min="0"
                max="5"
                step="1"
                value={form.nb_ayants_droit}
                onChange={e => setForm(f => ({ ...f, nb_ayants_droit: e.target.value }))}
                style={styles.input}
              />
              <p style={styles.aide}>Enfants / conjoint rattachés à la police.</p>
            </div>

            <div>
              <label style={styles.label} htmlFor="amo-organisme">Organisme assureur</label>
              <input
                id="amo-organisme"
                type="text"
                placeholder="Ex. NSIA, SUNU…"
                value={form.organisme}
                onChange={e => setForm(f => ({ ...f, organisme: e.target.value }))}
                style={styles.input}
              />
            </div>

            <div>
              <label style={styles.label} htmlFor="amo-police">Référence de police</label>
              <input
                id="amo-police"
                type="text"
                placeholder="N° du contrat collectif"
                value={form.police_reference}
                onChange={e => setForm(f => ({ ...f, police_reference: e.target.value }))}
                style={styles.input}
              />
            </div>

            <div>
              <label style={styles.label} htmlFor="amo-date">Date d'effet</label>
              <input
                id="amo-date"
                type="date"
                value={form.date_effet}
                onChange={e => setForm(f => ({ ...f, date_effet: e.target.value }))}
                style={styles.input}
              />
              <p style={styles.aide}>
                ⚠️ La date est <strong>enregistrée mais pas encore appliquée</strong> aux calculs :
                aucune règle de date n'a été tranchée. Une couverture datée de janvier 2027
                compterait dès aujourd'hui dans un bulletin.
              </p>
            </div>
          </div>

          {/* ── CE QUE ÇA CHANGE, EN FRANCS ─────────────────────────── */}
          {apercu && (
            <div
              style={{
                padding: '11px 13px', borderRadius: 10, marginBottom: 12,
                background: P.surface2, border: `1px solid ${P.vert3}`,
              }}
            >
              <p style={{ margin: 0, fontSize: 12, color: P.texte, lineHeight: 1.6 }}>
                <strong>Aperçu :</strong> sur {euro(apercu.mensuelle)} par mois, l'employeur paie{' '}
                <strong>{euro(apercu.part_employeur)}</strong> et retient{' '}
                <strong>{euro(apercu.part_salariale)}</strong> au salarié.
                <span style={{ color: P.texte2 }}>
                  {' '}Soit {euro(apercu.part_employeur * 12)} et {euro(apercu.part_salariale * 12)} par an.
                </span>
              </p>
            </div>
          )}

          {message && (
            <p
              role={message.ton === 'erreur' ? 'alert' : 'status'}
              style={{
                margin: '0 0 10px', fontSize: 12, lineHeight: 1.5,
                color: message.ton === 'erreur' ? P.rouge : P.vert,
              }}
            >
              {message.ton === 'erreur' ? <AlertTriangle size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} /> : <CheckCircle2 size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />}
              {message.texte}
            </p>
          )}

          <button
            onClick={enregistrer}
            disabled={enregistrement || !selection}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 7,
              padding: '9px 16px', borderRadius: 9, border: 'none',
              background: enregistrement ? P.texte2 : P.vert, color: '#fff',
              fontSize: 13, fontWeight: 600, cursor: enregistrement ? 'wait' : 'pointer',
            }}
          >
            {enregistrement ? <Loader2 size={14} /> : <Save size={14} />}
            {enregistrement ? 'Enregistrement…' : 'Enregistrer la couverture'}
          </button>

          <p style={{ ...styles.aide, marginTop: 10 }}>
            <Info size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            Enregistrer ne remplace pas la déclaration à la CNSS (art. 23). Cet écran tient
            le registre de vos polices ; la déclaration reste à faire.
          </p>
        </div>
      )}
    </div>
  )
}
