// ═══════════════════════════════════════════════════════════
// ⏱️ TEMPS DE TRAVAIL — contenu de la fenêtre « Mon entreprise »
// Deux réglages de pause, lus et écrits par les fonctions serveur existantes
// (`encheck_seuils_pause`, `encheck_seuil_ecrire`). Mise en page selon la
// maquette mockups/modale-temps-de-travail-mon-entreprise.png.
// ═══════════════════════════════════════════════════════════

import { useCallback, useEffect, useRef, useState } from 'react'
import { Clock, Hourglass, Info } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { invaliderCacheSeuils, validerSeuilsPause } from '../services/seuilsPointage'

export default function TempsDeTravailPanneau({ entrepriseId, onAnnuler }) {
  const demandeSeuils = useRef(0)
  //  `seuils` : ce que le serveur dit. `saisie` : ce que l'admin tape.
  //  Un champ vidé n'est pas une valeur à envoyer.
  const [seuilsErreur, setSeuilsErreur] = useState(null)
  const [saisie, setSaisie] = useState({ tolerance: '', max: '' })
  const [erreurSaisie, setErreurSaisie] = useState(null)
  const [enregistrement, setEnregistrement] = useState(false)
  const [enregistre, setEnregistre] = useState(false)

  const chargerSeuils = useCallback(async (entId) => {
    if (!entId) return
    const demande = ++demandeSeuils.current
    setSeuilsErreur(null)
    const { data, error } = await supabase.rpc('encheck_seuils_pause', { p_enterprise: entId })
    if (demande !== demandeSeuils.current) return
    if (error) {
      console.warn('[Temps de travail] seuils de pause indisponibles :', error.message)
      setSeuilsErreur('Les réglages ne peuvent pas être lus pour le moment.')
      return
    }
    const lu = data || {}
    setSaisie({
      tolerance: String(lu.tolerance_minutes ?? ''),
      max: String(lu.max_minutes ?? ''),
    })
    setErreurSaisie(null)
    setEnregistre(false)
  }, [])

  useEffect(() => {
    if (entrepriseId) chargerSeuils(entrepriseId)
  }, [entrepriseId, chargerSeuils])

  // Bornes d'abord, réseau ensuite. Le cache est invalidé après l'écriture.
  const enregistrer = async () => {
    if (!entrepriseId || enregistrement) return
    const verdict = validerSeuilsPause({
      toleranceMinutes: saisie.tolerance,
      maxMinutes: saisie.max,
    })
    if (!verdict.ok) {
      setErreurSaisie(verdict.erreur)
      setEnregistre(false)
      return
    }
    setErreurSaisie(null)
    setEnregistrement(true)
    try {
      const { error } = await supabase.rpc('encheck_seuil_ecrire', {
        p_enterprise: entrepriseId,
        p_tolerance: verdict.valeurs.toleranceMinutes,
        p_max: verdict.valeurs.maxMinutes,
      })
      if (error) {
        setErreurSaisie(error.message || 'L’enregistrement a été refusé.')
        setEnregistre(false)
        return
      }
      invaliderCacheSeuils(entrepriseId)
      setEnregistre(true)
      await chargerSeuils(entrepriseId)
    } catch (e) {
      setErreurSaisie(e.message || 'L’enregistrement a échoué.')
    } finally {
      setEnregistrement(false)
    }
  }

  return (
    <div className="tdt-corps">
      {seuilsErreur && <p className="tdt-erreur" role="alert">{seuilsErreur}</p>}

      <div className="tdt-cartes">
        <div className="tdt-carte">
          <div className="tdt-carte-titre">
            <Clock size={20} aria-hidden="true" />
            <label htmlFor="cp-seuil-tolerance">Tolérance de dépassement</label>
          </div>
          <div className="tdt-valeur">
            <input
              id="cp-seuil-tolerance"
              type="number"
              inputMode="numeric"
              min="0"
              value={saisie.tolerance}
              onChange={(e) => { setSaisie((s) => ({ ...s, tolerance: e.target.value })); setEnregistre(false) }}
              aria-describedby="cp-seuil-tol-aide cp-seuil-erreur"
            />
            <span>min</span>
          </div>
          <p id="cp-seuil-tol-aide" className="tdt-carte-aide">
            Une pause peut dépasser son créneau de {saisie.tolerance || '…'} min avant d’être signalée.
          </p>
        </div>

        <div className="tdt-carte">
          <div className="tdt-carte-titre">
            <Hourglass size={20} aria-hidden="true" />
            <label htmlFor="cp-seuil-max">Durée maximale d’une pause</label>
          </div>
          <div className="tdt-valeur">
            <input
              id="cp-seuil-max"
              type="number"
              inputMode="numeric"
              min="0"
              value={saisie.max}
              onChange={(e) => { setSaisie((s) => ({ ...s, max: e.target.value })); setEnregistre(false) }}
              aria-describedby="cp-seuil-max-aide cp-seuil-erreur"
            />
            <span>min</span>
          </div>
          <p id="cp-seuil-max-aide" className="tdt-carte-aide">
            Au-delà, la pause est marquée très longue et le manager est prévenu.
          </p>
        </div>
      </div>

      <p id="cp-seuil-erreur" className="tdt-erreur" role="alert" hidden={!erreurSaisie}>
        {erreurSaisie}
      </p>

      <p className="tdt-info">
        <Info size={16} aria-hidden="true" />
        <span>Sans planning, seule la durée maximale s’applique.</span>
      </p>

      <div className="tdt-actions">
        <button type="button" className="tdt-annuler" onClick={onAnnuler}>Annuler</button>
        <button
          type="button"
          className="tdt-enregistrer"
          onClick={enregistrer}
          disabled={enregistrement || !entrepriseId}
        >
          {enregistrement ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </div>
      {enregistre && <p className="tdt-ok" role="status">Enregistré.</p>}
    </div>
  )
}
