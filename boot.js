"use strict";
(async () => {
  const $ = id => document.getElementById(id), page = document.documentElement.dataset.p;
  const enc = new Uint8Array(await (await fetch("data.bin")).arrayBuffer());
  const open = async k => {
    try {
      const raw = Uint8Array.from(atob(k.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
      const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
      return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: enc.slice(0, 12) }, key, enc.slice(12))));
    } catch { return null; }
  };
  const more = page === "index" ? new Promise(ok => { const e = document.createElement("script"); e.src = "plus.js"; e.onload = e.onerror = ok; document.head.append(e); }) : null;
  const start = async (d, k) => {
    await more;
    localStorage.k = k; const p = d[page], s = document.createElement("style"), j = document.createElement("script");
    s.textContent = d.css; document.head.append(s); document.title = p.title; document.body.innerHTML = p.html;
    j.textContent = p.js; document.body.append(j);
    if (more && window.plus) try { window.plus(); } catch (e) { console.error(e); } // 打卡功能出錯時，原本的功能照常使用
  };
  const given = new URLSearchParams(location.hash.slice(1)).get("k") || new URLSearchParams(location.search).get("k");
  if (given) history.replaceState(null, "", location.pathname); // 立刻從網址列移除
  for (const k of [given, localStorage.k]) { const d = k && await open(k); if (d) return start(d, k); }
  $("gate").hidden = false;
  $("gate").onsubmit = async e => { e.preventDefault(); const k = $("gk").value.trim(), d = await open(k); d ? start(d, k) : $("ge").textContent = "\u2715"; };
})();
