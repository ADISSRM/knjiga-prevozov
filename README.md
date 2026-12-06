# Knjiga reševalnih prevozov v2 (Reševalna postaja ZD Brežice)

Interna PWA za iPhone in Android: dispečer (knjiga, pacienti in nalogi, razpored, živo stanje) + voznik/spremljevalec (sprejem in statusi prevozov).

- `NAVODILA.md` – **začni tukaj**: namestitev korak za korakom (Firebase Spark + GitHub Pages, brezplačno).
- `firestore.rules` – varnostna pravila baze (prilepiš v Firebase konzolo).
- `web/` – datoteke za GitHub Pages (`config.js` uredi po koraku 4).
- `src/`, `build.sh`, `build-prod.py` – izvorna koda in gradnja (neobvezno): `bash build.sh && python3 build-prod.py` ustvari `dist/`.

**Pred prvim pravim pacientom** potrebuješ odobritev vodstva in pooblaščenca za varstvo podatkov (glej NAVODILA.md, razdelek 0.2). Do takrat uporabljaj samo izmišljene podatke.

## Spremembe (december 2026): nov videz po načrtu »Vmesnik Knjige prevozov«
- **Samo videz, funkcije so enake.** Isti zasloni, gumbi, ukazi (`data-act`), podatki in pravila; spremenjeni so `src/00-head.html` (CSS), `src/10-body.html` (okvir strani), izris logotipov (`logoUI` v `src/50-views.js`) in oznaka gumba za temo.
- **Zgornja vrstica namesto stranske:** levo logotipa NMP (krog 44 px) in ZD (148 × 42 px) neposredno na podlagi vrstice, nato navigacija v obliki tablet (aktivni zavihek v limeti), desno tema, račun in odjava. Na telefonu: logotipa zgoraj, spodaj navigacija z limetino pilulo.
- **Barve iz logotipov:** limeta (izbira), temno siva (besedilo), modra (glavna dejanja, »na poti«), rdeča (samo opozorila); nič oranžnega. Svetla in temna tema imata enake odnose barv.
- **Pisava Figtree** (SIL OFL) je v mapi `fonts/` (CSP dovoli samo pisave s te strani); številke so tabelarne.
- **Prijava** po načrtu (napis levo, kartica desno, gumb za temo). Na telefonu sta zdaj vidna tudi **tema in odjava** (prej sta bila le v skriti stranski vrstici).
- Nove datoteke: `fonts/Figtree.woff2`, `fonts/OFL.txt`, `logos/zd-ui.png`, `logos/zd-ui-temno.png`, `logos/nmp-ui.png`. `build-site.sh` jih kopira v `dist-site/`.
- `apple-mobile-web-app-status-bar-style` je zdaj `default` (svetla vrstica s temnim besedilom nad svetlo zgornjo vrstico).

## Spremembe (december 2026, po v2_14): zanesljiva potisna obvestila
- **Več naprav na račun:** žeton vsake naprave se shrani posebej (`users/{uid}.webTokens`); prijava na drugem telefonu ne prepiše žetona iPhona. Staro polje `webToken` ostane za združljivost, ob starejših pravilih se zapiše vsaj to.
- **Poštena vrstica stanja:** »Obvestila vklopljena« se prikaže šele, ko je žeton res shranjen v bazo; sicer kartica pove, da shranjevanje ni uspelo.
- **Gumb »Preizkusi strežnik«** (kartica Obvestila): pošlje pravo obvestilo prek strežnika in pove, ali funkcija ni nameščena, žetona ni v bazi, ga je Apple/Google zavrnil ali je bilo obvestilo oddano.
- **Strežnik** (`functions/`): obvestilo ob objavi, ob vsaki ponovni objavi in ob vsaki spremembi razporeda; na vse naprave računa; mrtvi žetoni se sproti odstranijo; dnevnik pove število žetonov, uspehov in napak; visoka prednost za iPhone. Logika je v `functions/push-lib.js`, preizkus `node functions/test-push.js` (19 preizkusov).
- **`firestore.rules`: spremenjena** (polje `webTokens`, zbirka `pushTests`) – **objavi ju znova**. Funkcije namesti z `firebase deploy --only functions,firestore:rules` (NAVODILA.md, razdelek 8.4).
- Preizkusi: `node push-test.js` (9), `node functions/test-push.js` (19), `node run.js`.

