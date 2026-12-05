// src/pages/ExportSauvegarde.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 💾 EXPORTER LA SAUVEGARDE — la copie qui quitte la base
//
// POURQUOI CETTE PAGE EXISTE
// ────────────────────────────────────────────────────────────────────────────
// La sauvegarde automatique (toutes les nuits, 03:00) vit DANS la base qu'elle
// protège. Si le projet Supabase disparaît, les données ET les sauvegardes
// disparaissent ensemble.
//
// Cette page est le seul moyen d'en sortir une copie. Elle tourne dans le
// NAVIGATEUR de l'administrateur, avec SA session : le fichier va de la base
// vers son ordinateur, sans passer par aucun intermédiaire.
//
// CE QU'ELLE PRODUIT
// ────────────────────────────────────────────────────────────────────────────
//   un_export_2026-10-24.json.gz
//
//   - `.json` : 131 tables, chacune avec ses lignes, ses colonnes et ses types
//   - `.gz`   : compressé, car 8 Mo de JSON deviennent ~1 Mo
//
//   Le fichier contient TOUT, y compris les empreintes de mots de passe
//   (`pin_hash`, `password_hash`). C'est nécessaire pour qu'une restauration
//   rende les comptes utilisables. CONSÉQUENCE : ce fichier est aussi sensible
//   que la base elle-même. Il ne se met ni dans Git, ni dans un dossier
//   partagé, ni dans une conversation.
//
// CE QU'ELLE NE FAIT PAS
// ────────────────────────────────────────────────────────────────────────────
//   - elle n'efface rien ;
//   - elle ne modifie aucune ligne ;
//   - elle n'envoie le fichier nulle part : `URL.createObjectURL` + un clic
//     sur un lien invisible, c'est tout. Aucun serveur n'est contacté.
//
// ⚠️ POURQUOI PAS UNE SAUVEGARDE AUTOMATIQUE VERS UN SERVICE EXTERNE
//   Il faudrait une clé d'accès (Google Drive, S3…) stockée dans le projet.
//   Cette clé donnerait à quiconque la lit un accès permanent au stockage.
//   Un bouton manuel, déclenché par un humain authentifié, n'a pas ce défaut.
// ═══════════════════════════════════════════════════════════════════════════

import { useState } from 'react'
import { supabase } from '../lib/supabase'
import './ExportSauvegarde.css'

//  Compresse un texte en gzip dans le navigateur. `CompressionStream` est
//  disponible dans tous les navigateurs récents ; s'il manque, on rend le
//  texte tel quel et on prévient l'utilisateur (voir plus bas).
async function compresser(texte) {
  //  ⚠️ DEUX CONDITIONS, ET LA SECONDE M'A ÉCHAPPÉ AU PREMIER ESSAI.
  //  `CompressionStream` peut exister alors que `Blob.stream()` n'existe pas
  //  (c'est le cas dans jsdom, l'environnement de test). Dans ce cas,
  //  l'appel échoue avec « .stream is not a function » et PERSONNE n'est
  //  prévenu : l'export ne produit simplement rien.
  //  On vérifie donc les DEUX, et à défaut on rend le JSON brut — moins
  //  pratique, mais complet et téléchargeable.
  const peutCompresser =
    typeof CompressionStream !== 'undefined' &&
    typeof Blob.prototype.stream === 'function'

  if (!peutCompresser) {
    return { blob: new Blob([texte], { type: 'application/json' }), compresse: false }
  }

  const flux = new Blob([texte]).stream().pipeThrough(new CompressionStream('gzip'))
  const blob = await new Response(flux).blob()
  return { blob, compresse: true }
}

function tailleLisible(octets) {
  if (octets < 1024) return `${octets} o`
  if (octets < 1024 * 1024) return `${(octets / 1024).toFixed(0)} Ko`
  return `${(octets / (1024 * 1024)).toFixed(1)} Mo`
}

