"use strict";
// 習慣打卡。在主程式啟動後接上去，讀寫另外一份打卡表。
// 項目名稱、提示和日期都存在打卡表的「打卡設定」分頁，不寫在這個公開檔案裡。
window.plus = () => {
  const H = { data: null, q: { d: {}, w: {} }, ui: {}, ready: 0, busy: 0, err: "", wait: 0 };
  const W7 = "日一二三四五六", NO = "—", TKEY = "trackerId", WF = [["hours", "全端時數", "全端開發時數"], ["words", "新詞", "新增詞句"], ["run", "跑步 km", "跑步距離"]];

  // ===== 日期 =====
  const dt = k => new Date(k + "T00:00"), add = (k, n) => { const d = dt(k); d.setDate(d.getDate() + n); return ymd(d); }, gap = (a, b) => dayGap(dt(a), dt(b));
  const wd = k => dt(k).getDay(), mon = k => add(k, -((wd(k) + 6) % 7)), now = () => ymd(Date.now()), cur = () => ymd(at(S.day));
  const serial = k => Math.round((Date.UTC(...k.split("-").map((x, i) => i === 1 ? x - 1 : +x)) - Date.UTC(1899, 11, 30)) / DAY);
  const key = v => { const t = parseDate(v); return t ? ymd(t) : ""; }, str = v => String(v ?? "").trim();

  // ===== 狀態 = 打卡表的資料 + 還沒同步的變更 =====
  const cfg = () => H.data && H.data.cfg;
  const items = k => cfg().items.map(i => ({ ...i, tip: i.hints[wd(k)] })).filter(i => i.tip !== NO);
  const on = (k, h) => { const p = H.q.d[k]; return p && h in p ? p[h] : !!(H.data.days[k] && H.data.days[k][h]); };
  const cnt = k => Math.min(items(k).length, cfg().items.filter(i => on(k, i.h)).length);
  const anc = k => cfg().items.filter(i => i.star).every(i => on(k, i.h));
  const good = k => cnt(k) >= cfg().need || (cnt(k) > 0 && gap(cfg().from, k) < cfg().easy && anc(k));
  const wval = (a, f) => { const p = H.q.w[a]; return p && f in p ? p[f] : (H.data.weeks[a] || {})[f] ?? ""; };
  const week = k => { // 挑戰期間外的那幾天不算進那一週
    const { from, to } = cfg(), m = mon(k), e = add(m, 6);
    return k > to ? [m > to ? m : add(to, 1), e] : [m < from ? from : m, e > to ? to : e];
  };
  const pending = () => Object.values(H.q.d).concat(Object.values(H.q.w)).reduce((n, o) => n + Object.keys(o).length, 0);
  const keep = (k, v) => idb("kv", "readwrite", s => s.put(v, k));

  // ===== 讀寫打卡表 =====
  const TS = () => "https://sheets.googleapis.com/v4/spreadsheets/" + encodeURIComponent(localStorage[TKEY]);
  const range = (t, a1) => quote(t.title) + "!" + a1, wrong = m => Object.assign(new Error(m), { repick: 1 });
  const pages = list => { const p = list.map(s => s.properties), f = t => p.find(x => x.title.trim().startsWith(t)); return { day: f("每天打卡"), week: f("每週執行"), conf: f("打卡設定") }; };

  async function read() {
    let meta; try { meta = await json(TS() + "?fields=sheets.properties"); } catch (e) { throw e.status === 404 || e.status === 403 ? wrong("打不開打卡表，請重新選擇") : e; }
    const t = pages(meta.sheets); if (!t.day || !t.week || !t.conf) throw wrong("這份表沒有「每天打卡」和「打卡設定」分頁，請重新選擇");
    const v = (await json(`${TS()}/values:batchGet?${RENDER}&` + [range(t.day, "A1:AZ"), range(t.week, "A1:Z"), range(t.conf, "A1:Z")].map(r => "ranges=" + encodeURIComponent(r)).join("&"))).valueRanges.map(r => r.values || []);
    // 打卡設定
    const c = v[2], pick = n => (c.find(r => str(r[0]) === n) || [])[1], hi = c.findIndex(r => str(r[0]) === "對應欄位"), ch = (c[hi] || []).map(str), ci = n => ch.indexOf(n);
    const conf = { from: key(pick("開始日")), to: key(pick("結束日")), need: +pick("達標項數") || 6, easy: +pick("守住★天數") || 0, hours: +pick("全端每日時數") || 1.5, moves: +pick("每週運動目標") || 5, items: [] };
    if (hi >= 0) for (const r of c.slice(hi + 1)) if (str(r[0]) && str(r[1])) conf.items.push({ h: str(r[0]), name: str(r[1]), star: !!str(r[ci("★")]), hints: [...W7].map(d => str(r[ci("週" + d)])), late: !!str(r[ci("隔天補登")]), stat: str(r[ci("每週統計")]) });
    // 每天打卡
    const d = v[0], dh = d.findIndex(r => str(r[0]) === "日期"), dn = (d[dh] || []).map(str);
    if (!conf.from || !conf.to || !conf.items.length || dh < 0) throw new Error("「打卡設定」內容不完整");
    for (const i of conf.items) if (!dn.includes(i.h)) throw new Error("「每天打卡」找不到「" + i.h + "」欄");
    const rows = {}, days = {}; let last = "", end = dh + 1;
    d.slice(dh + 1).forEach((r, i) => { const k = key(r[0]); if (r.length) end = dh + 2 + i; if (!k || rows[k]) return; rows[k] = dh + 2 + i; if (k > last) last = k; days[k] = {}; for (const x of conf.items) if (r[dn.indexOf(x.h)] === true) days[k][x.h] = 1; });
    if (!last) throw new Error("「每天打卡」沒有日期");
    // 每週回顧
    const w = v[1], wh = w.findIndex(r => r.some(x => str(x) === "周開始日")), wn = (w[wh] || []).map(str), wc = n => wn.findIndex(x => x.includes(n));
    if (wh < 0) throw new Error("每週表找不到「周開始日」欄");
    const B = wc("周開始日"), E = wc("周結束日"), F = Object.fromEntries(WF.map(([f, , n]) => [f, wc(n)])), wrow = {}, weeks = {}; let sum = w.findIndex((r, i) => i > wh && str(r[0]).startsWith("平均值")), wend = "", after = 0;
    if (sum < 0) sum = w.length;
    w.slice(wh + 1, sum).forEach((r, i) => { const k = key(r[B]); if (!k) return; wrow[k] = wh + 2 + i; if (key(r[E]) > wend) wend = key(r[E]); if (str(r[0]).startsWith("挑戰後")) after++; weeks[k] = {}; for (const f in F) { const x = r[F[f]]; if (F[f] >= 0 && typeof x === "number") weeks[k][f] = x; } });
    return { t, cfg: conf, dn, rows, days, last, end, weeks, wrow, wn, F, B, E, sum, wend, after };
  }
  const batch = requests => json(TS() + ":batchUpdate", "POST", { requests });
  const num = n => ({ userEnteredValue: { numberValue: n } });

  async function addDays(R, k) { // 複製最後一列（公式、格式、勾選框都會帶下去），再換成新日期
    const list = []; if (k > R.last) for (let x = add(R.last, 1); x <= k; x = add(x, 1)) list.push(x); else list.push(k);
    const id = R.t.day.sheetId, have = R.t.day.gridProperties.rowCount, a = R.end, z = a + list.length, src = R.rows[R.last] - 1, wide = R.t.day.gridProperties.columnCount;
    const box = (c, c2) => ({ sheetId: id, startRowIndex: a, endRowIndex: z, startColumnIndex: c, endColumnIndex: c2 }), q = [];
    if (z > have) q.push({ appendDimension: { sheetId: id, dimension: "ROWS", length: z - have } });
    q.push({ copyPaste: { source: { sheetId: id, startRowIndex: src, endRowIndex: src + 1, startColumnIndex: 0, endColumnIndex: wide }, destination: box(0, wide), pasteType: "PASTE_NORMAL" } });
    q.push({ updateCells: { start: { sheetId: id, rowIndex: a, columnIndex: 0 }, rows: list.map(x => ({ values: [num(serial(x))] })), fields: "userEnteredValue" } });
    R.dn.forEach((n, i) => {
      if (R.cfg.items.some(x => x.h === n)) q.push({ repeatCell: { range: box(i, i + 1), cell: { userEnteredValue: { boolValue: false } }, fields: "userEnteredValue" } });
      else if (n.includes("備註")) q.push({ repeatCell: { range: box(i, i + 1), cell: {}, fields: "userEnteredValue" } });
    });
    await batch(q);
  }
  async function addWeek(R) { // 挑戰結束後的週：插在「平均值」上面，不影響 12 週的統計
    const id = R.t.week.sheetId, r = R.sum, a = add(R.wend, 1), e = add(mon(a), 6), wide = R.t.week.gridProperties.columnCount, q = [];
    q.push({ insertDimension: { range: { sheetId: id, dimension: "ROWS", startIndex: r, endIndex: r + 1 }, inheritFromBefore: true } });
    q.push({ copyPaste: { source: { sheetId: id, startRowIndex: r - 1, endRowIndex: r, startColumnIndex: 0, endColumnIndex: wide }, destination: { sheetId: id, startRowIndex: r, endRowIndex: r + 1, startColumnIndex: 0, endColumnIndex: wide }, pasteType: "PASTE_NORMAL" } });
    const put = (c, v) => q.push({ updateCells: { start: { sheetId: id, rowIndex: r, columnIndex: c }, rows: [{ values: [v] }], fields: "userEnteredValue" } });
    put(0, { userEnteredValue: { stringValue: "挑戰後 " + (R.after + 1) } }); put(R.B, num(serial(a))); put(R.E, num(serial(e)));
    R.wn.forEach((n, i) => { if (n.includes("備註") || Object.values(R.F).includes(i)) put(i, {}); });
    await batch(q);
  }
  async function push(R) {
    const sent = structuredClone(H.q), ds = Object.keys(sent.d).sort(), ws = Object.keys(sent.w).sort(); let made = 0;
    for (const k of ds) if (!R.rows[k]) { await addDays(R, k); made += k > R.last ? gap(R.last, k) : 1; R = await read(); }
    for (const a of [...new Set([...ds.filter(k => k > R.cfg.to).map(k => mon(k) > R.cfg.to ? mon(k) : add(R.cfg.to, 1)), ...ws])].sort())
      for (let i = 0; !R.wrow[a] && a > R.wend && i < 60; i++) { await addWeek(R); R = await read(); }
    const data = [];
    for (const k of ds) for (const h in sent.d[k]) if (R.dn.includes(h)) data.push({ range: range(R.t.day, letter(R.dn.indexOf(h)) + R.rows[k]), values: [[sent.d[k][h]]] });
    for (const a of ws) for (const f in sent.w[a]) if (R.wrow[a] && R.F[f] >= 0) data.push({ range: range(R.t.week, letter(R.F[f]) + R.wrow[a]), values: [[sent.w[a][f]]] });
    if (data.length) await json(TS() + "/values:batchUpdate", "POST", { valueInputOption: "RAW", data });
    for (const g of ["d", "w"]) for (const k in sent[g]) { const o = H.q[g][k]; if (!o) continue; for (const f in sent[g][k]) if (o[f] === sent[g][k][f]) delete o[f]; if (!Object.keys(o).length) delete H.q[g][k]; } // 送出途中又改過的留著下次送
    // 先把送出的內容記進畫面資料，避免畫面閃回舊狀態
    for (const k of ds) { R.days[k] = R.days[k] || {}; for (const h in sent.d[k]) sent.d[k][h] ? R.days[k][h] = 1 : delete R.days[k][h]; }
    for (const a of ws) { R.weeks[a] = R.weeks[a] || {}; for (const f in sent.w[a]) sent.w[a][f] === "" ? delete R.weeks[a][f] : R.weeks[a][f] = sent.w[a][f]; }
    take(R); await keep("hq", H.q);
    if (made) toast(`打卡表已新增 ${made} 列`);
  }
  const take = R => { H.data = { cfg: R.cfg, days: R.days, weeks: R.weeks, last: R.last }; };
  async function find() { // 換手機時自動找回已經授權過的打卡表
    if (sessionStorage.hbFind) return; sessionStorage.hbFind = 1;
    for (const f of await findFiles("mimeType='application/vnd.google-apps.spreadsheet'")) {
      const t = await json("https://sheets.googleapis.com/v4/spreadsheets/" + f.id + "?fields=sheets.properties").then(r => pages(r.sheets), e => { if (e.auth) throw e; return {}; });
      if (t.day && t.conf) { localStorage[TKEY] = f.id; return; }
    }
  }
  async function hsync() {
    await H.load; if (H.busy || !token()) return; H.busy = 1; H.err = ""; status();
    try {
      if (!localStorage[TKEY]) await find();
      if (localStorage[TKEY]) await navigator.locks.request("sync-h", async () => {
        for (let i = 0; i < 5; i++) { const R = await read(); if (pending()) await push(R); else { take(R); break; } }
        await keep("hb", H.data);
      });
    } catch (e) { H.err = e.message; if (e.repick) delete localStorage[TKEY]; }
    H.busy = 0; refresh();
  }
  function later() { // 連續打勾時先等一下，再一次送出
    clearTimeout(H.wait); H.wait = setTimeout(() => {
      if (!pending()) return; if (token()) return hsync();
      if (!navigator.onLine || !localStorage[TKEY] || sessionStorage.hbNo || busy) return;
      if (!$("sheet").hidden || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return later();
      sessionStorage.hbView = JSON.stringify({ k: cur(), tab: S.tab, y: $("main").scrollTop }); signIn(true); // 短暫跳轉 Google 後回到原來的位置
    }, 2500);
  }
  const change = (g, k, f, v) => { (H.q[g][k] = H.q[g][k] || {})[f] = v; keep("hq", H.q); status(); later(); };

  // ===== 畫面 =====
  const css = document.createElement("style"); css.textContent = `
.hp{display:flex;align-items:center;justify-content:space-between}.seg8{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:4px;margin:8px 0}.seg8 i{height:8px;border-radius:4px;background:var(--line);transition:background .2s}.seg8 .on{background:var(--s5)}
.hs{display:grid;gap:8px;margin-top:22px}.hb{display:grid;grid-template-columns:30px 1fr;gap:14px;align-items:center;text-align:start;width:100%;min-height:62px;padding:10px 14px;border-radius:16px;background:var(--soft);transition:background .15s}
.hb b{display:block;font-weight:600;line-height:1.35}.hb i{width:30px;height:30px;border-radius:10px;border:2px solid var(--mut);display:grid;place-items:center;color:transparent;font-style:normal;font-weight:700;line-height:1}
.hb[aria-checked=true]{background:light-dark(#e6f3ec,#1c3529)}.hb[aria-checked=true] i{background:var(--s5);border-color:var(--s5);color:#fff}
.tip{background:var(--field);border-radius:16px;padding:14px;margin-bottom:18px;display:grid;gap:10px}.tip .row{justify-content:flex-start;flex-wrap:wrap}.tip .pill{background:var(--bg)}
.wk{background:var(--field)}.pg{margin-top:12px}.pg div{display:flex;justify-content:space-between}.pg u{display:block;height:8px;border-radius:4px;background:color-mix(in srgb,var(--ink) 12%,transparent);overflow:hidden;margin-top:4px}.pg u i{display:block;height:100%;background:var(--s5);width:var(--w)}
.g3{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:16px}.g3 .f{background:var(--bg)}
.days{display:grid;grid-template-columns:repeat(auto-fill,minmax(40px,1fr));gap:6px;margin-top:12px}.days button{min-height:40px;border-radius:11px;font-size:14px;font-weight:500;background:var(--bg);padding:0}.days .ok{background:var(--s5);color:#fff}.days .part{background:color-mix(in srgb,var(--s5) 28%,var(--bg))}.days :disabled{background:none;color:var(--mut)}.days [aria-current]{outline:2px solid var(--ink)}`;
  document.head.append(css);
  const el = (h, id) => { const d = document.createElement("div"); d.id = id; d.innerHTML = h; d.hidden = true; return d; };
  $("avg").parentNode.before(el(`<div class="tip" id="hTip" hidden></div><div id="hIn"><div class="hp"><span class="big" id="hC"></span><span><b id="hS" style="color:var(--s5)"></b><button class="pill" id="hF" style="margin-left:10px" aria-controls="hL"></button></span></div><div class="seg8" id="hBar"></div><p class="mut" id="hG"></p><div id="hL"><div class="hs" id="hA"></div><div class="hs" id="hB"></div></div></div><div style="height:28px"></div>`, "hBox"));
  $("v-trend").prepend(el(`<div class="pad wk"><div class="row"><h2 id="wT"></h2><b id="wR" style="font-size:24px"></b></div><div id="wP"></div><div class="g3" id="wF"></div><p class="mut" style="margin-top:10px">上面依打卡自動計算；這三格每週日填一次就好。</p><details><summary id="hDT"></summary><p class="mut">綠色是達標，淺色是有打卡。點一天可以查看或補登。</p><div class="days" id="hD"></div></details></div>`, "hTrend"));
  const box = el(`<h2>習慣打卡表</h2><p id="hConn"></p><button class="pill" id="hRe"></button>`, "hSet"); box.className = "stack2"; box.hidden = false; $("reLink").parentNode.after(box);
  const html = (id, h) => { const e = $(id); if (e._h !== h) e.innerHTML = e._h = h; }; // 內容沒變就不重畫，避免點到一半按鈕被換掉

  function habit() {
    const b = $("hBox"), T = now(), k = cur(); H.k = k; H.T = T;
    if (!H.ready || !localStorage.email || !localStorage.sheetId) return b.hidden = true;
    if (!localStorage[TKEY] || !cfg()) {
      const load = localStorage[TKEY] && !H.err; b.hidden = false; $("hIn").hidden = true; $("hTip").hidden = false;
      return html("hTip", load ? `<span>${token() ? "正在讀取打卡表…" : "登入後會讀取打卡表"}</span>${token() ? "" : '<div class="row"><button class="pill" data-a="go">登入 Google</button></div>'}` : `<b>連結習慣打卡表</b><span>${esc(H.err || "選一次就好。請選有「每天打卡」分頁的那一份試算表。")}</span><div class="row"><button class="pill" data-a="go">${token() ? "選擇打卡表" : "登入 Google"}</button></div>`);
    }
    const c = cfg(), no = gap(c.from, k) + 1; $("hIn").hidden = no < 1; b.hidden = no < 1 && k !== T;
    if (no < 1) { $("hTip").hidden = false; return html("hTip", `<span><b>打卡表已連結。</b>打卡從 ${md(dt(c.from))} 開始，那天起會顯示在這裡。</span>`); }
    const L = items(k), n = cnt(k), y = add(k, -1), all = gap(c.from, c.to) + 1, fresh = !H.data.days[k];
    const late = k === T && y >= c.from && H.ui.skip !== y ? items(y).filter(i => i.late && !on(y, i.h)) : [];
    $("hTip").hidden = !fresh && !late.length;
    html("hTip", (fresh ? `<span>試算表還沒有 ${md(dt(k))} 這一列。<b>第一次打勾時會自動新增</b>，公式也會一起帶下去。</span>` : "") + (late.length ? `<span>昨晚的這幾項做到了嗎？</span><div class="row">${late.map(i => `<button class="pill" data-y="${esc(i.h)}">✓ ${esc(i.name)}</button>`).join("")}<button class="link mut" data-y="">沒有</button></div>` : ""));
    html("hC", `${n}<span style="font-size:20px;font-weight:500;color:var(--mut)"> / ${L.length}</span>`); $("hS").textContent = good(k) ? "達標" : anc(k) ? "★ 守住" : "";
    $("hF").textContent = H.ui.fold ? "展開" : "收合"; $("hF").setAttribute("aria-expanded", !H.ui.fold); $("hL").hidden = !!H.ui.fold;
    html("hBar", L.map((_, i) => `<i class="${i < n ? "on" : ""}"></i>`).join(""));
    $("hG").textContent = (k > c.to ? `第 ${no} 天，${all} 天挑戰已結束。` : `第 ${no} 天，共 ${all} 天。`) + (no <= c.easy ? `前 ${c.easy} 天只要 ${c.items.filter(i => i.star).length} 個 ★ 都完成就達標` : `做到 ${c.need} 項就達標`);
    const row = i => `<button class="hb" role="checkbox" data-h="${esc(i.h)}" aria-checked="${on(k, i.h)}"><i>✓</i><span><b>${esc(i.name)}</b>${i.tip ? `<span class="mut">${esc(i.tip)}</span>` : ""}</span></button>`;
    html("hA", "<h2>★ 低電量錨點</h2>" + L.filter(i => i.star).map(row).join("")); html("hB", "<h2>其他習慣</h2>" + L.filter(i => !i.star).map(row).join(""));
  }
  function weekBox() {
    const c = cfg(), k = cur() < c.from ? c.from : cur(), [a, e] = week(k), D = []; for (let x = a; x <= e; x = add(x, 1)) D.push(x);
    const by = s => c.items.find(i => i.stat === s), sum = f => D.filter(f).length, set = (i, x) => i && i.hints[wd(x)] !== NO, en = by("英文"), dev = by("全端"), mv = by("運動"), P = [];
    if (en) P.push(["英文（天）", sum(x => set(en, x) && on(x, en.h)), sum(x => set(en, x))]);
    if (dev) P.push(["全端（小時）", +wval(a, "hours") || 0, sum(x => set(dev, x)) * c.hours]);
    if (mv) P.push(["運動（次）", sum(x => wd(x) !== 4 && on(x, mv.h)), Math.min(c.moves, sum(x => wd(x) !== 4))], ["週四恢復（次）", sum(x => wd(x) === 4 && on(x, mv.h)), sum(x => wd(x) === 4)]);
    const G = P.filter(p => p[2] > 0); H.w = a;
    $("wT").textContent = `${k > c.to ? "本週" : "第 " + (gap(mon(c.from), mon(k)) / 7 + 1) + " 週"}（${md(dt(a))}–${md(dt(e))}）`; $("wR").textContent = G.length ? Math.round(G.reduce((s, [, x, g]) => s + Math.min(1, x / g), 0) / G.length * 100) + "%" : "";
    html("wP", G.map(([l, x, g]) => `<div class="pg"><div><span>${l}</span><span>${x} / ${g}</span></div><u><i style="--w:${Math.min(1, x / g) * 100}%"></i></u></div>`).join(""));
    html("wF", WF.map(([f, l]) => `<label><span class="lab mut">${l}</span><input class="f" data-f="${f}" data-a="${a}" inputmode="decimal" placeholder="0"></label>`).join(""));
    for (const i of $("wF").querySelectorAll("input")) if (i !== document.activeElement) i.value = wval(a, i.dataset.f); // 只更新數字，不重建輸入格
  }
  function trendBox() {
    const T = now(), ok = H.ready && cfg() && localStorage[TKEY] && T >= cfg().from; $("hTrend").hidden = !ok; if (!ok) return; weekBox();
    const c = cfg(), k = cur(), all = gap(c.from, c.to) + 1, last = Math.max(all, gap(c.from, T) + 1); $("hDT").textContent = all + " 天";
    html("hD", Array.from({ length: last }, (_, i) => { const x = add(c.from, i); return `<button data-d="${x}" ${x > T ? "disabled" : ""} ${x === k ? 'aria-current="date"' : ""} class="${good(x) ? "ok" : cnt(x) ? "part" : ""}" aria-label="第 ${i + 1} 天 ${md(dt(x))}">${i + 1}</button>`; }).join(""));
  }
  function setBox() {
    const has = localStorage[TKEY]; $("hConn").textContent = H.err || (has ? "已連結" + (pending() ? `，${pending()} 項待同步` : "") : "還沒連結"); $("hRe").textContent = has ? "改選另一份打卡表" : "選擇打卡表"; $("hRe").disabled = !localStorage.email;
  }
  const refresh = () => { ({ today: habit, trend: trendBox, set: setBox })[S.tab]?.(); status(); };
  const choose = () => { if (localStorage[TKEY] && pending()) return toast("請先同步完再換打卡表"); if (!token()) return signIn(false); sessionStorage.hbPick = localStorage.sheetId || ""; pick("sheet"); };

  // ===== 操作 =====
  $("hBox").onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.a === "go") return choose();
    if (b.id === "hF") { H.ui.fold = H.ui.fold ? 0 : 1; keep("hu", H.ui); return habit(); }
    if ("y" in b.dataset) { const y = add(H.k, -1); if (b.dataset.y) change("d", y, b.dataset.y, true); else { H.ui.skip = y; keep("hu", H.ui); } return habit(); }
    if ("h" in b.dataset) { const h = b.dataset.h, i = [...$("hL").querySelectorAll("[data-h]")].indexOf(b); change("d", H.k, h, !on(H.k, h)); habit(); $("hL").querySelectorAll("[data-h]")[i]?.focus({ preventScroll: true }); }
  };
  $("hD").onclick = e => { const b = e.target.closest("[data-d]"); if (b && !b.disabled) { S.day = gap(b.dataset.d, now()); S.tab = "today"; $("main").scrollTop = 0; show(); } };
  $("wF").onchange = e => { const { f, a } = e.target.dataset, x = parseFloat(e.target.value.replace(",", ".")); change("w", a, f, x >= 0 ? x : ""); weekBox(); };
  $("hRe").onclick = choose;
  const out = $("out").onclick; $("out").onclick = e => { if (pending() && !confirm(`還有 ${pending()} 項打卡沒同步，登出後會不見。確定要登出嗎？`)) return; return Promise.resolve(out(e)).then(() => { if (!localStorage.email) { clearTimeout(H.wait); delete localStorage[TKEY]; } }); };
  document.addEventListener("visibilitychange", () => { if (document.hidden || !H.ready) return; if (H.T && H.T !== now()) show(); if (token() && Date.now() - (H.at || 0) > 3e5) { H.at = Date.now(); hsync(); } });

  // ===== 接到主程式 =====
  const a = { today, trend, set, status, sync };
  today = () => { a.today(); habit(); }; trend = () => { a.trend(); trendBox(); }; set = () => { a.set(); setBox(); };
  sync = async () => { await a.sync(); await hsync(); };
  status = () => { a.status(); const n = pending(); if (busy || notice || ops.length) return; if (H.busy) $("sync").textContent = "同步中…"; else if (H.err && localStorage[TKEY]) $("sync").textContent = H.err; else if (n) $("sync").textContent = `${n} 項打卡待同步，點這裡同步`; };

  if ("hbPick" in sessionStorage) { // 剛從檔案選擇頁回來：新選的是打卡表，飲食那一份換回來
    const old = sessionStorage.hbPick, got = localStorage.sheetId || ""; delete sessionStorage.hbPick;
    if (got !== old) { localStorage[TKEY] = got; if (old) localStorage.sheetId = old; else delete localStorage.sheetId; }
  }
  if (!localStorage.email) delete localStorage[TKEY];
  if (token()) delete sessionStorage.hbNo; else if (notice) sessionStorage.hbNo = 1; // 自動登入沒成功就不要一直跳轉
  let back = 0; try { back = JSON.parse(sessionStorage.hbView || "0"); } catch {} delete sessionStorage.hbView;
  if (back) { S.day = Math.max(0, gap(back.k, now())); S.tab = back.tab; }
  H.load = (async () => {
    const g = k => idb("kv", "readonly", s => s.get(k)); [H.data, H.q, H.ui] = [await g("hb") || null, await g("hq") || H.q, await g("hu") || {}];
    H.ready = 1; refresh(); if (back) requestAnimationFrame(() => { $("main").scrollTop = back.y; });
  })();
};
