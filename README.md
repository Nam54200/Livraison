# Application Livreur

## Utilisation via Internet

Pour que l'ordinateur et le telephone du livreur fonctionnent meme a distance,
suivez le guide `GUIDE_INTERNET.md`.

Cette première version fonctionne sur le réseau local :

- l'ordinateur crée les courses avec un titre, une remarque et le niveau urgent ;
- le téléphone affiche toutes les courses du livreur ;
- le livreur passe une course en cours puis terminée ;
- l'ordinateur voit l'avancement automatiquement.

## Lancer

Double-cliquez sur `Lancer Application.bat`.

La page ordinateur s'ouvre toute seule. Gardez la fenêtre PowerShell ouverte pendant l'utilisation.

## Téléphone

Le téléphone doit être sur le même Wi-Fi que l'ordinateur. Ouvrez l'adresse affichée dans le panneau "Adresse mobile" sur la page ordinateur.

Si Windows demande une autorisation réseau, acceptez l'accès sur les réseaux privés.

## Installer sur Android ou iPhone

La vue téléphone est préparée comme application installable.

Sur Android, ouvrez l'adresse téléphone dans Chrome, puis utilisez le menu du navigateur et choisissez "Installer l'application" ou "Ajouter à l'écran d'accueil".

Sur iPhone, ouvrez l'adresse téléphone dans Safari, appuyez sur le bouton de partage, puis choisissez "Sur l'écran d'accueil".

## Notifications

Sur le téléphone, appuyez sur le bouton `!` pour activer les notifications si le navigateur l'autorise. La page mobile affiche toujours les nouvelles courses, même quand les notifications du navigateur ne sont pas disponibles.

Important : sur une adresse locale en `http://`, iPhone et Android peuvent limiter les notifications système. Pour recevoir des notifications même quand l'application est fermée, il faudra passer par une adresse HTTPS avec notifications push, ou créer une application native Android/iPhone signée.
