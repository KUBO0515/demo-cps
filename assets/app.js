(function(){
  const { esc, todayISO, todayMinus, tableToCSV, downloadText } = window.Utils;
  const { LS, loadJSON } = window.Storage;

  const ROUTES = {
    top:{title:"TOP（Hub）", crumb:"TOP"},
    souhan:{title:"総販集計", crumb:"集計 / 総販"},
    life:{title:"ライフデザイン集計", crumb:"集計 / ライフデザイン"},
    plus1:{title:"+1達成率", crumb:"達成率 / +1"},
    network:{title:"ネットワーク集計", crumb:"集計 / ネットワーク"},
    discount:{title:"値引き実績", crumb:"実績 / 値引き"},
    ranking:{title:"スタッフ個人実績ランキング", crumb:"ランキング / 個人"},
    master:{title:"マスタ", crumb:"マスタ"},
  };

  const $tools = document.getElementById("tools");
  const $view = document.getElementById("view");
  const $crumb = document.getElementById("crumb");
  const $pageTitle = document.getElementById("pageTitle");
  const $pageGrid = document.getElementById("pageGrid");
  const $topLink = document.getElementById("topLink");

  // modal
  const $modal = document.getElementById("modal");
  const $modalBody = document.getElementById("modalBody");
  document.getElementById("helpBtn").addEventListener("click", ()=>openModal(specMemo()));
  $modal.addEventListener("click",(e)=>{ if(e.target?.getAttribute?.("data-close")) closeModal(); });
  window.addEventListener("keydown",(e)=>{ if(e.key==="Escape") closeModal(); });

  function openModal(html){ $modalBody.innerHTML=html; $modal.classList.add("open"); $modal.setAttribute("aria-hidden","false"); }
  function closeModal(){ $modal.classList.remove("open"); $modal.setAttribute("aria-hidden","true"); }

  const state = {
    route: parseRoute(),
    filters: { start: todayMinus(7), end: todayISO(), group:"ALL", leader_emp_id:"ALL", store_code:"ALL", keyword:"" },
    ranking: { category:"souhan", metric:"souhan_qty", topN:20 },
    masterTab: "employees",
  };

  function parseRoute(){
    const hash = (location.hash || "#/top").replace(/^#\//,"");
    const key = hash.split("?")[0];
    return ROUTES[key] ? key : "top";
  }

  function renderTools(route){
    const masters = loadJSON(LS.masters,{});
    const stores = masters.stores||[];
    const employees = masters.employees || [];
    const empNameById = new Map(employees.map(e=>[String(e.emp_id||""), String(e.emp_name||"")]));

    // 略称マスタ
    const aliasByCode = new Map(
      (masters.store_alias||[])
        .filter(a=>a && a.store_code)
        .map(a=>[String(a.store_code||""), String(a.store_short_name||"").trim()])
    );

    const displayStoreName = (s)=>{
      const code = String(s.store_code||"").trim();
      const a = aliasByCode.get(code);
      if(a) return a;
      const full = String(s.store_name||"").trim();
      return (full.replace(/^au\s*Style\s*/i, "").trim()) || full || code;
    };

    const f = state.filters;

    const uniqSort = (arr) => Array.from(new Set(
      (arr||[]).map(v=>String(v??"").trim()).filter(v=>v!=="")
    )).sort((a,b)=>a.localeCompare(b,"ja"));

    const getGroup = (s)=> String(s.group||"").trim();
    const getLeaderId = (s)=> String(s.leader_emp_id||"").trim();
    const getStoreName = (s)=> displayStoreName(s);
    const getStoreCode = (s)=> String(s.store_code||"").trim();

    // 安定ソート（グループ→リーダーID→店舗名→コード）
    const storesSorted = [...stores].sort((a,b)=>
      getGroup(a).localeCompare(getGroup(b), "ja") ||
      getLeaderId(a).localeCompare(getLeaderId(b), "ja") ||
      getStoreName(a).localeCompare(getStoreName(b), "ja") ||
      getStoreCode(a).localeCompare(getStoreCode(b), "ja")
    );

    const groups = uniqSort(storesSorted.map(s=>getGroup(s)));

    const leaderIds = uniqSort(
      storesSorted
        .filter(s => f.group==="ALL" ? true : getGroup(s)===f.group)
        .map(s=>getLeaderId(s))
        .filter(id => id !== "")
    );

    const storesFiltered = storesSorted.filter(s=>{
      if(f.group!=="ALL" && getGroup(s)!==String(f.group)) return false;
      if(f.leader_emp_id!=="ALL" && getLeaderId(s)!==String(f.leader_emp_id)) return false;
      return true;
    });

    const selectedStoreExists =
      f.store_code==="ALL" || storesFiltered.some(s=>getStoreCode(s)===String(f.store_code));
    const missingSelected =
      (!selectedStoreExists && f.store_code!=="ALL")
        ? `<option value="${esc(f.store_code)}" selected>（選択中）${esc(f.store_code)}</option>`
        : "";

    return `
      <div class="notice">
        <h3>ツール（検索/フィルタ）</h3>
        <ul>
          <li>要件: TOP/マスタ以外は左側に配置</li>
          <li>マネージャー（=グループ）→リーダー（従業員ID）→店舗で絞り込み</li>
          <li>店舗名表示は「店舗名称略称マスタ」を優先</li>
        </ul>
        <div class="muted small">候補店舗: <b>${storesFiltered.length}</b>件</div>
      </div>

      <div class="field">
        <label>期間（開始）</label>
        <input type="date" id="fStart" value="${esc(f.start)}">
      </div>
      <div class="field">
        <label>期間（終了）</label>
        <input type="date" id="fEnd" value="${esc(f.end)}">
      </div>

      <div class="field">
        <label>マネージャー（グループ）</label>
        <select id="fGroup">
          <option value="ALL" ${f.group==="ALL"?"selected":""}>全グループ</option>
          ${groups.map(g=>`
            <option value="${esc(g)}" ${String(f.group)===String(g)?"selected":""}>${esc(g)}</option>
          `).join("")}
        </select>
      </div>

      <div class="field">
        <label>リーダー（従業員ID）</label>
        <select id="fLeader">
          <option value="ALL" ${f.leader_emp_id==="ALL"?"selected":""}>全リーダー</option>
          ${leaderIds.map(id=>{
            const nm = empNameById.get(String(id)) || "";
            const label = nm ? `${id} | ${nm}` : String(id);
            return `<option value="${esc(id)}" ${String(f.leader_emp_id)===String(id)?"selected":""}>${esc(label)}</option>`;
          }).join("")}
        </select>
      </div>

      <div class="field">
        <label>店舗</label>
        <select id="fStore">
          <option value="ALL" ${f.store_code==="ALL"?"selected":""}>全店舗</option>
          ${missingSelected}
          ${storesFiltered.map(s=>`
            <option value="${esc(getStoreCode(s))}" ${String(f.store_code)===getStoreCode(s)?"selected":""}>
              ${esc(getStoreCode(s))} | ${esc(getStoreName(s))}
            </option>
          `).join("")}
        </select>
      </div>

      <div class="field">
        <label>キーワード</label>
        <input type="text" id="fKeyword" value="${esc(f.keyword)}" placeholder="例）栄 / 山田 / 端末…">
      </div>

      <div class="row">
        <button class="btn ghost" id="fReset">リセット</button>
        <button class="btn primary" id="fApply">適用</button>
      </div>
    `;
  }

  function bindTools(){
    const $apply = document.getElementById("fApply");
    if(!$apply) return;

    const snapshotDraft = () => {
      state.filters.start = document.getElementById("fStart")?.value || state.filters.start;
      state.filters.end   = document.getElementById("fEnd")?.value   || state.filters.end;
      state.filters.keyword = document.getElementById("fKeyword")?.value ?? state.filters.keyword;
    };

    const $group  = document.getElementById("fGroup");
    const $leader = document.getElementById("fLeader");
    const $store  = document.getElementById("fStore");

    $group?.addEventListener("change", ()=>{
      snapshotDraft();
      state.filters.group = $group.value || "ALL";
      state.filters.leader_emp_id = "ALL";
      state.filters.store_code = "ALL";
      render();
    });

    $leader?.addEventListener("change", ()=>{
      snapshotDraft();
      state.filters.leader_emp_id = $leader.value || "ALL";
      state.filters.store_code = "ALL";
      render();
    });

    $store?.addEventListener("change", ()=>{
      snapshotDraft();
      state.filters.store_code = $store.value || "ALL";
    });

    $apply.addEventListener("click", ()=>{
      snapshotDraft();
      state.filters.group = document.getElementById("fGroup")?.value || state.filters.group;
      state.filters.leader_emp_id = document.getElementById("fLeader")?.value || state.filters.leader_emp_id;
      state.filters.store_code = document.getElementById("fStore")?.value || state.filters.store_code;
      render();
    });

    document.getElementById("fReset")?.addEventListener("click", ()=>{
      state.filters = { start: todayMinus(7), end: todayISO(), group:"ALL", leader_emp_id:"ALL", store_code:"ALL", keyword:"" };
      render();
    });
  }

  function bindCSV(){
    document.querySelectorAll("[data-csv]").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        const id = btn.getAttribute("data-csv");
        const t = document.getElementById(id);
        if(!t) return;
        downloadText(tableToCSV(t), `${id}_${todayISO()}.csv`, "text/csv;charset=utf-8;");
      });
    });
  }

  function applyStickyHeaders(root){
    // 表ごとに thead の複数段ヘッダにも top を積み上げて適用
    root.querySelectorAll("table").forEach(table=>{
      const thead = table.querySelector("thead");
      if(!thead) return;

      const rows = Array.from(thead.querySelectorAll("tr"));
      if(!rows.length) return;

      // リセット
      rows.forEach(tr=>{
        tr.querySelectorAll("th").forEach(th=>{
          th.style.position = "sticky";
          th.style.top = "0px";
          th.style.zIndex = "2";
        });
      });

      // 高さを積み上げて top を割り当て（重なり防止）
      let offset = 0;
      rows.forEach((tr, i)=>{
        const h = tr.getBoundingClientRect().height || 0;
        tr.querySelectorAll("th").forEach(th=>{
          th.style.top = offset + "px";
          th.style.zIndex = String(10 + i);
        });
        offset += h;
      });
    });
  }

  function renderView(route){
    if(route==="souhan")  return window.Pages.souhan.render(); // ★ここを本実装
    if(route==="life") return window.Pages.life.render();
    if(route==="plus1") return window.Pages.plus1.render();
    if(route==="network") return window.Pages.network.render();
    if(route==="discount")return window.Pages.discount.render();
    if(route==="ranking") return window.Pages.ranking.render();
    if(route==="master")  return window.Pages.master.render();
    return window.Pages.top.render();
  }

  function render(){
    const meta = ROUTES[state.route] || ROUTES.top;
    $crumb.textContent = meta.crumb;
    $pageTitle.textContent = meta.title;
    $topLink.style.display = (state.route==="top") ? "none" : "inline-flex";

    const toolEnabled = (state.route!=="top" && state.route!=="master");
    $pageGrid.classList.toggle("single", !toolEnabled);
    $tools.style.display = toolEnabled ? "block" : "none";
    $tools.innerHTML = toolEnabled ? renderTools(state.route) : "";
    bindTools();

    const page = renderView(state.route);
    $view.innerHTML = page.html;
    bindCSV();

    // onMount は root を渡す（ページ側で query を安全にする）
    page.onMount && page.onMount($view);

    // sticky はレイアウト確定後に適用
    requestAnimationFrame(()=>applyStickyHeaders($view));
  }

  function specMemo(){
    return `
      <div class="notice">
        <h3>反映済み要件</h3>
        <ul>
          <li>画面: TOP / 総販 / ライフ / +1 / NW / 値引き / 個人ランキング / マスタ</li>
          <li>導線: 他ページ→上部「TOPへ戻る」→TOPから別ページ選択</li>
          <li>レイアウト: TOP/マスタ以外は左ツール</li>
          <li>触ると反映: マスタ編集 / ランキング / 値引きマスタ取込（localStorage）</li>
          <li>テーマ: ダーク/ライト切替（右上ボタン）</li>
          <li>店舗名表示: 店舗名称略称マスタ（store_alias）を優先</li>
          <li>表: ヘッダはスクロールしても固定表示（複数段ヘッダ対応）</li>
        </ul>
      </div>
      <div class="muted small">localStorage keys: <code>${esc(LS.masters)}</code>, <code>${esc(LS.perf)}</code>, <code>${esc(LS.discountMaster)}</code>, <code>${esc(LS.topCards)}</code>, <code>${esc(LS.theme)}</code></div>
    `;
  }

  window.App = {
    render,
    getState: ()=>JSON.parse(JSON.stringify(state)),
    setState: (s)=>{ Object.assign(state, s); },
    openModal, closeModal
  };

  // init
  window.ensureSeed();
  window.Theme.initTheme();
  window.addEventListener("hashchange", ()=>{ state.route=parseRoute(); render(); });
  render();
})();
