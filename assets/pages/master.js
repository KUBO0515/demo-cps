(function(){
  const { esc } = window.Utils;
  const { LS, loadJSON, saveJSON } = window.Storage;
  const { notice } = window.UI;

  const tabs = [
    {key:"employees", label:"従業員マスタ"},
    {key:"stores", label:"店舗マスタ"},
    {key:"store_alias", label:"店舗名称略称マスタ"},
    {key:"groups", label:"グループマスタ"},
    {key:"products", label:"商品マスタ"},
  ];

  const schemas = {
    employees:[
      {key:"emp_id", label:"従業員ID"},
      {key:"emp_name", label:"氏名"},
      {key:"store_code", label:"店舗コード"},
      {key:"role", label:"役割"},
      {key:"active", label:"在籍(true/false)"},
    ],
    stores:[
      {key:"store_code", label:"店舗コード"},
      {key:"store_name", label:"店舗名"},
      {key:"group", label:"グループ"},
      {key:"leader_emp_id", label:"リーダー（従業員ID）"},
      {key:"leader", label:"リーダー（表示）"},
    ],
    store_alias:[
      {key:"store_code", label:"店舗コード"},
      {key:"store_short_name", label:"略称"},
    ],
    groups:[
      {key:"group_code", label:"グループコード"},
      {key:"group_name", label:"グループ名"},
      {key:"manager_emp_id", label:"マネージャー（従業員ID）"},
      {key:"leader_area", label:"統括(任意)"},
    ],
    products:[
      {key:"product_code", label:"商品コード"},
      {key:"product_name", label:"商品名"},
      {key:"category", label:"カテゴリ"},
      {key:"plus1_show", label:"+1表示(0/1)"},
    ],
  };

  function emptyRow(tab){
    if(tab==="employees") return {emp_id:"",emp_name:"",store_code:"",role:"",active:"true"};
    if(tab==="stores") return {store_code:"", store_name:"", group:"", leader_emp_id:"", leader:""};
    if(tab==="store_alias") return {store_code:"",store_short_name:""};
    if(tab==="groups") return {group_code:"", group_name:"", manager_emp_id:"", leader_area:""};
    if(tab==="products") return {product_code:"",product_name:"",category:"", plus1_show:"0"};
    return {};
  }

  const uniqSorted = (arr) => Array.from(new Set(
    (arr || []).map(v => String(v ?? "").trim()).filter(v => v !== "")
  )).sort((a,b)=> a.localeCompare(b, "ja"));

  const isManagerRole = (r) => /マネ(ージャ|ジャ)/.test(String(r||""));
  const isLeaderRole  = (r) => /リーダ/.test(String(r||""));

  const autoShortName = (full)=>{
    const s = String(full||"").trim();
    const t = s
      .replace(/^au\s*Style\s*/i, "")
      .replace(/^UQ\s*スポット\s*/i, "")
      .trim();
    return t || s;
  };

  function normalizePlus1Show(v){
    const s = String(v ?? "").trim().toLowerCase();
    if(s === "1" || s === "true") return "1";
    if(s === "0" || s === "false" || s === "") return "0";
    // 不明値はそのまま保持（UI上は「現状」として見せる）
    return String(v ?? "").trim();
  }

  function normalizeProductsArray(arr){
    return (arr || []).map((r)=>{
      const o = (r && typeof r === "object") ? r : {};
      const product_code = String(o.product_code ?? o["商品コード"] ?? "").trim();
      const product_name = String(o.product_name ?? o["商品名"] ?? "").trim();
      const category     = String(o.category ?? o["カテゴリ"] ?? o["カテゴリー"] ?? "").trim();
      const plus1_show   = normalizePlus1Show(o.plus1_show ?? o["+1表示"] ?? o["＋1表示"] ?? o["plus1_show"]);
      return { product_code, product_name, category, plus1_show };
    }).filter(p => p.product_code || p.product_name);
  }

  function render(){
    const state = window.App.getState();
    const tab = tabs.some(t=>t.key===state.masterTab) ? state.masterTab : "employees";
    const schema = schemas[tab];

    const masters = loadJSON(LS.masters,{});

    const employees = masters.employees || [];
    const empNameById = new Map(employees.map(e=>[String(e.emp_id||""), String(e.emp_name||"")]));

    const managers = employees
      .filter(e => isManagerRole(e.role))
      .map(e => ({ id:String(e.emp_id||""), name:String(e.emp_name||"") }))
      .filter(x=>x.id);

    const leaders = employees
      .filter(e => isLeaderRole(e.role))
      .map(e => ({ id:String(e.emp_id||""), name:String(e.emp_name||"") }))
      .filter(x=>x.id);

    const stores = masters.stores || [];
    const groupsMaster = masters.groups || [];

    const groupOptions = uniqSorted([
      ...groupsMaster.map(g => g.group_name || g.group_code).filter(Boolean),
      ...stores.map(s => s.group).filter(Boolean),
    ]);

    const storeOptions = [...stores].sort((a,b)=>
      String(a.store_code||"").localeCompare(String(b.store_code||""), "ja")
    ).map(s=>({
      code: String(s.store_code||""),
      name: String(s.store_name||"")
    })).filter(x=>x.code);

    const aliasRows = masters.store_alias || [];
    const aliasSet = new Set(aliasRows.map(a=>String(a.store_code||"").trim()).filter(Boolean));
    const aliasCoverage = `${aliasSet.size}/${storeOptions.length}`;

    const data = masters[tab] || [];

    const renderCell = (tabKey, key, value, idx) => {
      // グループマスタ：マネージャーID
      if(tabKey==="groups" && key==="manager_emp_id"){
        const cur = String(value ?? "");
        return `
          <select data-cell="1" data-tab="${esc(tabKey)}" data-idx="${idx}" data-key="${esc(key)}">
            <option value=""></option>
            ${managers.map(m=>`
              <option value="${esc(m.id)}" ${m.id===cur?"selected":""}>
                ${esc(m.id)} | ${esc(m.name)}
              </option>
            `).join("")}
          </select>
        `;
      }

      // 店舗マスタ：グループ
      if(tabKey==="stores" && key==="group"){
        const cur = String(value ?? "");
        const opts = groupOptions.includes(cur) ? groupOptions : uniqSorted([cur, ...groupOptions]);
        return `
          <select data-cell="1" data-tab="${esc(tabKey)}" data-idx="${idx}" data-key="${esc(key)}">
            <option value=""></option>
            ${opts.map(g=>`<option value="${esc(g)}" ${g===cur?"selected":""}>${esc(g)}</option>`).join("")}
          </select>
        `;
      }

      // 店舗マスタ：リーダー（従業員ID）
      if(tabKey==="stores" && key==="leader_emp_id"){
        const cur = String(value ?? "");
        const has = leaders.some(l => l.id === cur);
        const extra = (cur && !has) ? [{id:cur, name: empNameById.get(cur) || ""}] : [];
        const opts = [...extra, ...leaders];
        return `
          <select data-cell="1" data-tab="${esc(tabKey)}" data-idx="${idx}" data-key="${esc(key)}">
            <option value=""></option>
            ${opts.map(l=>`
              <option value="${esc(l.id)}" ${l.id===cur?"selected":""}>
                ${esc(l.id)}${l.name ? " | "+esc(l.name) : ""}
              </option>
            `).join("")}
          </select>
        `;
      }

      // 従業員マスタ：役割をドロップダウン化
      if(tabKey==="employees" && key==="role"){
        const cur = String(value ?? "");
        const roles = ["マネージャー","リーダー","スタッフ"];
        const extra = (cur && !roles.includes(cur)) ? [cur] : [];
        const opts = [...extra, ...roles];

        return `
          <select data-cell="1" data-tab="${esc(tabKey)}" data-idx="${idx}" data-key="${esc(key)}">
            <option value=""></option>
            ${opts.map(r=>`
              <option value="${esc(r)}" ${r===cur?"selected":""}>
                ${extra.includes(r) ? "（現状）" : ""}${esc(r)}
              </option>
            `).join("")}
          </select>
        `;
      }

      // 店舗名称略称マスタ：店舗コードをドロップダウン化（コード | 店舗名）
      if(tabKey==="store_alias" && key==="store_code"){
        const cur = String(value ?? "");
        const exists = storeOptions.some(s=>s.code===cur);
        const extra = (cur && !exists) ? [{code:cur, name:"（不明）"}] : [];
        const opts = [...extra, ...storeOptions];

        return `
          <select data-cell="1" data-tab="${esc(tabKey)}" data-idx="${idx}" data-key="${esc(key)}">
            <option value=""></option>
            ${opts.map(s=>`
              <option value="${esc(s.code)}" ${s.code===cur?"selected":""}>
                ${esc(s.code)}${s.name ? " | "+esc(s.name) : ""}
              </option>
            `).join("")}
          </select>
        `;
      }

      // 商品マスタ：+1表示(0/1)
      if(tabKey==="products" && key==="plus1_show"){
        const cur = normalizePlus1Show(value);
        const base = ["0","1"];
        const extra = (cur && !base.includes(cur)) ? [cur] : [];
        const opts = [...extra, ...base];
        return `
          <select data-cell="1" data-tab="${esc(tabKey)}" data-idx="${idx}" data-key="${esc(key)}">
            <option value=""></option>
            ${opts.map(v=>`
              <option value="${esc(v)}" ${v===cur?"selected":""}>
                ${extra.includes(v) ? "（現状）" : ""}${esc(v)}
              </option>
            `).join("")}
          </select>
        `;
      }

      return `<input data-cell="1" data-tab="${esc(tabKey)}" data-idx="${idx}" data-key="${esc(key)}" value="${esc(value ?? "")}">`;
    };

    const html = `
      ${notice("マスタ（モック）", [
        "要件: 従業員/店舗/略称/グループ/商品 をタブ管理",
        "要件: 触ったら反映（localStorage）",
        "店舗名称略称マスタ: store_code は店舗一覧から選択 / 各ページの店舗名表示は略称を優先",
        tab==="products" ? "商品マスタ: +1表示(0/1) を編集すると +1ページ/ランキングの指標候補に影響します" : "",
        tab==="store_alias" ? `略称登録状況: ${aliasCoverage}` : "",
      ].filter(Boolean))}

      <div class="tabs">
        ${tabs.map(t=>`<div class="tab ${t.key===tab?"active":""}" data-mastertab="${esc(t.key)}">${esc(t.label)}</div>`).join("")}
      </div>

      <div class="tableWrap">
        <div class="thead">
          <div>
            <div class="tTitle">${esc(tabs.find(t=>t.key===tab)?.label || "マスタ")}</div>
            <div class="muted small">セル編集 → change で保存（モック）</div>
          </div>
          <div class="tTools">
            ${tab==="stores" ? `<button class="btn" id="mApplyStores">店舗一覧(202512)を再適用</button>` : ``}

            ${tab==="store_alias" ? `<button class="btn" id="mSeedAlias">未登録店舗を追加</button>` : ``}
            ${tab==="store_alias" ? `<button class="btn ghost" id="mAutoAlias">空欄を自動生成</button>` : ``}

            <button class="btn ghost" id="mExport">JSONエクスポート</button>
            <button class="btn ghost" id="mImport">JSONインポート</button>
            <button class="btn primary" id="mAdd">行を追加</button>
          </div>
        </div>

        <div class="scrollX">
          <table id="tblMaster">
            <thead>
              <tr>${schema.map(c=>`<th>${esc(c.label)}</th>`).join("")}<th>操作</th></tr>
            </thead>
            <tbody>
              ${
                data.length ? data.map((r,idx)=>`
                  <tr>
                    ${schema.map(c=>`<td class="cellEdit">${renderCell(tab, c.key, r[c.key], idx)}</td>`).join("")}
                    <td><button class="btn ghost" data-del="${idx}">削除</button></td>
                  </tr>
                `).join("")
                : `<tr><td colspan="${schema.length+1}" class="muted">データがありません（モック）</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    const onMount = () => {
      document.querySelectorAll("[data-mastertab]").forEach(el=>{
        el.addEventListener("click", ()=>{
          const s = window.App.getState();
          s.masterTab = el.getAttribute("data-mastertab");
          window.App.setState(s);
          window.App.render();
        });
      });

      document.querySelectorAll("[data-cell]").forEach(el=>{
        el.addEventListener("change", ()=>{
          const t = el.getAttribute("data-tab");
          const idx = Number(el.getAttribute("data-idx"));
          const key = el.getAttribute("data-key");

          const masters2 = loadJSON(LS.masters,{});
          masters2[t] = masters2[t] || [];
          const row = masters2[t][idx] || {};

          if(t==="products" && key==="plus1_show"){
            row[key] = normalizePlus1Show(el.value);
          }else{
            row[key] = el.value;
          }
          masters2[t][idx] = row;

          // 店舗: leader_emp_id を選んだら leader(表示) も同期
          if(t==="stores" && key==="leader_emp_id"){
            const empId = String(el.value||"");
            const emp = (masters2.employees||[]).find(e => String(e.emp_id||"") === empId);
            if(emp){
              const nm = String(emp.emp_name||"").trim();
              row.leader = nm ? (nm.includes("リーダー") ? nm : nm + "リーダー") : row.leader;
              masters2[t][idx] = row;
            }
          }

          saveJSON(LS.masters, masters2);

          if(
            (t==="stores" && (key==="group" || key==="leader_emp_id")) ||
            (t==="employees" && (key==="role" || key==="emp_id" || key==="emp_name")) ||
            (t==="store_alias" && (key==="store_code" || key==="store_short_name")) ||
            (t==="groups" && (key==="manager_emp_id")) ||
            (t==="products")
          ){
            window.App.render();
          }
        });
      });

      document.querySelectorAll("[data-del]").forEach(btn=>{
        btn.addEventListener("click", ()=>{
          const idx = Number(btn.getAttribute("data-del"));
          const masters2 = loadJSON(LS.masters,{});
          masters2[tab] = masters2[tab] || [];
          masters2[tab].splice(idx,1);
          saveJSON(LS.masters, masters2);
          window.App.render();
        });
      });

      document.getElementById("mAdd")?.addEventListener("click", ()=>{
        const masters2 = loadJSON(LS.masters,{});
        masters2[tab] = masters2[tab] || [];
        masters2[tab].push(emptyRow(tab));
        saveJSON(LS.masters, masters2);
        window.App.render();
      });

      document.getElementById("mExport")?.addEventListener("click", ()=>{
        const masters2 = loadJSON(LS.masters,{});
        window.Utils.downloadText(
          JSON.stringify(masters2[tab]||[],null,2),
          `master_${tab}_${window.Utils.todayISO()}.json`,
          "application/json;charset=utf-8;"
        );
      });

      document.getElementById("mImport")?.addEventListener("click", ()=>{
        window.App.openModal(`
          <div class="notice">
            <h3>JSONインポート（${esc(tab)}）</h3>
            <ul><li>貼り付けた配列JSONで該当タブを置換します</li></ul>
          </div>
          <div class="field">
            <label>配列JSON</label>
            <textarea id="mImpText" placeholder='例）[{"col":"value"}]'></textarea>
          </div>
          <button class="btn primary" id="mImpApply">適用</button>
        `);

        document.getElementById("mImpApply")?.addEventListener("click", ()=>{
          try{
            const txt = document.getElementById("mImpText")?.value || "[]";
            const parsed = JSON.parse(txt);
            if(!Array.isArray(parsed)) throw new Error("配列JSONが必要です");
            const masters3 = loadJSON(LS.masters,{});

            if(tab === "products"){
              masters3[tab] = normalizeProductsArray(parsed);
            }else{
              masters3[tab] = parsed;
            }

            saveJSON(LS.masters, masters3);
            window.App.closeModal();
            window.App.render();
          }catch(e){
            alert("JSONが不正です: " + (e?.message || e));
          }
        });
      });

      document.getElementById("mApplyStores")?.addEventListener("click", ()=>{
        const ok = confirm("店舗マスタを「店舗情報一覧202512時点」の内容で上書きします。よろしいですか？");
        if(!ok) return;
        const masters2 = loadJSON(LS.masters,{});
        masters2.stores = (window.InitialStores202512 || []).slice();
        saveJSON(LS.masters, masters2);
        window.App.render();
      });

      // store_alias: 未登録店舗を追加
      document.getElementById("mSeedAlias")?.addEventListener("click", ()=>{
        const ok = confirm("店舗名称略称マスタに、未登録の店舗コード行を追加します（略称は空欄）。よろしいですか？");
        if(!ok) return;

        const masters2 = loadJSON(LS.masters,{});
        const stores2 = masters2.stores || [];
        masters2.store_alias = masters2.store_alias || [];

        const exist = new Set(masters2.store_alias.map(a=>String(a.store_code||"").trim()).filter(Boolean));
        const add = stores2
          .map(s=>String(s.store_code||"").trim())
          .filter(code=>code && !exist.has(code))
          .map(code=>({ store_code: code, store_short_name: "" }));

        masters2.store_alias = masters2.store_alias.concat(add);
        saveJSON(LS.masters, masters2);
        window.App.render();
      });

      // store_alias: 空欄を自動生成（au Style を落とす）
      document.getElementById("mAutoAlias")?.addEventListener("click", ()=>{
        const ok = confirm("略称が空欄の行を、店舗名から自動生成します（例: 'au Style ' を除去）。よろしいですか？");
        if(!ok) return;

        const masters2 = loadJSON(LS.masters,{});
        const stores2 = masters2.stores || [];
        const storeByCode = new Map(stores2.map(s=>[String(s.store_code||"").trim(), String(s.store_name||"")]));

        masters2.store_alias = (masters2.store_alias || []).map(a=>{
          const code = String(a.store_code||"").trim();
          const cur = String(a.store_short_name||"").trim();
          if(!code) return a;
          if(cur) return a;
          const full = storeByCode.get(code) || "";
          return { ...a, store_short_name: autoShortName(full) };
        });

        saveJSON(LS.masters, masters2);
        window.App.render();
      });
    };

    return { html, onMount };
  }

  window.Pages = window.Pages || {};
  window.Pages.master = { render };
})();
