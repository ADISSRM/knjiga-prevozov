/* Cloudflare Worker za objavo na Freebuff Sites: statična lupina aplikacije.
   Vsa logika teče v brskalniku (Firebase, IndexedDB, zemljevid, OSRM, GURS); Worker samo streže datoteke. */
export default {
  async fetch(request, env) {
    const res = await env.ASSETS.fetch(request);
    if (res.status === 404 && (request.method === 'GET' || request.method === 'HEAD')) {
      const url = new URL(request.url);
      if (!/\.[a-z0-9]+$/i.test(url.pathname)) {
        return env.ASSETS.fetch(new Request(new URL('/', url), request));
      }
    }
    return res;
  }
};
