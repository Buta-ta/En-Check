// src/components/TauxHeuresComplementaires.jsx
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 191 — LE TAUX DES HEURES COMPLÉMENTAIRES, SAISI AVEC SA PREUVE
// ═══════════════════════════════════════════════════════════════════════════
//
// CE QUE CET ÉCRAN NE FAIT PAS
//   Il ne propose PAS de taux par défaut. Le champ est VIDE, et le restera
//   tant que quelqu'un n'aura pas écrit une valeur, une source, un article et
//   une date. Les 10 % et 25 % sont français (L3123-29) : les pré-remplir
//   ferait payer à des salariés béninois une règle qui ne les concerne pas.
//
// ⚠️ ET IL DIT POURQUOI LE CHAMP EST VIDE.
//   Un champ vide sans explication se lit « le produit a oublié ». Le texte
//   sous le champ dit l'inverse : aucun texte national ne fixe ce taux, il
//   relève d'une convention de branche, et tant qu'il n'est pas saisi les
//   heures sont COMPTÉES et non VALORISÉES.
//
// ⚠️ LE REFUS EST DIT AVANT L'ENREGISTREMENT.
//   `validerTauxComplementaires` tourne à la frappe, pas au clic : l'employeur
//   voit ce qui manque pendant qu'il remplit, avec la même fonction qui garde
//   la base. Un refus qui n'arriverait qu'après l'aller-retour ferait perdre
//   la saisie.
// ═══════════════════════════════════════════════════════════════════════════

import { useMemo, useState } from 'react'
import { AlertTriangle, Check, Info } from 'lucide-react'
import { validerTauxComplementaires, NATURES_TAUX } from '../lib/tauxHeuresComplementaires'

const VIDE = {
  valeur: '',
  nature: NATURES_TAUX.CONVENTION,
  sourceReference: '',
  sourceNature: 'CONVENTION',
  sourcePreuve: 'LU',
  article: '',
  motif: '',
  dateEffet: '',
}

/**
 * @param {object} props
 * @param {object|null} props.tauxActuel
 *        la ligne applicable (`{ taux, nature, source_reference, article_cite,
 *        motif, date_effet }`), ou null.
 * @param {(saisie: object) => Promise<void>} [props.onEnregistrer]
 * @param {boolean} [props.desactive]
 */
