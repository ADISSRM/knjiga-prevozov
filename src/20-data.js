'use strict';
/* =====================================================================
   PODATKI: naselja Občine Brežice, ustanove, privzete nastavitve
   Imena naselij: uradni seznam (gov.si, Upravna enota Brežice).
   KOORDINATE SO PRIBLIŽNE (ocena na ~1 km). Popravi jih v Nastavitve > Naselja,
   ali uvozi CSV naslovov (GURS RPE) v Nastavitve > Naslovi.
   ===================================================================== */
const SETTLEMENT_RAW =
'Arnovo selo|45.98|15.54;Artiče|45.94|15.49;Bizeljska vas|46.01|15.70;Bizeljsko|46.02|15.71;Blatno|45.98|15.69;Bojsno|46.03|15.66;Boršt|45.885|15.549;Bračna vas|45.99|15.57;Brezje|45.94|15.57;Brezovica na Bizeljskem|46.03|15.69;'+
'Brežice|45.90|15.59;Brvi|45.98|15.59;Bukošek|45.99|15.62;Bukovje|45.99|15.63;Bušeča vas|45.88|15.57;Cerina|45.95|15.52;Cerklje ob Krki|45.89|15.50;Cirnik|45.92|15.50;Cundrovec|45.93|15.62;Curnovec|45.95|15.64;'+
'Čatež ob Savi|45.89|15.62;Čedem|45.99|15.55;Črešnjice pri Cerkljah|45.88|15.48;Dečno selo|45.86|15.58;Dednja vas|45.86|15.55;Dobeno|45.97|15.65;Dobova|45.90|15.66;Dolenja Pirošica|45.97|15.50;Dolenja vas pri Artičah|45.93|15.48;Dolenje Skopice|45.90|15.54;'+
'Dramlja|45.97|15.53;Drenovec pri Bukovju|45.99|15.62;Dvorce|45.93|15.48;Gabrje|45.94|15.55;Gaj|45.92|15.51;Gazice|45.93|15.57;Globočice|45.91|15.66;Globoko|45.955|15.641;Glogov brod|45.95|15.58;Gorenja Pirošica|45.98|15.49;'+
'Gorenje Skopice|45.91|15.53;Gornji Lenart|45.88|15.58;Gregovce|45.96|15.62;Hrastje pri Cerkljah|45.8953|15.4969;Izvir|45.90|15.68;Jereslavec|45.95|15.60;Jesenice|45.86|15.64;Kamence|45.95|15.55;Kapele|45.97|15.61;Koritno|45.97|15.68;'+
'Kraška vas|45.88|15.54;Križe|45.94|15.65;Krška vas|45.88|15.48;Laze|45.99|15.59;Loče|45.99|15.58;Mala Dolina|45.89|15.54;Mali Cirnik|45.92|15.51;Mali Obrež|45.92|15.62;Mali Vrh|45.92|15.53;Mihalovec|45.87|15.62;'+
'Mostec|45.91|15.61;Mrzlava vas|45.88|15.49;Nova vas ob Sotli|46.03|15.75;Nova vas pri Mokricah|45.84|15.63;Obrežje|45.86|15.71;Oklukova gora|45.98|15.47;Orešje na Bizeljskem|46.03|15.68;Pavlova vas|46.02|15.69;Pečice|45.94|15.63;Perišče|45.96|15.58;'+
'Piršenbreg|45.92|15.57;Pišece|46.00|15.46;Podgorje|45.94|15.51;Podgračeno|45.99|15.51;Podvinje|45.95|15.66;Ponikve|45.98|15.64;Poštena vas|45.88|15.67;Prilipe|45.90|15.69;Račja vas|45.88|15.60;Rajec|45.99|15.47;'+
'Rakovec|45.88|15.68;Ribnica|45.95|15.71;Rigonce|45.97|15.58;Sela|45.90|15.63;Silovec|45.98|15.67;Slogonsko|45.90|15.47;Slovenska vas|45.87|15.69;Sobenja vas|45.99|15.68;Spodnja Pohanca|45.91|15.55;Sromlje|45.97|15.52;'+
'Stankovo|45.99|15.69;Stara vas - Bizeljsko|46.00|15.72;Stojanski vrh|45.98|15.70;Trebež|45.88|15.64;Velika Dolina|45.89|15.53;Velike Malence|45.90|15.55;Veliki Obrež|45.91|15.63;Vinji vrh|45.96|15.57;Vitna vas|45.94|15.61;Volčje|45.96|15.55;'+
'Vrhje|45.94|15.55;Vrhovska vas|45.98|15.53;Zasap|45.91|15.66;Zgornja Pohanca|45.92|15.54;Zgornji Obrež|45.92|15.64;Žejno|45.87|15.65;Župeča vas|45.92|15.69;Dolenja vas|45.93|15.50;Župelevec|45.87|15.56';

const SETTLEMENTS = SETTLEMENT_RAW.split(';').map(s => { const p = s.split('|'); return { n: p[0], lat: +p[1], lon: +p[2] }; });

/* Delni seznam ulic v mestu Brežice. Dopolni z uvozom CSV ali pa se naslovi naučijo sami. */
const BREZICE_STREETS = ['Cesta prvih borcev','Trg izgnancev','Cesta bratov Milavcev','Černelčeva cesta','Cesta svobode','Bizeljska cesta','Prešernova ulica','Aškerčeva ulica','Levstikova ulica','Gubčeva ulica','Maistrova ulica','Šolska ulica','Cankarjeva ulica','Dalmatinova ulica','Ulica stare pravde','Kettejev drevored','Pod gradom','Trnska pot','Prežihova-Kregarjeva-Trnska pot'];

