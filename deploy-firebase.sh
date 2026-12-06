#!/usr/bin/env bash
# Objavi strežniški del potisnih obvestil na Firebase: Cloud Functions
# (notifyCrewChange, pushSelfTest) in pravila Firestore.
#
# Zakaj: ukaz "firebase deploy" deluje SAMO v mapi, kjer sta firebase.json in
# .firebaserc. Če ga poženeš v drugi mapi (npr. v mapi functions/ ali v Prenosih),
# javi "Could not locate firebase.json". Ta skript se vedno postavi v koren
# repozitorija, zato deluje iz katerekoli mape:
#
#   bash deploy-firebase.sh
#   bash deploy-firebase.sh --only functions
#
set -euo pipefail
cd "$(dirname "$0")"                       # koren repozitorija, ne glede na to, od kod se požene

[ -f firebase.json ] || { echo "NAPAKA: manjka firebase.json v $(pwd)." >&2; exit 1; }
[ -f .firebaserc ]   || { echo "NAPAKA: manjka .firebaserc v $(pwd)." >&2; exit 1; }
[ -f functions/index.js ] || { echo "NAPAKA: manjka functions/index.js." >&2; exit 1; }
[ -f functions/push-lib.js ] || { echo "NAPAKA: manjka functions/push-lib.js." >&2; exit 1; }

PROJECT=$(node -e "try{process.stdout.write(JSON.parse(require('fs').readFileSync('./.firebaserc','utf8')).projects.default||'')}catch(e){}" 2>/dev/null || true)
[ -n "$PROJECT" ] || { echo "NAPAKA: v .firebaserc ni nastavljen projects.default." >&2; exit 1; }

echo "Projekt:  $PROJECT"
echo "Mapa:     $(pwd)"
echo

# Firebase CLI: uporabi nameščenega, sicer ga poženi prek npx (brez globalne namestitve).
if command -v firebase >/dev/null 2>&1; then
  FB=(firebase)
else
  echo "Firebase CLI ni nameščen – uporabim npx firebase-tools (prvi zagon ga prenese) …"
  FB=(npx -y firebase-tools@latest)
fi

# Firebase CLI prebere končne točke (notifyCrewChange, pushSelfTest) iz LOKALNO
# nameščenega paketa firebase-functions. Brez functions/node_modules javi
# "Couldn't find firebase-functions package in your source code". Zato odvisnosti
# namestimo vnaprej (npm ci uporabi priloženi package-lock.json).
if [ ! -d functions/node_modules/firebase-functions ]; then
  echo "Nameščam odvisnosti funkcij (functions/) …"
  if [ -f functions/package-lock.json ]; then
    ( cd functions && npm ci --no-audit --no-fund )
  else
    ( cd functions && npm install --no-audit --no-fund )
  fi
fi

# Preveri, da se koda funkcij sploh naloži, preden se pošlje v oblak.
echo "Preverjam, ali se funkcije naložijo …"
if ! ( cd functions && node -e "const m=require('./index.js');const k=Object.keys(m);if(!k.length)process.exit(1);process.stdout.write('  izvozi: '+k.join(', ')+'\n')" ); then
  echo "NAPAKA: functions/index.js se ne naloži. Podrobnosti zgoraj." >&2
  exit 1
fi
echo

# Prijava je pogoj; brez nje deploy ne more uspeti.
if ! "${FB[@]}" projects:list >/dev/null 2>&1; then
  echo "Nisi prijavljen v Firebase (ali projekt $PROJECT ni dostopen)."
  echo "Poženi:  npx -y firebase-tools@latest login --no-localhost"
  echo "nato znova:  bash deploy-firebase.sh"
  exit 1
fi

if [ "$#" -gt 0 ]; then
  "${FB[@]}" deploy "$@"
else
  "${FB[@]}" deploy --only functions,firestore:rules --project "$PROJECT"
fi

echo
echo "Končano. Preveri: Firebase konzola → Functions → pričakovana sta"
echo "notifyCrewChange in pushSelfTest, oba v regiji europe-west1."
