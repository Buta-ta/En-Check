# Rapports — retour de la sidebar et de son rail

La demande : ramener la sidebar et son rail dans Rapports et afficher les images
de profil des entreprises. La maquette du composeur reste inchangée.

## Une coque, un sélecteur

La page utilise `CoqueAdmin`, `SidebarUnique` et `sectionsNavAdmin`, comme les
pages voisines. La barre est l'enfant direct de la coque, avec son registre
repliable, sa navigation et ses commandes de thème et de déconnexion. Sur mobile,
la coque partagée réserve la place du rail en bas. Le thème reste global : aucun
bouton de thème n'est réintroduit dans l'en-tête du rapport.

Le super-administrateur charge les entreprises actives avec `select('*')`, qui
comprend `logo_url` et les indicateurs de modules. L'administrateur ordinaire
charge seulement la ligne de son entreprise active, également avec son logo et
ses modules : les autres entreprises ne sont pas exposées par le rail. Le
sélecteur partagé utilise `PhotoSignee` pour les logos publics ou privés et
revient à l'initiale si l'image ne peut être affichée. En vue « toutes les
entreprises », aucune entreprise n'est arbitrairement présentée comme active ;
les photos sont dans la liste du sélecteur.

## Un seul périmètre pour le rapport

Le sélecteur du formulaire et celui du rail modifient le même état. Choisir une
entreprise recharge les employés, recalcule les modules et ramène le sujet à
« tous les employés » ; revenir à la vue consolidée reste possible pour le
super-administrateur. Les rubriques dont le module n'est pas actif sont retirées
de la sélection. L'aperçu précédent est effacé au changement de périmètre, et
les réponses tardives des chargements d'employés, de modules ou d'aperçu de
l'ancien périmètre sont ignorées. Les calculs et les trois exports ne sont pas
réécrits.

## Vérification

Les tests DOM rendent les vrais composants partagés : navigation active, thème,
logos public et signé, repli d'image, choix par chacun des deux sélecteurs,
vues consolidée et individuelle, restrictions d'un administrateur ordinaire,
modules désactivés et réponses tardives. Ils ne remplacent pas une vérification
visuelle dans un navigateur : disposition desktop/mobile, contraste sombre et
chargement des images réelles restent à confirmer à l'écran.

Contrôles exécutés sur cette reprise : 222 fichiers et 3 190 tests Vitest
réussis ; build réussi ; lint gate sans erreur (7 avertissements existants).
L'audit de charte global reste non conforme sur C1, C9 et C10, dette existante ;
C2 et C6 passent. Les tests ne substituent pas un contrôle des droits côté
serveur ni une observation avec des données réelles.