## Spremembe v2_14 (december 2026): priprava na predstavitev
- **Storitev Addrova je odstranjena** (odločitev vodstva): iz aplikacije, iz preizkusov in iz navodil. Točke naslovov se iščejo po vrsti: ročna točka → `naslovi.json` → lokalni register GURS → OpenStreetMap (Nominatim) → središče naselja. `config.js` nima več bloka `addrova`; če ga imaš v svoji kopiji, ga lahko izbrišeš (aplikacija ga ne bere).
- **Sestavljanje je ponovljivo:** `node build-app.js` iz `src/` sestavi `style.css`, `app.js` in `index.html` (s CSP). `bash build.sh` ga pokliče sam, `bash build-site.sh` pripravi `dist-site/`. Prej sta bila `app.js` in `style.css` sestavljena ročno, zato je objavljena stran lahko zaostajala za kodo.
- **Preizkusi spet tečejo:** `node run.js` (prej se je ustavil zaradi manjkajoče datoteke `mock-addrova.js`, ki je ni več v uporabi). Popravljene so tudi poti do `src/` in do vzorcev `nalog-ocr-psm*.txt`.
- **Primeri za predstavitev tudi v skupni bazi:** Nastavitve → Podatki → **Naloži primere** (skrbnik). Vpiše posadke, paciente in prevoze za danes in jutri, označene kot primeri; obstoječi vpisi ostanejo nedotaknjeni. V načinu Firebase se demo računi ne ustvarijo (račune za posadko ustvariš v konzoli).
- **Gumb »nazaj« na Androidu** zdaj najprej zapre odprto okno in se vrne na prejšnji zaslon (prej je aplikacijo zaprl).
- **Vrstica stanja:** »Brez povezave« in »Na voljo je nova različica — Osveži« (ime predpomnilnika se ob vsaki gradnji spremeni).
- **Manjši prenos na telefonu:** za zaslon sta pripravljeni pomanjšani različici logotipov (`logos/nmp-mark.png` 26 KB namesto 539 KB, `logos/zd-band.png` 55 KB namesto 205 KB); polna ločljivost ostane za tisk.
- `firestore.rules`: brez sprememb. Preizkusi: `node run.js` (120 preizkusov, vsi uspešni).
- **Obvestila na Androidu (APK)**: WebView ne podpira Web Notifications, zato aplikacija zdaj kliče nativni most `window.Android.notify(...)`; dodano dovoljenje `POST_NOTIFICATIONS`, kanal obvestil in zahteva dovoljenja ob zagonu. Obvestila ob objavi/spremembi razporeda in novih odvozih zdaj prikaže sistemsko obvestilo tudi na Samsungu.
- **Živo (realtime)**: pri vrnitvi aplikacije v ospredje se poslušalci in stanje osvežijo; naročnina na dogodke posadke se pravilno preklopi, ko se spremeni run (nova objava).

## Spremembe v2_13 (december 2026): točnejši naslovi – register GURS lokalno
Spremenjeno je **samo zaledje iskanja naslovov**. Zemljevid (ploščice OpenStreetMap), »Zemljevid dneva«, oznake, poti, plasti, upravljanje in videz, zapisi prevozov in Firebase so **nespremenjeni** (`56-map.js` in `style.css` sta enaka kot v v2_12_3, v `50-views.js` sta dodani samo kartici v Nastavitvah; zemljevid je lasten modul brez zunanjih knjižnic, **ne** knjižnica Leaflet, zato je nisem dodajal).
- **Register naslovov GURS, lokalno (glavni vir):** Nastavitve → Naslovi in naselja → kartica »Register naslovov (GURS)«: naložiš datoteko registra (CSV ali GeoJSON; občina, naselje, ulica, hišna številka, dodatek, koordinate E/N v D96/TM), aplikacija jo pretvori v WGS84 in shrani v pomnilnik naprave (IndexedDB). Iskanje je lokalno (brez omrežja), brez šumnikov, točna hišna številka (tudi dodatek, npr. 15a) je prva; številke, ki je ni v registru, **ne ugiba** po sosednji. Za vse naprave: »Prenesi gurs.json« in naloži poleg `index.html`.
- **Prednost virov:** ročno izbrana točka → naslovi.json → lokalni register GURS → OpenStreetMap (Nominatim) → središče naselja. Ročno preverjene točke se nikoli ne prepišejo (tudi pri »Poišči vse znova«).
- **Pretvorba D96/TM (EPSG:3794) → WGS84 (EPSG:4326)** je preverjena z neodvisno Krügerjevo vrsto in numeričnim poldnevnikom (razlika < 1 mm na vsej Sloveniji).
- **Cestni strežnik (OSRM) zanesljivejši, vmesnik enak:** odpovedan strežnik gre za 45 s na konec vrste, en sam strežnik se ob prehodni napaki poskusi znova, enaka pot se ne prenaša dvakrat, napaka »točka predaleč od ceste« je razumljiva. Lasten strežnik OSRM ostaja možnost za kasneje (NAVODILA 11.6).
- **Kje podrobno:** NAVODILA.md razdelek **11.12**. `firestore.rules`: brez sprememb. **`config.js`: brez novih nastavitev (blok `addrova` je odstranjen); svojega `config.js` ne prepiši.**
- Preizkusi: 126 + 261 v brskalniku + 7 + 25. **Nisem preizkusil** prave datoteke GURS (glej NAVODILA 14).

## Spremembe v2_12_3 (december 2026): predaja pacientov ni več samodejna
- **Razpored je spet tak, kot je bil pred predajo pacientov:** planer predaje nikoli ne izbere sam, zato posadke ne dobijo dodatnih vožnj za odvoz pacientov drugih posadk.
- **Predaja je samo možnost z opozorilom:** kadar bi olajšala delo, se pokaže rumeno opozorilo (koliko dela, km in zamud bi prihranila in da pacient čaka na drugo posadko). **Vključiš jo ročno za dan** (potrditveno polje pod Zaposleni na delu ali gumb v opozorilu). Nastavitve → Izračun: »Samo opozorilo« ali »Izklopljeno«; stara vrednost »samodejno« se ob nalaganju spremeni v »samo opozorilo«.
- **Preverjeno** na 10 anonimiziranih dneh iz knjige (tudi s čakanjem na preglede 90 in 150 min): brez predaje je razpored enak ali boljši od v2_11_3 (najbolj obremenjena posadka ni večja). Moj izračun je pokazal, da predaja skupni čas dela zmanjša, pri tebi v praksi pa posadke obremeni; zato jo odločaš sam. **Tvojega pravega dneva nisem videl**: če je še kakšna posadka preobremenjena, mi pošlji datum in sliko »Obremenitev posadk«.
- `firestore.rules` in `config.js`: brez sprememb.
- Preizkusi: 107 + 243 v brskalniku + 7 + 25.

