/* assets/pages/plus1.js
   au +1 collection（CSV風5段ヘッダ）
   - 既定5商材はCSV固定列
   - 追加商材は「商品マスタ(products)」の +1表示(0/1) で列増減（販売数/付帯率）
   - 付帯率列のみトグルで表示ON/OFF（達成率は対象外）
*/
(function(){
  "use strict";

  const { esc, mulberry32 } = window.Utils;
  const { LS, loadJSON, saveJSON } = window.Storage;
  const { notice } = window.UI;

  const LS_PLUS1_SHOW_ATTACH = "posdemo.plus1.showAttachRateCols";

  // CSV既定（固定）5商材
  const BUILTIN_PRODUCTS = [
    { baseKey:"norton",       label:"ノートン" },
    { baseKey:"smart_watch", label:"Smart watch" },
    { baseKey:"smart_tv",    label:"Smart TV" },
    { baseKey:"smart_ring",  label:"Smart Ring" },
    { baseKey:"smart_bathmat", label:"スマートバスマット" },
  ];

  // ---------------------------
  // helpers
  // ---------------------------
  const escBR = (s)=> esc(String(s ?? "")).replace(/\n/g, "<br>");

  // 32-bit FNV-1a
  function fnv1a32(str){
    let h = 0x811c9dc5;
    const s = String(str || "");
    for(let i=0;i<s.length;i++){
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0);
  }

  function yen(n){
    const v = Math.round(Number(n) || 0);
    return (isFinite(v) ? v : 0).toLocaleString("ja-JP"); // ※通貨記号なし（ランキング側の数値パース互換）
  }
  function int(n){
    const v = Math.round(Number(n) || 0);
    return String(isFinite(v) ? v : 0);
  }
  function pct(n){
    const v = Math.round(Number(n) || 0);
    return String(isFinite(v) ? v : 0) + "%";
  }
  function pct1(n){
    const v = Number(n);
    if(!isFinite(v)) return "0%";
    return (Math.round(v*10)/10).toFixed(1).replace(/\.0$/, "") + "%";
  }

  const safeCode = (code) => String(code ?? "").trim().replace(/[^A-Za-z0-9_]/g, "_");

  // 店舗名：略称優先（未登録は stores.store_name）
  function storeDisplayName(masters, store_code){
    const code = String(store_code || "").trim();
    const a = (masters.store_alias || []).find(x => String(x.store_code||"").trim() === code);
    const shortName = String(a?.store_short_name || "").trim();
    if(shortName) return shortName;
    const st = (masters.stores || []).find(s => String(s.store_code||"").trim() === code);
    return String(st?.store_name || code);
  }

  // 商品マスタから「+1表示=1/true」だけを抽出（CSV既定5商材は除外）
  function getExtraProducts(masters){
    const products = (masters?.products || []);

    const reserved = new Set(
      BUILTIN_PRODUCTS.flatMap(p => {
        const a = String(p.baseKey).toLowerCase();
        const b = String(p.label).toLowerCase();
        return [a,b];
      })
    );

    const picked = products
      .map(p => ({
        product_code: String(p?.product_code ?? p?.["商品コード"] ?? "").trim(),
        product_name: String(p?.product_name ?? p?.["商品名"] ?? "").trim(),
        plus1_show: String(p?.plus1_show ?? p?.["+1表示"] ?? p?.["＋1表示"] ?? "").trim(),
      }))
      .filter(p => p.product_code || p.product_name)
      .filter(p => {
        const v = p.plus1_show.toLowerCase();
        return v === "1" || v === "true";
      })
      .filter(p => {
        // 既定5商材は重複表示させない
        const c = String(p.product_code||"").toLowerCase();
        const n = String(p.product_name||"").toLowerCase();
        if(reserved.has(c) || reserved.has(n)) return false;
        return true;
      });

    // 安定順（商品コード→商品名）
    picked.sort((a,b)=> (a.product_code.localeCompare(b.product_code,"ja") || a.product_name.localeCompare(b.product_name,"ja")));

    // safeCode 重複回避
    const used = new Map();
    return picked.map(p => {
      const base = safeCode(p.product_code || p.product_name || "X") || "X";
      const n = (used.get(base) || 0) + 1;
      used.set(base, n);
      const code = n === 1 ? base : `${base}_${n}`;
      return { ...p, _safe: code, _label: (p.product_name || p.product_code || code) };
    });
  }

  // ---------------------------
  // Columns: 固定 +（既定5商材）+（追加商材）+ 総数
  // ---------------------------
  const PRE_KEYS = [
    "row_no",
    "store_code",
    "store_name",
    "staff_name",

    "sales_target_amt",
    "sales_amt",
    "sales_achv_rate",

    "gp_target_amt",
    "gp_amt",
    "gp_achv_rate",

    "souhan_unit_price",
    "souhan_attach_rate",
  ];

  const TOTAL_KEYS = ["sp_souhan", "onecolle_qty"];

  function buildCols(extraProducts){
    const cols = [];
    let idx = 0;

    for(const key of PRE_KEYS){
      cols.push({ idx: idx++, key });
    }

    // built-in
    for(const p of BUILTIN_PRODUCTS){
      cols.push({ idx: idx++, key: `${p.baseKey}_qty`, meta:{ label:p.label, kind:"qty" } });
      cols.push({ idx: idx++, key: `${p.baseKey}_attach_rate`, meta:{ label:p.label, kind:"rate" } });
    }

    // extra
    for(const p of extraProducts){
      cols.push({ idx: idx++, key: `p_${p._safe}_qty`, meta:{ label:p._label, kind:"qty" } });
      cols.push({ idx: idx++, key: `p_${p._safe}_attach_rate`, meta:{ label:p._label, kind:"rate" } });
    }

    for(const key of TOTAL_KEYS){
      cols.push({ idx: idx++, key });
    }

    return cols;
  }

  function computeAttachRateIdxs(cols){
    // sales/gp の達成率は対象外。付帯率（souhan_attach_rate + *_attach_rate）のみ。
    return cols
      .filter(c => c.key === "souhan_attach_rate" || c.key.endsWith("_attach_rate"))
      .map(c => c.idx);
  }

  // ---------------------------
  // 5段ヘッダ（CSV風）
  //  - 追加商材は「強化商材」内に差し込み（既定5商材の後ろ）
  // ---------------------------
  function buildHeaderRows(extraProducts, totalCols){
    const h0 = Array(totalCols).fill("");
    h0[1] = "au +1 collection";
    h0[4] = "金額は全て税抜";

    const h1 = Array(totalCols).fill("");

    const h2 = Array(totalCols).fill("");
    h2[1] = "au＋１collection";
    h2[12] = "強化商材";
    const totalStart = totalCols - 2;
    h2[totalStart] = "総数";

    const h3 = Array(totalCols).fill("");
    // 強化商材（既定5商材 + 追加商材）
    let prodStart = 12;
    for(const b of BUILTIN_PRODUCTS){
      h3[prodStart] = b.label;
      prodStart += 2;
    }
    for(const p of extraProducts){
      h3[prodStart] = p._label;
      prodStart += 2;
    }
    h3[totalStart] = "SP総販";
    h3[totalStart+1] = "ワンコレ販売個数";

    const h4 = Array(totalCols).fill("");
    h4[1]  = "ショップコード";
    h4[2]  = "ショップ名";
    h4[3]  = "スタッフ名";
    h4[4]  = "販売目標金額";
    h4[5]  = "販売金額";
    h4[6]  = "販売目標達成率";
    h4[7]  = "粗利目標金額";
    h4[8]  = "粗利金額";
    h4[9]  = "粗利目標達成率";
    h4[10] = "総販単価";
    h4[11] = "総販付帯率";

    // 販売数 / 付帯率
    let leafStart = 12;
    const pairs = BUILTIN_PRODUCTS.length + extraProducts.length;
    for(let i=0;i<pairs;i++){
      h4[leafStart] = "販売数";
      h4[leafStart+1] = "付帯率";
      leafStart += 2;
    }

    // totals の葉は空（CSVに合わせる）
    h4[totalStart] = "";
    h4[totalStart+1] = "";

    return [h0,h1,h2,h3,h4];
  }

  // ---------------------------
  // thead renderer (空セルは結合扱い)
  // ---------------------------
  function buildThead(headerRows, visibleIdxs){
    const R = headerRows.length;
    const C = headerRows[0].length;
    const visible = new Set(visibleIdxs);

    const skip = Array.from({length:R}, ()=>Array(C).fill(false));

    let out = "<thead>";
    for(let r=0;r<R;r++){
      const tr = [];
      let c = 0;

      while(c < C){
        if(!visible.has(c) || skip[r][c]){ c++; continue; }

        const label = String(headerRows[r][c] ?? "");

        // 右方向：次の「非空」まで（可視列だけで計算）
        let end = c;
        for(let cc=c+1; cc<C; cc++){
          if(!visible.has(cc)) continue;
          if(String(headerRows[r][cc] ?? "") !== "") break;
          end = cc;
        }

        const cols = [];
        for(let cc=c; cc<=end; cc++){
          if(visible.has(cc) && !skip[r][cc]) cols.push(cc);
        }
        const colspan = cols.length;
        if(colspan === 0){ c = end + 1; continue; }

        // 下方向：labelが非空の時のみ、下が空なら rowspan を伸ばす
        let rowspan = 1;
        if(label.trim() !== ""){
          let rr = r+1;
          while(rr < R){
            const ok = cols.every(col => String(headerRows[rr][col] ?? "") === "" && !skip[rr][col]);
            if(!ok) break;
            rowspan++;
            rr++;
          }
        }

        if(rowspan > 1){
          for(let rr=r+1; rr<r+rowspan; rr++){
            for(const col of cols) skip[rr][col] = true;
          }
        }

        const attrs = [];
        if(colspan > 1) attrs.push(`colspan="${colspan}"`);
        if(rowspan > 1) attrs.push(`rowspan="${rowspan}"`);

        const text = label.trim() ? escBR(label) : "&nbsp;";
        tr.push(`<th ${attrs.join(" ")}>${text}</th>`);

        c = end + 1;
      }

      if(tr.length) out += `<tr>${tr.join("")}</tr>`;
    }

    out += "</thead>";
    return out;
  }

  // ---------------------------
  // Filter stores
  // ---------------------------
  function filterStores(masters, f){
    const stores = masters?.stores || [];
    const kw = String(f?.keyword ?? "").trim().toLowerCase();

    const gPick = (s)=> String((s.group ?? s.group_code ?? "")).trim();
    const lPick = (s)=> String(s.leader_emp_id ?? "").trim();
    const cPick = (s)=> String(s.store_code ?? "").trim();

    return stores.filter(s => {
      const g = gPick(s);
      const l = lPick(s);
      const c = cPick(s);

      if(f.group !== "ALL" && g !== String(f.group)) return false;
      if(f.leader_emp_id !== "ALL" && l !== String(f.leader_emp_id)) return false;
      if(f.store_code !== "ALL" && c !== String(f.store_code)) return false;

      if(kw){
        const disp = storeDisplayName(masters, c).toLowerCase();
        const full = String(s.store_name||"").toLowerCase();
        const blob = [c, disp, full, g, l].join(" ").toLowerCase();
        if(!blob.includes(kw)) return false;
      }
      return true;
    }).sort((a,b)=> String(a.store_code||"").localeCompare(String(b.store_code||""), "ja"));
  }

  // ---------------------------
  // Data generation (stable by store + period)
  // ---------------------------
  function buildRows(masters, stores, extraProducts, f){
    const rows = [];
    const periodKey = `${String(f.start||"")}|${String(f.end||"")}`;

    for(let i=0;i<stores.length;i++){
      const s = stores[i];
      const storeCode = String(s.store_code||"").trim();
      const seed = fnv1a32(`${storeCode}|${periodKey}|plus1`);
      const rnd = mulberry32(seed);

      const sp = Math.max(1, Math.floor(rnd()*140) + 40); // SP総販（40〜179）
      const unitPrice = Math.floor((rnd()*0.8 + 0.25) * 80000); // 2万〜8万くらい
      const sales = sp * unitPrice;
      const salesTarget = Math.max(1, Math.round(sales * (rnd()*0.5 + 0.85)));
      const salesRate = (sales / salesTarget) * 100;

      const margin = rnd()*0.18 + 0.10; // 10%〜28%
      const gp = Math.round(sales * margin);
      const gpTarget = Math.max(1, Math.round(gp * (rnd()*0.5 + 0.85)));
      const gpRate = (gp / gpTarget) * 100;

      const base = {
        row_no: String(i+1),
        store_code: storeCode,
        store_name: storeDisplayName(masters, storeCode),
        staff_name: "",

        sales_target_amt: yen(salesTarget),
        sales_amt: yen(sales),
        sales_achv_rate: pct1(salesRate),

        gp_target_amt: yen(gpTarget),
        gp_amt: yen(gp),
        gp_achv_rate: pct1(gpRate),

        souhan_unit_price: yen(Math.round(sales / Math.max(1, sp))),
        souhan_attach_rate: "0%", // 後でonecolleから計算
      };

      // product qty/rate（rateは qty / sp）
      let onecolle = 0;

      // builtin
      for(let pIdx=0;pIdx<BUILTIN_PRODUCTS.length;pIdx++){
        const p = BUILTIN_PRODUCTS[pIdx];
        const rr = mulberry32(fnv1a32(`${storeCode}|${periodKey}|plus1|builtin|${p.baseKey}`));
        const qtyMax = Math.max(1, Math.floor(sp * 0.75));
        const qty = Math.floor(rr() * qtyMax);
        const rate = Math.min(120, Math.round((qty / sp) * 100));
        base[`${p.baseKey}_qty`] = int(qty);
        base[`${p.baseKey}_attach_rate`] = pct(rate);
        onecolle += qty;
      }

      // extra
      for(let pIdx=0;pIdx<extraProducts.length;pIdx++){
        const p = extraProducts[pIdx];
        const rr = mulberry32(fnv1a32(`${storeCode}|${periodKey}|plus1|extra|${p._safe}`));
        const qtyMax = Math.max(1, Math.floor(sp * 0.70));
        const qty = Math.floor(rr() * qtyMax);
        const rate = Math.min(120, Math.round((qty / sp) * 100));

        base[`p_${p._safe}_qty`] = int(qty);
        base[`p_${p._safe}_attach_rate`] = pct(rate);
        onecolle += qty;
      }

      // totals
      base.sp_souhan = int(sp);
      base.onecolle_qty = int(onecolle);
      base.souhan_attach_rate = pct(Math.min(200, Math.round((onecolle / sp) * 100)));

      rows.push(base);
    }

    return rows;
  }

  function getShowAttach(){
    return !!loadJSON(LS_PLUS1_SHOW_ATTACH, true);
  }
  function setShowAttach(on){
    saveJSON(LS_PLUS1_SHOW_ATTACH, !!on);
  }

  function render(){
    const state = window.App.getState();
    const f = state.filters;

    const masters = loadJSON(LS.masters, {});
    const stores = filterStores(masters, f);

    const extraProducts = getExtraProducts(masters);
    const cols = buildCols(extraProducts);
    const attachIdxs = new Set(computeAttachRateIdxs(cols));

    const showAttach = getShowAttach();
    const visibleIdxs = cols.map(c=>c.idx).filter(idx => showAttach ? true : !attachIdxs.has(idx));

    const headerRows = buildHeaderRows(extraProducts, cols.length);
    const thead = buildThead(headerRows, visibleIdxs);

    const visibleCols = cols.filter(c => visibleIdxs.includes(c.idx));

    const rows = buildRows(masters, stores, extraProducts, f);

    const tbody = rows.length
      ? rows.map(r => {
          const tds = visibleCols.map(c => {
            const v = r[c.key] ?? "";
            const isNum = !(c.key === "store_code" || c.key === "store_name" || c.key === "staff_name");
            return `<td class="${isNum ? "num" : ""}">${esc(String(v))}</td>`;
          }).join("");
          return `<tr>${tds}</tr>`;
        }).join("")
      : `<tr><td colspan="${visibleCols.length}" class="muted">データがありません（フィルタ条件をご確認ください）</td></tr>`;

    const foot = extraProducts.length
      ? `商品マスタ（+1表示=1）: <b>${extraProducts.length}</b>件を追加表示中`
      : `商品マスタで「+1表示=1」を設定すると、強化商材列が追加されます`;

    const html = `
      ${notice("+1達成率（モック）", [
        "CSV風ヘッダ5段を維持",
        "商品マスタ(products) の +1表示(0/1) により、強化商材（販売数/付帯率）列を増減",
        "付帯率列のみトグルで表示ON/OFF（達成率は対象外）",
      ])}

      <div class="tableWrap">
        <div class="thead">
          <div>
            <div class="tTitle">au +1 collection</div>
            <div class="muted small">期間: ${esc(f.start)} ～ ${esc(f.end)} / 対象店舗: <b>${stores.length}</b>件 / ${foot}</div>
          </div>
          <div class="tTools">
            <label class="check" style="margin:0;">
              <input type="checkbox" id="p1ShowAttach" ${showAttach ? "checked" : ""}>
              <span>付帯率を表示</span>
            </label>
            <button class="btn ghost" data-csv="tblPlus1">CSV</button>
          </div>
        </div>

        <div class="scrollX">
          <table id="tblPlus1">
            ${thead}
            <tbody>${tbody}</tbody>
          </table>
        </div>
      </div>
    `;

    const onMount = () => {
      document.getElementById("p1ShowAttach")?.addEventListener("change", (e)=>{
        setShowAttach(!!e.target.checked);
        window.App.render();
      });
    };

    return { html, onMount };
  }

  window.Pages = window.Pages || {};
  window.Pages.plus1 = { render };
})();