/* Ustanove (cilji prevozov). Koordinate približne. */
const DIA_DEFAULT = 'Dializni center Krško';   // privzeti dializni center (Nastavitve → Dializa ga lahko spremeni)
const POIS = [
  { n:'SB Brežice', al:['sb brezice','bolnisnica brezice','splosna bolnisnica brezice','sb brez','sbb','sb b','nbo','interni oddelek','int ii','int i','int 1','int 2','s b b','kt','ct','itp'], lat:45.9090027, lon:15.5948550, sub:'Splošna bolnišnica Brežice', home:true, extra:3, gq:'Splošna bolnišnica Brežice, Brežice', pq:'Černelčeva cesta 15, 8250 Brežice' },
  { n:'Dializni center Krško', al:['dializa','dializni center','dializa kk','kk dializa','dializa k k','nefrodial','nefrodial kk','nefrodial krsko','dializa krsko','dializni center krsko'],dia:true, lat:45.9431461, lon:15.4812993, sub:'Dializni center Krško (Nefrodial)', extra:3, gq:'Nefrodial dializni center Krško' },
  { n:'ZD Brežice', al:['zd brezice','zdravstveni dom brezice','rp brezice','resevalna postaja','zd b'],ex:['zd'], lat:45.9080340, lon:15.5940308, sub:'Zdravstveni dom Brežice', home:true, extra:2, gq:'Zdravstveni dom Brežice, Brežice', pq:'Černelčeva cesta 8, 8250 Brežice' },
  { n:'ZD Krško', al:['zd krsko','zdravstveni dom krsko','zd kk','zdkk'], lat:45.942996, lon:15.4835539, sub:'Zdravstveni dom Krško', extra:2, gq:'Zdravstveni dom Krško, Krško' },
  { n:'SB Novo mesto', al:['sb novo mesto','bolnisnica novo mesto','sb nm','sbnm'], lat:45.7999896, lon:15.1638668, sub:'Splošna bolnišnica Novo mesto', extra:5, gq:'Splošna bolnišnica Novo mesto, Novo mesto' },
  { n:'SB Celje', al:['sb celje','bolnisnica celje'], lat:46.233603, lon:15.2615071, sub:'Splošna bolnišnica Celje', extra:5, gq:'Splošna bolnišnica Celje, Celje' },
  { n:'UKC Ljubljana', al:['ukc ljubljana','ukc lj','ukcl','ukc l','klinicni center','kc ljubljana','kc lj','poliklinika','poliklinika lj','polikl lj'], lat:46.0544436, lon:14.5203286, sub:'Univerzitetni klinični center', extra:10, gq:'UKC Ljubljana, Zaloška cesta 2, Ljubljana' },
  { n:'Onkološki inštitut Ljubljana', al:['onkoloski institut','oi ljubljana','oi lj','oil','onkologija','onkolosko','onkoloski','lj onkolosko','lj onkologija','o i lj'], lat:46.052645, lon:14.5207841, sub:'Zaloška cesta, Ljubljana', extra:5, gq:'Onkološki inštitut Ljubljana, Zaloška cesta 2, Ljubljana' },
  { n:'Stomatološka klinika Ljubljana', al:['stomatoloska klinika','stomatoloska klinika lj','stomatoloska lj','stomatoloska','stomatologija lj','zobna klinika lj'], lat:46.051826, lon:14.5194972, sub:'Hrvatski trg, Ljubljana (preveri)', extra:5, gq:'Stomatološka klinika, Hrvatski trg 6, Ljubljana' },
  { n:'URI Soča Ljubljana', al:['uri soca','soca','rehabilitacija'], lat:46.0678197, lon:14.5248562, sub:'Linhartova, Ljubljana', extra:5, gq:'URI Soča, Linhartova cesta 51, Ljubljana' },
  { n:'IMI Ljubljana', al:['imi lj','imi','imi ljubljana','institut za mikrobiologijo','mikrobiologija ljubljana'], lat:46.0526972, lon:14.5240386, sub:'Inštitut za mikrobiologijo in imunologijo, Zaloška cesta 4, Ljubljana', extra:3, gq:'Inštitut za mikrobiologijo in imunologijo, Zaloška cesta 4, Ljubljana' },
  { n:'SB Trbovlje', al:['sb trbovlje','bolnisnica trbovlje','splosna bolnisnica trbovlje','sb trb'], lat:46.1533407, lon:15.0469472, sub:'Splošna bolnišnica Trbovlje (preveri)', extra:5, gq:'Splošna bolnišnica Trbovlje, Trbovlje' },
  { n:'ZD Sevnica', al:['zd sevnica','zdravstveni dom sevnica'], lat:46.0104543, lon:15.3022956, sub:'Zdravstveni dom Sevnica (preveri)', extra:2, gq:'Zdravstveni dom Sevnica, Sevnica' },
  { n:'Spar Brežice (Carlos)', al:['carlos','spar','carlos spar','carlos caffe','carlos kavarna','spar brezice'], lat:45.9089162, lon:15.597602, sub:'Prevzemna točka pri trgovini Spar (preveri)', home:true, extra:0, gq:'Spar Brežice, Brežice' },
  { n:'DSO Loka', al:['dso loka','loka','trubarjev dom','dom upokojencev loka','dso loka pri zidanem mostu'], lat:46.0560165, lon:15.2073136, sub:'Trubarjev dom upokojencev, Loka pri Zidanem Mostu (preveri)', extra:3, gq:'Trubarjev dom upokojencev Loka pri Zidanem Mostu' },
  { n:'Šmarješke Toplice', al:['smarjeske toplice','smarjeske','zdravilisce smarjeske toplice','toplice smarjeske'], lat:45.8635412, lon:15.2239467, sub:'Zdravilišče Šmarješke Toplice (preveri)', extra:5, gq:'Zdravilišče Šmarješke Toplice' },
  { n:'Zdravilišče Laško', al:['zdravilisce lasko','terme lasko','lasko zdravilisce'], lat:46.1598333, lon:15.2323132, sub:'Zdravilišče Laško', extra:5, gq:'Zdravilišče Laško, Zdraviliška cesta 4, Laško' },
  { n:'Terme Čatež', al:['terme catez','catez terme','hotel catez','zdravilisce catez'], lat:45.8904438, lon:15.6258843, sub:'Terme Čatež (preveri)', extra:3, gq:'Terme Čatež, Topliška cesta 35, Čatež ob Savi' },
  { n:'DSO Brežice', al:['dso','dom starejsih obcanov','dom starejsih','dom upokojencev brezice'], lat:45.8997918, lon:15.5944628, sub:'Dom starejših občanov Brežice', home:true, extra:2, gq:'Dom starejših občanov Brežice, Brežice' },
  { n:'UKC Maribor', al:['ukc maribor','kc maribor'], lat:46.5527166, lon:15.6488667, sub:'Univerzitetni klinični center Maribor', extra:10, gq:'UKC Maribor, Ljubljanska ulica 5, Maribor' },
  { n:'Klinika Golnik', al:['golnik','bolnisnica golnik'], lat:46.3290201, lon:14.3329747, sub:'Univerzitetna klinika Golnik', extra:5, gq:'Univerzitetna klinika Golnik, Golnik 36, Golnik' },
  { n:'KBC Zagreb', al:['zagreb','kbc zagreb'], lat:45.8245534, lon:16.0061157, sub:'Hrvaška', extra:10, gq:'KBC Zagreb, Kišpatićeva 12, Zagreb, Hrvaška' }
];