## Spremembe v2_12_2 (december 2026): naslovi.json tudi na Klinikah
- **Nastavitve → Klinike → »Naslovi iz datoteke (naslovi.json)«:** izberi datoteko `naslovi.json` (seznam `[naslov, lat, lon]`, ista oblika kot »Prenesi naslovi.json«; sprejmem tudi objekte, GeoJSON točke in varnostno kopijo aplikacije). Naslovi se **dodajo** že uvoženim; nalaganje je mogoče tudi pod »Naslovi in naselja« (tam CSV še vedno nadomesti, JSON se doda).
- **Ustanove, klinike in postaja dobijo točko iz datoteke**, če se njihov naslov ali ime ujema (natančno, brez ugibanja ob dvoumnih naslovih); brez iskanja po spletu. **Ročna točka ima prednost**, točka iz datoteke ima prednost pred najdeno v OpenStreetMap in je »Poišči vse znova« ne prepiše.
- **Po posodobitvi:** `firestore.rules` je enak kot v v2_12 (ni treba znova), `config.js` ne prepiši.
- Preizkusi: 105 + 239 v brskalniku + 7 + 25. **Tvoje prave datoteke nisem videl**: če jo zavrne, mi pošlji sporočilo in nekaj vrstic.

## Spremembe v2_12_1 (november 2026): vidne izmene, dializna posadka najprej, točke klinik in postaje na zemljevidu, poti po cestah
- **Izmene so vidne in jih je več:** pri vsakem zaposlenem na dnevu so gumbi **brez · Sa · SaD4 · D1 · D2 · D3** (in lastne), izbira izmene je tudi v obrazcu za dodajanje; zaposleni ima **Običajno izmeno**; **»Dodaj izmeno«** doda lastno (npr. D4). **Sa je zdaj dializa v obeh terminih** (domneva; popravi v tabeli). Gumbi so vidni, ne več skriti v podrobnostih.
- **Dializna posadka najprej vozi dializo:** posadka z dializno izmeno najprej opravi dializo svojega termina, po vrnitvi na postajo (in med dializo) pobere druge paciente. Brez vpisanega začetka začne 1,5 h pred terminom. Dializni prevozi imajo prednost, ne-dializni na taki posadki majhno ceno (ne prepoved).
- **Klinike:** nova kartica **»Reševalna postaja (ZD Brežice)«** na vrhu: točka se išče po naslovu (Černelčeva 8) in jo lahko **izbereš na zemljevidu**; enako za vsako ustanovo in kliniko (gumb **Točka → Izberi na zemljevidu**, ali vpiši širino/dolžino, ali popravi naslov). **Ročna točka se nikoli ne prepiše.** Koordinat nisem preveril (brez omrežja).
- **Zemljevid dneva:** polna cestna geometrija (prej poenostavljena), vrnitev vsake posadke na postajo, ob izpadu črtkane črte z razlago in **»Poskusi znova«** (+ samodejno ponavljanje). Vzrok ravnih črt na tvoji napravi je moja domneva.
- **Po posodobitvi:** `firestore.rules` se glede na v2_12 **ni spremenilo** (če si ga že prilepil, ni treba znova), `config.js` ne prepiši.
- Preizkusi: 101 + 231 v brskalniku + 7 + 25.

