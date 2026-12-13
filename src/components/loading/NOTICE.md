# Géométrie du fond de chargement

`carteMonde.json` est généré hors ligne par
`scripts/generer-carte-chargement.mjs`, projection Natural Earth I.
Pas de bibliothèque cartographique, serveur de tuiles ni requête géographique
embarqués dans le navigateur. Géométrie simplifiée à 1:110m. Les frontières sont décoratives.

Source géographique : Natural Earth (domaine public), via world-atlas 2.0.2.
https://github.com/topojson/world-atlas

Licence du paquet world-atlas (ISC) :

Copyright 2013-2019 Michael Bostock

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.

## Pays mis en cuivre

Le responsable produit confirme explicitement quatre pays couverts : France,
Bénin, Congo (Congo-Brazzaville, code CG) et Sénégal. Ils sont définis dans
`src/data/couvertureChargement.js`, indépendamment des pays configurés en base.
Le catalogue de configuration avait été utilisé à tort dans la première version :
il n'atteste ni d'un pays réellement couvert, ni de sa conformité juridique.
RD Congo (CD), Côte d'Ivoire et tous les autres pays sont exclus des repères et
territoires cuivrés de ce décor. Aucune configuration métier en base n'est modifiée.

Pour actualiser le périmètre, obtenir la confirmation produit, modifier la liste,
puis régénérer la géométrie et exécuter les tests. Les continents neutres respirent
aussi, pour animer la gauche ET la droite ; ils ne changent jamais en cuivre.
Sur mobile, une légende rappelle les quatre pays quand le panneau masque les repères.
