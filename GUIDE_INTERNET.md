# Mise en ligne Internet

Ce projet est pret pour fonctionner avec une vraie adresse Internet.

Apres deploiement, vous utiliserez :

- ordinateur : `https://votre-adresse.vercel.app/ordinateur`
- telephone livreur : `https://votre-adresse.vercel.app/telephone`
- test technique : `https://votre-adresse.vercel.app/api/health`

Le telephone n'aura plus besoin d'etre sur le meme Wi-Fi que l'ordinateur.

## 1. Creer la base Supabase

1. Allez sur Supabase et creez un nouveau projet.
2. Ouvrez `SQL Editor`.
3. Copiez-collez tout le contenu de `supabase/schema.sql`.
4. Lancez la requete.
5. Allez dans `Project Settings`, puis `API`.
6. Gardez de cote :
   - `Project URL`
   - `service_role` / `secret key`

Important : ne mettez jamais la cle `service_role` dans une page web, un message public ou GitHub. Elle doit seulement etre collee dans Vercel.

## 2. Mettre le projet sur Vercel

1. Mettez ce dossier sur GitHub.
2. Allez sur Vercel.
3. Importez le depot GitHub.
4. Choisissez le preset `Other` si Vercel demande un type de projet.
5. Ajoutez ces variables d'environnement dans Vercel :

```text
SUPABASE_URL=https://votre-projet.supabase.co
SUPABASE_SERVICE_ROLE_KEY=votre-cle-service-role-supabase
SUPABASE_TABLE=courses
APP_ACCESS_CODE=un-code-simple-a-donner-au-bureau-et-au-livreur
```

`APP_ACCESS_CODE` protege les courses. Le bureau et le telephone demanderont ce code au premier lancement.

## 3. Deployer

1. Lancez le deploiement Vercel.
2. Ouvrez `https://votre-adresse.vercel.app/api/health`.
3. Si tout va bien, la page affiche `"ok": true`.

Si la page affiche une erreur, verifiez surtout :

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- le fait que `supabase/schema.sql` a bien ete lance
- le nom de table `SUPABASE_TABLE`, qui doit rester `courses` sauf changement volontaire

## 4. Utilisation quotidienne

- Le bureau ouvre `https://votre-adresse.vercel.app/ordinateur`.
- Le livreur ouvre `https://votre-adresse.vercel.app/telephone`.
- Les deux mettent le meme `APP_ACCESS_CODE`.
- Les courses sont partagees par Internet via Supabase.

Sur Android, ouvrez l'adresse telephone avec Chrome, puis choisissez `Installer l'application` ou `Ajouter a l'ecran d'accueil`.

Sur iPhone, ouvrez l'adresse telephone avec Safari, appuyez sur le bouton de partage, puis choisissez `Sur l'ecran d'accueil`.

## Notes importantes

- `Lancer Application.bat` reste utile pour tester en local, mais pour un livreur dehors il faut utiliser l'adresse Vercel.
- Les notifications et la mise a jour de la liste fonctionnent mieux avec l'adresse HTTPS de Vercel.
- Les notifications quand l'application est totalement fermee demandent un vrai systeme de push. La version actuelle verifie les nouvelles courses pendant que l'application est ouverte.
