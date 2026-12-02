# Knjiga reševalnih prevozov v2 – navodila korak za korakom

Interna aplikacija Reševalne postaje ZD Brežice: **dispečerski del** (knjiga prevozov, pacienti in nalogi, razpored, živo stanje) in **del za voznike in spremljevalce** (sprejem prevoza, časi, statusi). Deluje kot aplikacija na iPhone in Android (PWA), brez plačila in brez trgovin z aplikacijami.

> **Čas za namestitev:** približno 60–90 minut, če slediš korakom po vrsti. Vse korake narediš v brskalniku na računalniku. Programiranja ni.

---

## 0. Preden začneš – nekaj, kar je treba vedeti

### 0.1 Kaj je brezplačno in kako je zgrajeno

| Del | Storitev | Cena | Kaj dela |
|---|---|---|---|
| Spletna stran (aplikacija) | GitHub Pages | 0 € (javen repozitorij) | Gostuje datoteke aplikacije. **Podatkov o pacientih tam ni.** |
| Prijava in uporabniki | Firebase Authentication (načrt Spark) | 0 € | Uporabniško ime + geslo, vsak uporabnik svoj račun. |
| Skupna baza | Cloud Firestore (načrt Spark) | 0 € do kvote | Knjiga, pacienti, nalogi, razporedi, statusi. Šifrirano pri prenosu in v mirovanju. |
| Dostop po vlogah | `firestore.rules` | 0 € | Strežnik sam zavrne vse, kar vloga ne sme (glej razdelek 9). |
| Cestno usmerjanje | OSRM nad podatki OpenStreetMap (javni strežnik ali lasten) | 0 € | Prave razdalje in časi vožnje po cestah, tudi do Ljubljane in Novega mesta (razdelek 10.2). Strežnik dobi samo koordinate. |
| Podlaga zemljevida | Ploščice OpenStreetMap (javni strežnik ali lasten) | 0 € (zmerna raba) | Interaktivni zemljevid poti in dneva (razdelek 10.7, 11.8). Strežnik ploščic vidi IP naprave, izvor strani in koordinate prikazanega območja, **ne pa podatkov o pacientih**. Izklopljivo; brez podlage ostaneta pot in točke. |
| Iskanje naslovov (ulica + hišna številka) | Nominatim nad podatki OpenStreetMap (javni strežnik ali lasten) | 0 € (zmerna raba: največ 1 zahtevek/s) | Za naslov, kot ga vpišeš (»Cesta prvih borcev 18, Brežice«, »Dobova 25«), najde točko; z njo in cestami OSRM je kilometrina OD → DO točna brez Google Zemljevidov (razdelek 10.3, 11.9). Strežnik dobi samo besedilo naslova. |
| Kilometrina z Googlom (neobvezno) | Google Maps Platform, Routes API | **plačljivo po zahtevku** (preveri trenutni cenik in brezplačno kvoto) | Kilometrina vsakega prevoza OD → DO po najboljši poti kot v Google Zemljevidih (razdelek 10.3). Google dobi samo besedilo naslova OD in DO. Brez ključa deluje aplikacija po cestah OSM ali z oceno. |

Kvote načrta Spark po podatkih na strani firebase.google.com/pricing (preveri tudi sam, ker se lahko spremenijo): Firestore 1 GiB podatkov, **50.000 branj/dan, 20.000 pisanj/dan, 20.000 brisanj/dan**; Authentication 50.000 aktivnih uporabnikov na mesec. Načrt Spark ne zahteva plačilnega sredstva. Moja ocena (ni merjeno): pri 3–5 napravah dispečerja in 6–10 telefonih posadk je dnevna poraba pod 10 % kvote. Porabo vidiš v Firebase konzoli → Firestore Database → zavihek **Usage**.

**Česa na brezplačnem načrtu ni** (zato aplikacija tega ne obljublja):
- **Potisna obvestila (push)** – za pošiljanje potrebuješ strežniško kodo (Cloud Functions), ta pa zahteva plačljiv načrt Blaze. Posadka vidi nov razpored takoj, ko ima aplikacijo odprto; sicer ob naslednjem odprtju. Nujne spremembe dispečer sporoči še po radijski zvezi/telefonu.
- **Samodejne varnostne kopije baze** – zahtevajo Blaze. Namesto tega ima aplikacija gumb **Izvozi podatke** (razdelek 11.2).
- **Slovenska lokacija baze** – Firestore nima lokacije v Sloveniji. Izbereš lokacijo v EU (razdelek 2.3). O tem odloči pooblaščenec za varstvo podatkov (razdelek 0.2).

### 0.2 Pravni in organizacijski pogoj (obvezno pred prvim pravim pacientom)

Aplikacija obdeluje **zdravstvene podatke** (ime, naslov, razlog prevoza, številka naloga). To je posebna vrsta osebnih podatkov (ZVOP-2, GDPR člen 9).

1. Pred uporabo s pravimi podatki to **potrdita vodstvo ZD Brežice in pooblaščenec za varstvo podatkov (DPO)**. Vprašanja zanju: (a) ali je storitev Google Firebase kot podatkovni obdelovalec dovoljena (pogodba o obdelavi podatkov po členu 28 GDPR, Google Cloud Data Processing Addendum); (b) ali je dovoljena lokacija baze v EU, ker v Sloveniji ni na voljo; (c) ali je potrebna ocena učinka na varstvo podatkov (DPIA); (d) kdo je skrbnik aplikacije in kdo odobri račune.
2. Informacijski pooblaščenec RS je v mnenju z dne 17. 10. 2024 izrazil stališče o shranjevanju zdravstvenih zbirk zunaj Slovenije. Zato **do pisne odobritve v aplikacijo vpisuj samo izmišljene podatke** (aplikacija ima gumb »Odstrani vse primere«).
3. ZZZS: nalog za prevoz mora biti popoln, sicer ni veljaven; originale hrani po predpisih (najmanj 2 leti). Aplikacija je **pripomoček za evidenco in opozorila, ne nadomešča papirnatega naloga**.
4. **Cestno usmerjanje pošilja koordinate zunanjemu strežniku** (privzeto javni strežnik OSRM). Ne pošilja imen, naslovov, telefonskih številk ali kakršnihkoli podatkov o pacientih, vendar so koordinate hišnega naslova (če je naslov uvožen iz registra) v načelu povezljive s posameznikom. Zato DPO vprašaj tudi: (a) ali je dovoljeno javno storitev uporabljati s pravimi pacienti, (b) ali naj se namesto nje uporabi lasten strežnik OSRM (razdelek 11.6) ali samo vnaprej izračunana datoteka `razdalje.json`, ki sploh ne zahteva povezave. Cestno usmerjanje lahko kadarkoli izklopiš: **Nastavitve → Izračun → Uporabi dejanske ceste** ali `routing.url: ''` v `config.js`; aplikacija se vrne k oceni po zračni razdalji.
5. **Natančna kilometrina pošilja Googlu besedilo naslova OD in DO** (npr. »Dobova 25« in »UKC Ljubljana«), brez imena, telefona, naloga ali ure. Naslov bivališča pacienta je **osebni podatek**, zato je to ločena odločitev za DPO: (a) ali je dovoljeno Googlu pošiljati naslove brez imen, (b) ali je za to potrebna ocena učinka ali dopolnitev evidence dejavnosti obdelave, (c) ali je sprejemljiv ključ, ki ga hrani vsaka naprava posebej. Dokler odobritve ni, pusti polje za ključ prazno: aplikacija potem Googla **sploh ne kliče** in računa po cestah OpenStreetMap ali z oceno (označeno z ~). Pogojev uporabe Google Maps Platform o shranjevanju rezultatov nisem mogel prebrati (strani Googla v okolju niso bile dosegljive): aplikacija v knjigo shrani samo število kilometrov in vir, poti pa ne; **vprašanje o shranjevanju kilometrine v poslovno evidenco naj preveri vodstvo/DPO**.

6. **Podlaga zemljevida (ploščice OpenStreetMap)**: brskalnik pri strežniku ploščic zahteva slike za prikazano območje. Strežnik vidi IP naslov naprave, izvor strani (brez poti) in koordinate ploščic; imen, naslovov in podatkov o pacientih ne vidi (točke in poti se rišejo v brskalniku). DPO vprašaj, ali je to sprejemljivo ali naj se podlaga izklopi (Nastavitve → Izračun → Zemljevid poti) oziroma uporabi lasten strežnik ploščic (11.8).

7. **Skeniranje naloga in strani knjige (razpoznava besedila)**: fotografija ali PDF naloga ali strani knjige se **bere v tvoji napravi** (v izoliranem okvirju brez dostopa do podatkov aplikacije) in se **nikamor ne pošlje in se ne shrani**; shrani se samo, kar potrdiš na pregledu. Ob prvi uporabi brskalnik **prenese program** (Tesseract.js z `cdn.jsdelivr.net`) **in slovenski jezikovni model** (`tessdata.projectnaptha.com`): ta strežnika vidita IP naslov naprave in da je bil program zahtevan, **ne pa slike ali besedila**. Če to ni sprejemljivo: v `config.js` nastavi `ocr.on: false` (ostane vnos s prilepljenim besedilom, ki ga prebere telefon) ali program in model postavi na lasten naslov (11.10).

8. **Branje rokopisa v oblaku (NEOBVEZNO, privzeto izklopljeno; razdelek 11.11)**: če v `config.js` vpišeš ključ (`ocr.cloud.key`), se **fotografija strani knjige pošlje Googlu** (Cloud Vision, privzeto naslov `eu-vision.googleapis.com`). Na strani so **imena, naslovi in telefonske številke pacientov**, zato je to **ločena odločitev za DPO**: (a) ali je Google Cloud Vision kot obdelovalec dovoljen (pogodba po členu 28 GDPR, Cloud Data Processing Addendum), (b) ali je dovolj »EU« naslov ali je treba preveriti, kje se podatki dejansko obdelajo, (c) ali se slike pri Googlu smejo obdelati v tem obsegu (po Googlovi dokumentaciji se slike ne uporabljajo za učenje in se po obdelavi ne shranjujejo; **to preveri v aktualnih pogojih**), (d) ali je potrebna ločena pravna podlaga. **Brez odobritve ključa ne vpisuj**; aplikacija sama ne pošlje ničesar, dokler ključa ni.

Če odobritve ne dobiš, aplikacijo še vedno uporabljaš v **lokalnem načinu** (podatki samo v tvojem brskalniku, brez oblaka) – glej razdelek 12.

### 0.3 Kaj potrebuješ

- Računalnik z brskalnikom (Chrome, Edge, Firefox ali Safari).
- **Službeni** Google račun (ne osebni) za Firebase – priporočeno nov, z vključeno dvostopenjsko prijavo.
- Račun na GitHub (brezplačen) z dvostopenjsko prijavo.
- Mapa `web/` iz tega paketa (datoteke aplikacije) in datoteka `firestore.rules`.
- Logotipa ZD Brežice in NMP kot PNG (od tajništva/komunikacij; ne iskati po spletu).

---

## 1. Korak: Google račun za Firebase

1. Odpri <https://accounts.google.com/signup> in ustvari **nov račun za projekt** (npr. `rp.brezice.aplikacija@gmail.com`). Uporabi dolgo, edinstveno geslo (14+ znakov) in ga shrani v geslovnik, ki ga uporablja ZD.
2. Vključi dvostopenjsko preverjanje: <https://myaccount.google.com/security> → **2-Step Verification** → **Get started** → sledi navodilom (aplikacija za overjanje ali SMS).
3. Zapiši si obnovitveno e-pošto ali telefonsko številko in shrani rezervne kode. **Če izgubiš dostop do tega računa, izgubiš dostop do baze.**

---

## 2. Korak: Firebase projekt, baza in prijava

### 2.1 Ustvari projekt

1. Odpri <https://console.firebase.google.com> (prijavljen z računom iz koraka 1).
2. Klikni **Create a project** (ali **Add project**).
3. Ime projekta: `knjiga-prevozov-zd-brezice` → **Continue**.
4. Google Analytics: **izklopi** stikalo (»Enable Google Analytics for this project«) → **Create project**. Počakaj, da se projekt ustvari → **Continue**.

### 2.2 Prepričaj se, da si na brezplačnem načrtu

1. Levo spodaj v konzoli mora pisati **Spark** (No-cost). Če konzola kdaj zahteva dodajanje kartice ali nadgradnjo na Blaze, **ustavi in ne potrjuj** – za to aplikacijo ni potrebno.

### 2.3 Ustvari bazo Firestore

1. V levem meniju: **Build** → **Firestore Database** → **Create database**.
2. Izdaja (edition): izberi **Standard**. Database ID pusti `(default)`.
3. **Location**: izberi lokacijo v Evropi, npr. `europe-west3 (Frankfurt)` ali multi-region `eur3 (Europe)`. **Lokacije pozneje ni mogoče spremeniti.** Če za izbrano lokacijo konzola zahteva plačljiv načrt, izberi drugo evropsko lokacijo. Izbiro zapiši (za DPO).
4. Način: **Start in production mode** (zaklenjeno). **Ne izberi »test mode«** – ta bi bazo za 30 dni odprl vsem.
5. **Create**.

### 2.4 Vključi prijavo z geslom

1. **Build** → **Authentication** → **Get started**.
2. Zavihek **Sign-in method** → **Email/Password** → vključi **prvo** stikalo (Enable). Stikala »Email link (passwordless)« **ne vključi** → **Save**.
3. Zavihek **Settings** → razdelek **User actions**: odkljukaj **Enable create (sign-up)**, da si nihče ne more sam ustvariti računa → **Save**. (Če te možnosti v tvoji različici konzole ni, ni težava: pravila baze račune brez vloge zavrnejo.)
4. Če v **Settings** obstaja razdelek **Password policy**, nastavi najmanjšo dolžino 10 znakov in vključi zahtevo po velikih/malih črkah in številkah.

### 2.5 Registriraj spletno aplikacijo in kopiraj nastavitve

1. Klikni ikono zobnika zraven »Project Overview« → **Project settings** → zavihek **General**.
2. Pomakni se do **Your apps** → klikni ikono **`</>`** (Web).
3. App nickname: `knjiga-prevozov`. **Firebase Hosting ne obkljukaj.** → **Register app**.
4. Prikaže se koda `const firebaseConfig = { ... }`. Kopiraj (v Beležnico) **štiri vrednosti**: `apiKey`, `authDomain`, `projectId`, `appId`. Ostalih (`storageBucket`, `messagingSenderId`, `measurementId`) ne potrebuješ. → **Continue to console**.

> Te vrednosti **niso skrivnost** (vidne so v vsaki spletni aplikaciji). Varnost zagotavljata prijava in pravila baze. Gesel in skrivnih ključev nikoli ne vpisuj v datoteke na GitHub.

---

## 3. Korak: Pravila baze (najpomembnejši varnostni korak)

1. **Build** → **Firestore Database** → zavihek **Rules**.
2. **Izbriši vso obstoječo vsebino** urejevalnika.
3. Odpri datoteko `firestore.rules` iz paketa v Beležnici, kopiraj **celotno vsebino** in jo prilepi v urejevalnik.
4. Klikni **Publish**. Počakaj na potrditev.

### 3.1 Preizkus pravil (Rules Playground)

Pravila preizkusiš šele po koraku 7 (ko imaš uporabnike). Takrat v zavihku **Rules** klikni **Rules playground** in izvedi te preizkuse (»Simulation type«: **get**; vklopi **Authenticated**; v polje **Firebase UID** vpiši UID uporabnika):

| # | Pot (Location) | UID uporabnika | Pričakovano |
|---|---|---|---|
| 1 | `/databases/(default)/documents/days/2026-11-07` | voznik | **Denied** |
| 2 | `/databases/(default)/documents/patients/x` | voznik | **Denied** |
| 3 | `/databases/(default)/documents/cfg/main` | voznik | **Denied** |
| 4 | `/databases/(default)/documents/days/2026-11-07` | dispečer | **Allowed** |
| 5 | `/databases/(default)/documents/crew/2026-11-07_<UID voznika>` | voznik | **Allowed** |
| 6 | `/databases/(default)/documents/crew/2026-11-07_<UID dispečerja>` | voznik | **Denied** |
| 7 | `/databases/(default)/documents/users/<UID voznika>` | voznik | **Allowed** (lasten profil) |
| 8 | `/databases/(default)/documents/days/2026-11-07` | Authenticated **izklopljeno** | **Denied** |

Če se kateri rezultat razlikuje, **ne uporabljaj aplikacije s pravimi podatki** in popravi pravila.

---

## 4. Korak: Vpiši nastavitve v `config.js`

1. V paketu odpri `web/config.js` v Beležnici.
2. Zamenjaj štiri vrednosti `VSTAVI-…` z vrednostmi iz koraka 2.5:

```js
window.KP_CONFIG = {
  mode: 'firebase',
  userDomain: 'rp-brezice.example',   // domena e-naslovov računov v Firebase (glej razdelek 6, okvir »Kateri e-naslov«); več domen: 'gmail.com, rp-brezice.example'
  sdkVersion: '10.14.1',              // pusti
  offline: true,
  routing: {                          // cestno usmerjanje (razdelek 10.2 in 11.6)
    url: 'https://router.project-osrm.org',
    fallback: ['https://routing.openstreetmap.de/routed-car']
  },
  google: {                           // neobvezno: natančna kilometrina (razdelek 10.3 in 11.7)
    key: ''                           // prazno = Google izklopljen; ključ lahko vpišeš tudi samo v aplikaciji (velja za tisto napravo)
  },
  firebase: {
    apiKey: 'AIza…',                   // tvoja vrednost
    authDomain: 'knjiga-prevozov-zd-brezice.firebaseapp.com',
    projectId: 'knjiga-prevozov-zd-brezice',
    appId: '1:123…:web:abc…'
  }
};
```
3. Shrani datoteko. Če `apiKey` še vsebuje besedo `VSTAVI`, aplikacija **namenoma** teče v lokalnem demo načinu in v oblak ne pošilja ničesar.
4. **Tudi `authDomain`, `projectId` in `appId` morajo biti vpisani** (nobena ne sme vsebovati `VSTAVI` ali biti prazna): sicer aplikacija ostane v lokalnem načinu. Na prijavnem zaslonu in v **Nastavitve → Varnost** piše točno, kaj manjka (»Zakaj: …«).

> **Config se prebere samo na pravi strani.** `config.js` bere samo stran iz mape `web/` (`index.html` skupaj z `config.js`), objavljena prek GitHub Pages. **Predogled v Claudu in datoteka `source/predogled.html` (samostojna stran) config.js sploh ne prebereta**: vedno sta v lokalnem načinu in nimata CSP, zato se tam skupaj pokažeta rumeni opozorili »Skupna baza z vlogami« in »Content-Security-Policy«. Za preverjanje odpri `https://TVOJE-IME.github.io/knjiga-prevozov/config.js` in poglej, ali so tam tvoje vrednosti (po spremembi počakaj 1–2 minuti in osveži z Ctrl+F5).

> **`routing`**: strežnik za cestno usmerjanje. Pusti kot je, ali zamenjaj z lastnim (11.6). `url: ''` cestno usmerjanje izklopi (ocena po zračni razdalji). Če uporabljaš drug strežnik, ga je treba dovoliti tudi v Content-Security-Policy (`connect-src` v `build-prod.py`, nato ponovna gradnja); javna strežnika sta že dovoljena.

> **`addrova`** (v2_13): neobvezno; `key` prazen = Addrova izklopljena (11.12). Ključ omeji na izvor svoje strani v konzoli Addrova. **Pri posodobitvi paketa ne prepiši svojega `config.js`**: vanj prepiši samo blok `addrova` iz novega `web/config.js`.

> **`google.key`**: neobvezen ključ za natančno kilometrino. Pusti prazno, dokler ne opraviš 11.7 in dobiš odobritve DPO (0.2, točka 5). Ključ v `config.js` je viden vsakomur, ki odpre stran, zato ga **obvezno omeji na naslov te strani (HTTP referrer) in samo na Routes API** (11.7).

> `userDomain` je domena e-naslovov računov: uporabnik »matej« se v Firebase išče kot `matej@rp-brezice.example` (lahko je pravo domeno, npr. `gmail.com`, ali več domen, ločenih z vejico). Prijava je v aplikaciji vedno samo z uporabniškim imenom (`matej`); lahko pa vpišeš tudi celoten e-naslov, če računu daš pravi e-naslov.

---

## 5. Korak: GitHub – objava aplikacije

> **Pomembno:** brezplačni GitHub Pages deluje samo za **javni** repozitorij. Javen repozitorij vsebuje **samo programsko kodo in nastavitve iz koraka 4**. **Podatkov o pacientih, gesel in izvozov podatkov tam ne sme biti nikoli.** Stran vsebuje oznako `noindex`, vendar to ni varovanje: varovanje sta prijava in pravila baze.

1. Odpri <https://github.com/signup> in ustvari račun. Potrdi e-pošto.
2. Vključi dvostopenjsko prijavo: **Settings** (meni pod tvojo sliko desno zgoraj) → **Password and authentication** → **Two-factor authentication** → **Enable**. Shrani obnovitvene kode.
3. Ustvari repozitorij: **+** (desno zgoraj) → **New repository**. Repository name: `knjiga-prevozov`. Izberi **Public**. **Ne** obkljukaj »Add a README file«. → **Create repository**.
4. Na prazni strani repozitorija klikni povezavo **uploading an existing file**.
5. Na računalniku odpri mapo `web/`. **Izberi vse datoteke in mape v njej** (`index.html`, `app.js`, `style.css`, `config.js`, `boot.js`, `sw.js`, `manifest.webmanifest`, mapi `icons` in `logos`) in jih povleci v okno brskalnika. (Povleci vsebino mape, ne same mape `web`.) Počakaj, da se vse naloži. **Ne nalagaj mape `source/`** (ta je samo za razvijalce; vsebuje `predogled.html`, ki je vedno v lokalnem načinu).
6. Spodaj klikni **Commit changes**.
7. Preveri v seznamu datotek, da je `index.html` neposredno v korenu repozitorija (ne v podmapi).