## Spremembe v2_12 (november 2026): vsak prevoz razporejen, izmene, predaja pacientov, obvestilo pacientom, točne točke klinik, nov skener naloga
- **Vsak prevoz je razporejen.** Planer ne pusti prevoza »nerazporejenega«: če ne gre po običajnih pravilih, ga da posadki, kjer je škoda najmanjša (nadure, zamuda, konec izmene), in to izpiše z oznako. Izjemi sta samo prevoz **leže brez nosil ali brez dveh oseb** (dobiš **predlog osebja**, »Dodaj …«, namesto lažne razporeditve) in dan, ko **ni nobene posadke**.
- **Avto 17 = primarno NN ekipa:** v **Nastavitve → Vozila → Namen** izberi »Primarno NN ekipa (kar največ uporabe)«: vozilo najprej dobi NN ekipa in ga uporablja kar največ, druge ekipe šele po potrebi. **Vozil nisem spreminjal** (urejaš jih sam); planer jih bere sproti.
- **Izmene Sa, SaD4, D1, D2, D3** (Nastavitve → Zaposleni → Izmene; ure so prazne = neomejeno, vpiši jih sam) in izbira izmene pri zaposlenem na dnevu. **Domneval sem:** SaD4 in D2 = dializa popoldne, D1 in D3 = dializa dopoldne, Sa = brez dialize; popravi v tabeli.
- **Enakomerna obremenitev:** planer med več možnostmi izbere tisto, kjer je razlika med posadkami najmanjša, in skrbi za odmor po več kot 6 urah. Kartica **»Obremenitev posadk«** na Dispečerju pokaže minute dela, prevoze, nadure, brez odmora in predaje.
- **Ročni popravek z oceno:** ob prevozu izberi vozilo; okno pove **»Deluje«**, **»Deluje, vendar poveča obremenitev«** ali **»Ne deluje«** (zamude, nadure, razlika med posadkami, km) in šele ob »Uporabi« prevoz »pripne«.
- **Predaja pacienta (relay):** posadka pacienta pusti pri ustanovi (npr. SB Novo mesto), gre naprej, po pregledu ga odpelje domov druga posadka. **Od v2_12_3 NI več samodejna:** razpored je brez nje; aplikacija samo opozori, da je mogoča, vključiš jo ročno za posamezen dan.
- **Obvestilo pacientom:** kartica na Dispečerju kaže, **do katere ure naj bo pacient pripravljen** (prihod reševalcev − 10 min, zaokroženo na 5 min), s tipkami Pokliči, SMS in Kopiraj, kljukico »obveščen« in oznako, če se je ura po spremembi razporeda premaknila.
- **Točke klinik:** Nastavitve → Klinike → »Točne točke ustanov in klinik«: aplikacija sama poišče točko vsake ustanove v OpenStreetMap (samo ime/naslov ustanove, nič o pacientih), shrani in uporabi na zemljevidu in pri razdaljah; ročni popravek ima prednost. **Naslovov nisem preveril sam** (iskanje po spletu mi je vrnilo samo povezave): preveri jih z »Odpri na zemljevidu«.
- **Skener naloga (prenovljen):** okno kaže sliko ob poljih, **vsako polje opozori, če ga ni prebralo ali je videti napačno**, ob napaki pove **korak** (prenos programa, model, branje), ima **»Preizkusi razpoznavo«**, **»Kopiraj poročilo o napaki«** in **»Vnesi ročno ob sliki«**. Pravi vzrok težave na tvojem telefonu ne poznam; pošlji mi sporočilo ali poročilo in eno fotografijo (brez občutljivih podatkov, ali pa jo prekrij).
- **Odpravljena napaka** v oknu »Skeniraj stran knjige« (ob prikazu koraka je prišlo do izjeme).
- **Po posodobitvi:** v Firebase konzoli **ponovno prilepi `firestore.rules`** (dovoljena nova ključa `placeGeo` in `shifts` v `cfg/main`), `config.js` ne prepiši.
- Preizkusi: 91 + 211 v brskalniku + 7 + 25.

## Spremembe v2_11_3 (november 2026): vozila s tabel na steni
- **Nastavitve → Vozila → »Uvozi vozila s tabele ZD Brežice (19)«:** en klik vnese vseh 19 vozil (oznaka, model, leto, registrska oznaka, število sedežev, **dovoljeno število pacientov**, vrsta). Predogled pove, kaj je novo in kaj se posodobi. **Nič se ne podvoji**: obstoječa vozila (Avto 04, Avto 13) se ujemajo po oznaki in se posodobijo; »C1 rdeči« in »OSTALO« ostaneta, »OSTALO« je spet zadnje. Ponovni uvoz ničesar ne spremeni.
- **Kapaciteta** = »dovoljeno število pacientov« s tabele (običajno); **izjemoma največ** je enako običajnemu, ker tabela več ne pove (po potrebi povečaj sam). **Nenujna** reševalna vozila imajo eno nosilo (leže), ostalo sedeži. **Nujna vozila (06, 10) in VUZ (05)** so uvožena kot **neaktivna** (niso za prevoze po knjigi). Avto 14 (nujno ali nenujno) je aktiven z dvema pacientoma.
- **Ročna oznaka »D«** ob vozilih 03, 09, 11, 16: domnevam, da pomeni dializo, zato je to **neobvezna kljukica** (privzeto izklopljena). Če je ne vključiš, se dializa ne spremeni.
- Vsako vozilo ima zdaj tudi **model** (v tabeli in na seznamu vozil na dnevu).
- Preizkusi: 77 + 190 v brskalniku + 7 + 25.

## Spremembe v2_11_2 (november 2026): nalaganje fotografij strani knjige, neobvezno branje rokopisa v oblaku
- **Iskreno okno:** pred nalaganjem fotografije okno zdaj pove, da računalnik v telefonu **rokopisa ne prebere** (v poskusu tudi vrstico za vrstico na poravnanih izrezih ne): prepoznajo se kartice, natisnjeno besedilo in prazne kartice, ime izbereš ob izrezu s seznama pacientov. Prej je okno obljubljalo branje.
- **NEOBVEZNO, PRIVZETO IZKLOPLJENO: branje rokopisa v oblaku (Google Cloud Vision, EU naslov).** Vklopi se samo z ključem v `config.js` → `ocr.cloud.key`. **Fotografija strani gre Googlu** (imena, naslovi, telefoni pacientov), zato je to odločitev za vodstvo in DPO (**NAVODILA 0.2 točka 8**, postopek 11.11). Gumb **»Preveri povezavo z oblakom«**, jasne napake (403/400/429), omejitev ključa na naslov strani. Preizkušeno **samo proti posnetku strežnika**; s pravim Googlom ni preizkušeno.
- **Velike fotografije (iPhone 12–48 MP, EXIF zasuk):** pomanjšanje že pri risanju, jasno sporočilo za HEIC.
- **Manjkajoče kartice na koncu lista:** če OCR ne prebere zadnjih oznak »Način prevoza«, se kartice nadaljujejo, a samo ob drugih prebranih tiskanih oznakah in črnilu (nobenih lažnih kartic na zadnji tabeli).
- Preizkusi: 76 + 179 v brskalniku + 7 + 25.

