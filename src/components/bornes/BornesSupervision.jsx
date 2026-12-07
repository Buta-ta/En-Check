// ═══════════════════════════════════════════════════════════════════════════
// 📟 SUPERVISION DES BORNES — une ligne par tablette, ce que le serveur dit
//
// Ce panneau répond au brief de l'app de pointage, mot pour mot :
//   · une ligne par tablette : identifiant, état, en ligne, version,
//     batterie, dernière synchro, fin de bail ;
//   · les alertes en tête : pastille orange « Bail expire dans moins de
//     24 h », rouge « Bail expiré » ;
//   · aucune donnée supposée : un champ vide s'écrit « non vérifiée » ou
//     « non rapportée » ;
//   · « En ligne » vient du serveur, jamais d'un calcul local ;
//   · aucun secret, aucune empreinte de jeton n'est lue ni affichée.
//
// ⚠️ IL LIT, IL N'ÉCRIT PAS. La gestion du parc (créer, révoquer, renouveler,
// supprimer) vit dans l'écran super-admin « Bornes de pointage autorisées »,
// avec la double authentification. Ce panneau-ci s'ouvre à l'administrateur
// d'entreprise, et le serveur revérifie ses droits à chaque lecture.
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useState } from 'react'
import { RefreshCw, Smartphone, BatteryMedium, ShieldAlert, Clock } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import {
  alertesDesBornes,
  bornesDeLaReponse,
  SEUIL_EN_LIGNE_MIN,
} from '../../services/bornesSupervision'

/** « 07/12/2026 à 11 h 07 » — la forme lue par un patron, pas un ISO. */
function dateHeure(date) {
  if (!date) return null
  const jour = date.toLocaleDateString('fr-FR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
  })
  const heure = date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  return `${jour} à ${heure.replace(':', ' h ')}`
}

/** « dans 3 j », « dans 5 h », « depuis 2 h » — sans jamais arrondir à zéro. */
function delai(ms) {
  const minutes = Math.round(Math.abs(ms) / 60000)
  if (minutes < 60) return `${minutes} min`
  const heures = Math.round(minutes / 60)
  if (heures < 48) return `${heures} h`
  return `${Math.round(heures / 24)} j`
}