### 5.1 Vključi GitHub Pages

1. V repozitoriju: zavihek **Settings** → levo **Pages**.
2. **Build and deployment** → **Source**: **Deploy from a branch**.
3. **Branch**: `main`, mapa `/ (root)` → **Save**.
4. Počakaj 1–3 minute in osveži stran. Na vrhu se prikaže naslov: `https://TVOJE-UPORABNISKO-IME.github.io/knjiga-prevozov/`. **To je naslov aplikacije.**

### 5.2 Dovoli ta naslov v Firebase

1. Firebase konzola → **Authentication** → zavihek **Settings** → **Authorized domains** → **Add domain**.
2. Vpiši `TVOJE-UPORABNISKO-IME.github.io` (brez `https://` in brez poti) → **Add**.

### 5.3 (Priporočeno) Omeji API ključ na tvojo stran

1. Odpri <https://console.cloud.google.com/apis/credentials> (isti Google račun), v zgornji vrstici izberi projekt `knjiga-prevozov-zd-brezice`.
2. Pri **Browser key** (ali ključu z istim začetkom, kot je tvoj `apiKey`) klikni ime.
3. **Application restrictions** → **Websites** → **Add** → vpiši `https://TVOJE-UPORABNISKO-IME.github.io/*` → **Save**. **API restrictions** ne spreminjaj.
4. Počakaj nekaj minut in preizkusi prijavo. Če prijava spodleti, preveri zapis naslova (brez presledkov).

---

## 6. Korak: Prvi skrbnik

Prvega skrbnika ustvariš ročno v konzoli (nihče ga ne more ustvariti sam – to je namerno).

1. Firebase konzola → **Authentication** → zavihek **Users** → **Add user**.
2. Email: `skrbnik@rp-brezice.example` (del pred `@` je uporabniško ime; domena naj bo ena od domen v `userDomain` iz `config.js`). Password: **dolgo geslo (14+ znakov)** → **Add user**.

> **Kateri e-naslov ima račun in kaj vpišem pri prijavi?** E-naslov računa vidiš v Firebase → Authentication → Users (stolpec **Identifier**). Pri prijavi imaš dve možnosti:
> - **A: vpišeš celoten e-naslov** (npr. `matej@gmail.com`): deluje **vedno**, ne glede na `config.js`.
> - **B: vpišeš samo ime** (`matej`): aplikacija poskusi `matej@` + vsako domeno iz `userDomain` po vrsti (do 3). Če so računi ustvarjeni z `@gmail.com` in `@rp-brezice.example`, nastavi `userDomain: 'gmail.com, rp-brezice.example'`, shrani `config.js` na GitHub (Commit), počakaj 1–2 minuti in osveži stran (Ctrl+F5).
> Če računi nimajo skupne domene, vedno uporabljaj možnost A. Če prijava ne uspe, sporočilo izpiše, katere e-naslove je aplikacija poskusila.
3. V vrstici uporabnika kopiraj **User UID** (ikona za kopiranje ali označi celotno vrednost).
4. **Build** → **Firestore Database** → zavihek **Data** → **Start collection**.
5. Collection ID: `users` → **Next**.
6. **Document ID**: prilepi **UID** (ne klikaj »Auto-ID«).
7. Dodaj tri polja:
   - `name` – tip **string** – npr. `Ime Priimek`
   - `role` – tip **string** – `skrbnik`
   - `active` – tip **boolean** – `true`
8. **Save**.
9. Odpri naslov aplikacije iz koraka 5.1 → prijavi se: uporabniško ime `skrbnik`, geslo iz koraka 6.2.
10. Če se prikaže »Račun nima dodeljene vloge ali je onemogočen«, preveri: UID v Document ID se mora ujemati z UID uporabnika, `role` je natančno `skrbnik`, `active` je boolean `true`.

**Prvi vstop – obvezen vrstni red:** skrbnik se mora prijaviti **prvi**, ker aplikacija ob prvi prijavi ustvari dokument z nastavitvami (`cfg/main`). Dispečer tega ne more ustvariti.

### 6.1 Varnostni samotest

1. V aplikaciji: **Nastavitve** → zavihek **Varnost** → **Zaženi preizkus**.
2. Vsi preizkusi morajo biti zeleni. Preizkus preveri tudi, da pravila baze zavračajo nedovoljene dostope tvoje vloge (npr. dispečer ne more spremeniti vloge, nihče ne more spremeniti ali izbrisati revizijske sledi).
3. Ponovi samotest na telefonu z računom voznika (razdelek 7.3).

---

## 7. Korak: Računi za dispečerje, voznike in spremljevalce

### 7.1 Ustvari račun (za vsako osebo)

1. Firebase konzola → **Authentication** → **Users** → **Add user**.
2. Email: `ime.priimek@rp-brezice.example` (uporabniško ime = del pred `@`; brez šumnikov in presledkov, npr. `matej.novak`). Password: začasno geslo (vsaj 10 znakov, npr. 3 naključne besede in številka).
3. Kopiraj **User UID**.
4. V aplikaciji (kot skrbnik): **Nastavitve** → **Uporabniki** → obrazec **Dodeli vlogo računu**: prilepi **UID**, vpiši **Ime in priimek**, izberi **Vlogo** → **Shrani vlogo**.

| Vloga | Kaj vidi in sme |
|---|---|
| **Skrbnik** | Vse; nastavitve, vozila, pravila, uporabniki, revizijska sled, izvoz podatkov. |
| **Dispečer** | Knjiga, pacienti in nalogi, razpored, objava, živo stanje, osebje. Ne more spreminjati vlog, vozil in varnostnih nastavitev. |
| **Voznik** | Samo svoj objavljeni razpored in koraki prevozov. Ne vidi knjige, baze pacientov in nastavitev. |
| **Spremljevalec** | Enako kot voznik. |

### 7.2 Poveži račun z zaposlenim

1. **Nastavitve** → **Zaposleni** → pri zaposlenem v stolpcu **Račun za aplikacijo posadke** izberi njegov račun. (Cel seznam zaposlenih lahko naenkrat uvoziš: razdelek 10.14.)
2. Ko dispečer objavi razpored, se zaposleni z računom samodejno prikaže na pravem vozilu na svojem telefonu.

### 7.3 Navodilo za osebo z novim računom

1. Odpri naslov aplikacije na telefonu (razdelek 8), prijavi se z začasnim geslom.
2. Spodaj na zaslonu odpri **Moj račun · spremeni geslo** in nastavi **svoje** geslo (vsaj 10 znakov).
3. Gesla ne deli in ga ne zapiši na papir ob telefonu.

### 7.4 Zaposleni odide ali izgubi telefon

1. Takoj: **Nastavitve** → **Uporabniki** → odkljukaj **Aktiven** pri osebi. Dostop preneha takoj, ker pravila pri vsakem zahtevku preverjajo `active`.
2. Nato: Firebase konzola → **Authentication** → **Users** → ⋮ pri uporabniku → **Disable account** (ali **Delete account**).
3. Če je bil telefon izgubljen, zabeleži datum in uro; revizijska sled (zavihek **Varnost**) kaže prijave.

### 7.5 Pozabljeno geslo

Ker so e-naslovi namišljeni, e-pošta za ponastavitev ne deluje. Postopek: Firebase konzola → **Authentication** → **Users** → izbriši račun → **Add user** (isti e-naslov, novo začasno geslo) → kopiraj **nov UID** → v aplikaciji **Dodeli vlogo računu** z novim UID, staremu UID odkljukaj »Aktiven« → pri zaposlenem ponovno izberi račun. (Če ZD želi ponastavitev po e-pošti, uporabi **prave službene e-naslove** kot uporabniška imena; prijava potem poteka z celotnim e-naslovom.)

---

## 8. Korak: Namestitev na telefon (iPhone in Android)

Aplikacija je PWA: namesti se z začetnega zaslona, brez trgovin Apple/Google (brezplačno).

### 8.1 iPhone (iOS)
1. Odpri naslov aplikacije **v Safariju** (ne v drugem brskalniku).
2. Tapni ikono **Deli** (kvadrat s puščico navzgor, spodaj).
3. Pomakni se in tapni **Dodaj na začetni zaslon** (Add to Home Screen) → **Dodaj**.
4. Aplikacijo od zdaj odpiraj z ikone »Prevozi« na začetnem zaslonu.

### 8.2 Android (Chrome)
1. Odpri naslov aplikacije v Chromu.
2. Tapni meni ⋮ (zgoraj desno) → **Namesti aplikacijo** (Install app) ali **Dodaj na začetni zaslon**.
3. Potrdi. Ikona »Prevozi« se pojavi med aplikacijami.

### 8.3 Navade, ki jih mora posadka poznati
- Ob koncu izmene se **odjavi** (v aplikaciji). Ob odjavi se lokalna kopija podatkov na telefonu izbriše.
- **Zaklep zaslona** (koda ali biometrija) je obvezen.
- Aplikacija naj bo med vožnjo odprta; ob izgubi signala koraki počakajo in se pošljejo, ko se povezava vrne. Zaradi omejitev iOS se osveževanje ustavi, ko aplikacija ni na zaslonu.
- Za pot do pacienta gumb **Navigacija** odpre zemljevid v telefonu (podatek o naslovu gre takrat v aplikacijo zemljevidov – to je odločitev posadke).

---

## 9. Kaj je varovano in kako

| Nevarnost | Ukrep v aplikaciji/projektu |
|---|---|
| Nepovabljen uporabnik | Prijava z geslom; samostojna registracija izklopljena (2.4); račun brez vloge nima dostopa do ničesar. |
| Voznik bere knjigo ali bazo pacientov | Pravila baze: posadka bere samo dokument `crew/{datum}_{svoj uid}` in dogodke svojega vozila. Preizkus: razdelek 3.1 in samotest. |
| Posadka spreminja tuj razpored ali stanje | Posadka lahko samo **doda** dogodek za svoje vozilo, z lastnim `uid`; dogodkov ni mogoče spreminjati ali brisati. |
| Dispečer spreminja vloge, vozila, razdalje | Pravila: samo skrbnik. |
| Brisanje sledi | Revizijska sled je samo za dodajanje; bere jo samo skrbnik. V sled gredo prijave, objave razporeda, odpiranje pacienta, spremembe nalogov, izvozi (samo inicialke, brez polnih imen). |
| Vstavljanje kode (XSS) | Vsi vnosi se pred prikazom pretvorijo; strog Content-Security-Policy dovoli samo kodo iz same aplikacije in Google SDK. |
| Zloraba okvirja (clickjacking) | `boot.js` prepreči vdelavo v tuj okvir. |
| Ugibanje gesel | Najmanj 10 znakov; po 5 napačnih poskusih 30 s zaklep v aplikaciji (Firebase dodatno omejuje poskuse). |
| Odprt telefon | Samodejna odjava po 30 min nedejavnosti; odjava izbriše lokalno kopijo; PWA ne hrani podatkov o pacientih v predpomnilniku datotek. |
| Uhajanje v javni repozitorij | Repozitorij vsebuje samo kodo; podatki so samo v Firestore. |
| Podatki, ki zapustijo aplikacijo zaradi cest | Cestnemu strežniku gredo samo koordinate (brez imen, naslovov, pacientov), brez piškotkov in brez prilagojenih glav; `Referer` se ne pošilja. Hišni naslovi se ne shranjujejo v trajni predpomnilnik poti in se ob odjavi pozabijo. CSP dovoli samo nastavljene cestne strežnike. Možnost popolne izključitve: `razdalje.json` ali izklop (0.2, točka 4). |
| Podatki, ki zapustijo aplikacijo zaradi Addrova (neobvezno, v2_13) | Brez ključa nič. S ključem samo besedilo naslova, samo ko aplikacija računa točko (ne med tipkanjem), brez piškotkov in brez `Referer`; CSP dovoli samo `api.addrova.com`. Lokalni register GURS ne pošilja ničesar (11.12, točka 7). |

**Česa aplikacija NE more zagotoviti** (poštena omejitev): dvostopenjska prijava za račune v aplikaciji ni vključena v brezplačnem načrtu (ni preverjeno, ali jo je mogoče dodati brez Blaze); zato so pomembna dolga gesla, zaklep telefona in hitro onemogočanje računov. GitHub Pages ne omogoča nastavljanja HTTP glav; CSP je zato podan v `index.html` (nekaj glav, npr. `frame-ancestors`, tako ni mogoče nastaviti – nadomešča jih `boot.js`). Če želiš polne glave, lahko isto mapo objaviš na Firebase Hosting (brezplačno na Spark; `firebase.json` z glavami) – to je neobvezna nadgradnja.

---

## 10. Vsakodnevno delo dispečerja

1. **Knjiga / Dan**: vpiši prevoz. Ko začneš tipkati ime pacienta, se ponudijo pacienti iz baze – izbira samodejno izpolni naslov, telefon, način, nalog in cilj. Barva pacienta je trak na levi strani vnosa.
2. **Naslovi** se dopolnjujejo že ob tipkanju (naselja Občine Brežice, ustanove, naslovi iz baze in uvoženi naslovi).
3. **Pacienti**: karton pacienta → **Nov nalog**. Izberi vrsto (**letni**, **mesečni**, **enkratni**, **za čas zdravljenja**); datumi veljavnosti se izpolnijo sami (letni: 1 leto minus 1 dan, mesečni: do konca meseca, enkratni: isti dan, za čas zdravljenja: 27 dni) in jih lahko popraviš. Obvezna polja: številka, naročnik, izvajalec, zdravnik, razlog, relacija (od – do), veljavnost. Nepopoln nalog je označen.
4. **Opozorila o poteku**: letni nalog opozori **30 dni** vnaprej, mesečni in za čas zdravljenja **7 dni** vnaprej (nastavljivo v Nastavitve → Pravila). Če je vpisan nov nalog, ki se začne ob izteku starega, opozorila ni.
5. **Predogled za kopiranje**: gumb pri prevozu ali nalogu odpre predogled (polna oblika, kratka, vrstica za knjigo); klik na vrstico kopira vrstico, »Kopiraj vse« kopira vse.
6. **Razpored**: izberi, kdo je danes na delu, in vozila; aplikacija izračuna posadke, vrstni red, ure odhoda in **ocenjene prihode** (razdelek 10.2). Okvare in servisi so v zavihku **Okvare**.
7. **Objavi razpored**: vsak voznik/spremljevalec prejme svoj del. Spremembe po objavi: ponovno **Objavi**.
8. **Živo**: statusi (dodeljen → sprejet → na poti → na kraju → v vozilu → na cilju → zaključen) in težave (»ni doma«, odklonjen). Ob zaključku se čas in **»Kdo je naredil odvoz«** vpišeta v knjigo sama.

### 10.1 Pravila in izjeme (kako aplikacija »upogne« pravila)

Za vsak dan in za vsak prevoz posebej izbereš, kako strogo naj aplikacija ravna:

| Način | Kaj naredi |
|---|---|
| **Strogo** | Samo običajne zmogljivosti vozil (npr. Avto 13: 4 sedeži) in dolžina izmene. Kar ne gre, ostane nerazporejeno z razlogom. |
| **Samodejno** (priporočeno) | Najprej poskusi strogo; če kaj ostane nerazporejeno ali zamuja, poskusi z dovoljenimi prilagoditvami in izbere boljši razpored. |
| **Prosto** | Takoj uporabi vse prilagoditve (tudi največje zmogljivosti vozil, nadure, daljše čakanje in ovinke). |

- **Zmogljivosti:** vsako vozilo ima običajno in največje število mest (Nastavitve → Vozila): npr. Avto 13 običajno 4, največ 6. Če jih uporabi samo »Samodejno« ali »Prosto«, je **v razporedu izpisano: »PRILAGOJENA PRAVILA: 6 pacientov v Avto 13 (običajno 4)«**.
- **Nadure:** pri zaposlenem v razporedu izberi **Nadure** (brez / do 30 min / 1 h / 2 h / 3 h / 4 h) ali pusti odločiti samodejnemu načinu (do največ nastavljenih nadur). Če izmena nima vpisanega konca, aplikacija izmene ne nadzira.
- **Ročna izjema:** pri prevozu obkljukaj **Izjema pravil** (dovoli prilagoditve samo za ta prevoz), ali pri prevozu v razporedu izberi **vozilo** namesto »Samodejno« (prestavi prevoz na izbrano vozilo, tudi v strogem načinu). Prilagoditve so izpisane.
- **Varnost je trda meja:** ležečega pacienta aplikacija **nikoli** ne uvrsti v vozilo brez nosil, tudi v načinu »Prosto«. Takšen prevoz ostane nerazporejen z jasnim razlogom.
- Vse prilagoditve so izpisane (opozorila rumene barve v razporedu in v besedilu razporeda), da dispečer ve, kaj je bilo upognjeno.

---

### 10.2 Cestno usmerjanje in samodejni razpored

**Kaj se zgodi samo od sebe**
- Razdalje in časi vožnje se računajo **po dejanskem cestnem omrežju** (OpenStreetMap, strežnik OSRM), tudi za vožnje do Ljubljane, Novega mesta, Celja, Maribora, Zagreba in drugih krajev (vgrajena je tabela ustanov in 24 mest). Zračna razdalja se uporabi **samo**, če cestnih podatkov za neko relacijo ni (izklop, izpad strežnika, neznan kraj); takšne vrednosti so povsod označene z **~**.
- Pacienti s **sorodnimi cilji** (npr. UKC, Onkološki inštitut in URI Soča v Ljubljani) gredo lahko v **eni vožnji** z več izstopi; vrstni red pobiranja in izstopov je izračunan tako, da nihče ne zamudi in da je pot kratka. Meje nastaviš v Nastavitve → Izračun (največja vožnja med cilji, največ ciljev).
- Za vsakega pacienta je izpisano: ura pobiranja, **predviden prihod na cilj**, **rezerva** do ure preiskave (rdeče, če bi zamudil) in pri odvozu **čakanje**. Vozila se izbirajo glede na kapaciteto in vrsto prevoza (ležeči, sedeči, invalidski voziček); ležeči pacient nikoli ne dobi vozila brez nosil.
- Aplikacija **poišče učinkovitejši razpored**: poleg prvotnega izračuna preizkusi še nekaj različic (združevanje ciljev, primernejša vozila, drugačen vrstni red dodeljevanja) in izbere najboljšo. Ne sprejme razporeda, ki bi imel več nerazporejenih prevozov, in ne takega z več zamudami, razen če zato razporedi več prevozov. Kar je spremenila, je izpisano v kartici **Predlogi**.
- **Prevozi, ki so že v teku** (posadka je sprejela, je na poti ali je pacient v vozilu), se ne prestavljajo na drugo vozilo.

**Kaj aplikacija opozori** (rdeča/rumena opozorila in Predlogi)
- **nerazporejeni prevozi** z razlogom (npr. manjka voznik, ni vozila z nosili) in predlogom, kaj bi pomagalo (zgodnejši začetek izmene, dodaten voznik, prosto vozilo, način »Samodejno«);
- **zamude** in prevoz, ki bi pacienta pripeljal veliko prezgodaj;
- **konflikti**: prekrivajoči se prevozi iste posadke, isto vozilo dvakrat, isti pacient na dveh prevozih hkrati ali z dvema terminoma, ki ju ni mogoče doseči (npr. ob 9:00 v Ljubljani in ob 9:30 v Novem mestu), odvoz, ki je načrtovan manj kot 15 min po terminu preiskave istega pacienta, prevoz, ki je že v teku, pa bi ga razpored dal drugemu vozilu;
- naslov, ki je daleč od najbližje ceste (možna napaka v koordinatah).

**Vrstica »Cestni podatki«** v Dispečerju se pokaže samo, kadar je kaj narobe (da ne moti): pove, da se podatki nalagajo, ali da strežnik ni dosegljiv (**ni povezave**: razpored se vseeno sestavi z oceno, ponovni poskus teče sam; gumb **Poskusi znova**). Pred **Objavi razpored** aplikacija počaka (do 9 s), da prispejo manjkajoči cestni podatki, zato so objavljene ure čim bolj točne. Pri vsaki vožnji gumb **Pot** pokaže pot po cestah (brez podlage zemljevida; podatki © prispevajoči OpenStreetMap). V pogledu **Živo** je pri prevozih v teku ocena prihoda, izračunana iz zadnjega sporočila posadke.

**Točnost – poštena omejitev:** čas vožnje je izračunan iz cestnega omrežja in hitrostnih omejitev, **brez prometa v živo, zapor in zastojev** (po potrebi nastavi popravek časa, npr. 1,15). Naselja so predstavljena s središčno točko, kraji izven občine s središčem mesta; za vožnje do ustanov (UKC, SB Novo mesto …) so koordinate ustanove. Zato so ure prihoda **ocene**, ne jamstva.

---

### 10.3 Kilometrina OD → DO (brezplačno: naslov OSM + ceste OSM; Google je neobvezen)

**Kaj je kilometrina prevoza:** razdalja **OD → DO** po cestah za osebni avto. Če reševalec na cilju **čaka na pregled**, se prišteje še pot nazaj, zato je »skupaj« = tja + nazaj. Vožnja reševalca od postaje do pacienta in nazaj na postajo **ni všteta** (to ni »OD → DO« prevoza). Če knjiga prevozov zahteva drugače, mi povej: to je ena vrstica v izračunu.

**Zakaj je bila kilometrina prej netočna:** cestno omrežje (OSRM) je bilo že pravo, a za naslov brez znane hišne številke je aplikacija vzela **središče naselja**. Pri »Cesta prvih borcev 18, Brežice« je zato razlika med središčem mesta in pravo hišo lahko več kilometrov (v večjih naseljih še več). Pravi popravek je točka naslova, ne drugačna cesta.