## Spremembe v2_11_1 (november 2026): skeniranje strani knjige po pravih fotografijah (kartice prevozov)
- **Vzrok težave:** razpoznava je pričakovala tabelo (naš tisk), prava stran papirne knjige pa je sestavljena iz **kartic**: na prevoz ena kartica s tremi vrsticami (ime, »OD / DO«, »Tel / Način prevoza«), ura pa je ročno zapisana ob levem robu. Poleg tega je **ročna pisava za brezplačno razpoznavo v napravi večinoma neberljiva**.
- **Zdaj:** aplikacija na fotografiji najde kartice po natisnjenih oznakah (»Način prevoza«, »OD«, »DO«, »Tel«), upošteva **nagib in ukrivljenost lista** (vsaka kartica ima svoj naklon), vsako kartico **poravna in izreže** in jo pokaže ob poljih za vnos. **Prazne kartice se prepoznajo** in so v zloženem razdelku (nikoli tiho izpuščene; **»Ni prazna: vnesi ta prevoz«** jih vrne).
- **Nič izmišljenega:** v polje se vpiše samo **preverjena** vrednost (ime ali kraj iz baze, veljavna ura, telefon, besedi »sede«, »leže«, »utila«). Slabo prebrana ura ali telefon sta samo **predlog** (klik ga vpiše); neberljiva pisava ostane **prazna in rdeča**. Izbira bolnika iz baze izpolni naslov in telefon (rumeno, za primerjavo z izrezom). Dodano je polje **Telefon** in **Način prevoza**.
- Za razpoznavo kartic je privzeto razpršen način členitve (`bookPsm: '11'`); za tabelo (naš tisk) se samodejno uporabi še prejšnji (`'4'`).
- Preizkusi: 76 + 170 v brskalniku + 7 + 25. **Preizkušeno** na štirih pravih fotografijah (samo v mojem okolju, ne v paketu): iskanje kartic, poravnava, številčenje, izrezi in prepoznava praznih kartic (z angleškim modelom; slovenskega tu ni). **Ni preizkušeno:** branje rokopisa (ni zanesljivo), slovenski model, tiskalnik, iPhone Safari / Android.

## Spremembe v2_11 (november 2026): predogled knjige (tudi na telefonu), zanesljiv tisk, hitrejše skeniranje, uvoz zaposlenih
- **Predogled knjige pred tiskom** (Knjiga → mesec → Natisni knjigo): vidiš **eno stran naenkrat, točno takšno, kot se bo natisnila** (A4, rob za vezavo sivo): puščici ◀ ▶, številka strani, **»Skoči na dan«**, povečava. Deluje na **računalniku in telefonu** (na telefonu so možnosti zložene, predogled pa je čez širino zaslona).
- **Tisk, ki ne temelji več na glavnem oknu:** »Natisni knjigo« natisne samostojen dokument v skritem okvirju; **»Odpri za tisk / PDF«** odpre celo knjigo v novem zavihku (širina A4, pinch-zoom), od koder v meniju brskalnika (⋮ ali »Deli«) izbereš **Natisni** ali **Shrani kot PDF**. Na telefonu je to glavna pot.
- **Skeniranje strani knjige je hitrejše in ne obvisi:** program za branje se **prenese enkrat** (ob odprtju okna, v ozadju) in velja za vse strani; prej se je za vsako fotografijo prenašalo ~7 MB znova. Zdaj so vidni **korak, odstotek in pretekli čas**, **»Prekini«**, samodejna prekinitev, če se branje ustavi (75 s brez napredka), in pomanjšana slika za branje.
- **Če branje ne uspe:** fotografija ostane na zaslonu in prevoze **vneseš ročno ob fotografiji** (12 vrstic, ime s seznama bolnikov), ali **poskusiš znova** brez ponovne izbire. V pregledu je tudi **cela fotografija strani** za primerjavo.
- **Uvoz zaposlenih** (Nastavitve → Zaposleni → »Uvozi seznam zaposlenih«): prilepi imena ali izberi besedilno datoteko; sprejme tudi zlepljena imena z začetnico priimka. Seznam imen **ni v aplikaciji ali v mapi `web/`** (GitHub Pages je javen): uvoziš ga enkrat, shrani se v tvojo bazo.
- Preizkusi: 72 (planer, razpoznava, naslovi, kilometrina, skeniranje, tisk, uvoz zaposlenih) + 163 v brskalniku (predogled, tisk, odpiranje v zavihku, telefon, seja branja, prekinitev, zastoj, ročni vnos, uvoz). **Ni preizkušeno:** pravi Tesseract na pravih fotografijah, tiskalnik in iPhone Safari (glej NAVODILA.md, razdelek 14).

