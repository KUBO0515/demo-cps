(function(){
  const { esc, mulberry32 } = window.Utils;
  const { LS, loadJSON, saveJSON } = window.Storage;
  const { notice } = window.UI;

  // 付帯率列の表示ON/OFF（localStorage 永続）
  const LS_LIFE_SHOW_ATTACH = "posdemo.life.show_attach";

  // CSVの見出し構造（提供CSVに合わせて固定）
  // auPAY 配下（各カテゴリ：販売数 + 付帯率）
  const AU_CATS = [
    { key:"silver",        label:"シルバー" },
    { key:"gold",          label:"ｺﾞｰﾙﾄﾞ" },
    { key:"rankup",        label:"ランクアップ" },
    { key:"family",        label:"家族カード" },
    { key:"jibun",         label:"じぶん銀行" },
    { key:"denki",         label:"でんき" },
    { key:"gas",           label:"ガス" },
    { key:"jitensya",      label:"自転車" },
    { key:"wannyann",      label:"わんにゃん" },
    { key:"ouchi",         label:"おうち安心" },
    { key:"seibo",         label:"生保トス" },
    { key:"shopsup_shot",  label:"店サポ(ショット)" },
    { key:"shopsup_fixed", label:"店サポ(定額)" },
  ];

  // CSV末尾の「HS総販」（この列は付帯率なしで扱う）
  const HS_TOTAL = { key:"hs_total", label:"HS総販" };

  // 文字列→安定ハッシュ（ダミー値の再現性用）
  function hashStr(s){
    const str = String(s || "");
    let h = 2166136261;
    for(let i=0;i<str.length;i++){
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0);
  }

  // 店舗名は「店舗名称略称マスタ」優先
  function storeDisplayName(store_code, masters){
    const code = String(store_code || "");
    const alias = (masters.store_alias || []).find(a => String(a.store_code||"") === code);
    const shortName = alias && String(alias.store_short_name||"").trim();
    if(shortName) return shortName;

    const st = (masters.stores || []).find(s => String(s.store_code||"") === code);
    return st ? (st.store_name || code) : code;
  }

  function storeFullName(store_code, masters){
    const code = String(store_code || "");
    const st = (masters.stores || []).find(s => String(s.store_code||"") === code);
    return st ? (st.store_name || code) : code;
  }

  function filterStores(masters, f){
    const stores = masters.stores || [];
    const kw = String(f.keyword||"").trim().toLowerCase();

    return stores.filter(s=>{
      const group = String(s.group||"").trim();
      const leaderId = String(s.leader_emp_id||"").trim();
      const code = String(s.store_code||"").trim();
      const disp = storeDisplayName(code, masters);
      const full = storeFullName(code, masters);

      if(f.group !== "ALL" && group !== String(f.group)) return false;
      if(f.leader_emp_id !== "ALL" && leaderId !== String(f.leader_emp_id)) return false;
      if(f.store_code !== "ALL" && code !== String(f.store_code)) return false;

      if(kw){
        const hit =
          code.toLowerCase().includes(kw) ||
          String(disp||"").toLowerCase().includes(kw) ||
          String(full||"").toLowerCase().includes(kw) ||
          group.toLowerCase().includes(kw) ||
          leaderId.toLowerCase().includes(kw);
        if(!hit) return false;
      }
      return true;
    }).sort((a,b)=>
      String(a.group||"").localeCompare(String(b.group||""), "ja") ||
      String(a.leader_emp_id||"").localeCompare(String(b.leader_emp_id||""), "ja") ||
      String(a.store_name||"").localeCompare(String(b.store_name||""), "ja") ||
      String(a.store_code||"").localeCompare(String(b.store_code||""), "ja")
    );
  }

  // ダミー行生成（店舗ごと）※ Perf未導入時のフォールバック
  function buildRowsDummy(masters, stores, f){
    const rows = [];
    const periodKey = `${String(f.start||"")}|${String(f.end||"")}`;

    for(let i=0;i<stores.length;i++){
      const s = stores[i];
      const code = String(s.store_code||"");
      const baseSeed = (hashStr(`${code}|${periodKey}|life`) + 101) >>> 0;

      let hsSum = 0;
      const row = {
        no: i + 1,
        store_code: code,
        store_name: storeDisplayName(code, masters),
        staff_name: ""
      };

      for(let c=0;c<AU_CATS.length;c++){
        const cat = AU_CATS[c];
        const rnd = mulberry32((baseSeed + c * 997) >>> 0);

        const qty = Math.floor(rnd()*18); // 0〜17
        const rate = Math.round((5 + rnd()*75) * 10) / 10; // 5.0〜80.0

        row[`${cat.key}_qty`] = qty;
        row[`${cat.key}_rate`] = rate;
        hsSum += qty;
      }

      row[`${HS_TOTAL.key}_qty`] = hsSum;
      rows.push(row);
    }
    return rows;
  }

  // Perf 参照（店舗集計）※ 整合版
  function buildRowsFromPerf(masters, stores, f){
    const Perf = window.Storage?.Perf;
    if(!Perf || typeof Perf.buildAgg !== "function"){
      return null;
    }

    const perf = Perf.buildAgg(masters, f);
    const rows = [];

    for(let i=0;i<stores.length;i++){
      const s = stores[i];
      const code = String(s.store_code||"");
      const agg = perf?.storeAgg?.[code];

      if(!agg || !agg.life){
        // データ欠損店舗はダミーに落とす
        rows.push(...buildRowsDummy(masters, [s], f).map(r => ({...r, no:i+1})));
        continue;
      }

      // 分母は「SP総販」優先（ユーザー指定: 2）
      const denom = Number(agg.plus1?.sp_souhan ?? agg.phones ?? 0);

      const row = {
        no: i + 1,
        store_code: code,
        store_name: storeDisplayName(code, masters),
        staff_name: ""
      };

      let hsSum = 0;

      for(const cat of AU_CATS){
        const qty = Number(agg.life?.cat_qty?.[cat.key] ?? 0);
        // cat_rate があればそれを使い、無ければ qty/denom で算出
        const rateRaw = (agg.life?.cat_rate && agg.life.cat_rate[cat.key] != null)
          ? Number(agg.life.cat_rate[cat.key])
          : (denom ? (qty / denom * 100) : 0);

        const rate = Math.round(rateRaw * 10) / 10;

        row[`${cat.key}_qty`] = Math.round(qty);
        row[`${cat.key}_rate`] = rate;
        hsSum += Math.round(qty);
      }

      // HS総販（付帯率なし）
      const hsTotal = (agg.life?.hs_total_qty != null) ? Number(agg.life.hs_total_qty) : hsSum;
      row[`${HS_TOTAL.key}_qty`] = Math.round(hsTotal);

      rows.push(row);
    }

    return rows;
  }

  function buildRows(masters, stores, f){
    const perfRows = buildRowsFromPerf(masters, stores, f);
    if(perfRows) return perfRows;
    return buildRowsDummy(masters, stores, f);
  }

  function render(){
    const state = window.App.getState();
    const masters = loadJSON(LS.masters, {});
    const f = state.filters;

    const showAttach = !!loadJSON(LS_LIFE_SHOW_ATTACH, true);

    const storesFiltered = filterStores(masters, f);
    const rows = buildRows(masters, storesFiltered, f);

    const auSpan = AU_CATS.length * (showAttach ? 2 : 1); // auPAY配下の列数

    // table head
    const thead = `
      <thead>
        <tr>
          <th rowspan="3"> </th>
          <th rowspan="3">ショップコード</th>
          <th rowspan="3">ショップ名</th>
          <th rowspan="3">スタッフ名</th>
          <th colspan="${auSpan}">auPAY</th>
          <th colspan="1">${esc(HS_TOTAL.label)}</th>
        </tr>
        <tr>
          ${AU_CATS.map(cat=>`
            <th colspan="${showAttach ? 2 : 1}">${esc(cat.label)}</th>
          `).join("")}
          <th rowspan="2">販売数</th>
        </tr>
        <tr>
          ${AU_CATS.map(()=>`
            <th>販売数</th>
            ${showAttach ? `<th>付帯率</th>` : ``}
          `).join("")}
        </tr>
      </thead>
    `;

    // table body
    const tbody = `
      <tbody>
        ${
          rows.length
            ? rows.map(r=>{
                const tds = [];

                tds.push(`<td class="num">${esc(r.no)}</td>`);
                tds.push(`<td>${esc(r.store_code)}</td>`);
                tds.push(`<td>${esc(r.store_name)}</td>`);
                tds.push(`<td>${esc(r.staff_name || "")}</td>`);

                for(const cat of AU_CATS){
                  const q = r[`${cat.key}_qty`];
                  const rate = r[`${cat.key}_rate`];
                  tds.push(`<td class="num">${esc(q)}</td>`);
                  if(showAttach){
                    tds.push(`<td class="num">${esc(rate)}%</td>`);
                  }
                }

                tds.push(`<td class="num">${esc(r[`${HS_TOTAL.key}_qty`])}</td>`);

                return `<tr>${tds.join("")}</tr>`;
              }).join("")
            : `<tr><td colspan="${4 + auSpan + 1}" class="muted">データがありません（フィルタ条件を確認）</td></tr>`
        }
      </tbody>
    `;

    const html = `
      ${notice("ライフデザイン集計（モック）", [
        "列構成は提供CSV準拠（見出し3段）",
        "数値は「個人→店舗集計」の整合データ（Perfがある場合）／無い場合は安定ダミー",
        "付帯率列のみトグルで表示ON/OFF可能（状態はlocalStorageに保存）",
        "付帯率の分母は SP総販（+1のSP総販）を優先して算出",
      ])}

      <div class="tableWrap">
        <div class="thead">
          <div>
            <div class="tTitle">ライフデザイン集計</div>
            <div class="muted small">期間: ${esc(f.start)} ～ ${esc(f.end)} / 対象店舗: <b>${storesFiltered.length}</b>件</div>
          </div>
          <div class="tTools">
            <label class="check" style="margin:0;">
              <input type="checkbox" id="lifeShowAttach" ${showAttach ? "checked" : ""}>
              <span>付帯率を表示</span>
            </label>
            <button class="btn ghost" data-csv="tblLife">CSV</button>
          </div>
        </div>

        <div class="scrollX">
          <table id="tblLife">
            ${thead}
            ${tbody}
          </table>
        </div>
      </div>
    `;

    const onMount = () => {
      document.getElementById("lifeShowAttach")?.addEventListener("change", (e)=>{
        const v = !!e.target.checked;
        saveJSON(LS_LIFE_SHOW_ATTACH, v);
        window.App.render();
      });
    };

    return { html, onMount };
  }

  window.Pages = window.Pages || {};
  window.Pages.life = { render };
})();