export default function TauxHeuresComplementaires({
  tauxActuel = null,
  onEnregistrer = null,
  desactive = false,
}) {
  const [saisie, setSaisie] = useState(VIDE)
  /*  ⚖️ ROUND 192 (R7) — LA DATE DE LECTURE DU TEXTE.
      ⚠️ Elle n'est PAS décorative : c'est elle qui permet de dire, dans deux
         ans, que ce taux repose sur un texte que personne n'a rouvert. Sans
         elle, `source_lu_le` reste vide, et la valorisation répondra
         « âge inconnu » sur CHAQUE bulletin — un aveu, mais un aveu qu'on
         pouvait éviter en demandant la date une fois.
      ⚠️ Par défaut : le jour même. L'employeur qui saisit un taux vient de
         lire le texte — c'est le cas ordinaire. Il peut la changer. */
  const [luLe, setLuLe] = useState(() => new Date().toISOString().slice(0, 10))
  const [ouvert, setOuvert] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [message, setMessage] = useState('')

  const maj = (champ, valeur) => setSaisie((s) => ({ ...s, [champ]: valeur }))

  //  ⚠️ LA MÊME FONCTION QUE LE CALCUL ET QUE LA BASE. Trois validations
  //     écrites séparément finiraient par ne plus dire la même chose.
  const decision = useMemo(() => validerTauxComplementaires({
    valeur: saisie.valeur,
    nature: saisie.nature,
    source: saisie.sourceReference
      ? {
        reference: saisie.sourceReference,
        preuve: saisie.sourcePreuve,
        nature: saisie.sourceNature,
      }
      : null,
    article: saisie.article,
    motif: saisie.motif,
    dateEffet: saisie.dateEffet,
  }), [saisie])

  const enregistrer = async () => {
    if (!decision.ok || !onEnregistrer || envoi) return
    setEnvoi(true)
    setMessage('')
    try {
      await onEnregistrer({
        taux: decision.valeur,
        nature: saisie.nature,
        source_reference: saisie.sourceReference,
        source_nature: saisie.sourceNature,
        source_preuve: saisie.sourcePreuve,
        article_cite: saisie.article,
        motif: saisie.motif || null,
        date_effet: saisie.dateEffet,
        source_lu_le: luLe || null,
      })
      setMessage('Taux enregistré. Il s’appliquera à partir de la date indiquée.')
      setSaisie(VIDE)
      setOuvert(false)
    } catch (e) {
      //  ⚠️ Le message de la base est repris tel quel : il est déjà en
      //     français et dit précisément ce qui a été refusé.
      setMessage(e?.message || 'L’enregistrement a échoué.')
    } finally {
      setEnvoi(false)
    }
  }

  const renseigne = tauxActuel && tauxActuel.taux !== null && tauxActuel.taux !== undefined

  return (
    <div className="ot-rules-section">
      <h3>Heures complémentaires (temps partiel)</h3>

      {renseigne ? (
        <p className="ot-aide">
          Taux appliqué : <strong>{Number(tauxActuel.taux)} %</strong>
          {tauxActuel.source_reference ? ` — ${tauxActuel.source_reference}` : ''}
          {tauxActuel.article_cite ? `, ${tauxActuel.article_cite}` : ''}
          {tauxActuel.date_effet ? ` (depuis le ${String(tauxActuel.date_effet).slice(0, 10)})` : ''}.
        </p>
      ) : (
        /*  🔴 LA PHRASE QUI EMPÊCHE DE CROIRE À UN OUBLI. */
        <p className="ot-aide">
          <Info size={13} aria-hidden="true" /> Aucun taux n’est fixé : les heures
          complémentaires sont <strong>comptées et non valorisées</strong>. Aucun
          texte national béninois ne fixe leur majoration — elle relève de votre
          convention collective de branche, ou à défaut d’une décision de votre
          part. Le champ ci-dessous reste vide tant que personne ne l’a rempli :
          un taux pré-rempli serait un chiffre inventé.
        </p>
      )}

      {!ouvert ? (
        <p className="ot-aide">
          <button
            type="button"
            className="contrat-action"
            disabled={desactive}
            onClick={() => setOuvert(true)}
          >
            {renseigne ? 'Changer le taux' : 'Fixer un taux'}
          </button>
        </p>
      ) : (
        <>
          <div className="ot-rang">
            <div className="ot-champ">
              <label className="ot-etiquette" htmlFor="ot-hc-taux">Majoration (%)</label>
              <input
                id="ot-hc-taux"
                className="ot-champ-cadre"
                type="number"
                min="0"
                max="200"
                step="0.01"
                disabled={desactive || envoi}
                value={saisie.valeur}
                onChange={(e) => maj('valeur', e.target.value)}
                placeholder="à saisir"
              />
            </div>

            <div className="ot-champ">
              <label className="ot-etiquette" htmlFor="ot-hc-nature">Fondée sur</label>
              <select
                id="ot-hc-nature"
                className="ot-champ-cadre"
                disabled={desactive || envoi}
                value={saisie.nature}
                onChange={(e) => maj('nature', e.target.value)}
              >
                <option value={NATURES_TAUX.CONVENTION}>Une convention collective de branche</option>
                <option value={NATURES_TAUX.ENTREPRISE}>Une décision de l’entreprise</option>
              </select>
            </div>
          </div>

          <div className="ot-champ">
            <label className="ot-etiquette" htmlFor="ot-hc-source">
              {saisie.nature === NATURES_TAUX.CONVENTION ? 'Convention collective' : 'Décision'}
            </label>
            <input
              id="ot-hc-source"
              className="ot-champ-cadre"
              type="text"
              disabled={desactive || envoi}
              value={saisie.sourceReference}
              onChange={(e) => maj('sourceReference', e.target.value)}
              placeholder="référence exacte du texte"
            />
          </div>

          <div className="ot-rang">
            <div className="ot-champ">
              <label className="ot-etiquette" htmlFor="ot-hc-article">Article</label>
              <input
                id="ot-hc-article"
                className="ot-champ-cadre"
                type="text"
                disabled={desactive || envoi}
                value={saisie.article}
                onChange={(e) => maj('article', e.target.value)}
                placeholder="art. 66"
              />
            </div>

            <div className="ot-champ">
              <label className="ot-etiquette" htmlFor="ot-hc-preuve">Preuve</label>
              <select
                id="ot-hc-preuve"
                className="ot-champ-cadre"
                disabled={desactive || envoi}
                value={saisie.sourcePreuve}
                onChange={(e) => maj('sourcePreuve', e.target.value)}
              >
                <option value="LU">Texte lu</option>
                <option value="LU_PARTIELLEMENT">Lu partiellement</option>
                <option value="RESUME_SEULEMENT">Résumé seulement (refusé)</option>
                <option value="NON_LU">Non lu (refusé)</option>
              </select>
            </div>
          </div>

          <div className="ot-champ">
            <label className="ot-etiquette" htmlFor="ot-hc-lu-le">
              Texte lu le
            </label>
            <input
              id="ot-hc-lu-le"
              className="ot-champ-cadre"
              type="date"
              disabled={desactive || envoi}
              value={luLe}
              onChange={(e) => setLuLe(e.target.value)}
            />
            <span className="ot-aide">
              La date à laquelle ce texte a été lu. Elle permet de dire, plus
              tard, depuis quand personne ne l’a relu.
            </span>
          </div>

          <div className="ot-champ">
            <label className="ot-etiquette" htmlFor="ot-hc-date">Applicable à partir du</label>
            <input
              id="ot-hc-date"
              className="ot-champ-cadre"
              type="date"
              disabled={desactive || envoi}
              value={saisie.dateEffet}
              onChange={(e) => maj('dateEffet', e.target.value)}
            />
          </div>

          {saisie.nature === NATURES_TAUX.ENTREPRISE && (
            <div className="ot-champ">
              <label className="ot-etiquette" htmlFor="ot-hc-motif">Motif de la décision</label>
              <textarea
                id="ot-hc-motif"
                className="ot-champ-cadre"
                disabled={desactive || envoi}
                value={saisie.motif}
                onChange={(e) => maj('motif', e.target.value)}
                placeholder="pourquoi ce taux s’applique ici"
              />
            </div>
          )}

          {/*  ⚠️ LE VERDICT, À LA FRAPPE. */}
          {decision.ok ? (
            <p className="ot-aide">
              <Check size={13} aria-hidden="true" /> {decision.motif}
            </p>
          ) : (
            <p className="ot-aide">
              <AlertTriangle size={13} aria-hidden="true" /> {decision.motif}
            </p>
          )}

          <p className="ot-aide">
            <button
              type="button"
              className="contrat-action"
              disabled={!decision.ok || envoi || desactive || !onEnregistrer}
              onClick={enregistrer}
            >
              {envoi ? 'Enregistrement…' : 'Enregistrer le taux'}
            </button>{' '}
            <button
              type="button"
              className="contrat-action"
              disabled={envoi}
              onClick={() => { setOuvert(false); setSaisie(VIDE); setMessage('') }}
            >
              Annuler
            </button>
          </p>
        </>
      )}

      {message && <p className="ot-aide" role="status">{message}</p>}
    </div>
  )
}
