# Mini-fiche courrier A — choix du fondateur

Après rejet du message en texte brut, deux maquettes ont été présentées ;
l'option A a été choisie. Intégration locale, non déployée.

## Présentation intégrée

- Papier ivoire, contour espresso, petite enveloppe et mention « À consulter ».
- Texte précis conservé, sans nouveau contenu métier ni statut inventé.
- Double feutre terre dur et discret, sans flou. Palette de jetons existante.
- Même papier ivoire et encre espresso dans les deux thèmes pour rester lisible.
- Fiche partagée par Absences, Planning, Retards, Heures supplémentaires et
  Pointages. Format compact dans Retards.
- Ombres contenues dans l'emplacement déjà mesuré, avec 4 px réservés en bas
  et à droite dans le calque. Aucun espace ajouté au cadre hôte.
- Clic sur le personnage : retrait de la lettre, salut, puis repos. La fiche
  reste affichée. Aucun clic sur la fiche ni marquage automatique comme lu.

## Résultats

- 58 tests ciblés réussis sur huit fichiers, y compris le markup de la fiche,
  le message réel et le clic sans écriture de lecture.
- Build réussi ; avertissement de taille des chunks existant.
- ESLint ciblé propre. Charte stricte globale toujours non conforme, compteurs
  identiques à HEAD : C1 3897, C9 105, C10 314. Aucune conformité globale annoncée.
- Chromium : dix configurations Retards, clair/sombre à 1440, 1100, 768, 390 et
  320 px. Géométrie des cadres, titre et commandes inchangée avant/après ;
  absence de recouvrement. Fiche et ombres contenues dans le calque mesuré.
- Les cinq textes précis ont aussi été mesurés dans l'emplacement compact de
  232 × 44 px : fiche de 40 px, sans débordement ni texte rogné.
- Salut au clic/clavier et réduction du mouvement revérifiés.

`recette.json` contient les résultats du montage Retards. Les captures viennent
**des vrais composants/CSS avec données fictives**, pas d'une session
utilisateur authentifiée. Les cinq pages complètes n'ont pas fait l'objet d'une
nouvelle recette authentifiée. Sur mobile, texte ou personnage restent masqués
si aucun emplacement sûr n'est disponible.

Les maquettes de choix sont conservées à côté dans
`../messager-styles-maquettes/` ; elles ne doivent pas être confondues avec les
captures de l'intégration contenues ici.