## Spremembe v2_10 (november 2026): tisk cele knjige meseca in skeniranje strani papirne knjige
- **Natisni knjigo** (Knjiga → mesec): na koncu meseca natisne **celotno knjigo kot papirno**: naslovnica, kazalo, za vsak dan obrazec **OBR REŠ 08** (prevozi 1–10, 11–24, nadaljevalne strani, posadke, posebnosti), mesečni povzetek. Opravljeni prevozi so vpisani kot v papirni knjigi (ime, od, do, ura, **dejanska ura pobiranja**, **vozilo**, ✓ kdo je opravil, odpovedani prečrtani). **Strani A4 pokonci, oštevilčene, obojestransko** (dan se začne na desni strani, rob za vezavo se menja). Možnosti se zapomnijo v napravi. Stari izpis (ležeče) je ostal kot »Samo seznam«.
- **Skeniraj stran knjige**: fotografija strani (ali PDF; več strani istega dne) → branje **v napravi** → **pregled vsake vrstice s sliko izreza** → vpis v dan. Kar aplikacija ne razume, je **označeno**: **✔ zeleno** prebrano, **⚠ rumeno** preveri (z razlogom in predlogi), **✖ rdeče** popravi (ni izbrano za vpis); povzetek ✔/⚠/✖, »Skoči na naslednje nejasno«, »Samo nejasno«, »Vse je prav«. **Nepotrjeno se vpiše z oznako ⚠ preveri**, ki ostane v dnevu, v opozorilih in v natisnjeni knjigi, dokler je ne potrdiš (**Preverjeno**). Datum s slike je vedno označen za potrditev. Slika se ne shrani.
- Razpoznava: samodejno poravna nagnjeno fotografijo, odstrani črte tabele, najde glavo in stolpce (tudi pokvarjeno glavo), številke polj, naslove, pacienta iz baze (podobna imena), ure in način (leže, utila, vzorci), dializo. `config.js` → `ocr.bookPsm` (neobvezno).
- Preizkusi: 71 (planer, razpoznava, naslovi, kilometrina, skeniranje naloga in strani, tisk) + 136 v brskalniku (tudi tisk meseca v PDF in celoten tok skeniranja z lažnim bralnikom). **Ni preizkušeno:** branje **pravih fotografij papirne knjige** z živim Tesseract.js (hitra ročna pisava je težka: **pričakuj veliko označenih polj**), natis na pravem tiskalniku (poravnava, rob za vezavo) in primerjava s tvojo papirno knjigo, ki je nisem imel v rokah; samo fotografije (NAVODILA.md, razdelek 14).

## Spremembe v2_9_3 (november 2026): računi z drugačnim e-naslovom in »Preveri povezavo«
- `userDomain` v config.js je lahko **ena domena ali seznam** (do 3, npr. `'gmail.com, rp-brezice.example'`): uporabniško ime brez @ se išče kot `ime@domena` po vrsti. Celoten e-naslov se še vedno lahko vpiše. Sporočilo ob napaki našteje poskušene e-naslove.
- Na prijavi je **»Težave s prijavo? → Preveri povezavo«**: preveri config.js, program Firebase, Authentication in bazo Firestore in pove, kje se prijava ustavi.
- Preizkus: `node tests/firebase-login.js` (25 scenarijev).

## Spremembe v2_9_2 (november 2026): natančna sporočila pri prijavi, popravek za dispečerja
- **Prijava pove razlog in ukrep** namesto splošnega »Prijava ni uspela«: kot kateri e-naslov teče prijava (`ime@userDomain`), izklopljena prijava z e-pošto in geslom, API ključ omejen na drug naslov, neznana koda napake, in po uspešni prijavi **manjkajoč ali napačen profil `users/UID`** (sporočilo izpiše UID), zavrnjeno branje profila (pravila baze) ter napačna polja `role` in `active`. Prijavni zaslon pove, kako se uporabniško ime preslika v e-naslov.
- **Popravljena napaka:** dispečer je ob nastavitvah iz starejše izdaje poskusil zapisati nove privzete nastavitve (`settings.tisk`) v `cfg/main`, kar pravila dovolijo samo skrbniku (»Dostop zavrnjen«, shranjevanje obvestil in osebja v istem zapisu je lahko propadlo). Zdaj dispečer v `cfg/main` zapiše samo dovoljene dele.
- Nov preizkus: `node tests/firebase-login.js` (17 scenarijev, nadomestni Firebase SDK v `tests/mock-firebase.js`).

## Spremembe v2_9_1 (november 2026): jasen razlog za lokalni način
- Če aplikacija teče v **lokalnem načinu**, prijavni zaslon in Nastavitve → Varnost zdaj napišeta **zakaj**: prazna ali nadomestna vrednost (apiKey, authDomain, projectId, appId), napaka v zapisu `config.js`, `mode`, manjkajoč `config.js` ali **samostojna predstavitvena stran** (predogled v Claudu), ki `config.js` ne prebere. Skupna baza se vklopi samo, če so vpisane vse štiri vrednosti.
- Samostojna stran se je prej imenovala `source/index.html` (zamenljiva s pravo stranjo): zdaj je `source/predogled.html`; objavlja se samo mapa `web/`. Navodila (korak 4, 5 in odpravljanje težav) to pojasnjujejo. Preizkusi: 65 + 114 v brskalniku + 7 (`tests/config-scenarios.js`).

