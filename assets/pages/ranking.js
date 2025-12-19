(function(){
  const { esc } = window.Utils;
  const { LS, loadJSON, Perf } = window.Storage;
  const { notice } = window.UI;

  const LS_RANK_PAGE   = "posmock.ranking.page";
  const LS_RANK_METRIC = "posmock.ranking.metric";
  const LS_RANK_TOPN   = "posmock.ranking.topN";

  const norm = (v)=>String(v??"").trim();

  const fmtNum = (v)=>{
    const n = Number(v);
    if(!Number.isFinite(n)) return "0";
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  };
  const fmtYen = (v)=> "¥" + fmtNum(v);
  const fmtPct = (v, d=1)=>{
    const n = Number(v);
    if(!Number.isFinite(n)) return "0%";
    const p = Math.round(n * Math.pow(10,d)) / Math.pow(10,d);
    return p.toFixed(d) + "%";
  };

  function getSetting(k, fallback){
    const v = localStorage.getItem(k);
    if(v == null || v === "") return fallback;
    return v;
  }
  function setSetting(k, v){
    localStorage.setItem(k, String(v));
  }

  // =========================
  // 日本語ラベル定義
  // =========================

  // 総販（souhan.js の LEAF をそのまま反映：4〜46）
  const SOUHAN_LEAF_LABELS = {
    4:"新規 端末", 5:"新規 SIM", 6:"MNP 端末", 7:"MNP SIM",
    8:"新規 端末", 9:"新規 SIM", 10:"MNP 端末", 11:"MNP SIM",
    12:"新規 小計", 13:"MNP 小計", 14:"新規+MNP 合計",
    15:"マモ", 16:"TAB", 17:"DATA", 18:"WiMAX", 19:"法人(HS)", 20:"法人(HS以外)",
    21:"新規 総計",
    22:"機変 端末", 23:"機変 SIM", 24:"機変 端末", 25:"機変 SIM", 26:"機変 合計",
    27:"マモ", 28:"TAB", 29:"DATA", 30:"WiMAX", 31:"法人(HS)", 32:"法人(HS以外)",
    33:"機変 総計",
    34:"アップ セル端末", 35:"アップ セルSIM", 36:"ダウン セル端末", 37:"ダウン セルSIM",
    38:"法人 グループ内移行合計", 39:"グループ内移行 合計",
    40:"端末単体",
    41:"総販計",
    42:"KPI 新規MNP端末 構成比",
    43:"KPI 新規端末 構成比",
    44:"KPI MNP端末 構成比",
    45:"KPI MNP 構成比",
    46:"KPI au回線 構成比",
  };

  // ライフ（life.js の AU_CATS / HS_TOTAL）
  const LIFE_LABELS = {
    silver: "シルバー",
    gold: "ｺﾞｰﾙﾄﾞ",
    rankup: "ランクアップ",
    family: "家族カード",
    jibun: "じぶん銀行",
    denki: "でんき",
    gas: "ガス",
    jitensya: "自転車",
    wannyann: "わんにゃん",
    ouchi: "おうち安心",
    seibo: "生保トス",
    shopsup_shot: "店サポ(ショット)",
    shopsup_fixed: "店サポ(定額)",
    hs_total: "HS総販",
  };
  const LIFE_ORDER = [
    "silver","gold","rankup","family","jibun","denki","gas","jitensya","wannyann","ouchi","seibo","shopsup_shot","shopsup_fixed"
  ];

  // +1（plus1.js の表示名に合わせる）
  const PLUS1_METRIC_LABELS = {
    sales_target_amt: "販売目標金額",
    sales_amt: "販売金額",
    sales_achv_rate: "販売目標達成率",
    gp_target_amt: "粗利目標金額",
    gp_amt: "粗利金額",
    gp_achv_rate: "粗利目標達成率",
    souhan_unit_price: "総販単価",
    souhan_attach_rate: "総販付帯率",
    sp_souhan: "SP総販",
    onecolle_qty: "ワンコレ販売個数",
  };
  const PLUS1_PRODUCT_FALLBACK = {
    norton: "ノートン",
    smart_watch: "Smart watch",
    smart_tv: "Smart TV",
    smart_ring: "Smart Ring",
    smart_bathmat: "スマートバスマット",
  };

  // NW（network.js の列意味に合わせる）
  const NETWORK_LABELS = {
    fixed_new_all: "固定新規成約ALL",
    router_all: "ルータALL",

    auh_shop_net: "auひかり 店頭成約 NET",
    auh_shop_tel: "auひかり 店頭成約 TEL",
    auh_shop_tv:  "auひかり 店頭成約 TV",
    auh_toss_net: "auひかり トスアップ成約 NET",
    auh_toss_tel: "auひかり トスアップ成約 TEL",
    auh_toss_tv:  "auひかり トスアップ成約 TV",

    com_shop_net: "コミュファ光 店頭成約(一括承諾含) NET",
    com_shop_tel: "コミュファ光 店頭成約(一括承諾含) TEL",
    com_shop_tv:  "コミュファ光 店頭成約(一括承諾含) TV",
    com_toss_net: "コミュファ光 トスアップ成約 NET",
    com_toss_tel: "コミュファ光 トスアップ成約 TEL",
    com_toss_tv:  "コミュファ光 トスアップ成約 TV",

    big_shop: "ビッグローブ光 店頭成約",
    big_toss: "ビッグローブ光 トスアップ成約",

    catv_new: "CATV 新規成約",
    catv_add: "CATV 追加成約",

    jcom_new: "J:COM光 新規成約",
    jcom_add: "J:COM光 追加成約",

    fixed_alt_new: "固定代替 新規",
    wimax_router_new: "WiMAXルーター 新規",
  };
  const NETWORK_ORDER = [
    "fixed_new_all","router_all",
    "auh_shop_net","auh_shop_tel","auh_shop_tv",
    "auh_toss_net","auh_toss_tel","auh_toss_tv",
    "com_shop_net","com_shop_tel","com_shop_tv",
    "com_toss_net","com_toss_tel","com_toss_tv",
    "big_shop","big_toss",
    "catv_new","catv_add",
    "jcom_new","jcom_add",
    "fixed_alt_new","wimax_router_new",
  ];

  // 値引き（最低限）
  const DISCOUNT_LABELS = {
    discount_amt: "値引き金額合計",
    discount_cnt: "値引き件数",
  };

  function plus1ProductLabel(masters, code){
    const c = norm(code);
    if(!c) return "";
    if(PLUS1_PRODUCT_FALLBACK[c]) return PLUS1_PRODUCT_FALLBACK[c];

    const products = masters?.products || [];
    const hit = products.find(p => norm(p.product_code ?? p["商品コード"]) === c);
    const nm = norm(hit?.product_name ?? hit?.["商品名"]);
    return nm || c;
  }

  // =========================
  // 指標定義（ページ別）
  // =========================
  function buildMetricDefs(pageId, perf, masters){
    if(pageId === "souhan"){
      const defs = [];
      for(let k=4;k<=46;k++){
        const label = SOUHAN_LEAF_LABELS[k] || `列(${k})`;
        defs.push({ id:`souhan:${k}`, label });
      }
      return defs;
    }

    if(pageId === "life"){
      const defs = [];
      const keys = (Perf && Perf.LIFE_KEYS && Perf.LIFE_KEYS.length) ? Perf.LIFE_KEYS : LIFE_ORDER;

      for(const key of keys){
        const jp = LIFE_LABELS[key] || key;
        defs.push({ id:`life_qty:${key}`,  label:`${jp} 販売数` });
        defs.push({ id:`life_rate:${key}`, label:`${jp} 付帯率` });
      }

      // HS総販（付帯率なし：販売数のみ）
      defs.push({ id:"life_qty:hs_total", label:`${LIFE_LABELS.hs_total} 販売数` });
      return defs;
    }

    if(pageId === "plus1"){
      const defs = [
        { id:"plus1:sales_target_amt",  label: PLUS1_METRIC_LABELS.sales_target_amt },
        { id:"plus1:sales_amt",         label: PLUS1_METRIC_LABELS.sales_amt },
        { id:"plus1:sales_achv_rate",   label: PLUS1_METRIC_LABELS.sales_achv_rate },
        { id:"plus1:gp_target_amt",     label: PLUS1_METRIC_LABELS.gp_target_amt },
        { id:"plus1:gp_amt",            label: PLUS1_METRIC_LABELS.gp_amt },
        { id:"plus1:gp_achv_rate",      label: PLUS1_METRIC_LABELS.gp_achv_rate },
        { id:"plus1:souhan_unit_price", label: PLUS1_METRIC_LABELS.souhan_unit_price },
        { id:"plus1:souhan_attach_rate",label: PLUS1_METRIC_LABELS.souhan_attach_rate },
        { id:"plus1:sp_souhan",         label: PLUS1_METRIC_LABELS.sp_souhan },
        { id:"plus1:onecolle_qty",      label: PLUS1_METRIC_LABELS.onecolle_qty },
      ];

      const prods = (perf && Array.isArray(perf.products)) ? perf.products : [];
      for(const p of prods){
        const code = norm(p.product_code);
        if(!code) continue;
        const jp = plus1ProductLabel(masters, code);
        defs.push({ id:`plus1_qty:${code}`,  label:`${jp} 販売数` });
        defs.push({ id:`plus1_rate:${code}`, label:`${jp} 付帯率` });
      }
      return defs;
    }

    if(pageId === "network"){
      const defs = [];

      // Perf.NETWORK_KEYS がある場合はそれ優先、無ければ CSV順
      const keys = (Perf && Perf.NETWORK_KEYS && Perf.NETWORK_KEYS.length) ? Perf.NETWORK_KEYS : NETWORK_ORDER;

      // fixed_new_all / router_all が keys に含まれないケースに備え、先頭固定
      const head = ["fixed_new_all","router_all"];
      const seen = new Set();

      for(const k of head.concat(keys)){
        const key = norm(k);
        if(!key || seen.has(key)) continue;
        seen.add(key);
        defs.push({ id:`network:${key}`, label: NETWORK_LABELS[key] || key });
      }
      return defs;
    }

    // discount
    return [
      { id:"discount:discount_amt", label: DISCOUNT_LABELS.discount_amt },
      { id:"discount:discount_cnt", label: DISCOUNT_LABELS.discount_cnt },
    ];
  }

  function getMetricValue(empAggRow, metricId){
    if(!empAggRow) return 0;

    const [scope, key] = String(metricId||"").split(":");

    if(scope === "souhan"){
      const k = Number(key);
      return Number(empAggRow.souhan?.[k] ?? 0);
    }

    if(scope === "life_qty"){
      if(key === "hs_total") return Number(empAggRow.life?.hs_total_qty ?? 0);
      return Number(empAggRow.life?.cat_qty?.[key] ?? 0);
    }
    if(scope === "life_rate"){
      return Number(empAggRow.life?.cat_rate?.[key] ?? 0);
    }

    if(scope === "plus1"){
      return Number(empAggRow.plus1?.[key] ?? 0);
    }
    if(scope === "plus1_qty"){
      return Number(empAggRow.plus1?.prod_qty?.[key] ?? 0);
    }
    if(scope === "plus1_rate"){
      return Number(empAggRow.plus1?.prod_attach_rate?.[key] ?? 0);
    }

    if(scope === "network"){
      return Number(empAggRow.network?.[key] ?? 0);
    }

    if(scope === "discount"){
      return Number(empAggRow.discount?.[key] ?? 0);
    }

    return 0;
  }

  function formatByMetric(metricId, value){
    const [scope, key] = String(metricId||"").split(":");

    // ¥
    if(
      metricId === "plus1:sales_target_amt" || metricId === "plus1:sales_amt" ||
      metricId === "plus1:gp_target_amt" || metricId === "plus1:gp_amt" ||
      metricId === "plus1:souhan_unit_price" ||
      metricId === "discount:discount_amt"
    ){
      return fmtYen(value);
    }

    // %
    if(
      metricId === "plus1:sales_achv_rate" || metricId === "plus1:gp_achv_rate" ||
      metricId === "plus1:souhan_attach_rate" ||
      scope === "life_rate" || scope === "plus1_rate"
    ){
      return fmtPct(value, 1);
    }

    // 総販 KPI（42〜46）は％
    if(scope === "souhan"){
      const k = Number(key);
      if(k >= 42 && k <= 46) return fmtPct(value, 1);
    }

    return fmtNum(value);
  }

  function render(){
    const state = window.App.getState();
    const masters = loadJSON(LS.masters, {});
    const f = state.filters;

    const perf = (Perf && typeof Perf.buildAgg === "function") ? Perf.buildAgg(masters, f) : null;

    const pageId = getSetting(LS_RANK_PAGE, "plus1");
    const metricDefs = buildMetricDefs(pageId, perf, masters);

    // 保存済み指標が消えた場合（商品入替等）は先頭にフォールバック
    let metricId = getSetting(LS_RANK_METRIC, metricDefs[0]?.id || "");
    if(!metricDefs.some(d => d.id === metricId)){
      metricId = metricDefs[0]?.id || "";
      setSetting(LS_RANK_METRIC, metricId);
    }

    const topN = Math.max(1, Math.min(200, Number(getSetting(LS_RANK_TOPN, "30")) || 30));

    const defsById = new Map(metricDefs.map(d=>[d.id,d]));
    const metricLabel = defsById.get(metricId)?.label || metricId;

    const emps = perf?.employees || [];
    const rows = emps.map(e=>{
      const empId = norm(e.emp_id);
      const a = perf.empAgg?.[empId];
      const v = getMetricValue(a, metricId);
      return {
        emp_id: empId,
        emp_name: norm(e.emp_name),
        store_code: norm(e.store_code),
        store_name: perf?.storeDisplayName ? perf.storeDisplayName(norm(e.store_code)) : norm(e.store_code),
        value: v,
      };
    }).sort((a,b)=> (b.value - a.value) || a.emp_id.localeCompare(b.emp_id, "ja"));

    const sliced = rows.slice(0, topN);

    const html = `
      ${notice("個人実績ランキング（モック）", [
        "要件: 個人（従業員）単位でランキング（店舗ではない）",
        "上部: ページ → 指標 → TopN を選択",
        "左ツール（期間/グループ/リーダー/店舗/キーワード）に従って絞り込み",
        "全ページの数値は「個人×日付」を起点に生成し、店舗集計も同じ基礎データを使用（整合性あり）",
      ])}

      <div class="tableWrap">
        <div class="thead">
          <div>
            <div class="tTitle">個人ランキング</div>
            <div class="muted small">指標: <b>${esc(metricLabel)}</b> / 対象: <b>${rows.length}</b>人 / 表示: Top <b>${topN}</b> / 期間: ${esc(f.start)} ～ ${esc(f.end)}</div>
          </div>
          <div class="tTools" style="align-items:flex-end; gap:10px;">
            <div class="field" style="margin:0;">
              <label style="margin:0 0 6px 0;">ページ</label>
              <select id="rankPage">
                <option value="souhan"  ${pageId==="souhan"?"selected":""}>総販</option>
                <option value="life"    ${pageId==="life"?"selected":""}>ライフ</option>
                <option value="plus1"   ${pageId==="plus1"?"selected":""}>+1</option>
                <option value="network" ${pageId==="network"?"selected":""}>NW</option>
                <option value="discount"${pageId==="discount"?"selected":""}>値引き</option>
              </select>
            </div>

            <div class="field" style="margin:0;">
              <label style="margin:0 0 6px 0;">指標</label>
              <select id="rankMetric">
                ${metricDefs.map(d=>`<option value="${esc(d.id)}" ${d.id===metricId?"selected":""}>${esc(d.label)}</option>`).join("")}
              </select>
            </div>

            <div class="field" style="margin:0; width:110px;">
              <label style="margin:0 0 6px 0;">TopN</label>
              <input id="rankTopN" type="number" min="1" max="200" value="${esc(String(topN))}">
            </div>

            <button class="btn ghost" data-csv="tblRanking">CSV出力</button>
          </div>
        </div>

        <div class="scrollX">
          <table id="tblRanking">
            <thead>
              <tr>
                <th class="num">順位</th>
                <th>従業員ID</th>
                <th>氏名</th>
                <th>店舗コード</th>
                <th>店舗名（略称優先）</th>
                <th class="num">${esc(metricLabel)}</th>
              </tr>
            </thead>
            <tbody>
              ${
                sliced.length ? sliced.map((r, i)=>`
                  <tr>
                    <td class="num">${i+1}</td>
                    <td>${esc(r.emp_id)}</td>
                    <td>${esc(r.emp_name)}</td>
                    <td>${esc(r.store_code)}</td>
                    <td>${esc(r.store_name)}</td>
                    <td class="num">${esc(formatByMetric(metricId, r.value))}</td>
                  </tr>
                `).join("") : `<tr><td colspan="6" class="muted">該当データがありません</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    const onMount = ()=>{
      const $page = document.getElementById("rankPage");
      const $metric = document.getElementById("rankMetric");
      const $top = document.getElementById("rankTopN");

      $page?.addEventListener("change", ()=>{
        setSetting(LS_RANK_PAGE, $page.value);

        const perf2 = (Perf && typeof Perf.buildAgg === "function")
          ? Perf.buildAgg(loadJSON(LS.masters, {}), window.App.getState().filters)
          : null;

        const defs = buildMetricDefs($page.value, perf2, loadJSON(LS.masters, {}));
        setSetting(LS_RANK_METRIC, defs[0]?.id || "");
        window.App.render();
      });

      $metric?.addEventListener("change", ()=>{
        setSetting(LS_RANK_METRIC, $metric.value);
        window.App.render();
      });

      $top?.addEventListener("change", ()=>{
        setSetting(LS_RANK_TOPN, $top.value);
        window.App.render();
      });
    };

    return { html, onMount };
  }

  window.Pages = window.Pages || {};
  window.Pages.ranking = { render };
})();
