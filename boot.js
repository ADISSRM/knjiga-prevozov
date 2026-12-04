/* Zaščita pred vdelavo v tuj okvir + registracija PWA (service worker) + vrstica stanja
   (»brez povezave«, »nova različica«). Naloži se pred app.js. */
(function(){
  window.addEventListener('error', function(e){ if (/config\.js/.test(e.filename || '')) window.__kpCfgErr = e.message || 'napaka'; });   // napaka v zapisu config.js (sicer bi aplikacija tiho prešla v lokalni način)
  try { if (window.top !== window.self) { document.documentElement.style.display = 'none'; window.top.location = window.self.location; } } catch(e) { document.documentElement.style.display = 'none'; }

  /* ---------- ena vrstica stanja pod vsebino ---------- */
  var st = { offline:false, update:false, ready:false };
  function render(){
    if (!st.ready) return;
    var old = document.getElementById('sysBar');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var txt = st.update ? 'Na voljo je nova različica aplikacije.'
            : st.offline ? 'Brez povezave — prikazani so podatki iz predpomnilnika. Spremembe se shranijo, ko se povezava vrne.' : '';
    if (!txt) return;
    var d = document.createElement('div'); d.id = 'sysBar'; d.className = 'sysbar' + (st.update ? '' : ' off');
    var s = document.createElement('span'); s.textContent = txt; d.appendChild(s);
    if (st.update){
      var b = document.createElement('button'); b.type = 'button'; b.textContent = 'Osveži';
      b.onclick = function(){
        try { navigator.serviceWorker.getRegistration().then(function(r){ if (r && r.waiting) r.waiting.postMessage({ type:'skipWaiting' }); }); } catch(e){}
        setTimeout(function(){ location.reload(); }, 250);
      };
      d.appendChild(b);
    }
    (document.body || document.documentElement).appendChild(d);
  }
  function sync(){ st.offline = navigator.onLine === false; render(); }
  window.addEventListener('online', sync);
  window.addEventListener('offline', sync);
  function start(){ st.ready = true; sync(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  /* ---------- PWA: lupina + obvestilo o novi različici ---------- */
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')){
    navigator.serviceWorker.addEventListener('controllerchange', function(){ location.reload(); });
    window.addEventListener('load', function(){
      navigator.serviceWorker.register('sw.js').then(function(reg){
        function watch(w){ if (!w) return; w.addEventListener('statechange', function(){ if (w.state === 'installed' && navigator.serviceWorker.controller){ st.update = true; render(); } }); }
        if (reg.waiting && navigator.serviceWorker.controller){ st.update = true; render(); }
        else watch(reg.waiting);
        reg.addEventListener('updatefound', function(){ watch(reg.installing); });
        try { reg.update(); } catch(e){}
      }).catch(function(){});
    });
  }
})();