## Spremembe v2_9 (november 2026): skeniranje naloga in tisk podatkov posadke na papirnat nalog
- **Skeniraj nalog** (Pacienti): fotografija, PDF-sken ali prilepljeno besedilo naloga NLG/05 → aplikacija prebere pacienta, naslov, telefon, številko naloga, izvajalca, zdravnika, relacijo, razlog, veljavnost in opombe → **pregled in popravek** → shrani pacienta in nalog (že znan pacient se prepozna, isti nalog se posodobi). Branje poteka **v tvoji napravi** (izoliran okvir, Tesseract.js); slika se ne pošlje in se ne shrani. Datum rojstva in e-pošta se ne shranita. Rokopisa in polj s kodami ne bere.
- **Natisni v nalog** (nalog pacienta): na **prazen papirnat obrazec** natisne **samo podatke posadke** v tabelo PREVOZI: **datum, čas od–do, reg. št., km, štartnina, spremljevalec, ime voznika**. Pacientovih podatkov ne natisne. Pomni, katere vrstice (1–40 na list) so že natisnjene.
- **Registrske tablice** vozil (Nastavitve → Vozila); posadka in vozilo se izberejo samodejno iz razporeda dneva; če ekipe ni mogoče določiti, tablica ostane prazna (ne ugiba).
- **Nastavitve → Tisk naloga** (skrbnik): štartnina, decimalke km, izvor časa »od«, ime voznika, **poravnava** (premik, raztegnitev, pisava) s preizkusnima stranema (sprednja/hrbtna). **Prvi korak je obvezen: natisni preizkus in poravnaj.**
- Popravljeno med preizkusom: velik PDF (> 125 kB) je sprožil napako »Maximum call stack size exceeded«; okno skeniranja se po shranjevanju ni zaprlo; preizkus iskanja naslovov je bil odvisen od hitrosti omrežja.
- Preizkusi: 63 (planer, razpoznava, naslovi, kilometrina, skeniranje, tisk) + 114 v brskalniku. **Ni preizkušeno:** živ Tesseract.js (jsDelivr + slovenski model), natis na pravem tiskalniku in papirju (predpostavljen A4), rokopis (NAVODILA.md, razdelek 14). Novi razdelki: 0.2 (točka 7), 10.10, 10.11, 11.10.

## Spremembe v2_8 (november 2026): brezplačna točna kilometrina po naslovih (brez Google Zemljevidov)
- **Kilometrina OD → DO po hišnem naslovu je zdaj brezplačna:** aplikacija iz vpisanega naslova (ulica + hišna številka, »Dobova 25«) poišče točko v OpenStreetMap (Nominatim), cestno pot izračuna OSRM. Prej je za naslov brez znane točke vzela središče naselja, zato kilometrina ni bila točna. Google ostane neobvezen (ključ v Nastavitve → Izračun).
- **Natančnost je vidna:** vir »naslov + ceste OSM«, pri naslovu brez hišne številke v OSM oznaka ~ in razlog; aplikacija zavrne zadetek v drugem kraju.
- **Točka na zemljevidu:** gumb pri prevozu odpre zemljevid, dotik postavi pravo točko, »Shrani« jo zapiše kot popravek naslova za vse prevoze z istim naslovom (od včeraj naprej) na vseh napravah.
- Pravila javnega strežnika Nominatim so upoštevana (1 zahtevek/s, vrsta, shranjene točke pri pacientih, brez samodokončanja); pošlje se samo besedilo naslova. **Po posodobitvi prilepi `firestore.rules`** (dispečer sme shraniti popravek točke). Nova razdelka v NAVODILA.md: 10.3 (prenovljen) in 11.9.
- Popravljeno: ročni vnos km se ni smel prepisati z izračunom, ki je tekel med vpisom; množični preračun dneva ročnih vnosov ne prepisuje.
- Preizkusi: 55 (planer, razpoznava, naslovi, kilometrina) + 88 v brskalniku. **Z živim strežnikom Nominatim ni preizkušeno** (glej NAVODILA.md, razdelek 14).

## Spremembe v2_7 (november 2026): preglednejši Dispečer, dializa v Krškem, deset resničnih dni
- **Zaslon Dispečer je skrajšan** (22 prevozov: okoli 2200 namesto 8600 slikovnih točk): zgoraj Objavi razpored, povzetek v eni vrstici, opozorila (združena) in tabela razporeda; pravila razporejanja, predlogi, zemljevid, podrobnosti po posadkah in zaključek prevozov so zloženi (gumb »Razširi vse«).
- **»Dializa KK« = dializni center v Krškem (Nefrodial)** je privzeti cilj dialize (koordinate približne, preveri; izbira v Nastavitve → Dializa). Popravljen tihi zamik »SB Brežice – dializa« → »SB Brežice«.
- **Dializni prevozi so v razporedu vedno prvi** (fiksni termini). Na desetih resničnih dneh (`source/tests/real-eval.js`, anonimizirano) ima razpored aplikacije po isti oceni 5 % manj km in 47 % manj minut zamude kot dispečerjev (dnevi, kjer se njegov razpored v modelu izide); ujemanje parov 74 %.
- Novi cilji in zapisi: DSO Loka, Šmarješke Toplice, Zdravilišče Laško, Terme Čatež, Stomatološka in Dermatološka klinika LJ, Orešje, Gornje Skopice; hitre opombe dodatna dializa, sprejem, ne prej, MRSA.
- Preizkusi: 47 (planer, razpoznava, primerjava z dispečerjem) + 81 v brskalniku.

## Spremembe v2_6 (november 2026): umerjanje po petih resničnih dnevih
- Razpored je primerjan z dispečerjevo razporeditvijo na petih dnevih papirne knjige (5., 6., 9., 10., 11. 11.; v paketu samo anonimizirano, `source/tests/real-days.js`): ujemanje parov prevozov 85 % (prej 79 %). Zagon: `cd source && node tests/real-eval.js`.
- Oddaljeni cilji (Ljubljana, Novo mesto): dodatne različice z razponom ur do 180 min (Nastavitve → Izračun), izbira po km in čakanju pacientov; NN ekipa ostane izven dolgih vožnj; dializa brez ure vzame uro termina (Dop/Pop).
- Novi kraji in kratice: Stara vas, Zakot, Ginekolog LJ, Poliklinika LJ, SB Trbovlje, ZD Sevnica, KT, ITP, Carlos/Spar; hitri vnos: dop/pop, »Vzemi vzorce za IMI«, opombi »javijo uro« in »prej pokliči«.
- Popravek: iz preizkusov in dokumentacije odstranjeni naslovi, ki so bili prepisani iz fotografij.

