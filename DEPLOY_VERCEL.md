# Deploiement Vercel + Supabase

Le guide complet est dans `GUIDE_INTERNET.md`.

Resume :

1. Creer un projet Supabase.
2. Lancer le SQL de `supabase/schema.sql`.
3. Importer le projet sur Vercel.
4. Ajouter les variables :
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `SUPABASE_TABLE`
   - `APP_ACCESS_CODE`
5. Deployer.
6. Tester `https://ton-adresse.vercel.app/api/health`.

Adresses finales :

- ordinateur : `https://ton-adresse.vercel.app/ordinateur`
- telephone : `https://ton-adresse.vercel.app/telephone`
