# Personnage messager En-Check

Sept éléments WebP à fond transparent (environ 50 Ko cumulés) issus du personnage
semi-réaliste retenu par le fondateur dans cette session : homme noir, coupe afro,
barbe courte, t-shirt ivoire En-Check, pantalon terre et baskets brunes.

Source de travail : `docs/maquettes/messager-afro/poses-marque/01-repos.png`,
maquette hors Git selon la convention existante du dépôt. Préparation dans
`docs/maquettes/messager-afro/prototype-anime/preparer-assets.py` : détourage,
nettoyage du marquage généré et découpage. Les dimensions/positions des éléments
sont dans `src/components/messagerPieces.json`.

Le visage et les vêtements sont des illustrations générées puis découpées,
pas des tracés vectoriels. Le logo du t-shirt n'est pas dans ces images :
`MessagerPersonnage` superpose le composant officiel `EnCheckBrandMark` et le nom
En-Check. La couche imprimée garde l'encre espresso sur le tissu ivoire, même
lorsque l'interface passe en sombre.

Ces fichiers n'ajoutent aucun accès distant : ils sont servis depuis le même
site et ne sont chargés que si un message non lu doit être signalé dans le mode
personnage et qu'une zone libre a été mesurée. Aucun appel IA en utilisation.
