// src/components/ControleIndisponible.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 🧭 « DÉPASSEMENT PAS ENCORE VÉRIFIÉ » — une ligne, pas une alerte
//
// G7 / V-B3. La carte d'alerte reste muette quand aucun seuil n'a été choisi
// (décision du 24/10/2026 : pas d'alerte sur une règle que personne n'a posée).
// Mais ce silence, à côté d'heures qui s'affichent, se lit comme « tout va
// bien ». Ce composant dit l'inverse, sans crier.
//
// ═══════════════════════════════════════════════════════════════════════════
//  CE QUI A CHANGÉ LE 13/12/2026 — et pourquoi
//
//  Avant : « CONTRÔLE INDISPONIBLE » suivi d'un paragraphe de six lignes qui
//  énumérait quatre semaines dans la même phrase.
//
//  Le retour du responsable : « je ne comprends même pas de quoi il s'agit,
//  le titre ne me parle pas ».
//
//  Il avait raison sur les deux points, et ce n'était pas une affaire de goût :
//    · « contrôle » est un mot de l'intérieur. Un responsable ne « contrôle »
//      pas des semaines ; il surveille des heures supplémentaires ;
//    · un paragraphe qu'on ne peut pas lire en trois secondes ne sera pas lu.
//      Or la phrase la plus utile — « rien à vérifier » — y était en dernier.
//
//  Désormais, trois étages, chacun pour un lecteur différent :
//    1. le TITRE dit l'objet et l'état  → « Dépassement pas encore vérifié »
//    2. le RÉSUMÉ dit s'il y a une action → « 3 semaines pas encore commencées »
//    3. le DÉTAIL (replié) dit les dates et l'échéance du verdict.
//
//  ⚠️ CE QU'IL N'EST TOUJOURS PAS
//    · PAS une alerte : pas de rouge, pas d'icône d'avertissement, aucune
//      urgence inventée. C'est un état de connaissance, pas un incident ;
//    · PAS une conformité déguisée : il ne dit jamais « conforme ».
//
//  ⚠️ Il rend `null` quand le contrôle A été fait : la carte d'alerte prend
//     alors le relais, et deux messages se contrediraient.
// ═══════════════════════════════════════════════════════════════════════════

import { CircleDashed } from 'lucide-react'
import {
  ETIQUETTE_INDISPONIBLE,
  pourquoiControleIndisponible,
} from '../lib/controleDisponible'
import EnSavoirPlus from './EnSavoirPlus'

export default function ControleIndisponible({ plafond, className = '' }) {
  const etat = pourquoiControleIndisponible(plafond)
  if (!etat) return null

  //  Compatibilité : les états construits ailleurs (HeuresSupplementaires)
  //  n'ont que `raison`. On accepte les deux formes sans dupliquer le texte.
  const resume = etat.resume || etat.raison || ''
  const detail = etat.detail || etat.raison || ''
  const prochaine = etat.prochaine || null

  //  Le repli n'a de sens que s'il apprend quelque chose. Un résumé qui dit
  //  déjà tout, répété à l'identique, est un clic pour rien.
  const aUnDetail = Boolean(detail) && detail !== resume

  return (
    <div
      className={`e360-controle-indisponible ${className}`.trim()}
      //  `role="status"` : c'est une information d'état, pas une alerte. Un
      //  lecteur d'écran l'annonce sans interrompre, comme il le doit.
      role="status"
    >
      <CircleDashed size={13} aria-hidden="true" className="e360-controle-icone" />
      <span className="e360-controle-indisponible-mot">
        {etat.etiquette || ETIQUETTE_INDISPONIBLE}
      </span>
      <span className="e360-controle-indisponible-resume">{resume}</span>

      {aUnDetail && (
        <EnSavoirPlus titre="En savoir plus">
          <p>{detail}</p>
          {prochaine && <p className="e360-controle-echeance">{prochaine}</p>}
        </EnSavoirPlus>
      )}
    </div>
  )
}