export default function BornesSupervision({ enterpriseId, enterpriseNom = '' }) {
  const [lignes, setLignes] = useState(null)
  const [etatLecture, setEtatLecture] = useState('attente') // attente | ok | erreur
  const [chargement, setChargement] = useState(false)

  const lire = useCallback(async () => {
    if (!enterpriseId) {
      setLignes(null)
      setEtatLecture('sans_entreprise')
      return
    }
    setChargement(true)
    try {
      const { data, error } = await supabase.rpc('encheck_bornes_etat', {
        p_enterprise_id: enterpriseId,
      })
      if (error) throw error
      const lues = bornesDeLaReponse(data)
      if (!lues) throw new Error('réponse illisible')
      setLignes(lues)
      setEtatLecture('ok')
    } catch {
      //  ⚠️ Une lecture en panne ne doit pas se déguiser en « aucune borne » :
      //  ce sont deux informations opposées, et la seconde rassure à tort.
      setLignes(null)
      setEtatLecture('erreur')
    } finally {
      setChargement(false)
    }
  }, [enterpriseId])

  useEffect(() => { lire() }, [lire])

  const alertes = alertesDesBornes(lignes || [])
  const enLigne = (lignes || []).filter((l) => l.enLigne).length

  return (
    <section className="cp-bornes" aria-labelledby="cp-bornes-titre">
      <header className="cp-bornes-tete">
        <div>
          <p className="cp-eyebrow">Le parc de tablettes</p>
          <h3 className="cp-bornes-titre" id="cp-bornes-titre">
            Supervision des bornes
            {enterpriseNom ? <span className="cp-bornes-ent"> · {enterpriseNom}</span> : null}
          </h3>
          <p className="cp-bornes-sous-titre">
            Ce que chaque tablette a rapporté au serveur. « En ligne » signifie une
            manifestation de moins de {SEUIL_EN_LIGNE_MIN} minutes — un seuil décidé
            par le serveur, pas par cet écran.
          </p>
        </div>
        <button
          type="button"
          className="cp-bouton-creux"
          onClick={lire}
          disabled={chargement || !enterpriseId}
        >
          <RefreshCw
            size={13}
            aria-hidden="true"
            className={chargement ? 'cp-tourne' : undefined}
          />
          Actualiser
        </button>
      </header>

      {/* ── LES ALERTES, EN TÊTE, AVANT TOUT LE RESTE ─────────────── */}
      {alertes.length > 0 && (
        <ul className="cp-bornes-alertes" aria-label="Alertes sur les bornes">
          {alertes.map((alerte) => (
            <li
              key={alerte.cle}
              className={`cp-borne-alerte cp-borne-alerte--${alerte.ton}`}
            >
              <ShieldAlert size={14} aria-hidden="true" />
              <strong>{alerte.libelle}</strong>
              <span>
                {alerte.nombre} borne{alerte.nombre > 1 ? 's' : ''}
                {alerte.appareils.length > 0 ? ` : ${alerte.appareils.join(', ')}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}

      {etatLecture === 'sans_entreprise' && (
        <p className="cp-note">
          Aucune entreprise n’est sélectionnée : les bornes ne peuvent pas être lues.
        </p>
      )}

      {etatLecture === 'erreur' && (
        <p className="cp-bornes-erreur" role="status">
          La liste des bornes n’a pas pu être lue. Ce n’est pas « aucune borne » :
          c’est une lecture impossible. Vérifiez la session et réessayez.
        </p>
      )}

      {etatLecture === 'ok' && lignes.length === 0 && (
        <p className="cp-note">
          Aucune borne autorisée pour cette entreprise pour l’instant. Une tablette
          n’apparaît ici qu’après son autorisation.
        </p>
      )}

      {etatLecture === 'ok' && lignes.length > 0 && (
        <>
          <p className="cp-bornes-compte">
            {lignes.length} borne{lignes.length > 1 ? 's' : ''} ·{' '}
            <strong>{enLigne}</strong> en ligne
          </p>

          <div className="cp-bornes-tableau-cadre">
            <table className="cp-bornes-tableau">
              <caption className="cp-bornes-legende">
                Une ligne par tablette. Les données vides sont écrites « non vérifiée »
                ou « non rapportée » : elles n’ont jamais été reçues, ce qui n’est pas
                la même chose qu’une valeur à zéro.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Tablette</th>
                  <th scope="col">État</th>
                  <th scope="col">En ligne</th>
                  <th scope="col">Version</th>
                  <th scope="col">Batterie</th>
                  <th scope="col">Dernière synchro</th>
                  <th scope="col">Fin de bail</th>
                </tr>
              </thead>
              <tbody>
                {lignes.map((ligne, index) => (
                  <tr
                    key={ligne.deviceId || `borne-${index}`}
                    data-etat={ligne.etat}
                  >
                    <td className="cp-borne-device">
                      <Smartphone size={13} aria-hidden="true" />
                      <strong>{ligne.deviceId || 'Identifiant non renseigné'}</strong>
                    </td>

                    <td>
                      {/*  La couleur ne parle jamais seule : le mot est là,
                          et chaque état a sa forme de pastille. */}
                      <span className={`cp-borne-etat cp-borne-etat--${ligne.etat}`}>
                        {ligne.etatMot}
                      </span>
                    </td>

                    <td>
                      {/*  Trois mots, pas deux : une borne qui n'a JAMAIS parlé
                          n'est pas une borne tombée. « Muette » envoie vers
                          l'installation ; « hors ligne » vers le réseau. */}
                      <span
                        className={`cp-borne-ligne cp-borne-ligne--${
                          ligne.enLigne
                            ? 'en-ligne'
                            : ligne.dejaParle
                              ? 'hors-ligne'
                              : 'muette'
                        }`}
                        title={ligne.presenceNote || undefined}
                      >
                        <i aria-hidden="true" />
                        {ligne.presenceMot}
                      </span>
                    </td>

                    <td data-vide={ligne.version ? undefined : 'oui'}>
                      {ligne.version || 'non rapportée'}
                    </td>

                    <td data-vide={ligne.batterie === null ? 'oui' : undefined}>
                      {ligne.batterie === null ? (
                        'non vérifiée'
                      ) : (
                        <span className="cp-borne-batterie">
                          <BatteryMedium size={12} aria-hidden="true" />
                          {ligne.batterieMot}
                        </span>
                      )}
                    </td>

                    <td data-vide={ligne.derniereSynchro ? undefined : 'oui'}>
                      {ligne.derniereSynchro
                        ? dateHeure(ligne.derniereSynchro)
                        : 'jamais rapportée'}
                    </td>

                    <td>
                      {ligne.finDuBailInconnue ? (
                        <span data-vide="oui">date illisible</span>
                      ) : !ligne.finDuBail ? (
                        <span data-vide="oui">non renseignée</span>
                      ) : (
                        <span className="cp-borne-bail">
                          <Clock size={11} aria-hidden="true" />
                          {dateHeure(ligne.finDuBail)}
                          {ligne.expiree && (
                            <em className="cp-borne-bail-note">
                              dépassé de {delai(Date.now() - ligne.finDuBail.getTime())}
                            </em>
                          )}
                          {ligne.bailBientotFini && (
                            <em className="cp-borne-bail-note cp-borne-bail-note--proche">
                              dans {delai(ligne.finDuBail.getTime() - Date.now())}
                            </em>
                          )}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/*  Ce que cet écran ne fait pas, dit à l'endroit où on se le demande. */}
      <p className="cp-note">
        Cet écran lit seulement. Pour autoriser, révoquer, renouveler le secret ou
        supprimer une borne, passez par l’écran super-admin des bornes : ces gestes
        demandent une double authentification. Aucun secret ni empreinte de jeton
        n’est affiché ici.
      </p>
    </section>
  )
}
