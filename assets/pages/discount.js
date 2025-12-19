(function(){
  const { parseCSV, esc } = window.Utils;
  const { LS, loadJSON, saveJSON } = window.Storage;
  const { notice, tableWrap } = window.UI;

  const norm = (v)=>String(v??"").trim();

  function render(){
    const state = window.App.getState();
    const f = state.filters;

    const dm = loadJSON(LS.discountMaster, []);
    const masters = loadJSON(LS.masters, {});

    // stores / alias
    const stores = masters.stores || [];
    const storeFullByCode = new Map(stores.map(s=>[norm(s.store_code), norm(s.store_name)]));
    const storeGroupByCode = new Map(stores.map(s=>[norm(s.store_code), norm(s.group)]));
    const storeLeaderIdByCode = new Map(stores.map(s=>[norm(s.store_code), norm(s.leader_emp_id)]));

    const aliasRows = masters.store_alias || [];
    const aliasByCode = new Map();
    for(const r of aliasRows){
      const code = norm(r.store_code);
      const short = norm(r.store_short_name);
      if(code && short && !aliasByCode.has(code)) aliasByCode.set(code, short);
    }

    const storeDisplayName = (code) => {
      const c = norm(code);
      const short = aliasByCode.get(c);
      if(short) return short;
      const full = storeFullByCode.get(c);
      return full || c;
    };

    // 実績はサンプル（後で差し替え）
    // ※ store_code は実在のコードに合わせて後で差し替えてOK
    const sample = [
      { ymd: f.end, store_code:"A001", discount_code:"D001", discount_amt:1200, note:"学割" },
      { ymd: f.end, store_code:"A002", discount_code:"D002", discount_amt:3000, note:"端末値引" },
      { ymd: f.end, store_code:"A003", discount_code:"D001", discount_amt: 800, note:"" },
    ];

    const kw = norm(f.keyword).toLowerCase();

    const rows = sample
      // 左ツール: 店舗コード
      .filter(r => f.store_code==="ALL" ? true : norm(r.store_code)===norm(f.store_code))
      // 左ツール: グループ（店舗マスタ参照）
      .filter(r => {
        if(f.group==="ALL") return true;
        const g = storeGroupByCode.get(norm(r.store_code)) || "";
        return g === norm(f.group);
      })
      // 左ツール: リーダー（従業員ID / 店舗マスタ参照）
      .filter(r => {
        if(f.leader_emp_id==="ALL") return true;
        const lid = storeLeaderIdByCode.get(norm(r.store_code)) || "";
        return lid === norm(f.leader_emp_id);
      })
      // マスタ参照＋表示名（略称優先）
      .map(r=>{
        const m = dm.find(x=>norm(x.discount_code)===norm(r.discount_code));
        const sc = norm(r.store_code);
        const full = storeFullByCode.get(sc) || sc;
        const short = aliasByCode.get(sc) || "";
        const disp = storeDisplayName(sc);

        return {
          ...r,
          store_code: sc,
          store_name: disp,
          store_name_full: full,       // キーワード検索用に保持（表示はしない）
          store_name_short: short,     // 同上
          discount_name: m ? (m.discount_name || "") : "（未登録）",
          discount_type: m ? (m.discount_type || "") : "",
        };
      })
      // 左ツール: キーワード（略称も対象）
      .filter(r=>{
        if(!kw) return true;
        return (
          norm(r.store_code).toLowerCase().includes(kw) ||
          norm(r.store_name).toLowerCase().includes(kw) ||
          norm(r.store_name_full).toLowerCase().includes(kw) ||
          norm(r.store_name_short).toLowerCase().includes(kw) ||
          norm(r.discount_code).toLowerCase().includes(kw) ||
          norm(r.discount_name).toLowerCase().includes(kw) ||
          norm(r.note).toLowerCase().includes(kw)
        );
      })
      // 表示専用フィールドを落とす
      .map(r=>{
        const { store_name_full, store_name_short, ...rest } = r;
        return rest;
      });

    const html = `
      ${notice("値引き実績（モック）", [
        "要件: 値引きマスタを参照して表示",
        "店舗名表示: 店舗名称略称マスタ（store_alias）優先（無ければ店舗マスタ店舗名）",
        "モック: CSV取込（discount_code,discount_name,discount_type）→ localStorage保存 → 表に反映",
        "左ツール: 期間/グループ/リーダー/店舗/キーワードで絞り込み",
      ])}

      <div class="tableWrap" style="margin-bottom:12px;">
        <div class="thead">
          <div>
            <div class="tTitle">値引きマスタ（取込/保存）</div>
            <div class="muted small">CSVヘッダ例: <code>discount_code,discount_name,discount_type</code> / 現在: <b>${dm.length}</b>件</div>
          </div>
          <div class="tTools">
            <button class="btn ghost" id="discountExport">JSONエクスポート</button>
            <button class="btn ghost" id="discountClear">クリア</button>
          </div>
        </div>
        <div style="padding:12px;">
          <div class="field">
            <label>CSVを取り込む（モック）</label>
            <input type="file" id="discountCsv" accept=".csv,text/csv">
          </div>
        </div>
      </div>

      ${tableWrap("値引き実績（サンプル）","※ 実績データは後で差し替え", "tblDiscount",
        [
          {key:"ymd", label:"日付"},
          {key:"store_code", label:"店舗コード"},
          {key:"store_name", label:"店舗名（略称優先）"},
          {key:"discount_code", label:"値引コード"},
          {key:"discount_name", label:"値引名称（マスタ参照）"},
          {key:"discount_type", label:"種別（マスタ参照）"},
          {key:"discount_amt", label:"値引金額", num:true},
          {key:"note", label:"備考"},
        ],
        rows
      )}
    `;

    const onMount = () => {
      document.getElementById("discountClear")?.addEventListener("click", ()=>{
        saveJSON(LS.discountMaster, []);
        window.App.render();
      });

      document.getElementById("discountExport")?.addEventListener("click", ()=>{
        const dm2 = loadJSON(LS.discountMaster, []);
        window.Utils.downloadText(
          JSON.stringify(dm2,null,2),
          `discount_master_${window.Utils.todayISO()}.json`,
          "application/json;charset=utf-8;"
        );
      });

      const $csv = document.getElementById("discountCsv");
      $csv?.addEventListener("change", async ()=>{
        const file = $csv.files?.[0];
        if(!file) return;
        const text = await file.text();
        const parsed = parseCSV(text);
        const out = parsed.filter(r=>r.discount_code).map(r=>({
          discount_code: norm(r.discount_code),
          discount_name: norm(r.discount_name),
          discount_type: norm(r.discount_type),
        }));
        saveJSON(LS.discountMaster, out);
        window.App.render();
      });
    };

    return { html, onMount };
  }

  window.Pages = window.Pages || {};
  window.Pages.discount = { render };
})();