**Kako zdaj deluje (brez Googla):**
1. Vpiši **OD** in **DO** (ali izberi pacienta). Ko vnos potrdiš, aplikacija v OpenStreetMap (Nominatim) poišče **točko naslova** (ulica + hišna številka), nato OSRM izračuna **cestno razdaljo OD → DO** (pri čakanju na pregled tudi DO → OD). Ustanove in klinike imajo točko že v aplikaciji (iskanje ni potrebno).
2. Rezultat se zapiše v vpis z virom **naslov + ceste OSM** in **natančnostjo** vsakega konca poti: hišna številka, ustanova, točka na zemljevidu (= natančno); samo ulica, kraj ni potrjen, središče naselja (= približno, **~** pred številko).
3. Pri približnem vpisu je pod vrstico opozorilo, kateri konec je netočen. Rešitev: vpiši hišno številko ali pritisni **Točka na zemljevidu**, dotakni se zemljevida tam, kjer je hiša, in **Shrani točko**. Točka je **ročni popravek naslova**: velja za vse prevoze z istim naslovom od včeraj naprej (pretekli dnevi ostanejo, kot so bili zapisani), na vseh napravah, in ima prednost pred iskanjem. **Odstrani popravek** vrne iskanje.
4. **Točka pacienta se shrani pri pacientu** (polje `gc`): naslov, ki je bil že enkrat najden, se za ponovne prevoze (npr. dializo trikrat na teden) ne išče znova. Če se naslov pacienta spremeni, se išče znova.
5. **Ročni vpis km** (polje »ročno«) ima vedno prednost in ostane, dokler ga ne izbrišeš (tudi če se izračun konča po vpisu). Uporabi ga, ko je dejanska pot drugačna (zapora, ovinek). **Izračunaj znova** na prevozu ga prepiše.
6. **Dan → Več → Preračunaj kilometrino dneva**, mesečni pregled → **Izračunaj manjkajoče**. Ob odprtju dneva (od včeraj do 14 dni naprej) aplikacija sama dopolni prevoze brez km.
7. **Mesečni pregled → Kilometrina**: skupni km meseca, delež natančnih vpisov, km po dnevih in po vozilih, prevozi brez km. **Prenesi CSV** (brez imen pacientov) ali **CSV z imeni pacientov** (samo za notranjo rabo). CSV ima BOM in decimalno vejico, zato se v slovenskem Excelu odpre pravilno. Natisnjen mesec ima stolpec Km.

**Kaj aplikacija zavrne, namesto da bi molče računala narobe:** zadetek, ki je več kot nekaj kilometrov od prepoznanega kraja (npr. ista ulica v drugem kraju), se ne uporabi; naslov brez kraja dobi oznako »kraj ni potrjen«; točka več kot 400 m od ceste je opozorilo. V vseh primerih vidiš ~ in razlog.

**Kje se razdalja razlikuje od Google Zemljevidov:** OSRM in Google lahko izbereta nekoliko drugačno pot (običajno razlika nekaj odstotkov), zato pri nekaj prvih vpisih primerjaj z Googlom in po potrebi vpiši ročno. Točnost je vedno omejena z OpenStreetMap: če hišne številke tam ni, je točka na ulici ali v naselju (označeno ~).

**Neobvezno: Google.** Če v Nastavitve → Izračun vpišeš ključ Google (11.7), se za kilometrino uporablja Google (plačljivo po zahtevku). Obstoječi vpisi z OSM ostanejo, dokler jih ne preračunaš. Brez ključa je Google izklopljen in se ne kliče nikoli.

**Kdaj se iskanje naslovov ne kliče:** »Išči točke naslovov« je izklopljeno, »Uporabi dejanske ceste« je izklopljeno, naslov je ustanova ali samo naselje (brez hišne številke), ali je strežnik vrnil napako (429: preveč zahtevkov, 403: zavrnjen zahtevek). Aplikacija nato ne ponavlja zahtevkov v zanki in pokaže razumljivo sporočilo; do ponovne vzpostavitve je kilometrina ocena z oznako ~.

**Zakaj dve poti računanja:** razpored (kdo vozi koga, ob kateri uri) računa po splošnih točkah (naselja, ustanove) in matriki razdalj, ker potrebuje na stotine razdalj; točen naslov iščemo samo za vpisane prevoze (en zahtevek na novi naslov). Točka naslova se po potrditvi uporabi tudi v razporedu namesto središča naselja.

### 10.4 Klinike, ambulante in čakanje na pregled

- **Nastavitve → Klinike**: seznam ustanov in njihovih klinik/ambulant (UKC Ljubljana: očesna klinika, kardiološka ambulanta, nevrološka, kirurška, interna … ; UKC Maribor, SB Celje, SB Novo mesto in druge). Dodaš lahko **kliniko** pod katerokoli ustanovo ali **novo ustanovo** (npr. zasebna ordinacija).
- V polje **DO** vpišeš »UKC Ljubljana – očesna klinika« ali samo »očesna klinika« (predlogi se ponudijo med tipkanjem; prepoznana so tudi druga imena, npr. »oči«, »kardiologija«).
- Pri vsaki kliniki nastaviš **privzet čas pregleda (min)**, **pot do ambulante (min)** in naslov. **Naslovi in časi pregleda v seznamu so le začetni predlogi, ki jih je treba preveriti** (zbrani so bili po spominu, ne iz uradnega vira); pred uporabo jih popravi.
- Ko izbereš kliniko, se pri prevozu pokaže vrstica **»Reševalec počaka na pregled«** s privzetim časom pregleda. Čas lahko spremeniš; če ga spremeniš ročno, ga aplikacija ne prepiše več.
- **Kaj planer naredi:** vozilo pacienta po prihodu počaka (čas pregleda + pot do ambulante), nato ga pelje nazaj; prevoz nazaj se **ne vpisuje posebej**, razpored ga upošteva samodejno in ga pokaže pri vožnji (»čaka na pregled«, ura odhoda nazaj, rezerva). Vozilo in posadka sta za ta čas zasedena. Prevozi, ki imajo čakanje, se združujejo samo v vožnje z istim ciljem.
- Poleg čakanja se nastavi tudi **čas nalaganja po načinu** (sede, leže, voziček): Nastavitve → Izračun → parametri.

### 10.5 Dializa: termini in prevoz sede pacientov po dializi

- Možnosti **D1 / D2 / SaD4 pri podatkih pacienta in pri prevozu ni več**. Namesto tega je **Nastavitve → Dializa**: (1) **časi terminov** (dopoldanska 06:30–10:30 in popoldanska 11:30–15:30 sta privzeta; popravi po resničnih urnikih dializnega centra), (2) **register dializnih pacientov**: pacient (iz baze), termin (dopoldanska/popoldanska) in dnevi v tednu.
- Gumb **Naloži dializne paciente** (Knjiga → Dan → **Več**) vpiše prevoze dializnih pacientov za izbrani dan iz registra (tja ob začetku termina, nazaj ob koncu). Ob prijavi se to ne zgodi samo od sebe; pacient mora biti v bazi pacientov.
- Posadka, ki pelje na dializo, ima **po koncu dialize prosti čas**. Planer ji vanj lahko doda **sede paciente** (npr. iz bolnišnice domov), če to ne ovira odvoza dializnih pacientov ob koncu termina. Dializni pacienti imajo pri razporejanju prednost.
- Registra ni treba vzdrževati ročno vsak dan: spremeniš ga samo, ko se pacientu spremeni termin ali dnevi.

### 10.6 Zakaj je vmesnik zdaj mirnejši
- Vsak prevoz je ena **vrstica** (ura, ime, od → do, oznake, km, vozilo). **Odpre se samo ena** vrstica hkrati; ostalo ostane skrito.
- Redko rabljene stvari so pod gumbom **Več** ali v zložljivih razdelkih (npr. dolg seznam parametrov izračuna).
- Barve so rezervirane za pomen (rdeče = zamuda ali napaka, zeleno = natančen km, rumeno = ocena); barve nalogov so samo ozek trak na levi strani.
- Opozorila se pokažejo samo, kadar je kaj narobe (npr. vrstica »Cestni podatki«).

### 10.7 Interaktivni zemljevid (»Pot« in »Zemljevid dneva«)
- **Pot vožnje**: pri vsaki vožnji v Dispečerju (gumb **Pot na zemljevidu**) se odpre pravi zemljevid s podlago, cestno potjo (geometrija OSRM), puščicami smeri, merilom in oštevilčenimi točkami: kvadrat = postaja ali prejšnji cilj, krog = pobere, poln krog = izstop. **Klik na točko** odpre okno (kdo, kdaj, kje); **klik na postanek v seznamu** vožnje pokaže točko na zemljevidu.
- **Zemljevid dneva** (kartica pod razporedom): vse vožnje vseh vozil na enem zemljevidu, barva = vozilo; gumbi z imeni vozil vklopijo ali izklopijo posamezno vozilo. Poti po cestah se naložijo po eno in sproti zamenjajo črtkano orientacijsko črto (podrobnosti in odpravljanje težav: 10.22). Številke so **št. prevozov v knjigi**.
- **Upravljanje**: povleci (miška ali prst), kolešček ali dva prsta za povečavo, dvojni klik oziroma dvojni dotik, gumba **+ in −**, **cela pot** (⌖), **čez cel zaslon** (⤢, Esc zapre), **podlaga** (vklop/izklop za to napravo). S tipkovnico: puščice, + in −, 0 = cela pot.
- Brez podlage (izklop, brez povezave, blokirano) se prikažeta samo pot in točke na nevtralni mreži; aplikacija ob izpadu to pove v zemljevidu. Črtkana črta pomeni, da cestna geometrija ni na voljo (samo orientacija, ne razdalja).

### 10.8 Hitri vnos, kopiranje, ponavljanje in tisk (delo po papirni knjigi)
Aplikacija posnema način, kako dispečer danes piše v knjigo (razdelek 10.9), vendar brez prepisovanja.
- **Hitri vnos** (vrstica nad seznamom prevozov): piši kot na papir, npr. `Novak Ivan, Dobova 25, OI LJ, 8:00` ali `Pacient 08; Dobova 14 > UKC LJ; ob 9.30; leže`. Pod vrstico vidiš, kaj je razbrala (ime, od, do, ura, način, opomba); **Enter** vpiše prevoz v prvo prosto polje in ostane v vrstici za naslednjega. Prepozna kratice ustanov (OI LJ, O.I. LJ, SBB, UKC LJ, ZD KK, IMI LJ, INT II, dializa …), pacienta po bazi (»Doma« vzame naslov pacienta, prevzame tudi telefon in način), uro (`8:00`, `ob 9.30`, `8h`), način (`leže`, `utila`, `vzorci`) in opombe (`brez spremljevalca`, `kisik` …). Če ustanova stoji pred naslovom (`SBB, Dobova 7`), je to odvoz iz ustanove domov.
- **Vzorci**: način prevoza **Vzorci** (npr. odvoz vzorcev v IMI LJ) ne zasede sedeža in ne potrebuje pacienta; razpored ga prišteje k vožnji v isto mesto.
- **Hitre opombe**: pod poljem Opomba so gumbi (brez spremljevalca, invalidski voziček, kisik, počaka na pregled …): klik doda ali odstrani opombo.
- **Kopiraj prevoze z drugega dne** (Več pri dnevu): izbereš dan (privzeto prejšnji z vpisi), odkljukaš prevoze in kopiraš. Kopirajo se ime, ura, naslova, način, opomba in že izračunan km; opravljeno, stanje in posadka ne. Enaki prevozi, ki so že vpisani, se preskočijo.
- **Ponovi prevoz** (Več pri prevozu): za naslednji delovni dan, do konca tedna ali naslednjih 5 delovnih dni (vikendi in prazniki se preskočijo), npr. za obsevanja.
- **Natisni knjigo dneva (OBR REŠ 08)** (Več pri dnevu): tri strani A4 v obliki papirne knjige: prevozi 1–10, 11–24 (ime, od, do, ura prevoza, ura pobiranja po razporedu, vozilo, opomba; odpovedani prečrtani rdeče), nato posadke po vozilih (voznik, spremljevalec, št. prevozov, začetek) in posebnosti dneva. Oznako obrazca lahko spremeniš v `settings.formCode` (privzeto OBR REŠ 08); številke različice obrazca aplikacija ne pozna.

### 10.9 Kako dispečer dela danes in kaj aplikacija samodejno naredi
Analiza fotografij papirne knjige za deset dni (7., 8., 20., 22. 10. ter 5., 6., 9., 10., 11. in 12. 11. 2026; brez imen, telefonov in hišnih naslovov iz fotografij – v paketu so samo izmišljeni podatki):
| Danes na papirju | V aplikaciji |
|---|---|
| Prevozi se vpisujejo v oštevilčena polja 1–24 (ime, od, do, ura), tudi v kratkih oznakah (OI LJ, SBB, IMI LJ, ZD KK, Doma) | **Hitri vnos** in razpoznava kratic ustanov; št. prevoza je zaporedna številka polja |
| Ura pobiranja se računa na pamet in piše ob robu | Razpored izračuna **uro pobiranja** po cestah in jo pokaže pri prevozu in na izpisu |
| Večino prevozov v isto mesto (npr. Ljubljana) opravi ena ekipa v eni vožnji; nenujna ekipa (NN) vozi lokalno, dializna ekipa dializo in kratke vožnje | Razpored združuje cilje v eno vožnjo, NN ekipo praviloma ne pošlje daleč (**Nastavitve → Izračun → NN ekipa: najdlje od postaje**, privzeto 60 km), vozilo »primarno dializa« ima prednost za dializne in lokalne vožnje |
| Pacienti z istimi dnevi (obsevanja, dializa) se vsak dan prepisujejo | **Kopiraj z drugega dne**, **Ponovi prevoz**, **Naloži dializne paciente** |
| Pacient čaka na pregled, nato vožnja nazaj | **Čakanje na pregled** pri kliniki in samodejna vožnja nazaj |
| Vzorci v laboratorij (»Vzemi vzorce za IMI«) | Način **Vzorci**; hitri vnos razume tudi »Vzemi vzorce za IMI LJ« |
| Pri dializi namesto ure piše »Dop« ali »Pop« | Hitri vnos razume **dop** / **pop**; ura je začetek (tja) oziroma konec (nazaj) termina iz Nastavitve → Dializa |
| Spodaj tabela: vozilo, voznik, prevozi, posebnosti (»ob 6:00«) | **Posadke po vozilih** v razporedu in na izpisu |
| Opombe »brez spremljevalca«, »voziček« … | **Hitre opombe** |
| Kilometrina in ocena poti na pamet | Km po Googlu ali cestah, **zemljevid** poti in dneva |
**Kaj so pokazali dnevi 5., 6. in 11. 11.** (dodani 11. 11., za umerjanje):
- Dispečer v eno vožnjo v Ljubljano združi tudi **8 pacientov z urami preiskav od 7:30 do 11:00**; pacienti na cilju čakajo tudi več ur, ker s tem prihrani cel drug avto. Razpored zato za **oddaljene cilje** (Ljubljana, Novo mesto; več kot 40 min vožnje od postaje) preizkusi tudi različice z razponom ur do **180 min** (Nastavitve → Izračun → »Okno združevanja pri oddaljenih ciljih«). Med različicami izbere tisto z manj kilometri, a čakanje pacientov nad eno uro pred preiskavo šteje v oceno, zato ob dovolj prostih vozilih pacientov ne pusti čakati.
- **NN ekipa v prvih petih dneh ni vozila v Ljubljano**, samo v Novo mesto, v dializo in lokalno. Kazen za dolge vožnje NN ekipe je zato višja (po potrebi še vedno možno, a samo če drugače ne gre). *Dopolnitev v2_7: v dneh 7., 8., 20., 22. 10. in 12. 11. je NN ekipa vozila tudi v Ljubljano in Maribor, kadar je bil pacient ležeč ali na utilah, saj samo ta vozila prevažajo nosila. Kazen zato ostaja mehka, vozilo z nosili pa je za takšne prevoze vedno dovoljeno.*
- Pri dializi je v knjigi samo »Dop« ali »Pop«: razpored zdaj sam vzame uro termina (prej je takšen prevoz razporedil na konec dneva).
- Kraji, ki jih dispečer piše po svoje, so zdaj prepoznani: *Stara vas*, *Zakot* (del Brežic), *Ginekolog LJ*, *Poliklinika LJ*, *SB Trbovlje*, *ZD Sevnica*, *KT*, *ITP* (obe kot SB Brežice), *Carlos/Spar* (prevzemna točka v Brežicah).
- **Ujemanje z dispečerjem** (delež parov prevozov, ki so v razporedu in v resnici v istem ali različnem vozilu): **85 %** na vseh petih dneh (prejšnja različica: 79 %). Dneva 6. in 9. 11. se ujemata v celoti, 5. 11. 92 %, dneva 10. in 11. 11. slabše (62 % in 69 %): tam je dispečer porazdelil vožnje glede na to, katera posadka je prosta za vrnitev iz dialize in za popoldanske vožnje, česar iz knjige ni mogoče razbrati. To je dober pokazatelj, kje razpored še ni natanko kot dispečer; dispečer lahko vedno izbere način »prosto« ali razpored popravi ročno.
- Zagon primerjave: `cd source && node tests/real-eval.js` (novi resnični dan dodaš v `tests/real-days.js`, brez pravih imen).

**Kaj so pokazali dnevi 7., 8., 20., 22. 10. in 12. 11.** (dodani 12. 11. 2026; 14 fotografij, zdaj skupaj deset dni, 14 do 22 prevozov na dan):
- **»Dializa KK« je dializni center v Krškem** (Nefrodial; KK je krška registrska oznaka; pacienti iz bolnišnice se tja vozijo z reševalcem). Privzeti cilj je zato **Dializni center Krško**, ne več SB Brežice. Koordinate so približne: **preveri** in po potrebi izberi drugo ustanovo v Nastavitve → Dializa (»Kje je dializni center?«). Ime »SB Brežice – dializa« je še vedno na voljo kot izbira. Popravljeno tudi: prej je ime »SB Brežice – dializa« tiho postalo »SB Brežice«, zato nastavitev dializnega centra pri takšnih prevozih ni delovala.
- **Dializni prevozi so v razporedu vedno prvi.** Termin dialize je fiksen (ni ga mogoče zamakniti), zato jih razpored zdaj razporedi pred drugimi vožnjami istega vozila. Prej je lahko dializa zaradi daljših vožnj istega vozila zamudila tudi 4–5 ur.
- **Primerjava z dispečerjem po isti oceni** (`tests/real-eval.js`): na sedmih dneh, kjer se dispečerjev razpored v modelu izide (pri ostalih treh bi zahteval vozila ali ekipe, ki jih podatki iz knjige ne pokažejo), ima razpored aplikacije **5 % manj km (6554 proti 6908) in 47 % manj minut zamude (1062 proti 2021)**. Ujemanje parov prevozov na vseh desetih dneh je 74 %: dispečer odloča tudi po tem, kdo je ravno prost za vrnitve in popoldanske vožnje, česar knjiga ne pokaže, zato je merilo kakovosti zdaj predvsem km in zamude, ne enakost.
- Nova imena ciljev: **DSO Loka** (ne več DSO Brežice; domnevno Trubarjev dom upokojencev, Loka pri Zidanem Mostu: **preveri**), **Šmarješke Toplice**, **Zdravilišče Laško**, **Terme Čatež**, **Stomatološka klinika LJ**, **Dermatološka klinika LJ**; naselja z drugačnim zapisom (*Orešje*, *Gornje Skopice*); hitre opombe *dodatna dializa*, *sprejem*, *ne prej*, *MRSA*, *pride pred reševalno*.
- Vozila z nosili (15, 16, 17 in 07) so v teh dneh vozila tako nenujne kot redne ekipe; v preizkusih imajo zato oznako »oboje«. Kapacitete (npr. dva sedeča na utilah v vozilu 17) so ocena iz knjige: popravi jih v Nastavitve → Vozila.
- **Preglednejši zaslon Dispečer** (naloga: »manj zapleteno«): zaslon je bil pri 22 prevozih visok okoli 8600 slikovnih točk, zdaj okoli 2200. Zgoraj je **Objavi razpored**, nato ena vrstica povzetka (prevozi, vozila, km, zamude), opozorila (več enakih o zgodnjem štartu je združenih v eno), **tabela razporeda** (kot spodnja tabela v papirni knjigi) in šele nato podrobnosti: **pravila razporejanja** (z vsemi prilagoditvami pravil), predlogi, zemljevid dneva, **podrobnosti po posadkah** (zložene; gumb *Razširi vse*) in **Zaključek prevozov** (zložen). Nič ni odstranjeno, samo skrito do klika.


---

### 10.10 Skeniranje naloga za prevoz (samodejno izpolnjevanje)
**Pacienti → Skeniraj nalog.** Fotografiraj nalog (ali izberi PDF-sken) **ali prilepi besedilo**; aplikacija prebere številko naloga, zavarovano osebo (ime, številko zavarovane osebe, naslov, telefon), izvajalca in zdravnika, relacijo OD–DO, razlog, datum izdaje in veljavnost ter opombe. Nato se odpre **pregled**: vsako polje preveriš in popraviš, neprebrana polja so označena »ni prebrano«, prebrano besedilo je na voljo za primerjavo. **Šele »Shrani pacienta in nalog« kaj zapiše.**
- **Obstoječ pacient:** če ga aplikacija prepozna (po številki zavarovane osebe, sicer po imenu), ponudi **dodajanje naloga pacientu**; obstoječi podatki pacienta se ne prepišejo (izpolnijo se samo prazna polja). Isti nalog (ista številka) se **posodobi**, ne podvoji.
- **Datum rojstva in e-pošta se ne shranita.** V dnevnik sprememb gre samo, da je bil nalog skeniran (brez imen, naslovov in številk).
- **Prilepljeno besedilo** deluje vedno in brez omrežja: iPhone → v polje se dotakni → ikona kamere → »Skeniraj besedilo«; Android → Google Lens → kopiraj besedilo; PDF z besedilnim slojem → označi, kopiraj, prilepi.
- **Slika ali PDF:** velik PDF-sken s telefona (5–15 MB, slika strani) je podprt; prebere se prva stran. Slika se pred branjem pretvori v sivine z razširjenim kontrastom. Prvi prenos programa (11.10) lahko traja minuto ali dve, nato je v predpomnilniku brskalnika.
- **Prenovljen skener (v2_12):** okno kaže **sliko ob poljih** (povečaš jo z dotikom; slika ostane samo v oknu in se ne shrani), **vsako polje je označeno**: oranžno »ni prebrano«, rumeno z razlogom, če je videti napačno (številka zavarovane osebe mora imeti 9 števk, telefon 8–13 števk brez črk, ime vsaj dve besedi brez številk, naslov presledek ali številko). Če razpoznava ne uspe, okno **pove korak, na katerem se je ustavila** (prenos programa, prenos slovenskega modela, branje slike) in ponudi **»Poskusi znova«**, **»Vnesi ročno ob sliki«** (polja izpolniš ob sliki, brez razpoznave) in **»Kopiraj poročilo o napaki«**. **»Preizkusi razpoznavo«** v prvem oknu preveri, ali razpoznava na tej napravi sploh deluje (brez fotografije), in ob napaki izpiše razlog.
- **Kaj se ne prebere:** rokopis (razen če je zelo čitljiv), polja s kodami (5 razlog, 10 vrsta prevoza, 11 …) in kar je prečrtano. Aplikacija tega ne ugiba: polje ostane prazno in te opozori. Obrazec je **brez besedilnega sloja** (slika), zato je pri PDF-skenu potrebna razpoznava iz slike.

