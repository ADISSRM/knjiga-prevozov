'use strict';
/* Poenostavljen Addrova za preizkuse (brez omrežja). Oblika zahtevka in odgovora povzema dokumentacijo (addrova.com/docs/api-reference):
   POST /v1/geocode, glava X-API-Key, telo { q, country, limit } → { results:[{ label, components, location:{ lat, lon }, precision: rooftop | street | centroid,
   confidence, confidence_level, confidence_calibrated, country, sources }], attribution:[{ source, text, license }] };
   napake: RFC 9457 { type, title, status, code } (401 unauthorized, 429 quota_exceeded | rate_limited, 503 engine_unavailable).
   Podatki so izmišljeni poskusni naslovi (točke blizu središča kraja, ne pravih hiš). Ni pravi Addrova: preverja pogodbo in logiko aplikacije. */
const r = (re, lat, lon, precision, comp, o = {}) => ({ re, lat, lon, precision, comp, ...o });
const DB = [
  r(/cesta prvih borcev 18/i, 45.90612, 15.59485, 'rooftop', { housenumber:'18', street:'Cesta prvih borcev', city:'Brežice', postcode:'8250' }),
  r(/dobova 25/i, 45.89912, 15.65722, 'rooftop', { housenumber:'25', street:'Dobova', city:'Dobova', postcode:'8257' }),
  r(/selska cesta 12/i, 45.9100, 15.6000, 'rooftop', { housenumber:'14', street:'Selska cesta', city:'Brežice' }),          // druga hišna številka od iskane
  r(/tuji dol 3/i, 45.9050, 15.6100, 'street', { street:'Tuji dol', city:'Brežice' }),
  r(/mostec 4/i, 45.9102, 15.6105, 'centroid', { city:'Mostec' }),
  r(/nejasna ulica 9/i, 45.9020, 15.6020, 'rooftop', { housenumber:'9', street:'Nejasna ulica', city:'Brežice' }, { level:'low' }),
  r(/brez kraja 5/i, 45.9030, 15.6030, 'rooftop', { housenumber:'5', street:'Brez kraja', city:'Brežice' }, { level:'medium' }),
  r(/visoka 7/i, 45.9040, 15.6040, 'rooftop', { housenumber:'7', street:'Visoka', city:'Brežice' }, { level:'high' }),
  r(/zaloška cesta 7, ljubljana/i, 46.05403, 14.52391, 'rooftop', { housenumber:'7', street:'Zaloška cesta', city:'Ljubljana' }),
  r(/tuja 3, zagreb/i, 45.8123, 15.98, 'rooftop', { housenumber:'3', street:'Tuja', city:'Zagreb' }, { country:'HR' }),
  r(/zunaj 1/i, 48.2, 16.37, 'rooftop', { housenumber:'1', street:'Zunaj', city:'Wien' }, { country:'AT' }),
  r(/prešernova 5/i, 46.5547, 15.6459, 'rooftop', { housenumber:'5', street:'Prešernova ulica', city:'Maribor' }),            // ista ulica v drugem kraju
  r(/černelčeva cesta 8/i, 45.90702, 15.59902, 'rooftop', { housenumber:'8', street:'Černelčeva cesta', city:'Brežice', postcode:'8250' })
];
function createAddrovaMock(opts = {}){
  const log = [];
  const key = opts.key || 'test-key-1234567890';
  const fetch = async (url, init) => {
    const u = new URL(url), body = init && init.body ? JSON.parse(init.body) : null;
    log.push({ url:String(url), method:init && init.method, headers:init && init.headers, body, init });
    const f = typeof opts.fail === 'function' ? opts.fail(log.length, body) : opts.fail;
    if (f === 'throw') throw new TypeError('Failed to fetch');
    const resp = (status, json, hdr) => ({ status, headers:{ get:k => (hdr || {})[k] || null }, json: async () => json });
    if (f === 'quota') return resp(429, { type:'about:blank', title:'Too Many Requests', status:429, code:'quota_exceeded' });
    if (f === 'rate') return resp(429, { type:'about:blank', title:'Too Many Requests', status:429, code:'rate_limited' }, { 'Retry-After':'7' });
    if (typeof f === 'number') return resp(f, { status:f, code:'x' });
    if (u.pathname !== '/v1/geocode' || (init && init.method) !== 'POST') return resp(404, { status:404, code:'not_found' });
    if (!init.headers || init.headers['X-API-Key'] !== key) return resp(401, { type:'about:blank', title:'Unauthorized', status:401, code:'unauthorized' });
    if (!body || typeof body.q !== 'string' || !body.q) return resp(400, { status:400, code:'invalid_request' });
    const cc = String(body.country || '').toUpperCase(), lim = body.limit || 5;
    const list = DB.filter(d => d.re.test(body.q) && (!cc || (d.country || 'SI') === cc)).slice(0, lim).map(d => ({
      id:'t-' + d.re.source.length, label:`${d.comp.street ? d.comp.street + ' ' : ''}${d.comp.housenumber || ''}, ${d.comp.postcode ? d.comp.postcode + ' ' : ''}${d.comp.city}`.replace(/^ /, ''),
      components:{ ...d.comp, country_code:(d.country || 'SI').toLowerCase() }, location:{ lat:d.lat, lon:d.lon }, precision:d.precision,
      confidence:d.level === 'low' ? 0.3 : 0.8, confidence_level:d.level || 'medium', confidence_calibrated:false, country:d.country || 'SI', sources:['gurs-rn'] }));
    return resp(200, { results:list, attribution:[{ source:'gurs-rn', text:'Register naslovov, GURS', license:'CC BY 4.0' }] });
  };
  return { fetch, log, key };
}
module.exports = { createAddrovaMock };
