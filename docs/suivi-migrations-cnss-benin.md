# Suivi des migrations CNSS Bénin

Les six migrations ci-dessous ont été appliquées individuellement sur le projet Supabase de production En-Check. Les versions des fichiers ont été alignées sur celles attribuées par Supabase ; leur contenu n'a pas changé. La première migration figurait déjà sur `main` sous son ancienne version : son renommage n'est pas une nouvelle migration et elle ne doit pas être réappliquée.

| Ancienne version locale | Version distante et locale | Migration | SHA-256 du fichier SQL |
|---|---|---|---|
| 20261220200000 | 20261222114017 | cnss_declarations_acces | e286d1bff67e1e1f41cdb72e986cbd59da11b08b5b0b519dad831519b22ec5a7 |
| 20261222010000 | 20261222114038 | benin_date_depart_effectif | 8634d2ba14340395157466450ffea02acb7c02485ccd960db518a088ae7d8b64 |
| 20261222030000 | 20261222114055 | paie_qualification_cnss | a12afbb303742474622c13fe48653547722aa2a858a88027249ce130f57cf1db |
| 20261222040000 | 20261222114153 | cnss_validations_tracees | 874cbcbe105f74ef254cd27839bd651c2bd53021a691f2f945f71dcdee8bef76 |
| 20261222050000 | 20261222114228 | cnss_regroupements_tracees | ec5216b70a7913582862c74d2f406d63bea54602ee0c7e3686622cc392677821 |
| 20261222060000 | 20261222114247 | cnss_lecture_periode | 40006a4564fbc3997ec1c162e4b3f8810be14326c255c7fc93ef34e8c82afd28 |

Pour chacune, l'élément SQL enregistré dans `supabase_migrations.schema_migrations` a la même empreinte que le fichier. Le contrôle des objets et privilèges est structurel ; la recette avec des sessions réelles reste à faire. Les divergences historiques antérieures entre le dépôt et la base subsistent : ne pas lancer de synchronisation globale des migrations ou de `repair` sans analyse indépendante.