### 10.11 Natisni v nalog: samo podatki posadke na papirnat obrazec
Papirnati **Nalog za prevoz (Obr. NLG/05)** položiš v tiskalnik, aplikacija pa natisne **samo** podatke, ki jih izpolni posadka, v tabelo **PREVOZI** (sprednja stran: vrstice 1–11, hrbtna: 12–40 = 40 vrstic na list): **datum, čas od–do, reg. št. vozila, km, štartnina, spremljevalec in ime voznika** (v celico »Podpis voznika«, drobno zgoraj; podpis ostane lastnoročen, izklop: Nastavitve → Tisk naloga). **Imena, naslova in drugih podatkov pacienta se ne natisne**; natisnjeni so samo ti podatki na belem papirju, vse drugo je že na obrazcu.
- **Kako:** Pacienti → nalog pacienta → **Natisni v nalog**. Opravljeni prevozi tega naloga so že označeni, vrstice lahko popraviš (vsaka celica je polje) ali izklopiš. Za vsak list in stran je svoj gumb (npr. »List 1 · sprednja stran · vrstic 3 (št. 1–3)«). Tiskalnik: **A4, merilo 100 %** (ne »prilagodi strani«), brez glave in noge.
- **Vrstice se pomnijo:** po izpisu potrdiš **»Da, zapomni vrstice«**: aplikacija si zapomni, katere vrstice naloga so že natisnjene (pri prevozu in nalogu). Naslednjič je začetna vrstica prva prosta, že natisnjeni prevozi niso več predizbrani. Če izpis ni uspel, ne potrdiš in ponoviš.
- **Registrske tablice:** Nastavitve → **Vozila** → stolpec **Reg. tablica** (npr. KK AB-123). Natisne se tablica vozila, v katerem je bil prevoz.
- **Od kod so podatki (samodejno):** posadka in vozilo iz **razporeda dneva**; pri že opravljenem prevozu (ni več v razporedu) po objavljenem razporedu (ključ ekipe), sicer po imenu v polju »Kdo je naredil odvoz«, sicer če je tisti dan samo ena ekipa. **Če ekipe ni mogoče določiti, tablica ostane prazna** (ne ugiba): vpišeš jo v pregledu. **Čas od** = pacient v vozilu (ali odhod k pacientu: Nastavitve → Tisk naloga → »Čas od je«), **čas do** = na cilju; če časov ni zabeleženih, se vzame čas iz razporeda. **km** = kilometrina iz knjige (pri čakanju na pregled vključuje pot nazaj); decimalke nastaviš (0 ali 1).
- **Štartnina:** Nastavitve → **Tisk naloga** → polje Štartnina (npr. 3,50): natisne se pri vsakem prevozu. **Zneska ne poznam in ga nisem vpisal**: prazno polje pomeni, da se štartnina ne natisne. Vpiši veljavni znesek po pravilih ZZZS/pogodbe.
- **Poravnava (obvezno enkrat):** tiskalniki se razlikujejo za nekaj milimetrov. Nastavitve → Tisk naloga → **Natisni preizkus: sprednja stran / hrbtna stran**: natisne črte celic in nekaj izmišljenih vrstic na navaden papir; papir in obrazec pridrži proti svetlobi in po potrebi popravi **premik (mm), širino/višino (%) in pisavo (pt)**. Ko črte sedejo, je poravnava shranjena za vse. Hrbtna stran ima lahko drugačen odmik kot sprednja (obrazec je dvostranski): preveri obe.
- **Več kot 40 vrstic:** aplikacija ti pove, da je za nov list potreben nov obrazec.
- Gumb je na voljo dispečerju; nastavitve tiska ureja skrbnik.

### 10.12 Natisni knjigo meseca (cela knjiga kot papirna)
**Knjiga (mesec) → Natisni knjigo.** Na koncu meseca natisneš **celotno knjigo**, kot je papirna: naslovnica, kazalo in za **vsak dan** obrazec **OBR REŠ 08** (prevozi 1–10, 11–24, po potrebi nadaljevalne strani, nato posadke po vozilih in posebnosti dneva) ter **mesečni povzetek**. Vsi opravljeni prevozi so vpisani, kot jih piše papirna knjiga: ime, od, do, ura prevoza, **dejanska ura pobiranja** (če je zabeležena, sicer načrtovana, z »~« če je zamujala), **vozilo**, opomba in **✓ ime tistega, ki je prevoz opravil**; odpovedani prevozi so prečrtani z »ODPOVEDANO«.
- **Strani so oštevilčene** (»str. N / M«) in v kazalu. **Obojestransko** (privzeto): vsak dan se začne na desni strani lista; zadnja stran dneva je črtana stran za opombe; rob za vezavo se po straneh menja (levo/desno), **privzeto 12 mm** (nastavljivo). Brez obojestranskega tiska je knjiga krajša.
- **Možnosti:** naslovnica in kazalo, obojestransko, mesečni povzetek (št. prevozov, kilometrina in prevozi po vozilih, podpis), izpusti dneve brez vpisov (privzeto so v knjigi vsi dnevi, tudi prazni, kot v papirni), stolpec »Km« (v papirni knjigi ga ni). Izbira se **zapomni v tej napravi** (ne v oblaku).
- **Predogled (pred tiskom):** v oknu vidiš **eno stran naenkrat, enako natisnjeni** (A4 pokončno; siv pas ob notranjem robu je prostor za vezavo in se ne natisne). **◀ ▶** (ali smerni tipki), vnos številke strani, **»Skoči na dan«** (naslovnica, kazalo, vsak dan, povzetek) in povečava (prilagodi zaslonu / 100 % / 150 %). Deluje enako na **računalniku in telefonu**: na telefonu so možnosti knjige zložene (»Možnosti knjige«), predogled je čez širino zaslona; za branje drobnega tiska izberi 100 % ali 150 % (stran se drsi) ali povečaj s prstoma.
- **Dve poti do papirja ali PDF:** **»Natisni knjigo«** (računalnik) odpre okno tiskanja za celo knjigo; **»Odpri za tisk / PDF«** (telefon, ali kadar prva pot ne deluje) odpre knjigo **v novem zavihku**: tam v meniju brskalnika (Android Chrome: ⋮ → Deli/Natisni; iPhone Safari: »Deli« → **Natisni**, nato s pinch-zoomom na predogledu dobiš PDF ali **Shrani v Datoteke**) izbereš **Natisni** ali **Shrani kot PDF**. Če brskalnik pojavno okno blokira, aplikacija to pove; dovoli pojavna okna za to stran.
- **Tiskalnik:** papir **A4 pokončno**, merilo **100 %** (ne »prilagodi strani«), brez glave in noge strani. Obojestransko: **obrni ob dolgem robu**. V pogovornem oknu tiskanja lahko izbereš tudi **Shrani kot PDF**.
- **Prevozi z oznako ⚠ preveri** (prebrani s fotografije in še nepotrjeni, glej 10.13) so v knjigi označeni z **⚠ preveri (polje)**, dokler jih ne potrdiš. Tako nepotrjen vpis ne ostane neopažen v natisnjeni knjigi.
- **Samo seznam (ležeče)**: stari, krajši izpis (ena tabela po dnevih, A4 ležeče) je ostal kot gumb v oknu.
- **Predlagam:** prvi mesec natisni en dan in ga **primerjaj s papirno knjigo**; razlike v stolpcih, naslovih ali obliki mi sporoči, da jih prilagodim. Oblika temelji na fotografijah papirne knjige.
- V Firebase načinu se podatki za mesec naložijo ob odprtju okna; če povezava ne deluje, okno pove, da podatkov ni mogoče naložiti (tiskanje je takrat onemogočeno, da ne natisneš nepopolne knjige).

### 10.13 Skeniraj stran knjige (fotografija → vpis z označbami nejasnega)
**Knjiga (mesec) → Skeniraj stran knjige** (ali v dnevu). Fotografiraj **stran papirne knjige** (ali izberi PDF-sken; več fotografij istega dne naenkrat). Aplikacija prebere **datum, številke polj, imena, naslove, ure in način prevoza** ter jih pokaže v **pregledu**: pri vsaki vrstici je **slika izreza vrstice** s fotografije in polja za popravek. Šele **»Vpiši …«** zapiše prevoze v izbrani dan.
- **Kartice prevozov (v2_11_1):** prava stran knjige ni tabela, ampak **kartice**: ena na prevoz (ime, »OD / DO«, »Tel / Način prevoza«, ura ob levem robu). Aplikacija jih najde po **natisnjenih oznakah**, upošteva nagib in ukrivljenost lista, vsako kartico **poravna in izreže** ter jo pokaže **ob poljih** (pasica na vrhu pove, da je pisava prebrana le deloma). V polja se vpiše **samo preverjeno** (ime ali kraj iz baze, veljavna ura, telefon, »sede«, »leže«, »utila«); slabo prebrana **ura ali telefon sta samo predlog** (rumeni gumb: klik ga vpiše), neberljivo **ostane prazno in rdeče**. **Izbira bolnika iz baze** izpolni naslov in telefon (rumeno: primerjaj z izrezom). **Prazne kartice** (nič napisanega) so v zloženem razdelku **»kartic je videti praznih«**: niso izgubljene, z **»Ni prazna: vnesi ta prevoz«** jih preneseš med vrstice. Pregled pove število najdenih kartic, zato primerjaj z listom (10 na prvi strani, 11–24 na drugi).
- **Označbe (barva, simbol in besedilo, da jih ne spregledaš):** **✔ zeleno** = prebrano zanesljivo, **⚠ rumeno** = preveri (npr. neznan pacient, kraj, ki ga aplikacija ne pozna, slabo berljivo, ugibana številka polja), **✖ rdeče** = popravi (ni berljivo, ura ni veljavna ...). Pod vsakim označenim poljem je **razlog**, ob njem pa **predlogi** (pacienti iz baze, znani kraji in ustanove): klik na predlog izpolni polje in ga potrdi. Vrstica na vrhu kaže **✔ n · ⚠ n · ✖ n**, gumb **»Skoči na naslednje nejasno«** pelje na naslednje označeno polje, **»Samo nejasno«** skrije zelene vrstice.
- **Rdeče vrstice niso izbrane za vpis**, dokler jih ne popraviš ali izbereš sam. Popravljeno polje postane zeleno. **»Vse je prav«** potrdi vrstico, ko si jo primerjal s sliko.
- **Karkoli ostane nepotrjeno, se vpiše z oznako ⚠ preveri** (v dnevu rumen znak pri prevozu, pas z razlago in gumbom **Preverjeno** ob odprtem prevozu, opozorilo v seznamu opozoril dneva in znak v natisnjeni knjigi meseca). Oznaka ostane, **dokler je ne potrdiš**; nič se ne vpiše neopazno.
- **Datum** je prebran s slike in je **vedno označen kot »preveri«**, dokler ga ne potrdiš (napačen datum bi postavil vso stran v napačen dan). Če ga ni mogoče prebrati, ga vpišeš ročno. Če izbrani dan že ima vpise, se vrstice vpišejo v svoje polje, če je to zasedeno pa v prvo prosto; enaki prevozi se preskočijo.
- **»Prevozi so že opravljeni«** (privzeto vklopljeno za pretekle dneve): vpisani prevozi se označijo kot opravljeni (knjiga za nazaj).
- **Fotografiranje:** knjiga ravno, cela stran v kadru, brez sence in bliska, telefon vzporedno z listom; ena fotografija = ena stran. Aplikacija sama poravna nagnjeno stran in odstrani črte tabele, preden prebere besedilo.
- **Zasebnost:** branje poteka **v tvoji napravi** v izoliranem okvirju (kot pri skeniranju naloga, 10.10); fotografija in izrezi vrstic se **ne pošljejo in ne shranijo** (ostanejo samo v pogovornem oknu, dokler ga ne zapreš). V dnevnik sprememb gre samo datum in število vpisanih prevozov (brez imen in naslovov). Pozor: **ob prvi uporabi se prenese program in slovenski jezikovni model** (11.10).
- **Iskreno o točnosti:** **tiskano ali lepo čitljivo pisavo** aplikacija prebere dobro. **Ročne pisave papirne knjige (imena, naslovi) brezplačna razpoznava v napravi večinoma ne prebere**: na štirih pravih fotografijah je bilo zanesljivo najdeno le, **kje je kartica, katera je prazna in kaj je natisnjeno**. Pričakuj, da bo večina polj prazna in rdeča, ob njih pa je **slika kartice**: ime izbereš s seznama bolnikov (ob izboru se naslov in telefon izpolnita sama), uro in telefon pa po potrebi z enim klikom na predlog. To je hitreje od pisanja vsega, a **ni popolnoma samodejno**. Za samodejno branje rokopisa je potrebna **oblačna razpoznava** (fotografija gre Googlu): **to je odločitev o varstvu podatkov, ki je ne vklopim sam**. Možnost je vgrajena, a izklopljena (razdelek **11.11**, pogoj 0.2 točka 8); v poskusu na mojih zaslonskih slikah rokopisa v telefonu ni mogoče prebrati niti vrstico za vrstico.
- Aplikacija **ne ugiba tiho**: nejasno označi, ne popravi na videz verjetno vrednost brez opozorila (izjema: zelo podobno ime pacienta iz baze ali znan kraj se popravi in to piše pod poljem).
- Če se stolpci ne berejo pravilno: fotografiraj bolj ravno in bližje, ali v `config.js` → `ocr` poskusi `bookPsm: '6'` (privzeto `'11'` za kartice; če stran ni videti kot kartice, se samodejno uporabi še `'4'`).
- **Hitrost (v2_11):** program za branje (jedro ~5 MB in slovenski model ~2 MB) se **prenese enkrat**, takoj ob odprtju okna, med tem ko izbiraš fotografijo; vrstica na vrhu pove »razpoznava se pripravlja« / »pripravljena«. Vse strani v isti seji se berejo brez ponovnega prenosa. Seja se po 6 minutah mirovanja sprosti (pomnilnik telefona); ob naslednjem odprtju se prenos ponovi. Prvi prenos na mobilnih podatkih zahteva ~7 MB, zato priporočam **Wi-Fi**.
- **Med branjem** vidiš korak (npr. »prenašam jedro razpoznave«, »berem besedilo 40 %«), **pretekli čas** in gumb **»Prekini«**. Če se branje 75 s sploh ne premakne, se samo prekine z razlago (najpogosteje počasna ali prekinjena povezava do `cdn.jsdelivr.net`). Na telefonu lahko ena stran traja do dve minuti.
- **Če branje ne uspe ali ga prekineš:** fotografija ostane. **»Vnesi ročno ob fotografiji«** odpre 12 praznih vrstic (»+ Dodaj vrstico«) ob **celi fotografiji**; ime izbereš s seznama bolnikov (ob točnem ujemanju se podatki bolnika izpolnijo), ročno vpisane vrstice niso označene z ⚠, ker jih je vpisal dispečer. **»Poskusi znova«** ponovi branje brez nove izbire fotografije. Tudi pri uspešnem branju je v pregledu zložljiva **»Cela fotografija strani«** (povečava z gumbom) za primerjavo.

## 11. Vzdrževanje

### 11.1 Posodobitev aplikacije
1. Nova različica pride kot nova mapa `web/`. V GitHub repozitoriju naloži datoteke čez stare (**Add file → Upload files**; **ne prepiši `config.js`** s tistim iz paketa: tam so spet `VSTAVI-…` in aplikacija bi prešla v lokalni način; izjema je, če v tej različici piše, da se je spremenil) → **Commit changes**. Različica v2_9/v2_9_1/v2_10 `config.js` ne zahteva spremeniti: blok `ocr` je neobvezen (privzete vrednosti so vgrajene; `bookPsm` je neobvezen).
   **Od v2_12 tudi:** odpri `firestore.rules` iz paketa, v Firebase konzoli (Firestore → Rules) **zamenjaj vsebino in pritisni Publish**: dispečer sme v `cfg/main` zapisati še `placeGeo` (točke klinik) in `shifts` (izmene); brez tega aplikacija pri dispečerju ne bo shranila izmen in točk (skrbnik jih shrani vedno).
2. Po 1–3 minutah se aplikacija na napravah posodobi ob naslednjem odprtju (včasih ob drugem odprtju).

### 11.2 Varnostna kopija (enkrat tedensko, skrbnik)
1. **Nastavitve** → **Podatki** → **Izvozi podatke**. Prenese se datoteka `knjiga-prevozov-DATUM.json` s celotno knjigo (vsi dnevi), pacienti in nastavitvami.
2. Datoteka vsebuje zdravstvene podatke: **shrani jo samo v šifrirano mapo ali na šifriran disk ZD**, nikoli v GitHub, e-pošto ali javni oblak.
3. Obnova: **Podatki** → izberi datoteko → **Uvozi podatke** (samo skrbnik).
4. Preizkusi obnovo enkrat na testnem projektu.

### 11.3 Naslovi do hišne številke
Vgrajena so vsa naselja Občine Brežice, ustanove in del ulic v Brežicah. **Popolnega registra ulic in hišnih številk iz tega okolja ni bilo mogoče pridobiti** (zunanje strani so bile blokirane), zato uvoz izvedeš sam:
1. Pridobi seznam naslovov občine Brežice iz **registra prostorskih enot (RPE)** Geodetske uprave RS (e-Prostor, eprostor.gov.si; postopek prenosa se pri GURS občasno spreminja). Datoteko shrani kot CSV.
2. CSV mora imeti stolpce za ulico, hišno številko (in neobvezno dodatek), naselje, ter koordinate: **lat/lon (WGS84)** ali **E/N (D96/TM)**. Stolpec »občina« je neobvezen; naslovi izven Občine Brežice se preskočijo. Število uvoženih in preskočenih vrstic se izpiše.
3. V aplikaciji: **Nastavitve** → **Naslovi in naselja** → izberi CSV.
4. Da bodo naslovi na vseh napravah: klikni **Prenesi naslovi.json**, datoteko naloži v GitHub poleg `index.html` (**Add file → Upload files**). Aplikacija jo naloži sama.
5. Pozor: uvoz s pravo datoteko GURS v tem paketu **ni preizkušen** (preizkušen je bil samo vzorčni CSV).
6. **naslovi.json lahko naložiš tudi sam (v2_12_2):** **Nastavitve → Klinike → kartica »Naslovi iz datoteke (naslovi.json)«** (ali Naslovi in naselja → izbira datoteke). Datoteka je seznam `[naslov, lat, lon]`, enako obliko ustvari »Prenesi naslovi.json«; sprejmem tudi objekte (`naslov`/`lat`/`lon` ali `ulica`/`hs`/`naselje`), GeoJSON točke in varnostno kopijo aplikacije (polje `addr`), obrnjen vrstni red (lon, lat) se popravi. Koordinate morajo biti v WGS84 na območju Slovenije z okolico (npr. Zagreb, Gradec, Trst); **ni omejitve na Občino Brežice** kot pri CSV, da lahko naložiš tudi naslove klinik v Ljubljani, Celju ali Novem mestu. Za koordinate D96/TM uporabi CSV. **JSON se doda k že uvoženim naslovom** (isti naslov: velja novejši), **CSV jih nadomesti** kot doslej. Največ 40.000 naslovov; po uvozu piše, koliko jih je bilo prebranih, novih in popravljenih.

### 11.4 Logotipa
**V paketu sta logotipa že vključena** (`logos/zd-brezice.png` in `logos/nmp.png`). Logotip ZD Brežice je bil dobljen kot zelo majhna in zamegljena slika, zato je v paketu **čista ponovna izdelava** (znak in napis iz iste slike, črkovno ponovno postavljen): **to ni uradna datoteka**. Za uradni videz ju zamenjaj z originalnima datotekama iz tajništva (korak spodaj).
1. Preimenuj datoteki v `zd-brezice.png` in `nmp.png` (PNG, prosojno ozadje, višina vsaj 120 px).
2. GitHub → mapa `logos` → **Add file → Upload files** → naloži obe datoteki → **Commit changes**.
3. Logotipa se pokažeta v zgornji vrstici in na prijavi. Za preizkus ju lahko naložiš tudi v **Nastavitve → Logotipi** (velja samo za tisto napravo). Uporabi uradni datoteki iz tajništva.
4. Ikona aplikacije na telefonu je splošen znak križa (ni uradni logotip); za lastno ikono zamenjaj datoteke v mapi `icons` (192×192, 512×512, maskable 512×512, 180×180 `apple-touch-icon.png`).

### 11.5 Poraba kvote
Firebase konzola → **Firestore Database** → **Usage**. Če se približuješ 50.000 branj na dan, zmanjšaj število hkrati odprtih dispečerskih naprav ali me kontaktiraj za optimizacijo.

