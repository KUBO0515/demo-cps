(function(){
  const { esc } = window.Utils;
  const { LS, loadJSON } = window.Storage;
  const { notice } = window.UI;

  // =========================================================
  // CSV準拠：ネットワーク集計２(ネットワーク集計(サンプル)).csv
  // - ヘッダ 5 行
  // - 全 25 列（列順も省略なし）
  // =========================================================
  const HEADER_ROWS = [
    // row0: 全空行
    ["","","","","","","","","","","","","","","","","","","","","","","","",""],
    // row1
    ["","","","","","固定","","","","","","","","","","","","","","","","","","ルータ",""],
    // row2
    ["","","","固定新規成約ALL","ルータALL","auひかり","","","","","",
     "コミュファ光","","","","","",
     "ビッグローブ光","",
     "CATV","",
     "J:COM光","",
     "固定代替","WiMAXルーター"],
    // row3
    ["","","","","",
     "店頭成約","","",
     "トスアップ成約　","","",
     "店頭成約(一括承諾含み)","","",
     "トスアップ成約　\t\t","","",
     "店頭成約",
     "トスアップ成約　\t\t",
     "新規成約　",
     "追加成約　",
     "新規成約　",
     "追加成約　",
     "新規",
     "新規"],
    // row4
    ["","","","","",
     "NET","TEL","TV",
     "NET","TEL","TV",
     "NET","TEL","TV",
     "NET","TEL","TV",
     "","","","","","","",""]
  ];

  // 25列（index->key）※省略なし
  const COLS = [
    { idx:0,  key:"no" },

    { idx:1,  key:"store_code" },
    { idx:2,  key:"store_name" },

    { idx:3,  key:"fixed_new_all" }, // 固定新規成約ALL
    { idx:4,  key:"router_all" },    // ルータALL

    // auひかり（店頭成約 NET/TEL/TV）
    { idx:5,  key:"auh_shop_net" },
    { idx:6,  key:"auh_shop_tel" },
    { idx:7,  key:"auh_shop_tv" },
    // auひかり（トスアップ成約 NET/TEL/TV）
    { idx:8,  key:"auh_toss_net" },
    { idx:9,  key:"auh_toss_tel" },
    { idx:10, key:"auh_toss_tv" },

    // コミュファ光（店頭成約(一括承諾含み) NET/TEL/TV）
    { idx:11, key:"com_shop_net" },
    { idx:12, key:"com_shop_tel" },
    { idx:13, key:"com_shop_tv" },
    // コミュファ光（トスアップ成約 NET/TEL/TV）
    { idx:14, key:"com_toss_net" },
    { idx:15, key:"com_toss_tel" },
    { idx:16, key:"com_toss_tv" },

    // ビッグローブ光（店頭成約 / トスアップ成約）
    { idx:17, key:"big_shop" },
    { idx:18, key:"big_toss" },

    // CATV（新規成約 / 追加成約）
    { idx:19, key:"catv_new" },
    { idx:20, key:"catv_add" },

    // J:COM光（新規成約 / 追加成約）
    { idx:21, key:"jcom_new" },
    { idx:22, key:"jcom_add" },

    // 固定代替（新規）
    { idx:23, key:"fixed_alt_new" },

    // WiMAXルーター（新規）
    { idx:24, key:"wimax_router_new" },
  ];

  // ===== 安定ダミー値用（フィルタ期間で変動するように混ぜる）=====
  function seedFromStr(str){
    let h = 2166136261;
    const s = String(str || "");
    for(let i=0;i<s.length;i++){
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function mulberry32(a){
    return function(){
      let t = a += 0x6D2B79F5;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function int(v){
    const n = Number(v);
    if(!Number.isFinite(n)) return 0;
    return Math.trunc(n);
  }

  // ===== 店舗名は「店舗名称略称マスタ」優先 =====
  function storeDisplayName(masters, store_code){
    const code = String(store_code || "");
    const alias = (masters.store_alias || []).find(a => String(a.store_code||"") === code);
    const shortName = String(alias?.store_short_name || "").trim();
    if(shortName) return shortName;

    const st = (masters.stores || []).find(s => String(s.store_code||"") === code);
    return st ? String(st.store_name || code) : code;
  }

  // ===== Appの左ツールのフィルタに追従（group / leader_emp_id / store_code / keyword）=====
  function filterStores(masters, f){
    const stores = masters.stores || [];
    const kw = String(f.keyword||"").trim().toLowerCase();

    return stores.filter(s=>{
      const group = String(s.group||"").trim();
      const leaderId = String(s.leader_emp_id||"").trim();
      const code = String(s.store_code||"").trim();
      const disp = storeDisplayName(masters, code).toLowerCase();
      const full = String(s.store_name||"").toLowerCase();

      if(f.group !== "ALL" && group !== String(f.group)) return false;
      if(f.leader_emp_id !== "ALL" && leaderId !== String(f.leader_emp_id)) return false;
      if(f.store_code !== "ALL" && code !== String(f.store_code)) return false;

      if(kw){
        const hit =
          code.toLowerCase().includes(kw) ||
          disp.includes(kw) ||
          full.includes(kw) ||
          group.toLowerCase().includes(kw) ||
          leaderId.toLowerCase().includes(kw);
        if(!hit) return false;
      }
      return true;
    }).sort((a,b)=>
      String(a.store_code||"").localeCompare(String(b.store_code||""), "ja")
    );
  }

  // ===== ヘッダを「空セル=結合」っぽく col/rowspan に復元 =====
  function buildThead(headerRows, visibleIdxs){
    const R = headerRows.length;
    const C = headerRows[0].length;
    const visible = new Set(visibleIdxs);

    const skip = Array.from({length:R}, ()=>Array(C).fill(false));

    let out = "<thead>";
    for(let r=0;r<R;r++){
      let tr = [];
      let c = 0;

      while(c < C){
        if(!visible.has(c) || skip[r][c]){
          c++;
          continue;
        }

        const label = String(headerRows[r][c] ?? "");

        // 右方向（次の「非空」が来るまで）
        let end = c;
        for(let cc=c+1; cc<C; cc++){
          if(String(headerRows[r][cc] ?? "") !== "") break;
          end = cc;
        }

        const cols = [];
        for(let cc=c; cc<=end; cc++){
          if(visible.has(cc) && !skip[r][cc]) cols.push(cc);
        }
        const colspan = cols.length;
        if(colspan === 0){
          c = end + 1;
          continue;
        }

        // 下方向（labelが非空の時のみ、下が空なら rowspan を伸ばす）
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
        const text = label.trim() ? esc(label) : "&nbsp;";
        tr.push(`<th ${attrs.join(" ")}>${text}</th>`);

        c = end + 1;
      }

      if(tr.length){
        out += `<tr>${tr.join("")}</tr>`;
      }
    }
    out += "</thead>";
    return out;
  }

  // ===== Perf（整合）=====
  function buildRowsFromPerf(masters, stores, f){
    const Perf = window.Storage?.Perf;
    if(!Perf || typeof Perf.buildAgg !== "function") return null;

    const perf = Perf.buildAgg(masters, f);
    const rows = [];

    for(let i=0;i<stores.length;i++){
      const s = stores[i];
      const code = String(s.store_code||"");
      const agg = perf?.storeAgg?.[code];

      if(!agg || !agg.network){
        return null; // 一部欠けたら全体フォールバック（安全）
      }

      const n = agg.network || {};

      rows.push({
        no: i + 1,
        store_code: code,
        store_name: storeDisplayName(masters, code),

        fixed_new_all: int(n.fixed_new_all ?? 0),
        router_all: int(n.router_all ?? 0),

        auh_shop_net: int(n.auh_shop_net ?? 0),
        auh_shop_tel: int(n.auh_shop_tel ?? 0),
        auh_shop_tv:  int(n.auh_shop_tv ?? 0),

        auh_toss_net: int(n.auh_toss_net ?? 0),
        auh_toss_tel: int(n.auh_toss_tel ?? 0),
        auh_toss_tv:  int(n.auh_toss_tv ?? 0),

        com_shop_net: int(n.com_shop_net ?? 0),
        com_shop_tel: int(n.com_shop_tel ?? 0),
        com_shop_tv:  int(n.com_shop_tv ?? 0),

        com_toss_net: int(n.com_toss_net ?? 0),
        com_toss_tel: int(n.com_toss_tel ?? 0),
        com_toss_tv:  int(n.com_toss_tv ?? 0),

        big_shop: int(n.big_shop ?? 0),
        big_toss: int(n.big_toss ?? 0),

        catv_new: int(n.catv_new ?? 0),
        catv_add: int(n.catv_add ?? 0),

        jcom_new: int(n.jcom_new ?? 0),
        jcom_add: int(n.jcom_add ?? 0),

        fixed_alt_new: int(n.fixed_alt_new ?? 0),
        wimax_router_new: int(n.wimax_router_new ?? 0),
      });
    }

    return rows;
  }

  // ===== ダミーデータ生成（列数省略なし：全列値を埋める）=====
  function buildRowsDummy(masters, stores, f){
    const rows = [];
    for(let i=0;i<stores.length;i++){
      const s = stores[i];
      const code = String(s.store_code||"");
      const seed = seedFromStr(`${code}|${f.start}|${f.end}`);
      const rnd = mulberry32(seed);

      const pick = (max, allowNeg=false)=>{
        let v = Math.floor(rnd() * (max + 1));
        if(allowNeg && rnd() < 0.06) v = -1; // たまに -1（サンプルに合わせて）
        return v;
      };

      // 先に各明細を作る（固定系）
      const d = {
        // 0-2
        no: i + 1,
        store_code: code,
        store_name: storeDisplayName(masters, code),

        // 3-4（後で集計して入れる）
        fixed_new_all: 0,
        router_all: 0,

        // 5-10 auひかり（店頭 / トスアップ）NET/TEL/TV
        auh_shop_net: pick(3),
        auh_shop_tel: pick(3),
        auh_shop_tv:  pick(2),
        auh_toss_net: pick(3),
        auh_toss_tel: pick(2),
        auh_toss_tv:  pick(1),

        // 11-16 コミュファ光（店頭 / トスアップ）NET/TEL/TV
        com_shop_net: pick(15),
        com_shop_tel: pick(15),
        com_shop_tv:  pick(6),
        com_toss_net: pick(2, true), // たまに -1
        com_toss_tel: pick(2),
        com_toss_tv:  pick(1),

        // 17-18 ビッグローブ光（店頭 / トスアップ）
        big_shop: pick(3),
        big_toss: pick(2),

        // 19-20 CATV（新規 / 追加）
        catv_new: pick(15),
        catv_add: pick(6),

        // 21-22 J:COM光（新規 / 追加）
        jcom_new: pick(15),
        jcom_add: pick(6),

        // 23 固定代替（新規）
        fixed_alt_new: pick(6),

        // 24 WiMAXルーター（新規）
        wimax_router_new: pick(6),
      };

      // 固定新規成約ALL：固定系（ルータ系を除く）を合算（NET/TEL/TV含む）
      const fixedSum =
        int(d.auh_shop_net) + int(d.auh_shop_tel) + int(d.auh_shop_tv) +
        int(d.auh_toss_net) + int(d.auh_toss_tel) + int(d.auh_toss_tv) +
        int(d.com_shop_net) + int(d.com_shop_tel) + int(d.com_shop_tv) +
        int(d.com_toss_net) + int(d.com_toss_tel) + int(d.com_toss_tv) +
        int(d.big_shop) + int(d.big_toss) +
        int(d.catv_new) + int(d.catv_add) +
        int(d.jcom_new) + int(d.jcom_add);

      // ルータALL：固定代替 + WiMAXルーター
      const routerSum = int(d.fixed_alt_new) + int(d.wimax_router_new);

      d.fixed_new_all = fixedSum;
      d.router_all = routerSum;

      rows.push(d);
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

    const stores = filterStores(masters, f);
    const rows = buildRows(masters, stores, f);

    const visibleIdxs = COLS.map(c=>c.idx); // 省略なし（全列）
    const thead = buildThead(HEADER_ROWS, visibleIdxs);

    const tbody = (rows.length ? rows.map(r=>{
      const tds = visibleIdxs.map(idx=>{
        const colKey = COLS.find(c=>c.idx===idx)?.key;
        const v = r[colKey];

        // 数値系：店コード/店名以外を num
        const isNum = (idx === 0) || (idx >= 3);
        const cls = isNum ? "num" : "";
        return `<td class="${cls}">${esc(String(v ?? ""))}</td>`;
      }).join("");
      return `<tr>${tds}</tr>`;
    }).join("") : "");

    const html = `
      ${notice("ネットワーク集計（モック）", [
        "CSV準拠: ヘッダ5行・全25列（列順/項目 省略なし）",
        "数値は「個人→店舗集計」の整合データ（Perfがある場合）／無い場合は安定ダミー",
        "店舗名は「店舗名称略称マスタ」を優先（未登録は店舗マスタ名）",
      ])}

      <div class="tableWrap">
        <div class="thead">
          <div>
            <div class="tTitle">ネットワーク集計</div>
            <div class="muted small">期間: ${esc(f.start)} ～ ${esc(f.end)} / 対象店舗: <b>${stores.length}</b>件</div>
          </div>
          <div class="tTools">
            <button class="btn ghost" data-csv="tblNetwork">CSV</button>
          </div>
        </div>

        <div class="scrollX">
          <table id="tblNetwork">
            ${thead}
            <tbody>
              ${tbody || `<tr><td colspan="${visibleIdxs.length}" class="muted">該当データがありません（フィルタ条件を確認）</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    return { html, onMount: null };
  }

  window.Pages = window.Pages || {};
  window.Pages.network = { render };
})();
