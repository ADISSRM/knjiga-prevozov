'use strict';
/* Skupni pripomočki za preizkuse registra naslovov GURS: neodvisna pretvorba WGS84 → D96/TM in IZMIŠLJENI poskusni naslovi (brez resničnih podatkov). */
/* neodvisna pretvorba WGS84 → D96/TM (Krügerjeva vrsta, Karney 2011, 6. red): preverja obratno formulo v aplikaciji z drugim algoritmom */
function d96Fwd(lat, lon){
  const a = 6378137, f = 1 / 298.257222101, n = f / (2 - f), e = Math.sqrt(f * (2 - f));
  const A = a / (1 + n) * (1 + n ** 2 / 4 + n ** 4 / 64 + n ** 6 / 256);
  const al = [n / 2 - 2 * n ** 2 / 3 + 5 * n ** 3 / 16 + 41 * n ** 4 / 180 - 127 * n ** 5 / 288 + 7891 * n ** 6 / 37800,
    13 * n ** 2 / 48 - 3 * n ** 3 / 5 + 557 * n ** 4 / 1440 + 281 * n ** 5 / 630 - 1983433 * n ** 6 / 1935360,
    61 * n ** 3 / 240 - 103 * n ** 4 / 140 + 15061 * n ** 5 / 26880 + 167603 * n ** 6 / 181440,
    49561 * n ** 4 / 161280 - 179 * n ** 5 / 168 + 6601661 * n ** 6 / 7257600,
    34729 * n ** 5 / 80640 - 3418889 * n ** 6 / 1995840, 212378941 * n ** 6 / 319334400];
  const phi = lat * Math.PI / 180, lam = (lon - 15) * Math.PI / 180;
  const tt = Math.sinh(Math.atanh(Math.sin(phi)) - e * Math.atanh(e * Math.sin(phi)));
  const xi0 = Math.atan2(tt, Math.cos(lam)), eta0 = Math.atanh(Math.sin(lam) / Math.sqrt(1 + tt * tt));
  let xi = xi0, eta = eta0;
  for (let j = 1; j <= 6; j++){ xi += al[j - 1] * Math.sin(2 * j * xi0) * Math.cosh(2 * j * eta0); eta += al[j - 1] * Math.cos(2 * j * xi0) * Math.sinh(2 * j * eta0); }
  return { E:500000 + 0.9999 * A * eta, N:0.9999 * A * xi - 5000000 };
}
/* dolžina poldnevnika (numerična integracija, Simpson) od ekvatorja do lat: neodvisno od obeh vrst */
function meridianArc(lat){
  const a = 6378137, f = 1 / 298.257222101, e2 = f * (2 - f), n = 20000, h = lat * Math.PI / 180 / n;
  const g = p => a * (1 - e2) / Math.pow(1 - e2 * Math.sin(p) ** 2, 1.5);
  let sum = g(0) + g(n * h);
  for (let i = 1; i < n; i++) sum += g(i * h) * (i % 2 ? 4 : 2);
  return sum * h / 3;
}
const GBR = 'Brežice', GKR = 'Krško', GLJ = 'Ljubljana';
const GROWS = [   // izmišljeni poskusni zapisi (občina, naselje, ulica, pošta, hs, dodatek, lat, lon); točke blizu središč krajev, ne pravih hiš
  [GBR, 'Brežice', 'Cesta prvih borcev', '8250', '18', '', 45.90612, 15.59485], [GBR, 'Brežice', 'Cesta prvih borcev', '8250', '20', '', 45.90640, 15.59540],
  [GBR, 'Brežice', 'Cesta prvih borcev', '8250', '2', '', 45.90500, 15.59300], [GBR, 'Brežice', 'Cesta prvih borcev', '8250', '24', '', 45.90700, 15.59600],
  [GBR, 'Brežice', 'Černelčeva cesta', '8250', '8', '', 45.90702, 15.59902], [GBR, 'Brežice', 'Černelčeva cesta', '8250', '15', '', 45.90780, 15.60040],
  [GBR, 'Brežice', 'Černelčeva cesta', '8250', '15', 'a', 45.90790, 15.60060], [GBR, 'Brežice', 'Černelčeva cesta', '8250', '17', '', 45.90800, 15.60100],
  [GBR, 'Brežice', 'Cankarjeva ulica', '8250', '5', '', 45.90300, 15.59000], [GKR, 'Krško', 'Cankarjeva ulica', '8270', '5', '', 45.96100, 15.48900],
  [GBR, 'Brežice', 'Šolska ulica', '8250', '3', '', 45.90400, 15.59100], [GBR, 'Dobova', 'Šolska ulica', '8257', '3', '', 45.89900, 15.65600],
  [GBR, 'Dobova', '', '8257', '25', '', 45.89912, 15.65722], [GBR, 'Dobova', '', '8257', '25', 'b', 45.89930, 15.65740], [GBR, 'Mostec', '', '8250', '4', '', 45.91020, 15.61050],
  [GBR, 'Brežice', 'Ulica 11. novembra', '8250', '5', '', 45.90250, 15.59250],
  [GKR, 'Krško', 'Cesta krških žrtev', '8270', '10', '', 45.95900, 15.49100], [GLJ, 'Ljubljana', 'Slovenska cesta', '1000', '10', '', 46.05100, 14.50400]
];
const gursCsv = (rows = GROWS, delim = ';') => ['OBCINA_NAZIV', 'NASELJE_NAZIV', 'ULICA_NAZIV', 'POSTNI_OKOLIS_SIFRA', 'HS_STEVILKA', 'HS_DODATEK', 'E', 'N'].join(delim) + '\n' +
  rows.map(r => { const f = d96Fwd(r[6], r[7]); return [r[0], r[1], r[2], r[3], r[4], r[5], f.E.toFixed(2).replace('.', delim === ';' ? ',' : '.'), f.N.toFixed(2).replace('.', delim === ';' ? ',' : '.')].join(delim); }).join('\r\n');
module.exports = { d96Fwd, meridianArc, GROWS, gursCsv };