## Spremembe v2_5 (november 2026): interaktivni zemljevid in delo po papirni knjigi
- **Interaktivni zemljevid** pri »Pot« (podlaga OpenStreetMap, cestna pot, puščice smeri, oštevilčene točke z okni, povečava/povleci/dva prsta, čez cel zaslon, merilo) in **Zemljevid dneva** (vse vožnje, barva po vozilu). Podlaga je izklopljiva; brez nje ostaneta pot in točke (NAVODILA 10.7, 11.8).
- **Hitri vnos** po dispečersko (`Novak Ivan, Dobova 25, OI LJ, 8:00`), razpoznava kratic (OI LJ, SBB, IMI LJ, ZD KK …), način **Vzorci**, hitre opombe, **kopiraj z drugega dne**, **ponovi prevoz**, **natisni knjigo dneva (OBR REŠ 08)**, izbira dializnega centra (NAVODILA 10.8, 10.9).
- Razpored: privzeto čakanje 90 min, NN ekipa praviloma ne vozi daleč od postaje (privzeto 60 km, nastavljivo).
- Preizkusi: 40 (planer, razpoznava) + okoli 80 v brskalniku; primerjava starega in novega planerja na 60 naključnih dneh brez poslabšanj.

## Spremembe v2_4 (november 2026): kilometrina, čakanje na pregled, dializa, mirnejši vmesnik
- **Mirnejši vmesnik**: vsak prevoz je ena vrstica, odprt je en urejevalnik hkrati, redko rabljeno je pod »Več«, opozorila samo ob težavi.
- **Natančna kilometrina (Google Zemljevidi, neobvezno)**: razdalja OD → DO za vsak prevoz, vir pri vsakem km (Google / ročno / ceste OSM / ocena), ročni vpis, mesečno poročilo in CSV. Brez ključa deluje po cestah OSM. Glej NAVODILA.md 10.3 in 11.7; **naslovi gredo Googlu: pred uporabo DPO (0.2, točka 5)**.
- **Klinike in čakanje na pregled**: seznam klinik za UKC Ljubljana, UKC Maribor, SB Celje, SB Novo mesto idr. (+ lastne); pri prevozu »reševalec počaka na pregled« s časom pregleda, razpored vozilo drži zasedeno in upošteva vrnitev. Naslovi in časi so predlogi za preveritev.
- **Dializa**: izbirnika D1/D2/SaD4 ni več; **Nastavitve → Dializa** (dopoldanska/popoldanska dializa, dnevi, ure terminov). Posadka dializnega prevoza po dializi prevaža tudi sede paciente.
- **Boljša avtomatizacija**: časi nalaganja po načinu (sede/leže/voziček), prosti čas ekipe se zapolni, krajši razpored (na testnih dnevih 82 od 120 boljših, nobeden slabši).
- Logotipa ZD Brežice (čista ponovna izdelava, zamenjaj z uradno datoteko) in NMP sta vključena.

## Spremembe (november 2026, prejšnja izdaja)
- Mesečna knjiga: samo polje »Ostalo« (opomba / kaj je narobe), gumb »Natisni mesec«.
- Vozila: tip (osebno / reševalni kombi / transportni kombi) in namen (vsi prevozi / primarno dializa, drugo po potrebi).
- Nenujna ekipa: voznik + spremljevalec; leže pacient potrebuje 2 reševalca in vozilo z nosili; po potrebi se ekipa razdeli na 2 voznika (Dispečer → Zaposleni na delu).
- Prevozi se lahko označijo kot ODPOVEDANO (rdeče, izven razporeda).
- Hitrosti po ZPrCP: naselje 50, izven naselij 90, hitra cesta 110, avtocesta 130 km/h (Nastavitve → Izračun).
- Barve nalogov: letni (modra), mesečni (vijolična), enkratni (zelena), za čas zdravljenja (oranžna); polje prevoza je celo obarvano, ko je pacient v bazi.
- **Cestno usmerjanje (OpenStreetMap / OSRM)**: razdalje, časi in ure prihoda po dejanskih cestah (tudi Ljubljana, Novo mesto in drugi kraji izven občine) namesto zračne razdalje; ocena (označena z ~) samo, kadar cestnih podatkov ni. Strežniku gredo samo koordinate. Nastavitev: `routing` v `config.js`; neobvezna datoteka `razdalje.json`; glej NAVODILA.md 10.2 in 11.6.
- **Pametnejši samodejni razpored**: več ciljev v eni vožnji, optimalen vrstni red pobiranja, ustrezno vozilo glede na kapaciteto in vrsto prevoza, rezerva/čakanje/zamuda po pacientih, zaznava konfliktov, nerazporejeni prevozi s predlogi, pot na zemljevidu in ocena prihoda v živo. Prvotni algoritem je ohranjen in se uporablja kot osnova (izklop: Nastavitve → Izračun).
- Preizkusi: `cd source && node tests/run.js` (Node 18+, brez omrežja); `tests/browser.js` (neobvezno, potrebuje Playwright).
- Vloge zaposlenih na delu: voznik, spremljevalec, študent, dijak. NN ekipa (2 reševalca) je samodejno voznik + spremljevalec. Leže prevoz vedno potrebuje voznika + spremljevalca in vozilo z nosili; če nobena posadka nima obeh, aplikacija sama združi dva zaposlena v eno posadko.