/* Klinike in ambulante v bolnišnicah (začetni predlog; seznam v Nastavitve → Ustanove in klinike je mogoče dopolniti in popraviti).
   stay = tipično trajanje pregleda (min), ko reševalec počaka; naslov je predlog in ga preveri (Google ga uporabi za natančen izračun km). */
const CLINIC_SEED = [
  { p:"UKC Ljubljana", n:"Očesna klinika", al:["ocesna", "ocna", "oci"], addr:"Grablovičeva ulica 46, Ljubljana", lat:46.0549625, lon:14.5284151, stay:45 },
  { p:"UKC Ljubljana", n:"Kardiološka ambulanta", al:["kardiologija", "kardioloska amb", "kardio", "kardioloska"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Interna klinika", al:["interna"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Nefrološka ambulanta", al:["nefrologija", "nefroloska"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Kirurška klinika", al:["kirurgija", "kirurska"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Travmatološka klinika", al:["travmatologija", "travma"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Nevrološka klinika", al:["nevrologija", "nevroloska"], addr:"Zaloška cesta 2, Ljubljana", lat:46.0522059, lon:14.5208165, stay:60 },
  { p:"UKC Ljubljana", n:"ORL klinika", al:["orl", "otorinolaringologija"], addr:"Zaloška cesta 2, Ljubljana", lat:46.0522059, lon:14.5208165, stay:45 },
  { p:"UKC Ljubljana", n:"Dermatovenerološka klinika", al:["dermatologija", "derma", "dermatoloska", "dermatoloska klinika", "dermatolog"], addr:"Gradiškova ulica 10, Ljubljana", lat:46.0515435, lon:14.5222839, stay:45 },
  { p:"UKC Ljubljana", n:"Pediatrična klinika", al:["pediatrija", "pediatricna"], addr:"Bohoričeva ulica 20, Ljubljana", lat:46.055398, lon:14.5213114, stay:60 },
  { p:"UKC Ljubljana", n:"Ginekološka klinika", al:["ginekologija", "ginekoloska", "ginekolog"], addr:"Šlajmerjeva ulica 3, Ljubljana", lat:46.0540733, lon:14.5239299, stay:60 },
  { p:"UKC Ljubljana", n:"Klinika za infekcijske bolezni", al:["infekcijska", "infekcije"], addr:"Japljeva ulica 2, Ljubljana", lat:46.0561342, lon:14.5221342, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za gastroenterologijo (KOGE)", al:["koge", "gastroenterologija", "gastro"], addr:"Japljeva ulica 2, Ljubljana", lat:46.0561342, lon:14.5221342, stay:60 },
  { p:"UKC Ljubljana", n:"Urgentni center", al:["uc", "urgenca"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:0 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za endokrinologijo, diabetes in bolezni presnove", al:["endokrinologija, diabetes"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za hematologijo", al:["hematologija"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za hipertenzijo", al:["hipertenzija"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za intenzivno interno medicino", al:["intenzivna interna medicina"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Internistična prva pomoč", al:["internisticna prva pomoc"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za pljučne bolezni in alergije", al:["pljucne bolezni, alergije"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za revmatologijo", al:["revmatologija"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za žilne bolezni", al:["zilne bolezni"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Center za geriatrično medicino", al:["geriatricna medicina"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Center za klinično toksikologijo in farmakologijo", al:["zastrupitve, toksikologija"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za abdominalno kirurgijo", al:["abdominalna kirurgija"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za torakalno kirurgijo", al:["torakalna kirurgija"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za plastično, rekonstrukcijsko, estetsko kirurgijo in opekline", al:["plasticna kirurgija, opekline"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za anesteziologijo in intenzivno terapijo operativnih strok", al:["anesteziologija"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za maksilofacialno in oralno kirurgijo", al:["maksilofacialna kirurgija"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za urologijo", al:["urologija"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za nevrokirurgijo", al:["nevrokirurgija"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za kirurške okužbe", al:["kirurske okuzbe"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za kirurgijo srca in ožilja", al:["kirurgija srca in ozilja"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Urgentni kirurški blok", al:["urgentni kirurski blok"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Operacijski blok", al:["operacijski blok"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Služba za urgentno nevrologijo", al:["urgentna nevrologija"], addr:"Zaloška cesta 2, Ljubljana", lat:46.0522059, lon:14.5208165, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za bolezni živčevja", al:["bolezni zivcevja"], addr:"Zaloška cesta 2, Ljubljana", lat:46.0522059, lon:14.5208165, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični inštitut za klinično nevrofiziologijo", al:["nevrofiziologija"], addr:"Zaloška cesta 2, Ljubljana", lat:46.0522059, lon:14.5208165, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za vaskularno nevrologijo in intenzivno nevrološko terapijo", al:["vaskularna nevrologija"], addr:"Zaloška cesta 2, Ljubljana", lat:46.0522059, lon:14.5208165, stay:60 },
  { p:"UKC Ljubljana", n:"Služba za nevrorehabilitacijo", al:["nevrorehabilitacija"], addr:"Zaloška cesta 2, Ljubljana", lat:46.0522059, lon:14.5208165, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za perinatologijo", al:["perinatologija"], addr:"Šlajmerjeva ulica 3, Ljubljana", lat:46.0540733, lon:14.5239299, stay:60 },
  { p:"UKC Ljubljana", n:"Služba za medicinske dejavnosti skupnega pomena", al:["medicinske dejavnosti skupnega pomena"], addr:"Šlajmerjeva ulica 3, Ljubljana", lat:46.0540733, lon:14.5239299, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za reprodukcijo", al:["reprodukcija"], addr:"Šlajmerjeva ulica 3, Ljubljana", lat:46.0540733, lon:14.5239299, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za ginekologijo", al:["ginekologija"], addr:"Šlajmerjeva ulica 3, Ljubljana", lat:46.0540733, lon:14.5239299, stay:60 },
  { p:"UKC Ljubljana", n:"Služba za kardiologijo", al:["pediatricna kardiologija"], addr:"Bohoričeva ulica 20, Ljubljana", lat:46.055398, lon:14.5213114, stay:60 },
  { p:"UKC Ljubljana", n:"Služba za pljučne bolezni", al:["pediatricne pljucne bolezni"], addr:"Bohoričeva ulica 20, Ljubljana", lat:46.055398, lon:14.5213114, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za gastroenterologijo, hepatologijo in nutricionistiko", al:["pediatricna gastroenterologija"], addr:"Bohoričeva ulica 20, Ljubljana", lat:46.055398, lon:14.5213114, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za endokrinologijo, diabetes in bolezni presnove", al:["pediatricna endokrinologija"], addr:"Bohoričeva ulica 20, Ljubljana", lat:46.055398, lon:14.5213114, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za nefrologijo", al:["pediatricna nefrologija"], addr:"Bohoričeva ulica 20, Ljubljana", lat:46.055398, lon:14.5213114, stay:60 },
  { p:"UKC Ljubljana", n:"Služba za alergologijo, revmatologijo in klinično imunologijo", al:["pediatricna alergologija"], addr:"Bohoričeva ulica 20, Ljubljana", lat:46.055398, lon:14.5213114, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za otroško hematologijo in onkologijo", al:["pediatricna hematologija, onkologija"], addr:"Bohoričeva ulica 20, Ljubljana", lat:46.055398, lon:14.5213114, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za neonatologijo", al:["neonatologija"], addr:"Bohoričeva ulica 20, Ljubljana", lat:46.055398, lon:14.5213114, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za otroško, mladostniško in razvojno nevrologijo", al:["pediatricna nevrologija"], addr:"Bohoričeva ulica 20, Ljubljana", lat:46.055398, lon:14.5213114, stay:60 },
  { p:"UKC Ljubljana", n:"Služba za otroško psihiatrijo", al:["otroska psihiatrija"], addr:"Bohoričeva ulica 20, Ljubljana", lat:46.055398, lon:14.5213114, stay:60 },
  { p:"UKC Ljubljana", n:"Služba za dietoterapijo in bolniško prehrano", al:["dietoterapija"], addr:"Bohoričeva ulica 20, Ljubljana", lat:46.055398, lon:14.5213114, stay:60 },
  { p:"UKC Ljubljana", n:"Služba za radiologijo", al:["pediatricna radiologija"], addr:"Bohoričeva ulica 20, Ljubljana", lat:46.055398, lon:14.5213114, stay:60 },
  { p:"UKC Ljubljana", n:"Služba za specialno laboratorijsko diagnostiko", al:["specialna laboratorijska diagnostika"], addr:"Bohoričeva ulica 20, Ljubljana", lat:46.055398, lon:14.5213114, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični inštitut za medicino dela, prometa in športa", al:["medicina dela, prometa in sporta"], addr:"Grablovičeva ulica 42, Ljubljana", lat:46.056039, lon:14.5281483, stay:60 },
  { p:"UKC Ljubljana", n:"Inštitut za medicinsko rehabilitacijo", al:["medicinska rehabilitacija"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični inštitut za medicinsko genetiko", al:["medicinska genetika"], addr:"Šlajmerjeva ulica 4, Ljubljana", lat:46.0540733, lon:14.5239299, stay:60 },
  { p:"UKC Ljubljana", n:"Negovalna bolnišnica", al:["negovalna bolnisnica"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Ortopedska klinika", al:["ortopedija"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Stomatološka klinika Ljubljana", al:["stomatologija"], addr:"Hrvatski trg 6, Ljubljana", lat:46.0517646, lon:14.5194817, stay:60 },
  { p:"UKC Ljubljana", n:"Klinika za nuklearno medicino", al:["nuklearna medicina"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični inštitut za klinično kemijo in biokemijo", al:["klinicna kemija, biokemija"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični inštitut za radiologijo", al:["radiologija"], addr:"Njegoševa cesta 4, Ljubljana", lat:46.0532846, lon:14.5201155, stay:60 },
  { p:"UKC Ljubljana", n:"Bolnica dr. Petra Držaja", al:["bolnica dr. petra drzaja"], addr:"Vodnikova cesta 62, Ljubljana", lat:46.067611, lon:14.4871398, stay:60 },
  { p:"UKC Maribor", n:"Klinika za kirurgijo", al:["klinika za kirurgijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Klinični oddelek za abdominalno in splošno kirurgijo", al:["klinicni oddelek za abdominalno in splosno kirurgijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za vaskularno in endovaskularno kirurgijo", al:["oddelek za vaskularno in endovaskularno kirurgijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za travmatologijo", al:["oddelek za travmatologijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za torakalno kirurgijo", al:["oddelek za torakalno kirurgijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za urologijo", al:["oddelek za urologijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za plastično in rekonstrukcijsko kirurgijo ter opekline", al:["oddelek za plasticno in rekonstrukcijsko kirurgijo ter opekline"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za nevrokirurgijo", al:["oddelek za nevrokirurgijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Klinični oddelek za ortopedijo", al:["klinicni oddelek za ortopedijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Klinični oddelek za kardiokirurgijo", al:["klinicni oddelek za kardiokirurgijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Otroška kirurgija", al:["otroska kirurgija"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Klinika za interno medicino", al:["klinika za interno medicino"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za revmatologijo", al:["oddelek za revmatologijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za nefrologijo", al:["oddelek za nefrologijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za dializo", al:["oddelek za dializo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za gastroenterologijo", al:["oddelek za gastroenterologijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Klinični oddelek za kardiologijo in angiologijo", al:["klinicni oddelek za kardiologijo in angiologijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za intenzivno interno medicino", al:["oddelek za intenzivno interno medicino"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za hematologijo in hematološko onkologijo", al:["oddelek za hematologijo in hematolosko onkologijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za endokrinologijo in diabetologijo", al:["oddelek za endokrinologijo in diabetologijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za pljučne bolezni", al:["oddelek za pljucne bolezni"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek negovalne bolnišnice", al:["oddelek negovalne bolnisnice"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Internistična nujna pomoč", al:["internisticna nujna pomoc"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Klinika za ginekologijo in perinatologijo", al:["klinika za ginekologijo in perinatologijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za splošno ginekologijo in ginekološko urologijo", al:["oddelek za splosno ginekologijo in ginekolosko urologijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za reproduktivno medicino in ginekološko endokrinologijo", al:["oddelek za reproduktivno medicino in ginekolosko endokrinologijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Klinični oddelek za ginekološko onkologijo in onkologijo dojk", al:["klinicni oddelek za ginekolosko onkologijo in onkologijo dojk"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za perinatologijo (porodnišnica)", al:["oddelek za perinatologijo (porodnisnica)"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Klinika za pediatrijo", al:["klinika za pediatrijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Klinika za otorinolaringologijo, kirurgijo glave in vratu", al:["klinika za otorinolaringologijo, kirurgijo glave in vratu"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Klinika za nevrologijo", al:["klinika za nevrologijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Urgentni center", al:["urgentni center"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za očesne bolezni", al:["oddelek za ocesne bolezni"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za nalezljive bolezni in vročinska stanja", al:["oddelek za nalezljive bolezni in vrocinska stanja"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za kožne in spolne bolezni", al:["oddelek za kozne in spolne bolezni"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za onkologijo", al:["oddelek za onkologijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za laboratorijsko diagnostiko", al:["oddelek za laboratorijsko diagnostiko"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Radiološki oddelek", al:["radioloski oddelek"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Center za transfuzijsko medicino", al:["center za transfuzijsko medicino"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Inštitut za fizikalno in rehabilitacijsko medicino", al:["institut za fizikalno in rehabilitacijsko medicino"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Oddelek za patologijo", al:["oddelek za patologijo"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"UKC Maribor", n:"Centralna lekarna", al:["centralna lekarna"], addr:"Ljubljanska ulica 5, Maribor", lat:46.5527166, lon:15.6488667, stay:60 },
  { p:"SB Brežice", n:"Kirurška ambulanta", al:["krg amb", "krg", "kirurska amb", "kirurgija", "kirurska ambulanta", "kir amb"], addr:"", lat:null, lon:null, stay:30 },
  { p:"SB Brežice", n:"Interni oddelek", al:["int", "int ii", "int i", "interna"], addr:"", lat:null, lon:null, stay:0 },
  { p:"SB Celje", n:"Očesni oddelek", al:["oci", "ocesna"], addr:"", lat:null, lon:null, stay:45 },
  { p:"SB Celje", n:"Kardiološka ambulanta", al:["kardiologija", "kardio"], addr:"", lat:null, lon:null, stay:60 },
  { p:"SB Novo mesto", n:"Očesna ambulanta", al:["oci", "ocesna", "okulist", "okulistika", "ocesni"], addr:"", lat:null, lon:null, stay:45 },
  { p:"SB Novo mesto", n:"Kardiološka ambulanta", al:["kardiologija", "kardio"], addr:"", lat:null, lon:null, stay:60 },
  { p:"UKC Maribor", n:"Kardiološka ambulanta", al:["kardiologija", "kardio"], addr:"", lat:null, lon:null, stay:60 },
  { p:"UKC Maribor", n:"Očesna klinika", al:["oci", "ocesna"], addr:"", lat:null, lon:null, stay:45 },
  { p:"UKC Ljubljana", n:"Center za zastrupitve", al:["center za zastrupitve", "zastrupitve"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Center za transplantacije", al:["center za transplantacije", "transplantacije"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Oddelek za urgentno interno medicino", al:["oddelek za urgentno interno medicino", "urgentna interna"], addr:"Vodnikova cesta 62, Ljubljana", lat:46.067611, lon:14.4871398, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za abdominalno kirurgijo – lokacija dr. Petra Držaja", al:["abdominalna kirurgija drzaja", "abdominalna kirurgija vodnikova"], addr:"Vodnikova cesta 62, Ljubljana", lat:46.067611, lon:14.4871398, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični oddelek za otroško kirurgijo in intenzivno terapijo", al:["otroska kirurgija", "pediatricna kirurgija"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Transplantacijski center", al:["transplantacijski center", "transplantacija"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Porodnišnica Ljubljana", al:["porodnisnica ljubljana", "porodnisnica"], addr:"Šlajmerjeva ulica 4, Ljubljana", lat:46.0536658, lon:14.5241481, stay:60 },
  { p:"UKC Ljubljana", n:"Leonišče – specialistične ginekološke ambulante", al:["leonisce", "ginekoloske ambulante slajmerjeva"], addr:"Šlajmerjeva ulica 3, Ljubljana", lat:46.0540733, lon:14.5239299, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični inštitut za klinično kemijo in biokemijo – lokacija Poliklinika", al:["klinicna kemija poliklinika", "biokemija njegoseva"], addr:"Njegoševa cesta 4, Ljubljana", lat:46.0532846, lon:14.5201155, stay:60 },
  { p:"UKC Ljubljana", n:"Klinični inštitut za klinično kemijo in biokemijo – lokacija dr. Petra Držaja", al:["klinicna kemija drzaja", "biokemija vodnikova"], addr:"Vodnikova cesta 62, Ljubljana", lat:46.067611, lon:14.4871398, stay:60 },
  { p:"UKC Ljubljana", n:"Center za medicinsko rehabilitacijo", al:["center za medicinsko rehabilitacijo", "medicinska rehabilitacija"], addr:"Zaloška cesta 7, Ljubljana", lat:46.0546351, lon:14.5200892, stay:60 },
  { p:"UKC Ljubljana", n:"Reševalna postaja UKC Ljubljana", al:["resevalna postaja ukc ljubljana", "resevalna postaja"], addr:"Zaloška cesta 25, Ljubljana", lat:46.0543275, lon:14.5270016, stay:0 },
  { p:"UPK Ljubljana", n:"Univerzitetna psihiatrična klinika Ljubljana (UPK)", al:["upk ljubljana", "univerzitetna psihiatricna klinika"], addr:"Chengdujska cesta 45, Ljubljana", lat:46.0530068, lon:14.5712581, stay:60 },
  { p:"UPK Ljubljana", n:"Center za klinično psihiatrijo", al:["center za klinicno psihiatrijo"], addr:"Chengdujska cesta 45, Ljubljana", lat:46.0530068, lon:14.5712581, stay:60 },
  { p:"UPK Ljubljana", n:"Center za izvenbolnišnično psihiatrijo", al:["center za izvenbolnisnicno psihiatrijo"], addr:"Njegoševa cesta 4, Ljubljana", lat:46.0532846, lon:14.5201155, stay:60 },
  { p:"UPK Ljubljana", n:"Center za zdravljenje odvisnosti od prepovedanih drog", al:["center za zdravljenje odvisnosti", "odvisnosti od drog"], addr:"Chengdujska cesta 45, Ljubljana", lat:46.0530068, lon:14.5712581, stay:60 },
  { p:"UPK Ljubljana", n:"Center za mentalno zdravje", al:["center za mentalno zdravje", "mentalno zdravje"], addr:"Grablovičeva ulica 44a, Ljubljana", lat:46.0558004, lon:14.5273998, stay:60 },
  { p:"UPK Ljubljana", n:"Enota za gerontopsihiatrijo", al:["enota za gerontopsihiatrijo", "gerontopsihiatrija"], addr:"Chengdujska cesta 45, Ljubljana", lat:46.0530068, lon:14.5712581, stay:60 },
  { p:"UPK Ljubljana", n:"Enota za intenzivno psihiatrijo", al:["enota za intenzivno psihiatrijo", "intenzivna psihiatrija"], addr:"Chengdujska cesta 45, Ljubljana", lat:46.0530068, lon:14.5712581, stay:60 },
  { p:"UPK Ljubljana", n:"Enota za rehabilitacijo", al:["enota za rehabilitacijo", "rehabilitacija psihiatrija"], addr:"Chengdujska cesta 45, Ljubljana", lat:46.0530068, lon:14.5712581, stay:60 },
  { p:"UPK Ljubljana", n:"Oddelek za detoksikacijo", al:["oddelek za detoksikacijo", "detoksikacija"], addr:"Chengdujska cesta 45, Ljubljana", lat:46.0530068, lon:14.5712581, stay:60 },
  { p:"UPK Ljubljana", n:"Center za otroško in adolescentno psihiatrijo", al:["center zaotrosko in adolescentno psihiatrijo", "otroska psihiatrija"], addr:"Chengdujska cesta 45, Ljubljana", lat:46.0530068, lon:14.5712581, stay:60 },
  { p:"Onkološki inštitut Ljubljana", n:"Onkološki inštitut Ljubljana", al:["onkoloski institut ljubljana", "onkologija"], addr:"Zaloška cesta 2, Ljubljana", lat:46.0522059, lon:14.5208165, stay:60 },
  { p:"URI Soča", n:"URI Soča", al:["uri soca", "rehabilitacija"], addr:"Linhartova cesta 51, Ljubljana", lat:46.0678197, lon:14.5248562, stay:60 },
];

const BASE_POI = POIS.find(p => p.n === 'ZD Brežice');

/* Večja mesta izven Občine Brežice (središče mesta, PRIBLIŽNO). Naslov v teh mestih se usmerja do središča mesta;
   za točen cilj uporabi ustanovo (npr. UKC Ljubljana) ali uvozi naslove. Besedilo naslova se NIKAMOR ne pošilja. */
const TOWNS = [
  { n:'Ljubljana', lat:46.0511, lon:14.5051 }, { n:'Novo mesto', lat:45.8044, lon:15.1689 }, { n:'Krško', lat:45.9592, lon:15.4922 },
  { n:'Brestanica', lat:45.9690, lon:15.4660 }, { n:'Sevnica', lat:46.0097, lon:15.3014 }, { n:'Kostanjevica na Krki', lat:45.8433, lon:15.4439 },
  { n:'Šentjernej', lat:45.8433, lon:15.3375 }, { n:'Trebnje', lat:45.9067, lon:15.0089 }, { n:'Radeče', lat:46.0658, lon:15.1814 },
  { n:'Zidani Most', lat:46.0833, lon:15.1667 }, { n:'Laško', lat:46.1544, lon:15.2347 }, { n:'Celje', lat:46.2300, lon:15.2600 },
  { n:'Velenje', lat:46.3597, lon:15.1100 }, { n:'Maribor', lat:46.5547, lon:15.6459 }, { n:'Ptuj', lat:46.4200, lon:15.8700 },
  { n:'Murska Sobota', lat:46.6625, lon:16.1664 }, { n:'Kranj', lat:46.2389, lon:14.3556 }, { n:'Koper', lat:45.5481, lon:13.7302 },
  { n:'Metlika', lat:45.6475, lon:15.3139 }, { n:'Črnomelj', lat:45.5708, lon:15.1894 }, { n:'Zagreb', lat:45.8150, lon:15.9819 },
  { n:'Samobor', lat:45.8014, lon:15.7106 }, { n:'Jastrebarsko', lat:45.6700, lon:15.6500 }, { n:'Krapina', lat:46.1608, lon:15.8797 }
];

/* Dializa: dopoldanska in popoldanska (čas v Nastavitve → Dializa). Stare skupine (D1, D2, SaD4, D3) se pri nalaganju pretvorijo. */
const DIA_TERMS = { dop:'Dopoldanska', pop:'Popoldanska' };
const DIA_LEAD = 90;   // dializna izmena brez vpisanega začetka začne toliko minut pred začetkom termina dialize (čas za vožnjo do prvega pacienta)
const diaTermOf = v => (v === 'dop' || v === 'pop') ? v : (v === 'D2' || v === 'SaD4') ? 'pop' : v ? 'dop' : '';
const DOW_LONG = ['nedelja','ponedeljek','torek','sreda','četrtek','petek','sobota'];
const DOW_SHORT = ['ned','pon','tor','sre','čet','pet','sob'];
const MONTHS = ['januar','februar','marec','april','maj','junij','julij','avgust','september','oktober','november','december'];
const MODES = { sede:'Sede', leze:'Leže', utila:'Utila', vzorci:'Vzorci' };   // vzorci = pošiljka brez pacienta (npr. vzorci za IMI Ljubljana): ne zasede sedeža
const PMODES = { sede:'Sede', leze:'Leže', utila:'Utila' };       // načini prevoza pacienta (pacienti, nalogi)
const VEH_VRSTE = { osebno:'Osebno vozilo', resevalni:'Reševalni kombi', transportni:'Transportni kombi' };
const VEH_FN = { vse:'Vsi prevozi', dializa:'Primarno dializa (drugo po potrebi)', nn:'Primarno NN ekipa (kar največ uporabe)' };
/* Izmene (Nastavitve → Zaposleni → Izmene). Ure so prazne, dokler jih ne vpišeš (brez omejitve izmene); dia = dializni termin izmene: dop | pop | vse (dopoldne in popoldne, po potrebi).
   Posadka z dializno izmeno PRVO opravi dializo svojega termina (prevoz tja ob začetku, nazaj ob koncu); po vrnitvi na postajo in med dializo vozi tudi druge paciente. D1, D3 dopoldne; D2, SaD4 popoldne (kot stare skupine); Sa: dializa po potrebi v obeh terminih. */
const SHIFT_SEED = [
  { id:'Sa', from:'', to:'', dia:'vse' }, { id:'SaD4', from:'', to:'', dia:'pop' }, { id:'D1', from:'', to:'', dia:'dop' }, { id:'D2', from:'', to:'', dia:'pop' }, { id:'D3', from:'', to:'', dia:'dop' }
];
/* Vozila ZD Brežice po tabelah na steni (fotografiji iz novembra 2026): oznaka, model, leto prve registracije, registrska oznaka, število sedežev/ležišč,
   dovoljeno število pacientov za prevoz (pac). kat: sanitetno | nenujno (nenujno reševalno) | oboje (nujno ali nenujno) | nujno | vuz (vozilo urgentnega zdravnika).
   Nujna vozila in VUZ niso za prevoze po knjigi: uvozijo se kot neaktivna. »d« = ročna oznaka »D« ob vozilu na tabeli (domnevno dializa): uvozi se samo na izrecno željo. */
const VEH_TABLE = [
  { n:'01', model:'Transporter 2.0 TDI 4M AUT',     leto:2012, reg:'KK FM-327', sedezev:9, pac:7, kat:'sanitetno', vrsta:'transportni' },
  { n:'02', model:'Transporter 2.0 TDI 4M',         leto:2011, reg:'KK NK-123', sedezev:4, pac:1, kat:'nenujno',   vrsta:'resevalni' },
  { n:'03', model:'Transporter 2.0 TDI 4M AUT',     leto:2020, reg:'KK FZ-623', sedezev:9, pac:7, kat:'sanitetno', vrsta:'transportni', d:true },
  { n:'04', model:'T-ROC 1.5 TSI AUT',              leto:2021, reg:'KK FZ-794', sedezev:5, pac:3, kat:'sanitetno', vrsta:'osebno' },
  { n:'05', model:'Tiguan 2.0 TDI 4M',              leto:2018, reg:'KK DP-318', sedezev:5, pac:0, kat:'vuz',       vrsta:'osebno' },
  { n:'06', model:'Transporter 2.0 TDI 4M AUT',     leto:2021, reg:'KK RN-911', sedezev:5, pac:0, kat:'nujno',     vrsta:'resevalni' },
  { n:'07', model:'Sharan 2.0 TDI 4M AUT-DSG',      leto:2018, reg:'KK CP-235', sedezev:7, pac:5, kat:'sanitetno', vrsta:'osebno' },
  { n:'08', model:'Transporter 2.0 TDI 4M',         leto:2011, reg:'KK SH-671', sedezev:4, pac:2, kat:'sanitetno', vrsta:'transportni' },
  { n:'09', model:'Transporter 2.0 TDI 4M',         leto:2015, reg:'KK CT-241', sedezev:9, pac:7, kat:'sanitetno', vrsta:'transportni', d:true },
  { n:'10', model:'Transporter 2.0 TDI 4M AUT-DSG', leto:2020, reg:'KK NJ-817', sedezev:5, pac:0, kat:'nujno',     vrsta:'resevalni' },
  { n:'11', model:'Vito tourer 119 CDI AUT',        leto:2020, reg:'KK FZ-645', sedezev:9, pac:7, kat:'sanitetno', vrsta:'transportni', d:true },
  { n:'12', model:'308 1.6 AUT HY',                 leto:2024, reg:'KK HU-126', sedezev:5, pac:3, kat:'sanitetno', vrsta:'osebno' },
  { n:'13', model:'Octavia Combi 4x4 TDI Family',   leto:2016, reg:'KK MV-807', sedezev:5, pac:3, kat:'sanitetno', vrsta:'osebno' },
  { n:'14', model:'Transporter 2.0 TDI 4M',         leto:2017, reg:'KK NH-953', sedezev:4, pac:2, kat:'oboje',     vrsta:'resevalni' },
  { n:'15', model:'Transporter 2.0 TDI 4M AUT-DSG', leto:2018, reg:'KK DE-809', sedezev:6, pac:3, kat:'nenujno',   vrsta:'resevalni' },
  { n:'16', model:'Vito tourer 119 CDI AUT',        leto:2024, reg:'KK JZ-110', sedezev:7, pac:5, kat:'sanitetno', vrsta:'transportni', d:true },
  { n:'17', model:'Sprinter 419 CDI AUT',           leto:2024, reg:'KK JZ-117', sedezev:6, pac:3, kat:'nenujno',   vrsta:'resevalni' },
  { n:'18', model:'Trafic 2.0 DCI',                 leto:2024, reg:'KK JZ-127', sedezev:8, pac:6, kat:'sanitetno', vrsta:'transportni' },
  { n:'19', model:'Trafic 2.0 DCI',                 leto:2024, reg:'KK JZ-119', sedezev:8, pac:6, kat:'sanitetno', vrsta:'transportni' }
];

/* ---------- Vloge, statusi prevoza, barve pacientov ---------- */
/* Račun posadke ni vezan na eno vlogo: kdo je tisti dan voznik in kdo spremljevalec, določi dispečer
   pri »Zaposleni na delu«. Stara računa voznik/spremljevalec ostaneta veljavna (ista pravica »crew«). */
const ROLES = { skrbnik:'Skrbnik', dispecer:'Dispečer', posadka:'Posadka (voznik/spremljevalec)', voznik:'Voznik', spremljevalec:'Spremljevalec' };
const isCrewRole = r => r === 'voznik' || r === 'spremljevalec' || r === 'posadka';
const CREW_DAY_ROLES = { voznik:'Voznik', spremljevalec:'Spremljevalec', student:'Študent', dijak:'Dijak' };
/* Potek prevoza. Voznik pritisne naslednji korak, čas se zapiše samodejno. */
const STATUSI = {
  nova:{ l:'Vpisan', s:'Vpisan', tone:'' },
  dodeljena:{ l:'Dodeljen posadki', s:'Dodeljen', tone:'info' },
  sprejeta:{ l:'Sprejet', s:'Sprejet', tone:'info' },
  na_poti:{ l:'Na poti do pacienta', s:'Na poti', tone:'warn' },
  na_kraju:{ l:'Na kraju (pri pacientu)', s:'Na kraju', tone:'warn' },
  v_vozilu:{ l:'Pacient v vozilu', s:'V vozilu', tone:'accent' },
  na_cilju:{ l:'Na cilju', s:'Na cilju', tone:'ok' },
  zakljucena:{ l:'Zaključen', s:'Zaključen', tone:'ok' },
  ni_doma:{ l:'Pacienta ni na naslovu', s:'Ni doma', tone:'bad' },
  odklonjena:{ l:'Posadka je odklonila', s:'Odklonjen', tone:'bad' },
  preklicana:{ l:'Preklican', s:'Preklican', tone:'bad' }
};
const STATUS_FLOW = ['dodeljena','sprejeta','na_poti','na_kraju','v_vozilu','na_cilju','zakljucena'];
const STATUS_BTN = { dodeljena:'Sprejmem prevoz', sprejeta:'Krenil sem k pacientu', na_poti:'Sem pri pacientu', na_kraju:'Pacient je v vozilu', v_vozilu:'Prispel na cilj', na_cilju:'Zaključi prevoz' };
const CASI_KLJUC = { sprejeta:'sprejeta', na_poti:'na_poti', na_kraju:'na_kraju', v_vozilu:'v_vozilu', na_cilju:'na_cilju', zakljucena:'zakljucena' };
const NALOG_VRSTE = {
  letna:{ l:'Letni', hint:'Dializa: velja do 1 leto (Navodilo ZZZS, 23. člen)' },
  mesecna:{ l:'Mesečni', hint:'Ponavljajoči prevozi v koledarskem mesecu pri istem izvajalcu' },
  enkratna:{ l:'Enkratni', hint:'Velja za en prevoz' },
  zdravljenje:{ l:'Za čas zdravljenja', hint:'Obsevanje ali kemoterapija: velja za čas zdravljenja' }
};
const ZDRAVNIK_VRSTE = ['osebni','nadomestni','NMP','napotni'];
/* 8 barv pacientov: odtenki so izbrani, da so berljivi na svetli in temni podlagi (glej CSS --pc0..--pc7) */
const PCOLORS = 8;

function defaultState(){
  return {
    v:2,
    settings:{
      speed:45, speedHw:85, lim:{ naselje:50, izven:90, hitra:110, avtocesta:130 }, eff:85, road:1.3, pickMin:4, dropMin:3, buffer:15, window:90, windowFar:180, farMin:40, detour:25, maxRide:120, nnMaxKm:60,
      shift:'06:00', idleMin:30, slots:35, waitTol:10,
      routing:{ on:true, factor:1 },   // cestni podatki (OSRM); faktor = množitelj trajanja vožnje (1 = podatki OSRM)
      optimize:true, destMin:12, maxDests:3, waitMax:90,   // optimizacija razporeda, »sorodni cilji« (največ min med cilji), največ ciljev v eni vožnji, opozorilo za čakanje

      pickLeze:10, dropLeze:8, pickUtila:8, dropUtila:6,   // čas nalaganja in odpuščanja pri leže in utila pacientu (min)
      stayDef:45, extraDef:5,                               // privzet čas pregleda, ko reševalec počaka; privzeta pot od vhoda do ambulante
      diaT:{ dop:{ start:'06:30', end:'10:30' }, pop:{ start:'11:30', end:'15:30' } },   // dializa: dopoldanska in popoldanska
      google:{ on:true, auto:true, traffic:false },         // natančni km prek Google Maps (neobvezno; ključ v config.js ali v tej napravi)
      tisk:{ startnina:'', kmDec:1, voznik:true, od:'v_vozilu', dx:0, dy:0, sx:100, sy:100, fs:9 },   // tisk dopolnil na papirnati nalog (NLG/05)
      geocode:{ on:true, auto:true },                       // brezplačno iskanje naslovov (ulica + hišna številka) v OpenStreetMap; km = točka naslova + cestna pot OSRM
      relay:'hint', relayWait:45,                           // predaja pacientov med posadkama: hint (samo opozorilo, vključi se ročno za dan) | off; največ minut čakanja pacienta po pregledu
      readyMargin:10, balance:1, breakMin:30                // obvestilo pacientu: pripravljen toliko min pred prihodom; pravična obremenitev (0 = izklop); odmor
    },
    /* Prilagodljiva pravila: "običajno" velja, "prilagoditev" se uporabi samo, ko je potrebna (ali ko dispečer tako izbere). */
    rules:{
      mode:'samodejno',            // strogo | samodejno | prosto
      enforceShift:true, shiftHours:8, overtimeMax:240,
      bend:{ maxRide:180, detour:45, window:120, buffer:5 },
      opozoriloDni:30, opozoriloKratki:7
    },
    vehicles:[
      { id:'v04', name:'Avto 04', reg:'', tip:'sanitetno', ns:'redna', sede:3, leze:1, utila:0, skupaj:4, sedeMax:3, lezeMax:1, utilaMax:0, skupajMax:4, aktiv:true },
      { id:'v13', name:'Avto 13', reg:'', tip:'sanitetno', ns:'redna', sede:4, leze:0, utila:0, skupaj:4, sedeMax:6, lezeMax:0, utilaMax:0, skupajMax:6, aktiv:true },
      { id:'c1', name:'C1 rdeči', tip:'sanitetno', ns:'oboje', sede:2, leze:0, utila:0, skupaj:2, sedeMax:2, lezeMax:0, utilaMax:0, skupajMax:2, aktiv:true },
      { id:'ost', name:'OSTALO', tip:'ostalo', ns:'oboje', sede:0, leze:0, utila:0, skupaj:0, sedeMax:0, lezeMax:0, utilaMax:0, skupajMax:0, aktiv:true }
    ],
    places:CLINIC_SEED.map((c, i) => ({ id:'k' + i, parent:c.p, n:c.n, al:c.al, addr:c.addr, lat: c.lat ?? null, lon: c.lon ?? null, stay:c.stay, extra:null })),
    shifts:SHIFT_SEED.map(x => ({ ...x })), staff:[], patients:[], duty:{}, vehOff:{}, rides:{}, crewBook:{}, notices:[], dayNote:{}, dayRules:{}, published:{}, nadure:{}, audit:[], diaPatients:[], addrBook:[], coordOv:{}, extraSlots:{}
  };
}

/* Dovoljenja po vlogah. Prava pravila varnosti so v firestore.rules; to je samo za vmesnik in lokalni način. */
const PERM = {
  skrbnik:['book','publish','patients','staff','settings','users','audit'],
  dispecer:['book','publish','patients','staff'],
  posadka:['crew'],
  voznik:['crew'],
  spremljevalec:['crew']
};