### 11.6 Cestni podatki: preverjanje, `razdalje.json` in lasten strežnik
1. **Preveri povezavo** (skrbnik): Nastavitve → Izračun → **Preveri cestne podatke**. Aplikacija vpraša strežnik za pot Brežice → UKC Ljubljana (pričakovano okoli 100 km in 65–75 min) in izpiše rezultat. **To naredi pri prvem zagonu**: v okolju, kjer je bil paket narejen, javni strežniki niso bili dosegljivi, zato je delovanje preizkušeno samo proti posnetku dokumentiranega API-ja (razdelek 14).
2. **Vnaprej pripravljena datoteka `razdalje.json`** (priporočeno, neobvezno): klikni **Predpripravi vse relacije** (aplikacija prenese razdalje med vsemi naselji, ustanovami in mesti; traja od nekaj sekund do minute), nato **Prenesi razdalje.json** in datoteko naloži v GitHub poleg `index.html` (**Add file → Upload files**), kot pri `naslovi.json`. Vse naprave potem poznajo razdalje med splošnimi točkami brez klica strežnika; strežnik je potreben samo še za naslove, ki niso v seznamu. Datoteka vsebuje samo koordinate splošnih točk in številke, nobenih podatkov o pacientih. Ponovi, če spremeniš koordinate naselij.
3. **Lasten strežnik OSRM** (za redno delo s pravimi pacienti): OSRM je prosta programska oprema; za Slovenijo zadošča majhen strežnik. Po dokumentaciji projekta OSRM (github.com/Project-OSRM/osrm-backend) se podatki pripravijo z orodji `osrm-extract`, `osrm-partition`, `osrm-customize` iz izvoza OpenStreetMap za Slovenijo (npr. `slovenia-latest.osm.pbf` pri Geofabrik), strežnik pa zažene `osrm-routed --algorithm mld`. Pogoji: (a) dostop **prek HTTPS** (brskalnik blokira klice na http s strani https), (b) strežnik mora dovoliti zahteve s tvoje strani (CORS), (c) izvor strežnika dodaš v `connect-src` v `build-prod.py` in ponovno zgradiš, (d) naslov vpišeš v `config.js` → `routing.url`. Postopka v tem paketu **nisem preizkusil**; vprašaj ZD-jevo informatiko.
4. **GraphHopper** ni vgrajen. Aplikacija govori jezik OSRM (`/table/v1/driving` za matrike, `/route/v1/driving` za pot). Za GraphHopper bi bil potreben ločen vmesnik; v kodi je cestni del zaprt v datoteki `src/38-routing.js`.
5. Pogoji uporabe javnih strežnikov (omejitve hitrosti, brez jamstva) se lahko spremenijo; preveri jih na straneh projektov OSRM oziroma FOSSGIS. Aplikacija zahteve združuje v pakete, jih redči in ob napaki preklopi na drugi strežnik ali na oceno.
6. **Izbriši predpomnilnik poti** v istem zavihku pozabi vse prenesene razdalje (npr. po večji spremembi cest).

---

### 11.7 Google ključ za kilometrino (neobvezno): nastavitev, stroški, odpravljanje težav
Neobvezno; **brez njega kilometrina deluje brezplačno (10.3, 11.9)**. Najprej 0.2, točka 5 (DPO). Podrobnosti Googlovega vmesnika in cen se spreminjajo, zato **preveri trenutno dokumentacijo (Routes API – Compute Routes) in cenik**; v mojem okolju Googlovih strani ni bilo mogoče prebrati, zato cene in brezplačne kvote **ne navajam**.
1. V **Google Cloud Console** ustvari projekt (lahko s pravnim subjektom ZD) in vklopi **obračun** (Google za Maps Platform zahteva plačilno sredstvo).
2. **APIs & Services** → vklopi **Routes API**.
3. **Credentials** → **Create credentials** → **API key**. Ključ takoj **omeji**: *Application restrictions* → **Websites (HTTP referrers)** → naslov tvoje strani, npr. `https://UPORABNIK.github.io/*`; *API restrictions* → **samo Routes API**.
4. Nastavi **proračunsko opozorilo in dnevno kvoto** (Billing → Budgets & alerts; APIs → Quotas), da te nepričakovana poraba ne preseneti.
5. V aplikaciji: **Nastavitve → Izračun → Google Zemljevidi (neobvezno)** → vpiši ključ → **Shrani** → **Preveri Google**. Pričakovano: »Google deluje: SB Brežice → UKC Ljubljana: … km«. Ključ, vpisan tukaj, velja samo za to napravo; za vse naprave ga vpiši v `config.js` (`google.key`).
6. Če preizkus ne uspe: **403** = ključ ni omejen na pravi naslov ali Routes API ni vklopljen; **429** = prekoračena kvota; **brez povezave** = naprava ali omrežje blokira `routes.googleapis.com`. Aplikacija nato računa po cestah OSM ali z oceno.
7. Možnost **»Upoštevaj promet pri času vožnje«** je privzeto izklopljena (je dražja zahteva in za kilometrino ni potrebna).
8. Ključa nikoli ne pošiljaj po e-pošti in ga ne objavljaj; če je ušel, ga v konzoli **zavrti** (rotate) in vpiši novega.