export default function ExportSauvegarde() {
  const [enCours, setEnCours] = useState(false)
  const [etape, setEtape] = useState('')
  const [erreur, setErreur] = useState('')
  const [resultat, setResultat] = useState(null)

  async function exporter() {
    setEnCours(true)
    setErreur('')
    setResultat(null)
    setEtape('Lecture des tables…')

    try {
      //  `encheck_export_complet()` existe en base, est `SECURITY DEFINER`,
      //  et n'est exécutable que par un rôle CONNECTÉ (jamais `anon`).
      const { data, error } = await supabase.rpc('encheck_export_complet')

      if (error) throw new Error(error.message)
      if (!data || data.length === 0) throw new Error('La base n’a rien renvoyé.')

      setEtape(`Assemblage de ${data.length} tables…`)

      const horodatage = new Date().toISOString().slice(0, 10)
      const contenu = {
        application: 'En-Check',
        exporte_le: new Date().toISOString(),
        //  Aucune clé, aucun jeton : seulement de quoi savoir ce qu'on relit.
        version_format: 1,
        nombre_tables: data.length,
        nombre_lignes: data.reduce((somme, t) => somme + (t.nb_lignes || 0), 0),
        tables: Object.fromEntries(
          data.map((t) => [t.table_nom, { nb_lignes: t.nb_lignes, lignes: t.donnees }])
        ),
      }

      const texte = JSON.stringify(contenu)
      setEtape(`Compression de ${tailleLisible(texte.length)}…`)

      const { blob, compresse } = await compresser(texte)
      const nom = `encheck_export_${horodatage}.json${compresse ? '.gz' : ''}`

      //  Téléchargement local. Aucun octet ne quitte le navigateur.
      const url = URL.createObjectURL(blob)
      const lien = document.createElement('a')
      lien.href = url
      lien.download = nom
      document.body.appendChild(lien)
      lien.click()
      document.body.removeChild(lien)
      URL.revokeObjectURL(url)

      setResultat({
        nom,
        tables: data.length,
        lignes: contenu.nombre_lignes,
        taille: tailleLisible(blob.size),
        compresse,
      })
      setEtape('')
    } catch (e) {
      setErreur(e.message || 'L’export a échoué.')
      setEtape('')
    } finally {
      setEnCours(false)
    }
  }

  return (
    <div className="export-sauvegarde">
      <header>
        <h1>Export de la sauvegarde</h1>
        <p className="sous-titre">
          Une copie complète de vos données, téléchargée sur votre ordinateur.
        </p>
      </header>

      <section className="carte">
        <h2>À quoi ça sert</h2>
        <p>
          La sauvegarde automatique de <strong>3 h du matin</strong> vit dans la même base
          que vos données. Si le projet Supabase disparaît, <strong>les deux disparaissent
          ensemble</strong>.
        </p>
        <p>
          Ce bouton produit le fichier qui, lui, <strong>survit à la disparition du
          projet</strong>. Gardez-le quelque part qui ne dépend pas de Supabase.
        </p>
      </section>

      <section className="carte">
        <h2>Ce que contient le fichier</h2>
        <ul>
          <li>Toutes vos tables, avec leurs lignes et leurs colonnes.</li>
          <li>
            <strong>Y compris les empreintes de mots de passe.</strong> C’est nécessaire pour
            qu’une restauration rende les comptes utilisables — mais cela veut dire que ce
            fichier est <strong>aussi sensible que la base elle-même</strong>.
          </li>
          <li>Compressé, pour rester maniable.</li>
        </ul>
        <p className="avertissement">
          Ne le mettez ni dans Git, ni dans un dossier partagé, ni dans une
          conversation. Rangez-le comme un trousseau de clés.
        </p>
      </section>

      <section className="carte action">
        <button type="button" onClick={exporter} disabled={enCours}>
          {enCours ? 'Export en cours…' : 'Télécharger la sauvegarde complète'}
        </button>
        {etape && <p className="etape">{etape}</p>}
        {erreur && <p className="erreur">{erreur}</p>}
        {resultat && (
          <div className="succes">
            <p>
              <strong>Fichier téléchargé :</strong> {resultat.nom}
            </p>
            <p>
              {resultat.tables} tables · {resultat.lignes} lignes ·{' '}
              {resultat.taille}
              {resultat.compresse ? ' (compressé)' : ' (non compressé : votre navigateur ne sait pas compresser)'}
            </p>
          </div>
        )}
      </section>
    </div>
  )
}
