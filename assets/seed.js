(function(){
  const { LS, loadJSON, saveJSON } = window.Storage;
  const { mulberry32 } = window.Utils;

  /**
   * IMPORTANT:
   * - InitialStores202512 / InitialGroups202512 は別ファイルで読み込む想定。
   * - seed.js では「既に定義されている場合は絶対に上書きしない」。
   *
   * index.html 例（seed.jsより前）:
   * <script src="./assets/InitialStores202512.js"></script>
   * <script src="./assets/InitialGroups202512.js"></script>
   * <script src="./assets/seed.js"></script>
   */

  // 既に定義されていれば上書きしない（ここが今回の修正の肝）
  window.InitialStores202512 = window.InitialStores202512 || [];
  // groups は任意。無ければ seed 側で自動生成する
  window.InitialGroups202512 = window.InitialGroups202512 || null;

  window.ensureSeed = function(){
    // masters が無いときだけ初期投入（localStorage優先）
    if(!loadJSON(LS.masters, null)){
      const stores = (window.InitialStores202512 || []).map(s => ({
        store_code: String(s.store_code || "").trim(),
        store_name: String(s.store_name || "").trim(),
        group:      String(s.group || "").trim(),
        leader:     String(s.leader || "").trim(),
        // 後でID紐付けをする前提（あれば保持）
        leader_emp_id: String(s.leader_emp_id || "").trim(),
      }));

      // group master：あれば InitialGroups202512 を優先、無ければ stores から生成
      let groups = [];
      if(Array.isArray(window.InitialGroups202512) && window.InitialGroups202512.length){
        groups = window.InitialGroups202512.map(g => ({
          group_code: String(g.group_code || "").trim(),
          group_name: String(g.group_name || g.group_code || "").trim(),
          manager_emp_id: String(g.manager_emp_id || "").trim(),
          leader_area: String(g.leader_area || "").trim(),
        }));
      } else {
        const uniqGroups = Array.from(new Set(stores.map(s=>s.group).filter(Boolean)));
        groups = uniqGroups.map((g,i)=>({
          group_code: `G${String(i+1).padStart(2,"0")}`,
          group_name: g,
          manager_emp_id: "",
          leader_area: ""
        }));
      }

      saveJSON(LS.masters, {
        employees: [
          // 初期は最低限（あとで 800人ダミー投入する想定でもOK）
          { emp_id:"E0001", emp_name:"山田 太郎", store_code: stores[0]?.store_code || "", role:"スタッフ", active:"true" },
          { emp_id:"E0002", emp_name:"佐藤 花子", store_code: stores[1]?.store_code || "", role:"スタッフ", active:"true" },
          { emp_id:"E0003", emp_name:"鈴木 一郎", store_code: stores[2]?.store_code || "", role:"スタッフ", active:"true" },
          { emp_id:"E0004", emp_name:"田中 愛",   store_code: stores[3]?.store_code || "", role:"スタッフ", active:"true" },
        ],
        stores,
        store_alias: [],
        groups,
        products: [
          { product_code:"P100", product_name:"au端末(例)", category:"端末" },
          { product_code:"P200", product_name:"UQ端末(例)", category:"端末" },
        ],
      });
    }

    if(!loadJSON(LS.topCards, null)){
      saveJSON(LS.topCards, ["today","thisMonth","souhan","life"]);
    }

    if(!loadJSON(LS.discountMaster, null)){
      saveJSON(LS.discountMaster, []);
    }

    if(!loadJSON(LS.perf, null)){
      const rnd = mulberry32(42);
      const masters = loadJSON(LS.masters, {});
      const emps = masters.employees || [];
      const rows = [];
      const today = new Date();

      for(let i=0;i<14;i++){
        const d = new Date(today); d.setDate(d.getDate()-i);
        const ymd = d.toISOString().slice(0,10);

        for(const e of emps){
          rows.push({
            ymd,
            emp_id: e.emp_id,
            souhan_qty: Math.floor(rnd()*12),
            life_qty: Math.floor(rnd()*6),
            plus1_rate: Math.round((0.5 + rnd()*0.5)*1000)/10,
            network_qty: Math.floor(rnd()*8),
            discount_amt: Math.floor(rnd()*5000),
          });
        }
      }
      saveJSON(LS.perf, rows);
    }
  };
})();