### 11.8 Podlaga zemljevida: ploščice, pogoji uporabe, lasten strežnik
- Privzeto so ploščice **OpenStreetMap** (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`) s pripisom »© prispevajoči OpenStreetMap« (ne odstranjuj). Javni strežnik ploščic je namenjen **zmerni rabi** (pogoji: operations.osmfoundation.org/policies/tiles). Za več pisarn ali redno delo uporabi lasten strežnik ploščic ali ponudnika z dogovorom.
- Zamenjava: v `config.js` dodaj `tiles: { url:'https://tvoj-streznik/{z}/{x}/{y}.png', attribution:'© …', link:'https://…', maxZoom:19 }` (`url:''` izklopi podlago za vse). Nato v `source/build-prod.py` v `img-src` dodaj izvor strežnika (CSP drugače blokira slike) in ponovno zgradi (`python3 build-prod.py`).
- Brskalnik pri ploščicah pošlje samo **izvor strani** (ne poti) kot Referer, ker ga pravila OSM zahtevajo; stran sicer ne pošilja Refererja.
- Vsak uporabnik lahko podlago izklopi (Nastavitve → Izračun → Zemljevid poti ali gumb ▦ na zemljevidu); izbira velja za to napravo. Aplikacija v spletnem predpomnilniku brskalnika uporablja običajno shranjevanje ploščic (service worker jih ne prestreza).
- Poti in točke se rišejo v brskalniku; strežnik ploščic ne dobi nobenega podatka o prevozih.

---

### 11.9 Iskanje naslovov (Nominatim): pravila, zasebnost, lasten strežnik, odpravljanje težav
**Kaj se pošlje:** samo besedilo naslova (npr. »Dobova 25«), brez imena pacienta, telefona, naloga ali ure. Strežnik vidi še IP naslov naprave in izvor strani (Referer). Naslovi pacientov so osebni podatki: za redno delo z resničnimi pacienti to vključi v oceno pooblaščenca (0.2, točka 5) ali uporabi lasten strežnik (spodaj).

**Pravila javnega strežnika** (operations.osmfoundation.org/policies/nominatim, preveri tudi sam): največ **1 zahtevek na sekundo**, rezultate je treba shranjevati, ni množičnega iskanja in samodokončanja med tipkanjem, zahtevek mora imeti veljaven Referer ali User-Agent. Aplikacija to upošteva: zahtevki gredo po vrsti z razmikom 1,1 s, iskanje steče šele po potrditvi vnosa, vsak naslov se išče enkrat (pomnilnik seje, točka pri pacientu, ročni popravki). Ob 429 počiva eno minuto, ob 403 deset minut. Referer je samo izvor strani (npr. `https://uporabnik.github.io`), zato aplikacija mora teči prek `https` (odprta kot datoteka `file://` Refererja nima).

**Preizkus:** Nastavitve → Izračun → **Preveri iskanje naslovov** (en zahtevek: Zdravstveni dom Brežice; pričakovano »deluje … m od znane točke postaje«). Če ne uspe: **brez povezave** = omrežje ali brskalnik blokira `nominatim.openstreetmap.org`; **403** = Referer manjka ali je naslov blokiran; **429** = preveč zahtevkov.

**Lasten ali drug strežnik:** `config.js` → `geocode.url` (mora biti `https`, združljiv z Nominatim API `/search`); v `build-prod.py` v `connect-src` dodaj njegov izvor in ponovno zgradi. `geocode.url: ''` iskanje izklopi (km po središču naselja z oznako ~). `geocode.email` je neobvezen stik za vzdrževalce javnega strežnika.

**Popravki točk (`geoFix`)** so del skupnih nastavitev (`cfg/main`); pravila baze (`firestore.rules`) dovolijo zapis tudi dispečerju. **Po posodobitvi pravil v Firebase konzoli** (korak 3) jih vnovič prilepi, sicer dispečer popravka ne more shraniti.

**Podatki:** © prispevajoči OpenStreetMap (ODbL); pripis je viden ob zemljevidu. Uradne hišne številke GURS uvoziš po razdelku 11.12 (lokalni register) ali jih išče Addrova; uvožen naslov ima prednost in ne zahteva iskanja po omrežju.

### 10.14 Uvoz zaposlenih (seznam imen)
**Nastavitve → Zaposleni → »Uvozi seznam zaposlenih«.** Prilepi imena (**eno na vrstico**, ločila `, ;` in tabulator tudi delujejo) ali izberi besedilno datoteko (`.txt`, `.csv`). Sprejme **»Ime I.«**, **»Ime I«** in **zlepljeno »ImeI«** (kot je napisano na papirnem seznamu: »AnaK« → »Ana K.«); začetnica priimka dobi piko, VELIKE in male črke se popravijo, številčenje na začetku vrstice (»3. «) se odstrani. **Dvojniki** (z že vpisanimi in znotraj seznama) se preskočijo, vrstice, ki niso videti kot ime, so izpisane in preskočene. Sprotni predogled pove, **koliko imen bo dodanih**; izbereš ekipo (redna / NN) za vse uvožene in pritisneš **»Dodaj N«**. Uvoženi so potem v **Dispečerju** (izbira z enim dotikom), v **Razporedu** in jih lahko povežeš z računi (7.2).
- **Zakaj imen ni v aplikaciji ali mapi `web/`:** mapa `web/` je na **javnem** GitHub Pages; imena zaposlenih ne smejo biti v javni kodi. Uvoz je **enkraten ukaz v prijavljeni aplikaciji**: imena se shranijo v tvojo bazo (Firestore, ali lokalno v lokalnem načinu), ki jo vidijo samo prijavljeni uporabniki. Pripravil sem ti datoteko `osebje-za-uvoz.txt` (zunaj paketa in zunaj `web/`): odpri jo v tej izbiri datoteke. Datoteke **ne objavljaj** na GitHub.
- V dnevnik sprememb gre samo **število** uvoženih (brez imen).

### 10.15 Uvoz vozil s tabele (19 vozil)
**Nastavitve → Vozila → na dnu kartica »Uvozi vozila s tabele ZD Brežice (19)« → Uvozi.** Predogled pokaže vsako vozilo (oznaka, model in leto, registrska oznaka, število pacientov) in stanje: **novo**, **posodobi: …** ali **že vneseno**. Uvoz naredi enkrat, ponovni uvoz ničesar ne spremeni in ne podvaja.
- **Kako se vozila ujemajo:** po oznaki v imenu (»Avto 04«, »Avto 4«, »04«). Obstoječa vozila se **posodobijo** (registrska oznaka, model, leto, sedeži, kapaciteta); ime, ekipa in »Aktivno« ostanejo. »C1 rdeči« in »OSTALO« se ne dotakneta. Vrstni red je po oznaki, »OSTALO« je zadnje.
- **Kapaciteta:** »dovoljeno število pacientov« s tabele je **običajno število**. »Število sedežev/ležišč« s tabele vključuje posadko, zato se ne uporabi kot kapaciteta. **Izjemoma največ** je enako običajnemu (tabela več ne pove): če vozilo izjemoma lahko pelje več (npr. Avto 13), povečaj v tabeli zgoraj. Če je že vneseno višje največje število, se **ne zmanjša**.
- **Nenujna reševalna vozila (02, 15, 17)** imajo eno nosilo (leže), ostalo so sedeži; **Avto 14** (»nujno ali nenujno«) je aktiven z enim nosilom in enim sedežem. **Nujna vozila (06, 10) in vozilo urgentnega zdravnika VUZ (05)** so uvožena kot **neaktivna** z 0 mesti, ker niso za prevoze po knjigi; če jih želiš uporabljati, vključi »Aktivno« in vpiši mesta.
- **Oznaka »D«** (rokopis ob 03, 09, 11, 16): **domnevam**, da pomeni dializo. Kljukica »primarno za dializo« je privzeto **izklopljena**; vključi jo samo, če je domneva pravilna (planer vozila za dializo samo mehko prednostno uporabi, ne prepove drugih prevozov). Rumene označbe in drobne oznake na fotografijah so prezrte.
- **Preveri registrske oznake in modele:** podatki so **prepisani s fotografij tabel**, ne iz uradnega registra. Pred pravo uporabo jih primerjaj s prometnimi dovoljenji. Napačno oznako popraviš v tabeli zgoraj; **ponovni uvoz bi popravljeno oznako spet prepisal s prepisom iz tabele**, zato po popravkih kartice »Uvozi« ne pritiskaj znova.
- **Zakaj so vozila v kodi, imena zaposlenih pa ne:** v mapi `web/` (javni GitHub Pages) je zdaj tudi seznam vozil z registrskimi oznakami. To niso osebni podatki pacientov ali zaposlenih (oznake so vidne na cesti). Če jih na javni strani kljub temu ne želiš imeti, to povej in uvoz preselim v datoteko zunaj `web/`.
- V dnevnik sprememb gre samo **število** novih in posodobljenih vozil.

### 10.16 Razporejanje: vsak prevoz razporejen, izmene, Avto 17 za NN, enakomerna obremenitev
- **Vsak prevoz dobi posadko.** Planer najprej uporabi običajna pravila (izmena, sedeži, nosila, čas). Če prevoz tako ne gre nikamor, ga **vseeno razporedi** tja, kjer je škoda najmanjša (nadure, zamuda, konec izmene), in to **izpiše** (oznaka »pravila« ali »zamuda« in sporočilo pri prevozu). **Dispečer odloči, ali je to sprejemljivo**: aplikacija prevoza ne skrije. Izjemi: prevoz **leže** potrebuje vozilo z nosili in **dve osebi**; če ju ni, prevoz ostane nerazporejen in dobiš **predlog osebja** (»Dodaj …« doda osebo na dan); in dan, ko **ni nobene posadke** (ni komu dodeliti).
- **Izmene Sa, SaD4, D1, D2, D3:** **Nastavitve → Zaposleni → Izmene** (ure začetka in konca so prazne = izmena ni omejena; vpiši jih, ko jih potrdiš) in izbira pri zaposlenem na dnevu (»Izmena: …«). **Moje domneve, popravi, če so napačne:** *SaD4* in *D2* = dializa **popoldne**, *D1* in *D3* = dializa **dopoldne**, *Sa* = dializa v **obeh** terminih (popravljeno v v2_12_1, glej 10.20). Pomen »Sa« sem ugibal; če pomeni kaj drugega, ga popravi (tabela: ure, dializa).
- **Avto 17 (ali drugo vozilo) primarno za NN ekipo:** **Nastavitve → Vozila → Namen → »Primarno NN ekipa (kar največ uporabe)«**. **Vozil ne spreminjam sam** (urejaš jih ti; planer jih bere sproti, uvoz vozil jih ne prepiše). Pri dodelitvi vozil na dan to vozilo **najprej dobi NN ekipa** (zaposleni z ekipo »NN« na dnevu), druge ekipe ga dobijo zadnje; pri razporejanju ga NN ekipa uporablja **kar največ** (do približno 75 min več dela kot ostale posadke), druge ekipe pa ga uporabijo šele po potrebi (kadar je na dnevu NN ekipa). Če tega dne NN ekipe ni, je vozilo običajno vozilo.
- **Enakomerna obremenitev in odmor:** planer med več možnostmi izbere tisto, kjer je **razlika med najbolj in najmanj obremenjeno posadko najmanjša**, ob tem pa pazi na odmor po več kot 6 urah dela (**Nastavitve → Izračun → Razpored**: uravnoteženje 0/1/2, odmor v minutah). Na Dispečerju je kartica **»Obremenitev posadk«** (minute dela, prevozi, nadure, »brez odmora«, predaje); uravnoteženje je **utež v izračunu, ne trda omejitev** (0 = izklopljeno, 1 = običajno, 2 = močno): kadar prevoz zaradi nosil, dolge vožnje ali ure ne gre drugam, razlika ostane. Kartica pove, kako velika je.
- **Predaja pacienta med posadkama (»relay«): NI več samodejna (od v2_12_3).** Posadka pacienta **pusti pri ustanovi** (npr. SB Novo mesto) in gre naprej; po pregledu ga **odpelje domov druga posadka**. Razpored je **vedno tak, kot bi bil brez predaje** (pacienta pospremi in počaka ista posadka). Kadar bi predaja delo olajšala, aplikacija **samo opozori** (rumeno opozorilo na vrhu razporeda in vrstica »predaja« v Predlogih): koliko dela posadk, km in zamud bi prihranila in da pacient po pregledu čaka na drugo posadko (do »Najdlje čakanje pacienta po pregledu«, privzeto 45 min). **Vključiš jo ročno za posamezen dan**: potrditveno polje **»Predaja pacientov med posadkama (ročno za ta dan)«** pod Zaposleni na delu ali gumb **»Vključi predajo za ta dan«** v opozorilu; odkljukanje jo spet izklopi. Ko je vključena, se uporabi, če s tem ne nastane nobena zamuda in nobeden nerazporejen prevoz. V Nastavitve → Izračun → »Predaja pacientov med posadkama« lahko opozorilo (in možnost) povsem izklopiš. Pri vožnji piše »pusti na pregledu · odvoz …« in »odvoz po pregledu od …«. **Odvoz po pregledu nosi isto številko prevoza kot pot tja** (v knjigi je še vedno en prevoz); preveri, da pacient po pregledu ne čaka predolgo.
- **Ročni popravek z oceno (10.17)** in **obvestilo pacientom (10.18)** sta opisana spodaj.

### 10.17 Ročni popravek razporeda: aplikacija pove, ali deluje in ali poveča obremenitev
Pri prevozu v **Dispečer** izberi drugo vozilo (spustni seznam ob prevozu). Odpre se okno **»Prevoz N na vozilo«** z oceno, **brez spremembe razporeda**: **»Deluje«** (zelena), **»Deluje, vendar poveča obremenitev«** ali **»Ne deluje«** (rdeča: npr. več zamud, vozilo danes nima posadke, prevoz po prestavitvi ni razporejen ali nastane konflikt); pod njo so vrstice: težava, obremenitev obeh posadk (+/− min dela, razlika med posadkama prej in zdaj), prednosti in skupna sprememba km. **Šele »Uporabi« (ali »Uporabi vseeno«)** prevoz **pripne** na vozilo, ostali prevozi se prilagodijo. Pripenjanje odstraniš z izbiro **»Samodejno«** ob prevozu (brez vprašanja). Gumb je onemogočen, če vozilo danes nima posadke. Ocena je enaka izračunu planerja (isti čas, ceste, pravila), ne ugibanje.

### 10.18 Obvestilo pacientom: do katere ure naj bodo pripravljeni
Kartica **»Obvestilo pacientom«** na Dispečerju (zložena; odpre se sama, če se je kakšna ura spremenila) našteje vsak prevoz z uro, **do katere naj bo pacient pripravljen**: predvideni prihod reševalcev (zaokrožen na 5 min) minus **rezerva** (Nastavitve → Izračun → »Pacient naj bo pripravljen toliko pred prihodom«, privzeto 10 min). Pri vsaki vrstici: **Pokliči** (odpre klicanje), **SMS** (odpre sporočilo z besedilom), **Kopiraj** besedilo; zgoraj »Kopiraj vsa obvestila« in »Kopiraj še neobveščene«. Ko pacienta obvestiš, **obkljukaj**. Če razpored spremeni uro po obvestilu, vrstica dobi oznako **»čas se je spremenil: obvesti znova«**. Kljukica je shranjena ob prevozu (v dnevnik sprememb ne gre ne ime ne telefon). Pri predaji ima odvoz po pregledu svojo vrstico z oznako »odvoz«.

### 10.19 Točne točke ustanov in klinik (OpenStreetMap)
**Nastavitve → Klinike → kartica »Točne točke ustanov in klinik«.** Aplikacija sama (v ozadju, ena zahteva na sekundo) poišče točko vsake ustanove in klinike v OpenStreetMap, jo **shrani** in uporabi **na zemljevidu, pri razdaljah in pri razporedu**; prej so bile točke samo približne, prave točke je bilo mogoče dobiti samo z vpisom celotnega naslova. Poslano je **samo ime ali naslov ustanove** (nič o pacientih). Stanje: **»najdeno · natančno«** (hišna številka), **»najdeno · samo ulica«**, **»ni najdeno · približna točka«**. Gumba **»Poišči manjkajoče točke«** in **»Poišči vse znova«**; **»Odpri na zemljevidu«** pokaže točko, **»Pozabi«** jo zavrže. **Ročno nastavljena točka (»Točka« v seznamu klinik) ima vedno prednost.**
- **Česa ne vem:** pravih naslovov klinik **nisem preveril sam** (iskanje po spletu mi je vračalo samo povezave, ne vsebine). Zato se točka išče v OpenStreetMap ob prvem zagonu na tvoji napravi. **Preveri vsako točko z »Odpri na zemljevidu«** (zlasti klinike v isti stavbi); če ni prava, jo popravi ročno ali v polje naslova vpiši celoten naslov.
- **Točke iz datoteke naslovi.json (v2_12_2):** v kartici **»Naslovi iz datoteke (naslovi.json)«** (Nastavitve → Klinike, takoj pod postajo) naložiš datoteko, naslovi se dodajo uvoženim, **ustanova, klinika ali postaja, katere naslov (stolpec »Naslov«, pri postaji Černelčeva cesta 8) ali ime (»Bolnišnica – Klinika«, ali samo ime ustanove) se v datoteki ujema, takoj dobi točko iz datoteke**, brez iskanja po spletu. Ujemanje je **natančno** (poštna številka v iskanem naslovu ni potrebna; ista ulica in številka brez kraja se uporabi samo, če je zadetek en sam; v dveh krajih z istim naslovom aplikacija ne ugiba). Vrstice so označene **»iz naslovi.json«**, v oknu za izbiro točke pa piše »iz datoteke naslovi.json«. **Ročna točka ima vedno prednost** (datoteka je ne prepiše); točka iz datoteke ima prednost pred najdeno v OpenStreetMap, »Poišči vse znova« je ne prepiše z iskanjem, »Pozabi« jo odstrani. Točke ustanov se shranijo v skupno bazo (veljajo na vseh napravah); sam seznam naslovov je v pomnilniku te naprave, na ostale pride z `naslovi.json` na GitHub (11.3). Točke iz datoteke veljajo tudi, kadar je iskanje naslovov izklopljeno.
- Iskanje se izklopi v Nastavitve → Izračun (iskanje naslovov); rezultat je v zbirki skupen za vse dispečerje (`cfg/main` → `placeGeo`). **Po posodobitvi ponovno prilepi `firestore.rules`** (11.1).

### 10.20 Izmene pri zaposlenih in dializa: dializna posadka najprej vozi dializo (v2_12_1)
- **Izmena je zdaj vidna.** V **Dispečer → Zaposleni na delu** ima vsak zaposleni vrstico gumbov **Izmena: brez · Sa · SaD4 · D1 · D2 · D3** (in tvoje lastne izmene); izbrana je obarvana. Pri **dodajanju** zaposlenega izbereš izmeno že v obrazcu. V **Nastavitve → Zaposleni** ima vsak zaposleni **Običajno izmeno**: ob dodajanju na dan (tudi pri »Kopiraj osebje od prejšnjega dne«) se prenese sama, na dnevu jo lahko spremeniš.
- **Izmene** (Nastavitve → Zaposleni → Izmene): ure začetka/konca (prazno = ni omejeno) in **dializa** (brez · dopoldne · popoldne · dopoldne in popoldne). **»Dodaj izmeno«** (npr. D4) doda lastno izmeno; lastne izmene lahko izbrišeš, vgrajenih ne. Brisanje lastne izmene jo odstrani tudi pri zaposlenih, ki so jo imeli.
- **Moje domneve (popravi v tabeli, če so napačne):** **Sa = dializa v obeh terminih** (dopoldne in popoldne), **SaD4 in D2 = popoldne**, **D1 in D3 = dopoldne**. Če imajo ure ali pomen drugačen, jih vpiši ali spremeni.
- **Kako planer ravna s posadko z dializno izmeno:** **najprej opravi dializo svojega termina** (tja ob začetku, nazaj ob koncu): dializni prevozi te posadke imajo prednost, drugim posadkam planer dializo dá samo, če je to bistveno bolje. Ko se po odvozu vrne na postajo, **pobere druge paciente in gre naprej**; tudi med dializo (čas med prevozom tja in nazaj) lahko vozi druge prevoze, če to ne ogrozi odvoza dializnih pacientov. Ne-dializni prevozi imajo na taki posadki majhno »ceno«, zato jih planer najprej da drugim posadkam in dializno posadko uporabi, ko je to smiselno (zapolnjevanje vrzeli).
- **Zgodnji začetek:** če izmena dialize nima vpisanega začetka, posadka začne **1,5 h pred začetkom termina** (samo če ta dan dializa tega termina v knjigi obstaja), da dializa ni v zamudi. Ročno vpisan začetek ali konec pri zaposlenem ima prednost pred izmeno.
- **Česa ne vem:** pomen izmen (kratice) je **moja domneva** po tvojem opisu; planer sem preizkusil samo na **izmišljenih** dneh. Ali je razpored za tvoje pravo dialize razumen, boš videl šele z resničnimi dnevi: če posadka z dializo vozi preveč ali premalo drugih prevozov, mi povej, kako naj tehtam (»cena« ne-dializnih prevozov na dializni posadki je zdaj majhna, ne prepoved).

### 10.21 Reševalna postaja in ročna izbira točk (Nastavitve → Klinike) (v2_12_1)
- **Točka postaje je bila napačna**, ker je bila vgrajena kot približna točka in je nisi mogel popraviti. Zdaj je na vrhu **Nastavitve → Klinike** kartica **»Reševalna postaja (ZD Brežice): izhodišče voženj«**: od te točke se začne in na njej konča vsaka vožnja v razporedu, na zemljevidu in pri razdaljah. Gumbi: **»Določi točko na zemljevidu«**, **»Poišči po naslovu«** (Černelčeva cesta 8, po poslovnem registru sedež ZD Brežice) in **»Odpri na zemljevidu«**.
- **Okno za izbiro točke:** polje za iskanje (v OpenStreetMap gre **samo besedilo, ki ga vpišeš**), oštevilčeni zadetki (izbereš pravega), **dotik zemljevida** postavi novo točko (povečaj z + ali koleščkom, da zadaneš pravo stavbo), **»Shrani točko«**, **»Ponastavi na samodejno«** in **»Zapri«**. Shranjena točka velja takoj za razpored, razdalje in zemljevid, na vseh napravah.
- **Ročna točka ima vedno prednost** in se ob »Poišči manjkajoče točke« in »Vse znova« **nikoli ne prepiše**; z »Ponastavi« jo odstraniš.
- **Klinike in ustanove:** v tabeli klinik je pri vsaki vrstici gumb **»Točka«** → **»Izberi na zemljevidu«** ali vnos širine in dolžine; **naslov** v tabeli popravljaš sam (iskanje po naslovu poišče točko). V kartici »Točne točke ustanov in klinik« je pri vsaki vrstici gumb **»Na zemljevidu«**. Vrstice z ročno točko so označene **»ročno«**.
- **Naslovi, ki sem jih uporabil:** iz poslovnega registra (bizi.si): ZD Brežice **Černelčeva cesta 8**, SB Brežice **Černelčeva cesta 15**, Urgentni center z NMP **Černelčeva cesta 17** (8250 Brežice). **Koordinat nisem preveril** (v mojem okolju ni omrežja za OpenStreetMap), preveri jih z »Odpri na zemljevidu« in po potrebi izberi točko sam.

### 10.22 Zemljevid dneva: linije po cestah, ne zračne (v2_12_1)
- **Kaj sem popravil:** poti zdaj uporabljajo **polno cestno geometrijo** (prej poenostavljeno, ki je rezala ovinke in je ponekod izgledala kot ravna črta). Vsaka posadka ima na zemljevidu tudi **vrnitev na postajo** po zadnji vožnji; legenda pove, koliko km je to skupaj.
- **Če poti ni mogoče naložiti** (ni povezave ali strežnik OSRM ne odgovarja), je pot **črtkana** (samo orientacija, ne cesta); legenda pove, za koliko voženj poti ni. Aplikacija po nekaj sekundah **sama poskusi še dvakrat**, nato se pokaže gumb **»Poskusi znova«**.
- **Če so črte pri tebi kljub temu še ravne:** uporablja se javni strežnik OSRM (`router.project-osrm.org`: demo, brez jamstva delovanja). Lasten strežnik: 11.6. **Odkrito:** vzroka ravnih črt na tvojem telefonu nisem mogel videti (nimam omrežja ali tvoje naprave); **domnevam**, da sta ga povzročila poenostavljena geometrija in nalaganje brez ponovnih poskusov. Preizkušeno je s posnetkom strežnika; **če so črte še vedno ravne, mi pošlji posnetek zaslona in besedilo pod zemljevidom**.

### 11.10 Razpoznava besedila (OCR): nastavitev, lasten strežnik, odpravljanje težav
`config.js` → `ocr`: `on` (privzeto `true`), `lib` (naslov programa Tesseract.js, privzeto `https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js`), `lang` (privzeto `slv`), `langPath`, `workerPath`, `corePath` (prazno = privzete lokacije knjižnice). `bookPsm` (privzeto prazno: najprej `'11'` za kartice papirne knjige, če stran ni kartična, še `'4'` za tabelo): način členitve strani pri skeniranju strani knjige (10.13); vrednost (npr. `'6'`) vsili en način. `on: false` ali prazen `lib` izklopi branje iz slike (naloga in strani knjige); pri nalogu še vedno deluje prilepljeno besedilo. `cloud` (`key`, `endpoint`, `lang`; privzeto prazen ključ = izklopljeno): neobvezno branje rokopisa v oblaku, razdelek **11.11**.
- **Seja (v2_11):** okvir in delavec Tesseract se ustvarita **enkrat** in veljata za vse slike (prej za vsako sliko znova, kar je pomenilo ~7 MB prenosa na stran). Okvir ne sme shranjevati datotek (izolacija), zato se prenos opravi enkrat na sejo, ne na stran; seja se po 6 min mirovanja sprosti.
- **Kako je izolirano:** branje poteka v okvirju `ocr/ocr.html` z `sandbox="allow-scripts"` (brez `allow-same-origin`: okvir ne vidi prijave, pacientov ali baze) in z lastnim CSP; slika se okviru preda v spominu naprave. Glavna stran ima samo `frame-src 'self'`.
- **Lasten ali brez zunanjega prenosa:** datoteke Tesseract.js (`tesseract.min.js`, `worker.min.js`, jedro `tesseract-core*.wasm.js`) in `slv.traineddata.gz` položi v mapo `web/ocr/vendor/` (pri lastni gradnji v `source/deploy/ocr/vendor/`; gradnja jo prekopira), v `config.js` kazalce spremeni (`lib: 'ocr/vendor/tesseract.min.js'`, `workerPath: 'ocr/vendor/worker.min.js'`, `corePath: 'ocr/vendor'`, `langPath: 'ocr/vendor/lang'`; poti so relativne na stran aplikacije). V `ocr/ocr.html` ostane dovoljen izvor `'self'`; če uporabljaš lasten drug izvor, ga dodaj v `script-src`, `worker-src` in `connect-src` tega okvirja in ponovno zgradi. Tako je celotno branje brez omrežnih klicev na tretje strani.
- **Napake:** »Programa … ni mogoče naložiti« = ni povezave ali omrežje blokira `cdn.jsdelivr.net` (poskusi z lastno kopijo ali prilepi besedilo); »Razpoznava se je ustavila (75 s brez napredka)« = povezava do `cdn.jsdelivr.net` je počasna ali prekinjena (poskusi znova ali na Wi-Fi); »Razpoznava je trajala predolgo (10 minut)« = zelo počasna naprava ali prenos; »V tem PDF ni slike strani« = PDF je brez slike (ali ima besedilo: kopiraj in prilepi).
- **Točnost:** boljše fotografije (ravno, brez sence, cel list, ločljivost vsaj 1500 px po širini) dajo bistveno boljše rezultate; vedno preglej polja na pregledu.

### 11.11 Branje rokopisa v oblaku (neobvezno, privzeto izklopljeno): Google Cloud Vision
**Zakaj:** brezplačno branje v napravi (Tesseract) tiskano besedilo prebere, **rokopisa papirne knjige ne** (preizkušeno tudi vrstico za vrstico na poravnanih izrezih: izpis je nesmiseln). Edina pot do samodejnega branja imen, naslovov in telefonov je storitev, ki zna brati rokopis. Vgrajena je ena: Google Cloud Vision (`DOCUMENT_TEXT_DETECTION`, namig jezika `sl`).
**Predpogoj:** odobritev po **0.2, točka 8**. Brez nje ne nadaljuj. Aplikacija ne pošlje ničesar, dokler v `config.js` ni ključa.
**Kaj se pošlje:** samo **barvna fotografija ene strani** (JPEG, največ ~2200 px) in ključ; brez piškotkov, brez prijave, brez imen iz baze. Samo pri **skeniranju strani knjige** (naloge za prevoz se vedno berejo v napravi). Ko je funkcija vklopljena, okno za skeniranje to **izrecno napove** (rumena pasica) in ne trdi več »ne pošlje se nikamor«.
**Nastavitev:**
1. V **Google Cloud Console** (ista organizacija kot Firebase ali druga, kot odloči vodstvo) ustvari projekt in mu dodaj **obračunski račun** (Google ga zahteva tudi za brezplačno kvoto; **preveri v konzoli**).
2. **APIs & Services** → vklopi **Cloud Vision API**.
3. **Credentials** → **Create credentials** → **API key**. Ključ takoj **omeji**: *Application restrictions* → **Websites (HTTP referrers)** → `https://UPORABNIK.github.io/*` (naslov tvoje strani); *API restrictions* → **samo Cloud Vision API**. Brez teh omejitev ključa ne uporabljaj: je viden v `config.js`.
4. **Proračunsko opozorilo in dnevna kvota** (Billing → Budgets & alerts; APIs → Quotas): npr. 100 strani na dan. Po Googlovem ceniku (aktualno **preveri**) je prvih **1.000 enot na mesec brezplačnih** (ena stran = ena enota), nato približno 1,50 USD na 1.000 enot. Knjiga ima ~30 dni × 2 strani, torej približno 60 strani na mesec.
5. V **svoj** `config.js` (ne prepiši ga z datoteko iz paketa!) vpiši v blok `ocr`: `cloud: { key: 'TVOJ_KLJUČ', endpoint: 'https://eu-vision.googleapis.com', lang: 'sl' }`. Naloži ga v repozitorij in osveži aplikacijo (11.1).
6. V **Knjiga → Skeniraj stran knjige** pritisni **»Preveri povezavo z oblakom«**. Pričakovano: »✔ Povezava deluje (Google je prebral: »PREIZKUS 031 123 456«)«. Preizkus pošlje samo natisnjen izmišljen napis.
7. Skeniraj **eno** stran in jo primerjaj s sliko izreza. Pri prebranem se **nikoli ne zaupa slepo**: znan pacient iz baze je zelen, neznano ime, naslov, ura in telefon so rumeni (»preveri«), nezanesljivo ostane prazno in rdeče.
8. **Izklop:** pobriši ključ (`key: ''`). Nato je vse spet samo v napravi.
**Odpravljanje težav:** **403** = Cloud Vision API ni vklopljen, projekt nima obračunskega računa ali ključ ni omejen na naslov te strani; **400** = napačen ključ; **429** = presežena kvota; »Povezava ni uspela« = ni interneta ali naprava/vsebinski blokator blokira `*.googleapis.com`. Ob napaki fotografija ostane in ponujen je ročni vnos ob izrezih.
**Odkrito o stanju:** vmesnik je preizkušen samo proti **posnetku strežnika** (oblika zahtevka, ključ, Referer, napake, preslikava besed v polja z izmišljenimi podatki); **s pravim Googlom ga v svojem okolju nisem mogel preizkusiti** in **ne poznam točnosti na tvoji pisavi**. Zato prvi korak 6 in 7. Če rokopis ne bo bral dovolj dobro, ostane ročni vnos ob izrezih.

### 11.12 Točni naslovi: register GURS lokalno, Addrova in zanesljivejše ceste (v2_13)
**Kaj se je spremenilo in kaj ne.** Spremenjeno je samo iskanje točk naslovov. **Nespremenjeni** so: zemljevid (ploščice OpenStreetMap), »Zemljevid dneva«, oznake, poti, plasti in upravljanje zemljevida, videz, zapisi prevozov in Firebase. Zemljevid je lasten modul (`src/56-map.js`, brez zunanjih knjižnic zaradi strogega CSP); **ni knjižnica Leaflet** in je v v2_13 nisem dodal. Točke iz GURS se na zemljevidu prikažejo same, ker zemljevid že prej riše točke planerja.

**Vrstni red virov (od najbolj do najmanj zaupanja):** 1. ročno izbrana točka (»Točka na zemljevidu«, popravek naslova) → 2. `naslovi.json` (tvoj ročno preverjen seznam, 11.3) → 3. lokalni register GURS → 4. Addrova (če je ključ) → 5. OpenStreetMap/Nominatim → 6. središče naselja (z oznako ~). Višji vir se nikoli ne prepiše z nižjim, tudi ne pri »Poišči vse znova« ali ponovnem uvozu.

**1. Lokalni register GURS (priporočeno, brezplačno, brez omrežja)**
1. Pridobi datoteko **Registra naslovov** (GURS, odprti podatek, CC BY 4.0) za občine, ki jih potrebuješ: podatki.gov.si (iskanje »Register naslovov«) ali prenos prek e-Prostor/JGP. **Povezav in natančne oblike datoteke iz svojega okolja nisem mogel preveriti** (spletne strani GURS mi niso bile dosegljive): aplikacija zato sprejme več oblik. **CSV** (ločilo `;`, `,` ali tabulator; decimalna vejica je v redu) ali **GeoJSON** (tudi iz WFS/OGC API) s stolpci/lastnostmi `OBCINA_NAZIV`, `NASELJE_NAZIV`, `ULICA_NAZIV`, `HS_STEVILKA`, `HS_DODATEK`, `E`, `N` (D96/TM); sprejme tudi njihove pogoste druge zapise (npr. `obcina`, `naselje`, `ulica`, `hisna_stevilka`, `dodatek`, `lat`/`lon`) in točko v geometriji (D96 ali WGS84 se prepozna sam). Če stolpcev ne prepozna, napiše, kateri manjkajo.
2. **Nastavitve → Naslovi in naselja → »Register naslovov (GURS)«**: vpiši občine (privzeto Brežice, Krško, Sevnica, Kostanjevica na Krki, Bistrica ob Sotli; prazno = vse v datoteki), izberi datoteko. Izpiše se število uvoženih naslovov po občinah, preskočenih občin in zavrnjenih vrstic. Meje: do 300 MB datoteke in 400.000 naslovov (za državo prenesi samo potrebne občine).
3. Podatki se shranijo **v pomnilnik naprave** (IndexedDB) in ostanejo po zaprtju aplikacije. **Odjava jih ne izbriše** (so javni podatki, brez oseb; iz pomnilnika odjava pozabi samo, katere naslove si iskal); »Izbriši iz te naprave« jih odstrani.
4. **Preveri naslov** (polje pod uvozom): vpiši npr. »Černelčeva cesta 8, Brežice« → izpiše najden naslov, občino, koordinate in povezavo za ogled v OpenStreetMap. Brez šumnikov deluje (»cernelceva 8«).
5. **Za vse naprave:** klikni **Prenesi gurs.json** in datoteko naloži na GitHub poleg `index.html` (Add file → Upload files), podobno kot `naslovi.json`. Aplikacija jo ob zagonu sama naloži; lokalni uvoz na napravi ima prednost pri istem naslovu. Register naslovov so javni podatki (ne vsebuje oseb), zato smejo biti na javnem GitHub Pages; velikost je odvisna od števila občin (nekaj MB za Posavje; **ocena, ne izmerjeno**).

**Kako iskanje deluje:** zapis »ulica ali naselje + hišna številka (+ dodatek)« se primerja z registrom. **Točno ujemanje hišne številke je prvo** v predlogih (»Černelčeva cesta 15« pred 15a in 17). Kjer bi se ujemalo več naselij ali občin (isto ime ulice), aplikacija **ne ugiba**: brez kraja velja domača občina (Brežice), če je še vedno dvoumno, ne vrne ničesar (nato iskanje po naslednjem viru); ime kraja (»Šolska ulica 3, Dobova«) razreši dvom. Številke, ki je v registru ni, ne nadomesti s sosednjo.

**2. Addrova (neobvezno; tvoj ključ)**
1. Ključ vpiši na enega od dveh načinov: **(a)** `web/config.js` → `addrova: { url: 'https://api.addrova.com', key: 'TVOJ-KLJUČ' }` (velja za vse naprave; **ključ v `config.js` vidi vsakdo, ki odpre javno stran**), ali **(b)** v aplikaciji Nastavitve → Izračun → kartica »Addrova« → polje »Ključ API« → Shrani (velja samo za to napravo, shrani se samo tam, ne v bazo). **Ključa ne pošiljaj po klepetu ali e-pošti.**
2. V konzoli Addrova ključ **omeji na izvor svoje strani** (»allowed origins«, npr. `https://TVOJ-UPORABNIK.github.io`), da ga drug ne more uporabiti z druge strani.
3. **Preveri Addrova** (ista kartica): en zahtevek (Černelčeva cesta 8, Brežice); pričakovano »Addrova deluje … m od znane točke«. »Ključ zavrnjen« = napačen ključ ali izvor strani ni dovoljen v konzoli Addrova; »Brez povezave« = omrežje ali izvor strani ni dovoljen (preveri CORS/»allowed origins«).
4. **Kdaj se pokliče:** samo ko aplikacija računa točko za naslov, ki ga **ni** ne med ročnimi popravki, ne v `naslovi.json`, ne v lokalnem registru GURS; **nikoli med tipkanjem**, en naslov enkrat na sejo (rezultat se shrani pri pacientu/prevozu). Poleg tega pri iskanju točk ustanov in klinik (Nastavitve → Klinike; samodejno ali z gumbom, ena poizvedba na ustanovo). Brez ključa ali s kljukico izklopljeno (»Uporabi Addrova za točke naslovov«) se ne pokliče nikoli.
5. **Natančnost:** Addrova vrne `rooftop` (hišna številka) / `street` (samo ulica) / `centroid`. Aplikacija: `rooftop` = hišna številka, **le če se vrnjena hišna številka ujema z vpisano**; `street` = točka na ulici (rumena oznaka »ulica«); `centroid` (središče kraja) ni točka naslova in se zavrže; naslov brez kraja ali z nizko zanesljivostjo je označen »nejasno«; zadetek v tujini ali v drugem kraju se zavrže. Pripis vira (Register naslovov, GURS, CC BY 4.0, prek Addrova) je viden na kartici.
6. **Napake in omejitve:** 401/403 = ključ je zavrnjen (app neha klicati do spremembe ključa); 429 »kvota« = 1 ura počitka, 429 »omejitev hitrosti« = čakanje po glavi Retry-After (najmanj 5 s); izpad omrežja ali 5xx dvakrat zapored = 60 s počitka. V vseh primerih aplikacija **nadaljuje z naslednjim virom** (OpenStreetMap), razpored in kilometrina se ne ustavita. Brezplačna kvota Addrova je bila ob pregledu dokumentacije 30.000 zahtevkov na mesec (**preveri na addrova.com**, cene in omejitve se lahko spremenijo).
7. **Zasebnost (za DPO, 0.2):** Addrova dobi **samo besedilo naslova** (brez imena, telefona, naloga, ure), brez piškotkov (`credentials: omit`) in brez `Referer` (`no-referrer`); vidi pa IP naslov naprave in izvor strani. Naslov bivališča pacienta je **osebni podatek**: uporaba Addrova s pravimi pacienti je ločena odločitev pooblaščenca (kot Nominatim 11.9 in Google 11.7). Lokalni register GURS (točka 1) **ne pošilja ničesar**. Brez ključa je Addrova izklopljena.
8. CSP v `index.html` dovoli povezavo samo na `https://api.addrova.com`. Če Addrova uporabljaš prek drugega naslova, ga dodaj v `build-prod.py` (`connect-src`) in ponovno zgradi.

**Google in kilometrina:** če je vnesen ključ Google (11.7), kilometrino in točki OD/DO prevoza določi Google kot doslej; register GURS in Addrova delujeta v brezplačnem načinu (OSM) ter za točke ustanov in klinik (Nastavitve → Klinike).

**3. Cestni strežnik (OSRM): zanesljivost brez spremembe vmesnika**
Javni strežnik, ki je pravkar odpovedal (izpad, 5xx, neveljaven odgovor, časovna omejitev), gre za 45 s na konec vrste in prvi pride na vrsto drug; če je nastavljen samo en strežnik, se ob prehodni napaki poskusi še enkrat; enaka pot, ki se že prenaša, se ne zahteva dvakrat; »NoSegment« (točka predaleč od ceste) izpiše razumljivo sporočilo. Kot prej: koordinate brez imen, brez piškotkov, ob izpadu ocena po zračni razdalji. **Lasten (samostojno gostovan) strežnik OSRM je možnost za kasneje**: `config.js` → `routing.url` (11.6, točka 3); nič v aplikaciji se ne spremeni.

**Preklic in vrnitev:** »Izbriši iz te naprave« odstrani lokalni register; ključ Addrova odstraniš z gumbom »Odstrani«; brez obojega aplikacija deluje kot v v2_12_3 (naslovi.json, nato OpenStreetMap).

## 12. Lokalni (demo) način – brez oblaka

Če v `config.js` pustiš `VSTAVI` ali nastaviš `mode: 'local'`, aplikacija deluje samo v tvojem brskalniku: račun se ustvari ob prvem zagonu, podatki ostanejo na napravi. Namenjen je **preizkušanju z izmišljenimi podatki**. Voznik na svojem telefonu v tem načinu ne vidi razporeda, ker podatkov ne deli nihče.

---

## 13. Odpravljanje težav

| Težava | Vzrok / rešitev |
|---|---|
| Piše »Lokalni način« in v Varnost sta rumena »Skupna baza z vlogami« in »Content-Security-Policy«, čeprav sem vpisal Firebase | Odprta stran **ni stran iz mape `web/`**: predogled v Claudu ali `source/predogled.html` config.js ne prebereta. Odpri naslov GitHub Pages (`https://…github.io/knjiga-prevozov/`). Če si tam: pod »Zakaj:« na prijavi piše razlog (prazna ali nadomestna vrednost, napaka v zapisu config.js, mode). Rumeno »Podatki na napravi« je samo obvestilo in ostane vedno. |
| Ne vem, kje se prijava ustavi | Na prijavi odpri **»Težave s prijavo? → Preveri povezavo«**: preveri config.js, naložen program Firebase, Authentication (ali je Email/Password vključen in API ključ veljaven) in bazo Firestore (ali obstaja in zavrača nepooblaščen dostop). Prva rdeča točka je razlog; če so vse zelene, je težava v računu ali profilu (sporočilo ob prijavi pove razlog). |
| Prijava: »Napačno uporabniško ime ali geslo. Prijava poteka kot …« | Aplikacija išče račun z e-naslovom, ki ga našteje sporočilo (`ime@` + vsaka domena iz `userDomain` v config.js). V Firebase → Authentication → Users preveri, kakšen **e-naslov** ima račun: če ni `ime@rp-brezice.example`, vpiši pri prijavi celoten e-naslov (z @) ali v Firebase ustvari račun z e-naslovom po vzorcu. Geslo je občutljivo na velike/male črke. |
| Prijava: »… prijava z e-pošto in geslom izklopljena« | Firebase → Authentication → Sign-in method → **Email/Password** → Enable (razdelek 2.4). |
| Prijava: »… API ključ je omejen na drug naslov strani« | Google Cloud → APIs & Services → Credentials → API ključ → **HTTP referrers**: dodaj `https://TVOJE-IME.github.io/*` (razdelek 5.3). |
| Prijava uspe, nato »… manjka dokument users/…« ali »… ne more prebrati profila (permission-denied)« | Prvega skrbnika je treba ustvariti **tudi v Firestore** (razdelek 6, koraki 4–8): zbirka `users`, Document ID = UID računa (izpiše ga sporočilo), polja `name` (string), `role` (string, `skrbnik`), `active` (boolean, `true`). `permission-denied` = pravila baze niso objavljena (razdelek 3) ali baza ni ustvarjena (2.3). |
| Prijava: »Prijava ni uspela (auth/…)« | Koda v oklepaju pove razlog; če kode ne razumeš, mi jo pošlji. Če vsebuje »recaptcha«: Authentication → Settings → zaščita z reCAPTCHA naj bo za Email/Password izklopljena (aplikacija ne dovoli skripte Googla za reCAPTCHA). |
| Dispečer ob vsaki prijavi dobi »Dostop zavrnjen« ali ne more shraniti nastavitev | Skrbnik mora po posodobitvi aplikacije **enkrat** odpreti aplikacijo (zapiše nove privzete nastavitve v `cfg/main`; dispečer jih ne sme). Od v2_9_2 dispečer v `cfg/main` ne piše več ničesar, česar pravila ne dovoljujejo. |
| Na prijavi piše »Povezava s Firebase ni uspela« | Preveri `config.js` (štiri vrednosti, brez presledkov, presledki znotraj narekovajev), internet, domeno v **Authorized domains** in omejitev API ključa (5.3). |
| »Račun nima dodeljene vloge ali je onemogočen« | Dokument `users/{UID}` manjka ali ima napačen UID, `role` ali `active` (razdelek 6). |
| »Dostop zavrnjen« pri dispečerju | Skrbnik se ni nikoli prijavil (manjka `cfg/main`), ali račun nima vloge. Skrbnik naj se prijavi. |
| Voznik ne vidi razporeda | Dispečer ni pritisnil **Objavi razpored**; voznik ni povezan z zaposlenim v razporedu; ali nista v isti ekipi/vozilu. Dispečer v **Razpored** preveri, da je račun povezan (7.2). |
| Statusi se ne prikažejo dispečerju | Voznik nima signala (koraki čakajo); preveri, da je aplikacija odprta. |
| Stara različica po posodobitvi | Zapri aplikacijo in jo odpri še enkrat; na iPhonu odstrani ikono in jo ponovno dodaj. |
| Prijava na iPhonu ne ostane | Vključena je samodejna odjava po 30 min; po odjavi se zahteva ponovna prijava. Obkljukaj »Ostani prijavljen« samo na osebnem, zaklenjenem telefonu. |
| Vrstica »Cestni podatki: ni povezave« ali ure so označene z ~ | Strežnik za ceste ni dosegljiv ali ni nastavljen. Razpored deluje z oceno (zračna razdalja × faktor). Klikni **Poskusi znova**; v Nastavitve → Izračun klikni **Preveri cestne podatke**. Če sporoča napako CSP, izvor strežnika ni v `connect-src` (11.6). |
| Čas ali kilometri se ne ujemajo z navigacijo | Aplikacija ne pozna prometa v živo, naselja so predstavljena s središčno točko. Nastavi popravek časa vožnje ali vpiši točnejše koordinate naselja (Nastavitve → Naslovi in naselja). |
| Skeniranje naloga ne dela (v2_12) | V oknu pritisni **»Preizkusi razpoznavo«**: pove, ali razpoznava dela in na katerem koraku se ustavi (»prenos programa«, »prenos modela«, »branje«). Pošlji mi izpis ali **»Kopiraj poročilo o napaki«**. Do takrat: **»Vnesi ročno ob sliki«** ali prilepljeno besedilo (10.10). |
| Dispečer: izmene ali točke klinik se ne shranijo / izginejo po ponovnem odprtju | V Firebase **ponovno objavi `firestore.rules`** iz paketa v2_12 (11.1); starejša pravila ne dovolijo zapisa `placeGeo` in `shifts`. |
| Prevoz je razporejen z oznako »pravila« / »zamuda« | Planer ga je moral razporediti tja, kjer je škoda najmanjša (10.16); preveri vrstico pri vožnji in po potrebi izberi drugo vozilo (10.17) ali dodaj osebje. |
| Točka klinike je napačna | Nastavitve → Klinike → »Točne točke« → »Odpri na zemljevidu«; popravi ročno ali »Pozabi« in vpiši celoten naslov (10.19). |
| Skeniranje: »Programa za razpoznavo besedila ni mogoče naložiti« | Brez povezave ali omrežje blokira `cdn.jsdelivr.net` / `tessdata.projectnaptha.com`. Prilepi besedilo (iPhone: Skeniraj besedilo) ali nastavi lasten naslov programa (11.10). |
| Skeniranje prebere napačne ali manjkajoče podatke | Rokopis, senca ali nagnjena fotografija; polja »ni prebrano« vpiši ročno. Poskusi z ravno fotografijo celega lista ali s prilepljenim besedilom. |
| Tisk na nalog je premaknjen ali ne sedi na črte | Nastavitve → Tisk naloga: natisni preizkus, nastavi premik/širino/višino; tiskalnik naj bo A4 in 100 % (brez »prilagodi strani«, brez glave in noge). Sprednjo in hrbtno stran nastavi ločeno preveri. |
| Skeniranje strani knjige: veliko rumenih/rdečih polj ali stolpci niso pravilni | Ročna pisava je težka za razpoznavo: označbe so za to (10.13). Rokopis je večinoma neberljiv (10.13): ob vrsticah je slika kartice, ime izberi s seznama. Boljša fotografija: ravno, bližje, brez sence, cela stran; poskusi `ocr.bookPsm: '6'`. Slika se bere v napravi; če se razpoznava sploh ne zažene, glej 11.10 (omrežje do jsDelivr). |
| Skeniranje strani knjige ne prebere rokopisa (imena, naslovi so prazni in rdeči) | To je omejitev branja v napravi (10.13, 14): rokopisa ne prebere nobeno brezplačno orodje. Ob vsakem izrezu vpiši ime (izbereš s seznama bolnikov) ali vklopi branje v oblaku po odobritvi DPO (11.11). |
| Skeniranje: »Slike ni mogoče odpreti (format HEIC …)« | Fotografija je v formatu HEIC. iPhone: Nastavitve → Kamera → Formati → **Najbolj združljivo**, ali fotografiraj kar z gumbom »Fotografiraj« v oknu. |
| Skeniranje: število najdenih kartic je manjše od števila na listu | Kartico, ki ji OCR ne prebere nobene tiskane oznake, aplikacija ne najde. Fotografiraj bolj ravno, bližje, z dobro svetlobo; manjkajočo vrstico dodaj z »+ Dodaj vrstico« ob fotografiji. |
| Skeniranje strani knjige traja zelo dolgo ali obvisi | Preveri vrstico na vrhu okna (»razpoznava se pripravlja«): prvi prenos ~7 MB je lahko počasen na mobilnih podatkih, uporabi Wi-Fi. Pritisni **Prekini** in poskusi znova ali vnesi **ročno ob fotografiji**. Po 75 s brez napredka se branje samo prekine z razlago (10.13, 11.10). |
| Knjige ne morem natisniti | Najprej odpri **predogled** (se mora pokazati). Računalnik: »Natisni knjigo«; če se okno tiskanja ne odpre, uporabi **»Odpri za tisk / PDF«** in tam Ctrl+P. Telefon: »Odpri za tisk / PDF« (dovoli pojavna okna), nato »Deli« / ⋮ → Natisni ali Shrani kot PDF. |
| Natisnjena knjiga meseca: stran je pomaknjena ali se obojestranski tisk ne ujema | A4 pokončno, merilo 100 %, brez glave in noge; obojestransko ob dolgem robu; rob za vezavo nastavi v oknu (mm). |
| Pri tisku na nalog manjka reg. št. ali ime voznika | Tablica: Nastavitve → Vozila. Posadke ni bilo mogoče določiti (več ekip in opravljen prevoz brez zapisa ekipe): vpiši jo v pregledu natisa. |
| naslovi.json: »Datoteka ni veljaven JSON« ali »Ni naslovov z veljavnimi koordinatami« | Datoteka mora biti seznam `[["Naslov 1, Kraj", 46.05, 14.50], …]` (11.3, točka 6). Koordinate morajo biti WGS84 (lat 44–48, lon 12–18); D96/TM uvozi kot CSV. Ob napaki ostanejo obstoječi naslovi nespremenjeni. |
| Ustanova po uvozu naslovi.json ni dobila točke | Naslov ali ime v datoteki se mora ujemati z vpisom (ulica in številka, kraj). V kartici »Točne točke« pri vrstici piše »čaka na iskanje«/»ni najdeno«: popravi naslov v tabeli klinik ali vrstico v datoteki, ali točko izberi na zemljevidu. |
| GURS: »Manjkajo stolpci …« ali »Ni naslovov z veljavnimi koordinatami« | Datoteka nima stolpcev za občino/naselje/ulico/hišno številko ali koordinat E/N (D96/TM) oziroma lat/lon (11.12, točka 1). Preveri glavo CSV; GeoJSON mora imeti lastnosti ali geometrijo točke. Obstoječi register ostane nespremenjen. |
| GURS: iskanje ne najde naslova, ki obstaja | Občina ni na seznamu uvoženih občin (prazno = vse), hišne številke ni v datoteki, ali isto ime ulice obstaja v več naseljih in kraj ni vpisan (aplikacija ne ugiba: dopiši kraj). Preveri s poljem »Preveri naslov« v kartici. |
| Addrova: »Ključ zavrnjen« | Napačen ključ, ali izvor strani (npr. `https://uporabnik.github.io`) ni v »allowed origins« v konzoli Addrova. Popravi in v kartici klikni »Shrani« ali osveži stran. |
| Addrova: »Brez povezave« ali opozorilo o kvoti/omejitvi | Omrežje, blokiran izvor ali presežena kvota/omejitev hitrosti; aplikacija počaka (60 s, 1 h pri kvoti) in nadaljuje z OpenStreetMap. Poraba se vidi v konzoli Addrova. |
| Točka naslova je »ulica« ali »nejasno« | Addrova ali OSM nima te hišne številke oziroma kraj ni vpisan. Dopiši kraj, uvozi register GURS (11.12) ali točko izberi ročno (»Točka na zemljevidu«). |
| Pri zaposlenem ne vidim izmen | V Dispečer → Zaposleni na delu so gumbi **Izmena** pod ekipo in vlogo (10.20). Če izmene ni v seznamu, jo dodaj v Nastavitve → Zaposleni → Izmene (»Dodaj izmeno«). |
| Dializna posadka ne vozi najprej dialize | Pri zaposlenem izberi izmeno z dializo (Sa, SaD4, D1, D2, D3) in v tabeli izmen preveri, ali ima pravi termin (dopoldne/popoldne). Če je začetek vpisan pri zaposlenem, ima prednost pred izmeno (10.20). |
| Točka ZD Brežice je napačna | Nastavitve → Klinike → kartica postaje → **Določi točko na zemljevidu** (ali »Poišči po naslovu«) (10.21). Ročna točka se ne prepiše. |
| Zemljevid dneva kaže ravne ali črtkane črte | Črtkano = poti po cestah ni bilo mogoče naložiti: pritisni **Poskusi znova** pod zemljevidom; če ne gre, preveri Nastavitve → Izračun → Cestni podatki (10.22, 11.6). |
| Zapisi se čez dan nenadoma ne shranjujejo | Morda je presežena dnevna kvota Firestore Spark (razdelek 0.1): preveri **Usage** v Firebase konzoli; kvota se ponastavi vsak dan, ali zmanjšaj število hkrati odprtih naprav. |

---

## 14. Kaj je preizkušeno in kaj ne

**Preizkušeno (211 samodejnih preverjanj v brskalniku, 91 preizkusov planerja, razpoznave, skeniranja, tiska, uvoza zaposlenih, uvoza vozil in config.js (+ 7 scenarijev config.js in 25 scenarijev prijave v brskalniku: `tests/config-scenarios.js`, `tests/firebase-login.js`)):**
- Dispečer objavi razpored, voznik in spremljevalec prejmeta svoj del, koraki (sprejem → na poti → na kraju → v vozilu → na cilju → zaključi, »ni doma«, odklonitev, popravek ure) pridejo do dispečerja; v knjigo se samodejno vpišeta čas in »Kdo je naredil odvoz«.
- Planer: strogo, samodejno, prosto; 6 pacientov v Avto 13 (običajno 4, največ 6); nadure; ležeči brez nosil ostane nerazporejen; izjema pri prevozu v strogem načinu; vse prilagoditve so izpisane.
- Nalogi: izračun veljavnosti, opozorilo na mejnem dnevu (30 dni letni, 7 dni mesečni), podaljšanje utiša opozorilo, samodejno izpolnjevanje iz baze pacientov, predogled za kopiranje.
- **Prijava v Firebase** (`node tests/firebase-login.js`, 25 scenarijev proti nadomestnemu SDK-ju v pravem brskalniku): napačno geslo (z izpisom e-naslova), izklopljena prijava z e-pošto, omejen API ključ, neznana koda, napaka obstojnosti, manjkajoč profil `users/UID` (izpiše UID), zavrnjeno branje profila (pravila), `active` in `role` napačnega tipa, uspešna prijava skrbnika (ustvari `cfg/main`), dispečerja, voznika in spremljevalca; dispečer ne piše v dele `cfg/main`, ki jih pravila ne dovoljujejo.
- Povezava s Firebase: ves koda za prijavo, vloge, sinhronizacijo, objavo in statuse je preizkušena **proti nadomestnemu (lažnemu) Firebase SDK-ju**, vključno s strogim CSP. Preverjeno je, da voznikov brskalnik ne dostopa do `days`, `patients`, `cfg` in `audit`, in da dokumenti ustrezajo pravilom oblike Firestore (npr. brez ugnezdenih tabel).
- Mobilni zasloni (390 px), temni način, PWA in delovanje brez povezave (lupina aplikacije).
- **Cestno usmerjanje, kilometrina, klinike, dializa in planer** (mapa `source/tests`, zagon `cd source && node tests/run.js`): 33 preizkusov proti **posnetku (lažnemu) OSRM in Google Routes API-ju**: oblika zahtev, bloki do 40 + 40 točk, izpad in preklop strežnika, omejitev 429 in 403 brez zanke, relacije brez poti, več ciljev v eni vožnji, ležeči, ustrezno vozilo, konflikti, zaklep prevozov v teku, predlogi; **čakanje na pregled** (prevoz nazaj se ne vpisuje posebej, vozilo je zasedeno, združevanje samo z istim ciljem); **klinike** (ime, vzdevki, privzet čas pregleda); **dializa** (termini, dnevi, prosti čas posadke za sede paciente); **kilometrina** (ročni vpis ima prednost, pot nazaj pri čakanju, vir pri vsakem km, mesečno poročilo, CSV z BOM in decimalno vejico); poleg tega 48 preverjanj zgrajene aplikacije v Chromiumu (vrstice prevozov, en odprt urejevalnik, km čip, ročni in Google km, čakanje na pregled, dializa in klinike v nastavitvah, kartica Google s preizkusom, mesečna kilometrina in CSV, brez napak v konzoli, brez kršitev CSP, brez zunanjih klicev razen cestnih strežnikov in Googla ob vpisanem ključu, brez imen pacientov v zahtevkih za Google) ter pregled zaslona na telefonu (390 px, brez vodoravnega drsenja) in v temnem načinu. Izhodiščni izračun planerja je bil primerjan s prvotnim (v2_2) na 120 naključnih dneh: **enak rezultat**, kadar so nove možnosti izklopljene; nov planer v nobenem dnevu ni bil slabši od izhodišča, v 82 od 120 je našel krajši razpored (v povprečju okoli 10 % manj kilometrov po lastni oceni planerja, ne meritev).

- **Iskanje naslovov in kilometrina OSM** (`node tests/run.js`, `tests/browser.js`): oblika zahtevka Nominatim (samo besedilo naslova, omejitev na kraj, Referer samo izvor), vrsta z razmikom in enim zahtevkom naenkrat, pomnilnik, točka pri pacientu, 429/403/izpad, zavrnitev zadetka v drugem kraju, razvrstitev natančnosti, km iz točke naslova in OSRM, pot nazaj, ročni vnos ima prednost (tudi med tekočim izračunom), popravek točke na zemljevidu in preračun, prenos popravkov med napravami, nastavitve. Vse **proti posnetku (lažnemu) Nominatim in OSRM** z izmišljenimi naslovi.

- **Skeniranje naloga** (`tests/run.js`, `tests/browser.js`): razčlenjevalnik je preizkušen na treh izpisih razpoznave **izmišljenega** izpolnjenega obrazca (vsi trije načini členitve strani) in na čistem besedilu, napakah v številkah (O/0, B/8 …), smeteh, praznem vnosu in telefonski številki, ki ni številka zavarovane osebe; shranjevanje (nov pacient, ponovni vnos istega naloga, obstoječi pacient se ne prepiše, v dnevniku brez imen); izvlek slike iz PDF-ja (Flate RGB, sivinski, s predikatorjem PNG, JPEG; majhne slike se preskočijo); **pravi prazen obrazec Obr. NLG/05 (10,6 MB)** da dve sliki 1895×2895 in 1771×2570, enaki izpisu orodja `pdfimages`; v brskalniku okvir OCR (sandbox, CSP, protokol sporočil, odstranitev okvira, program se naloži šele ob uporabi, ne ob prilepljenem besedilu) s **posnetkom** knjižnice Tesseract.js.
- **Tisk na nalog:** mesto vrstice (11 + 29 = 40 na list), razporeditev po straneh in listih, vrednosti iz posadke/vozila/časov/km/štartnine, ročni popravek ima prednost, pacient se ne natisne (preverjeno na HTML izpisu in v tiskalniški predlogi), pomanjšanje in prelom dolgih imen, premik/raztegnitev, položaj celic v mm v tiskalniškem načinu, PDF je ena stran A4, zapomnitev vrstic in naslednja prosta vrstica. Poravnava je preverjena **vizualno**: izpis sem nanesel na poravnan sken praznega obrazca (sprednja stran sede dobro; hrbtna se na fotografiji zaradi perspektive odmakne za nekaj mm).

- **Predogled in tisk knjige (v2_11)** (`tests/browser.js`, Chromium): predogled kaže eno stran v izoliranem okvirju brez skript (CSP brez kršitev), listanje, skok na dan, povečava, **postavitev 390 px (okno ni širše od zaslona, možnosti zložene, oba gumba vidna)**; tisk gre prek skritega okvirja (celotna knjiga, stran A4 = 296 mm); »Odpri za tisk / PDF« odpre pravo novo okno (blob) s celo knjigo; PDF iz dokumenta ima toliko strani A4, kot jih napove okno. **Ni preizkušeno: iPhone Safari in Android Chrome na pravi napravi** (tam je glavna pot »Odpri za tisk / PDF«; če kaj ne deluje, mi sporoči model in brskalnik), in pravi tiskalnik.
- **Seja branja, prekinitev, ročni vnos, uvoz zaposlenih (v2_11)** (`tests/browser.js`): vnaprejšnja priprava ob odprtju okna, en okvir in ena knjižnica za pripravo in branje, napaka priprave vidna takoj, vidni korak/čas/vrstica napredka/»Prekini«, prekinitev, samodejna prekinitev ob zastoju, ročni vnos (vpis polj, ura, bolnik po imenu, brez oznake ⚠), uvoz zaposlenih (zlepljena imena, dvojniki, datoteka, ekipa, dnevnik brez imen). Branje je preizkušeno z **lažnim bralnikom**; hitrosti pravega Tesseracta na tvojem telefonu nisem mogel izmeriti.
- **Uvoz vozil (v2_11_3)** (`tests/run.js`, `tests/browser.js`): 19 vozil, oblika in edinstvenost registrskih oznak, kapaciteta po pravilih (sedeži/leže, nenujna z nosilom, neaktivna nujna in VUZ), obstoječa vozila se posodobijo brez podvajanja, »C1 rdeči« ostane, »OSTALO« zadnje, ponovni uvoz ne naredi ničesar, dializa samo ob kljukici in samo za 03/09/11/16, uvoz po gumbu v Nastavitvah, 17 aktivnih vozil na dnevu, dnevnik brez podatkov o vozilih.
- **Tisk knjige meseca** (`tests/browser.js`): okno sestavi knjigo, v tiskalnik gre natanko toliko strani, kot jih napove okno, PDF ima toliko strani A4 pokonci (brez prazne zadnje), noga »str. N / M«, kazalo, izklop obojestranskega tiska skrajša knjigo in se zapomni.
- **Skeniranje strani knjige** (`tests/run.js`, `tests/browser.js`): razčlenjevalnik je preizkušen na umetnih besedah z glavo in brez nje, s pokvarjeno glavo (manjka »Ime in«, »Do«), z manjkajočimi številkami polj, napačno prebranimi znaki (0/o, 1/l), neznanimi pacienti, neveljavno uro, nepoznanimi kraji; pravi tok (datoteka → izoliran okvir → besede → pregled → vpis) je preizkušen z lažnim bralnikom: stopnje ✔/⚠/✖, popravek polja, predlogi, »Vse je prav«, vpis v prava polja, oznaka ⚠ preveri v dnevu, opozorilih in natisnjeni knjigi, »Preverjeno«, da se slika ne shrani in dnevnik ne vsebuje imen, in postavitev na telefonu (390 px). Izmišljena natisnjena stran (razpoznana z Tesseractom, angleški model, nagnjena za 0° in −3°) se je razčlenila pravilno z razumnimi označbami; pri nagibu 2,5° je razpoznavanje samo izpustilo nekaj besed in manjkajoča polja so označena (ne ugibana).

- **Register GURS, Addrova in cestni strežnik (v2_13)** (`tests/run.js`, `tests/browser.js`, izmišljeni naslovi in točke, `tests/gurs-fixture.js`, `tests/mock-addrova.js`): pretvorba D96/TM → WGS84 proti neodvisni Krügerjevi vrsti in numeričnemu poldnevniku (< 1 mm na vsej Sloveniji); uvoz CSV (decimalna vejica, filtriranje občin) in GeoJSON (D96, WGS84, brez točke, slaba številka), izvoz in ponovni uvoz `gurs.json`, neuspel uvoz ne uniči obstoječih podatkov; iskanje (brez šumnikov, dodatek 15a, domača občina, dvoumnost se ne ugiba, ime ustanove pred naslovom); točno ujemanje številke prvo v predlogih; prednost: ročno > naslovi.json > GURS > Addrova > OSM; točke ustanov in klinik iz GURS ter zaščita pred prepisom; Addrova: oblika zahtevka po dokumentaciji (POST /v1/geocode, X-API-Key, samo besedilo naslova), rooftop/street/centroid, neujemanje številke, tuji zadetki, 401, kvota, omejitev, izpad, počitek, brez ključa nič; cestni strežnik: odpovedan na konec vrste, ponovni poskus, NoSegment, brez dvojnega prenosa. V brskalniku: uvoz datoteke, IndexedDB, predlogi, kilometrina prevoza s točko GURS brez zahtevka v omrežje, **Zemljevid dneva (OSM) nespremenjen in z oznako na točki GURS**, kartica in zahtevki Addrova, izbris. Skupaj 126 + 261 + 7 + 25.
- **Predaja pacientov ročno (v2_12_3)** (`tests/run.js`, `tests/browser.js`): privzeto razpored brez predaje in enak kot pri izklopljeni predaji; opozorilo z razlogom; ročna vključitev za dan (potrditveno polje in gumb) uporabi predajo brez zamud; izklop; nastavitev »izklopljeno« ne opozarja; stara vrednost »samodejno« postane »samo opozorilo«. Primerjava na 10 anonimiziranih dneh iz knjige (tudi s pregledi 90 in 150 min): razpored je brez predaje enak ali boljši od v2_11_3 (najbolj obremenjena posadka ni večja).
- **Razporejanje v2_12** (`tests/run.js`, `tests/browser.js`): vsak prevoz razporejen (tudi pri omejitvah izmen), prevoz leže brez nosil ali brez dveh oseb ostane z predlogom osebja, izmene Sa/SaD4/D1/D2/D3 (privzete, dializa dop./pop., prazne ure = neomejeno), Avto 17 z namenom »Primarno NN ekipa« dobi NN prevoze, uravnoteženje in odmor, predaja pacienta (pusti + odvoz druga posadka, izklop, najdaljše čakanje), ročni popravek (ocena brez spremembe, pripetje, »Samodejno« odstrani), ura »pripravljen« (zaokrožitev, sprememba ure, kljukica), točke ustanov (iskanje, shranjevanje, ročni popravek ima prednost, filtri zadetkov), prenovljeni skener (slika ob poljih, opozorila polj, korak ob napaki, ročni vnos, poročilo) in preverjanje, da vse nove funkcije obstajajo v zgrajeni datoteki. Vse na **izmišljenih** podatkih in s posnetki strežnikov.

- **Izmene, dializna posadka, točke in zemljevid dneva (v2_12_1)** (`tests/run.js`, `tests/browser.js`): izmene Sa (dializa v obeh terminih), SaD4, D1, D2, D3 in lastne izmene (vidni gumbi, obrazec, običajna izmena zaposlenega, brisanje); posadka z dializo najprej vozi dializo, nato druge prevoze; zgodnji začetek 1,5 h pred terminom; kartica postaje, izbira točke na zemljevidu (dotik, iskanje, shranjevanje, ponastavitev, ročna točka se ne prepiše), izbira točke v vrstici klinike; zemljevid dneva s polno geometrijo, vrnitvijo na postajo, črtkano ob izpadu in »Poskusi znova« (vse proti posnetku strežnikov, na izmišljenih podatkih).

- **naslovi.json na Klinikah (v2_12_2)** (`tests/run.js`, `tests/browser.js`): razčlenjevalnik (seznam, objekti, GeoJSON, varnostna kopija, obrnjen vrstni red, neveljavno, podvojeni naslovi, BOM), dodajanje k obstoječim naslovom (CSV nadomesti), ujemanje po naslovu in imenu (tudi klinike brez naslova), prednost ročne točke, dvoumni naslovi, točka postaje takoj izhodišče, »Poišči vse znova« ne prepiše točke iz datoteke in ne pošlje zahtevka za naslov iz datoteke, delovanje ob izklopljenem iskanju; v brskalniku nalaganje prek obeh izbir datotek, povzetek in napaka (vse na izmišljenih naslovih).

**NI preizkušeno (v mojem okolju ni bilo dostopa do Googlovih strežnikov):**
- **Pravi strežnik Addrova (v2_13):** preizkušen sem samo s posnetkom po njihovi dokumentaciji (oblika zahtevka in odgovora, napake). **Nisem preveril**, kako se pravi strežnik obnaša iz brskalnika (CORS, »allowed origins« ključa), kako natančne so njegove ocene zanesljivosti za slovenske naslove in koliko zahtevkov dejansko porabiš. Prvi preizkus: kartica »Preveri Addrova«; nato nekaj prevozov na znane naslove, primerjava točke na zemljevidu.
- **Prava datoteka Registra naslovov GURS (v2_13):** nisem je videl; imena stolpcev, ločila, kodiranje in dejanski prenosni naslovi (podatki.gov.si, e-Prostor/JGP) iz mojega okolja niso bili dosegljivi. Preizkušen sem samo s CSV in GeoJSON v oblikah, ki jih opisuje 11.12. Če jo aplikacija zavrne, mi pošlji **samo glavo (prvo vrstico) in nekaj izmišljenih vrstic**.
- **Točnost koordinat na terenu:** pretvorba D96/TM je preverjena matematično, **ne** s primerjavo s tvojo pravo hišo. Preglej nekaj znanih naslovov na zemljevidu.
- **Razporejanje v2_12 na tvojih pravih dneh:** preizkusil sem ga na izmišljenih dnevih; ali je razpored za tvoje ekipe razumen, boš videl šele ob pravih dnevih. **Predaja pacienta** je odločitev planerja: ob vsaki predaji ročno preveri, da je pacient res pripravljen in da po pregledu ne čaka predolgo. **Pomen izmen (Sa, SaD4, D1–D3)** je moja domneva (10.16).
- **Tvoja prava datoteka naslovi.json (v2_12_2):** preizkušen sem jo samo na izmišljenih naslovih in v oblikah, ki jih opisuje 11.3; tvoje datoteke nisem videl. Če jo aplikacija zavrne ali ustanova ne dobi točke, pošlji sporočilo ob napaki in nekaj vrstic datoteke (brez občutljivih podatkov).
- **Točka postaje in poti po cestah na tvoji napravi (v2_12_1):** koordinat ZD Brežice nisem mogel preveriti (naslov iz poslovnega registra, iskanje v OpenStreetMap je preizkušeno samo s posnetkom); poti zemljevida dneva so preizkušene s posnetkom OSRM, ne z živim strežnikom. Vzrok ravnih črt je moja domneva (10.22).
- **Točni naslovi klinik:** **nisem jih preveril** (iskanje po spletu mi je vrnilo samo povezave); točke se iščejo v OpenStreetMap na tvoji napravi in jih moraš preveriti (10.19). Tudi iskanje v živem OpenStreetMap ni bilo preizkušeno: samo s posnetkom strežnika.
- **Skener naloga na tvojih pravih fotografijah:** vzroka, zakaj prej ni deloval, ne poznam (nimam fotografije naloga in ne dostopa do strežnikov, od katerih se razpoznava prenaša). Prenova doda **diagnostiko** (korak, razlog, preizkus, ročni vnos), ne jamči pravilnega branja; po prvem poskusu mi pošlji sporočilo ali poročilo.
- **Skeniranje strani knjige na pravih fotografijah tvoje papirne knjige (v2_11_1):** na **štirih tvojih fotografijah** (samo v mojem okolju, niso del paketa) sem lokalno z Tesseractom preveril **iskanje kartic, poravnavo nagnjenih in ukrivljenih listov, številčenje, izreze in prepoznavo praznih kartic**; za preizkuse so uporabljeni izmišljeni podatki. **Branje rokopisa (imena, naslovi) ni zanesljivo**: ocenjujem ga kot **slabo**; zato ostanejo polja prazna in rdeča, ob njih je slika kartice, nič ne gre v knjigo neopaženo. Na fotografijah **nisem preizkusil ponovnega branja s slovenskim modelom** (v mojem okolju ga ni; uporabljen je bil angleški) in **ne vem, kako se bodo kartice ujele z druge fotografije** (osvetlitev, kot, drug list): prvi pravi preizkus je skeniranje tvojih strani, pri čemer preveri število najdenih kartic. **Ni preizkušeno:** tiskalnik, iPhone Safari in Android. Slovenski jezikovni model (`slv`) v mojem okolju ni bil na voljo (preizkušeno z angleškim, na besedilu brez šumnikov); prava razpoznava s Tesseract.js z jsDelivr ni bila dosegljiva (kot pri skeniranju naloga).
- **Nalaganje velikih fotografij (v2_11_2):** v mojem okolju sem celoten pot (izbira datoteke → pomanjšanje → razpoznava → pregled) preizkusil s **fotografijami velikosti iPhona** (12 MP, 48 MP, shranjene ležeče z oznako EXIF za sukanje); vse so se obdelale v ~3 s in našle kartice. To so **povečane različice mojih pomanjšanih kopij** tvojih fotografij, ne tvoji izvirniki. Velike fotografije se pomanjšajo že pri risanju (ne zasedejo celega pomnilnika); format HEIC, ki ga brskalnik ne odpre, da jasno navodilo. **Nisem preizkusil** pravega Safarija na iPhonu (omejitve pomnilnika platna so tam strožje) in ne tvojih izvirnih datotek.
- **Kartice na koncu lista (v2_11_2):** če OCR ne prebere zadnje oznake »Način prevoza«, se kartica nadaljuje po razmiku, a **samo kjer sta prebrani vsaj dve drugi tiskani oznaki** (Čas, OD, DO, Tel) in je tam črnilo; zadnja tabela (VOZILO / VOZNIK) ne ustvari lažnih kartic. Pri delno odrezani kartici ob robu fotografije se ta ne izpelje.
- **Branje v oblaku (11.11) ni preizkušeno s pravim Googlom**: samo s posnetkom strežnika in izmišljenimi podatki. Točnosti na tvojem rokopisu ne poznam; ne vem, ali Google bere tvojo pisavo dovolj dobro. Prvi pravi preizkus je gumb »Preveri povezavo z oblakom« in ena skenirana stran.
- **Tisk knjige meseca na pravem tiskalniku in papirju**: postavitev je preizkušena kot PDF; **poravnavo, rob za vezavo in obojestranski tisk preveri s prvim mesecem** (primerjaj en dan s papirno knjigo in sporoči razlike). Stolpci in naslovi temeljijo na fotografijah papirne knjige.
- **Skeniranje naloga: živa knjižnica Tesseract.js, prenos z jsDelivr, slovenski jezikovni model in točnost na pravih fotografijah.** Omrežje do teh strežnikov v mojem okolju ni bilo dosegljivo, zato je okvir OCR preizkušen s posnetkom knjižnice, razčlenjevalnik pa na izpisih razpoznave izmišljenega obrazca (ki sem ga razpoznal z lokalnim Tesseractom). **Prvi pravi preizkus:** skeniraj nekaj nalogov z izmišljenimi podatki in primerjaj; če je prenos blokiran, uporabi prilepljeno besedilo ali lasten naslov (11.10). **Rokopisa in polj s kodami ne bere.**
- **Tisk na nalog na pravem tiskalniku in papirju:** predpostavil sem **list A4 (210 × 297 mm)** in izmeril tabelo na fotografiji praznega obrazca; **dejanskega papirja nisem mogel izmeriti**, tiskalnik pa ne zna natisniti čisto do roba. Zato je **preizkusna stran + premik/raztegnitev (10.11) obvezen prvi korak**. Hrbtno stran preveri posebej. Ime voznika (drobno, zgoraj v celici) je lahko pretesno, če je na obrazcu manj prostora, kot je videti: izklopiš ga v nastavitvah.
- **Štartnina:** znesek nisem vpisal (ne poznam ga); vpiši ga v Nastavitve → Tisk naloga.
- **Pravi zemljevid s prvimi ploščicami OpenStreetMap**: v mojem okolju ni bilo dostopa do strežnika ploščic, zato je zemljevid preizkušen s posnetkom strežnika ploščic (postavitev ploščic, povečava, povleci, okna, Referer samo z izvorom, izpad podlage). Videz prave podlage in odziv javnega strežnika (omejitve, glava Referer) preveri ob prvem zagonu.
- **Tisk knjige dneva** je preizkušen kot PDF; poravnavo na pravem tiskalniku preveri (A4, pokončno, brez prilagajanja strani).
- **Razpoznava hitrega vnosa** je preizkušena na primerih iz fotografij (izmišljena imena); resnični zapisi dispečerja bodo pokazali, katere kratice manjkajo (Nastavitve → Klinike in Naslovi).
- Točke **IMI Ljubljana** in **DSO Brežice** imajo približne koordinate in oznako »preveri«.
- **Povezava z živim Nominatim in točnost za tvoje naslove:** v okolju, kjer je bil paket narejen, strežnik Nominatim ni bil dosegljiv, zato **ne vem, koliko hišnih številk v Posavju je v OpenStreetMap** in kako Nominatim razume zapis »naselje + številka« (npr. »Dobova 25«). **Prvi pravi preizkus je gumb »Preveri iskanje naslovov« (11.9)**, nato nekaj pravih naslovov: tam, kjer hišne številke ni, aplikacija pokaže ~ in ponudi točko na zemljevidu. Razdalje primerjaj z Google Zemljevidi na prvih 10 vpisih.
- **Povezava z živim Google Routes API** – vse je preizkušeno samo proti posnetku odgovorov po dokumentaciji, ki je nisem mogel prebrati. **Prvi pravi preizkus je gumb »Preveri Google«** (11.7). Neznanke: ali brskalniški klic (CORS) z vašim ključem in naslovom strani deluje, točen cenik in kvota, ter ali Google naslove tipa »Dobova 25« razume enako kot v aplikaciji Zemljevidi. Če kilometrina odstopa od tistega, kar vidiš v Zemljevidih, jo popravi ročno in mi pošlji primer.
- **Kilometrina po Googlu ni enaka vozniški evidenci:** Google računa pot za osebni avto OD → DO; reševalno vozilo lahko vozi drugače. Kaj natančno šteje v kilometrino po internih in ZZZS pravilih (npr. vožnja od postaje do pacienta), bom uskladil s tvojimi primeri iz knjige.
- **Naslovi, časi pregleda in vzdevki klinik** so začetni predlogi po mojem spominu (ne iz uradnega vira): preveri jih v Nastavitve → Klinike.
- **Hitrost mesečnega kilometrskega poročila** na zelo polni knjigi (več sto prevozov na mesec) na starejših telefonih.
- **Povezava z živim strežnikom OSRM (javnim ali lastnim)** – v okolju, kjer je bil paket narejen, je bil dostop do teh strežnikov blokiran. Oblika zahtev in odgovorov sledi dokumentaciji OSRM v5, a **prvi pravi preizkus je gumb »Preveri cestne podatke«** (razdelek 11.6). Ne vem, kako natančno javni strežniki obravnavajo naše število zahtev.
- Točnost časov v primerjavi z resničnimi vožnjami (promet, zapore, hitrost reševalnega vozila) – potrebuje primerjavo na nekaj tednih resničnih prevozov.
- **Prava povezava s tvojim Firebase projektom** – prvi zagon (razdelek 6) je prvi pravi preizkus; samotest in Rules Playground (3.1, 6.1) ti povesta, ali pravila delujejo.
- **Veljavnost `firestore.rules` na pravem strežniku** – pravila nisem mogel zagnati v emulatorju. Napisana so po dokumentaciji; **prilepi jih in izvedi preizkuse iz razdelka 3.1**.
- **Točnost uvoženih vozil:** registrske oznake, modele in leta sem **prebral s fotografij tabel** (rokopis »2« pri Avtu 14 in oznake »D« so razlaga); preveri jih (10.15). Ne vem, kaj natančno pomeni »D« in ali je »največ« pri vozilih kje višje od »dovoljeno število pacientov«.
- Uvoz **prave** datoteke GURS z naslovi; namestitev na pravih telefonih iPhone/Android; omejitev API ključa.

**Pravno:** aplikacija sama ne nadomesti odobritve DPO (razdelek 0.2).
