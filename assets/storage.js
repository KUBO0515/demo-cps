(function(){
  // ------------------------------------------------------------
  // storage.js（single source of truth）
  //  - localStorage の読み書き
  //  - 期間×個人（従業員）を起点に、各ページに整合する数値を生成→店舗集計する Perf を提供
  // ------------------------------------------------------------

  const LS = {
    // masters
    masters: "posmock.masters",
    discountMaster: "posmock.discountMaster",
    topCards: "posmock.topCards",

    // optional: seed params for employee-level facts
    perfSeeds: "posmock.perfSeeds",

    // toggles（既存ページ互換のため残す）
    lifeShowAttach: "posmock.life.show_attach",
    plus1ShowAttachRateCols: "posmock.plus1.showAttachRateCols",
  };

  const loadJSON = (k, fallback) => {
    try{
      const raw = localStorage.getItem(k);
      if(raw == null || raw === "") return fallback;
      return JSON.parse(raw);
    }catch(_e){
      return fallback;
    }
  };

  const saveJSON = (k, v) => {
    localStorage.setItem(k, JSON.stringify(v));
  };

  // ------------------------------------------------------------
  // Perf: 個人起点で「全ページの数字が整合する」ダミーデータを生成
  // ------------------------------------------------------------
  const Perf = (function(){
    const VERSION = "A1";

    const norm = (v)=> String(v ?? "").trim();
    const boolish = (v, def=true)=>{
      if(v == null) return def;
      const s = String(v).trim().toLowerCase();
      if(["0","false","off","no","n"].includes(s)) return false;
      if(["1","true","on","yes","y"].includes(s)) return true;
      return def;
    };

    // FNV-1a 32-bit (string -> uint32)
    const fnv1a32 = (str)=>{
      let h = 0x811c9dc5;
      const s = String(str ?? "");
      for(let i=0;i<s.length;i++){
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
      }
      return h >>> 0;
    };

    const mulberry32 = (a)=>{
      // prefer Utils.mulberry32 if available
      if(window.Utils && typeof window.Utils.mulberry32 === "function") return window.Utils.mulberry32(a >>> 0);
      return function(){
        let t = (a += 0x6D2B79F5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    };

    const seedTag = (base, tag)=> fnv1a32(`${VERSION}|${base>>>0}|${tag}`);

    const ri = (rnd, min, max)=> Math.floor(rnd() * (max - min + 1)) + min;
    const round1 = (x)=> Math.round(Number(x||0) * 10) / 10;

    const ymdRange = (start, end)=>{
      const s = new Date(`${start}T00:00:00`);
      const e = new Date(`${end}T00:00:00`);
      if(isNaN(+s) || isNaN(+e)) return [];
      const out = [];
      const step = s <= e ? 1 : -1;
      const cur = new Date(s);
      for(let guard=0; guard<4000; guard++){
        out.push(cur.toISOString().slice(0,10));
        if(cur.toISOString().slice(0,10) === e.toISOString().slice(0,10)) break;
        cur.setDate(cur.getDate() + step);
      }
      if(step === -1) out.reverse();
      return out;
    };

    // 店舗名（略称優先）
    const storeDisplayName = (masters, store_code)=>{
      const code = norm(store_code);
      const alias = (masters.store_alias || []).find(a => norm(a.store_code) === code);
      const shortName = norm(alias && alias.store_short_name);
      if(shortName) return shortName;
      const st = (masters.stores || []).find(s => norm(s.store_code) === code);
      return norm(st && st.store_name) || code;
    };

    // 店舗（左ツール条件に合わせて）
    const filterStores = (masters, f)=>{
      const stores = (masters.stores || []).map(s=>({
        ...s,
        store_code: norm(s.store_code),
        store_name: norm(s.store_name),
        group: norm(s.group),
        leader_emp_id: norm(s.leader_emp_id),
      }));

      const kw = norm(f.keyword).toLowerCase();
      return stores
        .filter(s => f.store_code === "ALL" ? true : s.store_code === norm(f.store_code))
        .filter(s => f.group === "ALL" ? true : s.group === norm(f.group))
        .filter(s => f.leader_emp_id === "ALL" ? true : s.leader_emp_id === norm(f.leader_emp_id))
        .filter(s => {
          if(!kw) return true;
          const disp = storeDisplayName(masters, s.store_code).toLowerCase();
          return (
            s.store_code.toLowerCase().includes(kw) ||
            s.store_name.toLowerCase().includes(kw) ||
            disp.includes(kw) ||
            s.group.toLowerCase().includes(kw) ||
            s.leader_emp_id.toLowerCase().includes(kw)
          );
        })
        .sort((a,b)=>
          a.group.localeCompare(b.group,"ja") ||
          a.leader_emp_id.localeCompare(b.leader_emp_id,"ja") ||
          a.store_name.localeCompare(b.store_name,"ja") ||
          a.store_code.localeCompare(b.store_code,"ja")
        )
        .map(s=>({ ...s, store_name_display: storeDisplayName(masters, s.store_code) }));
    };

    // 従業員（在籍true）
    const activeEmployees = (masters)=>{
      return (masters.employees || [])
        .map(e=>({
          ...e,
          emp_id: norm(e.emp_id),
          emp_name: norm(e.emp_name),
          store_code: norm(e.store_code),
          role: norm(e.role),
          active: boolish(e.active, true),
        }))
        .filter(e => e.emp_id && e.active);
    };

    // +1 表示商材（products master を優先）
    const normalizeProducts = (masters)=>{
      const raw = masters.products || [];
      return raw.map(p=>{
        const code = norm(p.product_code ?? p["商品コード"] ?? p.code);
        const name = norm(p.product_name ?? p["商品名"] ?? p.name);
        const category = norm(p.category ?? p["カテゴリ"] ?? p.category);
        const plus1_show = p.plus1_show ?? p["+1表示"] ?? p["plus1_show"];
        return { product_code: code, product_name: name, category, plus1_show };
      }).filter(p=>p.product_code && p.product_name);
    };

    const plus1Products = (masters)=>{
      const list = normalizeProducts(masters);
      if(!list.length) return [];

      const hasFlag = list.some(p => p.plus1_show != null);
      let shown = [];
      if(hasFlag){
        shown = list.filter(p => boolish(p.plus1_show, false));
      }else{
        // fallback: 既存キーっぽいもの優先
        const preferredCodes = new Set(["NORTON","WATCH","TV","RING","BATH"]);
        shown = list.filter(p => preferredCodes.has(p.product_code));
        if(!shown.length) shown = list.slice(0, Math.min(8, list.length));
      }

      // uniq by code
      const seen = new Set();
      const out = [];
      for(const p of shown){
        if(seen.has(p.product_code)) continue;
        seen.add(p.product_code);
        out.push(p);
      }
      return out;
    };

    // 値引きマスタ（任意）
    const loadDiscountMaster = ()=>{
      const dm = loadJSON(LS.discountMaster, []);
      if(!Array.isArray(dm)) return [];
      return dm.map(r=>{
        const discount_code = norm(r.discount_code ?? r["discount_code"] ?? r["値引コード"] ?? r["コード"]);
        const discount_name = norm(r.discount_name ?? r["discount_name"] ?? r["値引名称"] ?? r["名称"]);
        const discount_type = norm(r.discount_type ?? r["discount_type"] ?? r["種別"]);
        return { discount_code, discount_name, discount_type };
      }).filter(x=>x.discount_code);
    };

    // ------------------------------------------------------------
    // 1) 個人×日付の「ベース seed」
    // ------------------------------------------------------------
    const ensureEmpSeeds = (masters)=>{
      const emps = activeEmployees(masters);
      const cur = loadJSON(LS.perfSeeds, null);

      // 正常系: {version, seeds:[{emp_id,seed}]}
      if(cur && cur.version === VERSION && Array.isArray(cur.seeds)){
        const byId = new Map(cur.seeds.map(x=>[norm(x.emp_id), Number(x.seed) >>> 0]));
        let changed = false;
        for(const e of emps){
          if(!byId.has(e.emp_id)){
            byId.set(e.emp_id, fnv1a32(`seed|${VERSION}|${e.emp_id}`));
            changed = true;
          }
        }
        if(changed){
          const seeds = Array.from(byId.entries()).map(([emp_id, seed])=>({ emp_id, seed }));
          saveJSON(LS.perfSeeds, { version: VERSION, seeds });
          return new Map(seeds.map(x=>[x.emp_id, x.seed>>>0]));
        }
        return byId;
      }

      const seeds = emps.map(e=>({ emp_id: e.emp_id, seed: fnv1a32(`seed|${VERSION}|${e.emp_id}`) }));
      saveJSON(LS.perfSeeds, { version: VERSION, seeds });
      return new Map(seeds.map(x=>[x.emp_id, x.seed>>>0]));
    };

    // ------------------------------------------------------------
    // 2) ページ別：日次生成（個人seed + ymd で決定的）
    // ------------------------------------------------------------

    // souhan: 既存 souhan.js の数値キー(4..46)に合わせる
    const genSouhanDaily = (empSeed, ymd)=>{
      const base = seedTag(empSeed, `ymd|${ymd}`);

      const rnd = mulberry32(seedTag(base, "souhan"));
      const s = {};

      // new/mnp（小さめ）
      s[4]  = ri(rnd,0,1); // au new dev
      s[5]  = ri(rnd,0,1); // au new sim
      s[6]  = ri(rnd,0,1); // au mnp dev
      s[7]  = ri(rnd,0,1); // au mnp sim
      s[8]  = ri(rnd,0,1); // uq new dev
      s[9]  = ri(rnd,0,1); // uq new sim
      s[10] = ri(rnd,0,1); // uq mnp dev
      s[11] = ri(rnd,0,1); // uq mnp sim

      s[12] = s[4]+s[5]+s[8]+s[9];          // new subtotal
      s[13] = s[6]+s[7]+s[10]+s[11];        // mnp subtotal
      s[14] = s[12]+s[13];                  // new+mnp total

      // 15-20: new+mnp内訳（6列）
      let rem = s[14];
      for(let k=15;k<=20;k++){
        if(k===20){ s[k]=rem; break; }
        const v = ri(rnd,0,rem);
        s[k]=v; rem -= v;
      }
      s[21] = s[14]; // new+mnp 計

      // chg（機変）
      s[22] = ri(rnd,0,1); // au chg dev
      s[23] = ri(rnd,0,1); // au chg sim
      s[24] = ri(rnd,0,1); // uq chg dev
      s[25] = ri(rnd,0,1); // uq chg sim
      s[26] = s[22]+s[23]+s[24]+s[25];

      // 27-32: 機変内訳（6列）
      rem = s[26];
      for(let k=27;k<=32;k++){
        if(k===32){ s[k]=rem; break; }
        const v = ri(rnd,0,rem);
        s[k]=v; rem -= v;
      }
      s[33] = s[26]; // 機変計

      // up/down
      s[34] = ri(rnd,0,1); // up dev
      s[35] = ri(rnd,0,1); // up sim
      s[36] = ri(rnd,0,1); // down dev
      s[37] = ri(rnd,0,1); // down sim
      s[38] = ri(rnd,0,1); // corp move
      s[39] = s[34]+s[35]+s[36]+s[37]+s[38];

      // 企業他
      s[40] = ri(rnd,0,1);

      // 総販計
      s[41] = s[21] + s[33] + s[39] + s[40];

      // KPI は集計後に計算
      s[42]=0; s[43]=0; s[44]=0; s[45]=0; s[46]=0;

      return s;
    };

    const phonesFromSouhan = (s)=>{
      // 端末数（SIMを除外）
      const v = (k)=> Number(s[k]||0);
      return (
        v(4)+v(6)+v(8)+v(10) +   // new/mnp dev
        v(22)+v(24) +             // chg dev
        v(34)+v(36) +             // up/down dev
        v(40)                     // corp_other を端末扱い（モック）
      );
    };

    // +1（売上/粗利/商材別数量）
    const genPlus1Daily = (empSeed, ymd, phones, products)=>{
      const base = seedTag(empSeed, `ymd|${ymd}`);
      const rnd = mulberry32(seedTag(base, "plus1"));

      const out = {
        phones: Number(phones||0),
        sales_amt: 0,
        gp_amt: 0,
        prod_qty: {}, // product_code -> qty
      };

      if(!out.phones) return out;

      // 売上: 端末数×(1万〜5万)
      const revPerPhone = 10000 + Math.floor(rnd()*40000);
      out.sales_amt = out.phones * revPerPhone;

      // 粗利: 10%〜28%
      const margin = 0.10 + rnd()*0.18;
      out.gp_amt = Math.round(out.sales_amt * margin);

      // 商材別: 端末数に対する付帯率（0%〜35%）
      for(const p of products){
        const rr = mulberry32(seedTag(base, `p|${p.product_code}`));
        const rate = rr()*0.35;
        let qty = Math.floor(out.phones * rate + (rr()<0.15 ? 1 : 0));
        if(qty < 0) qty = 0;
        if(qty > out.phones) qty = out.phones;
        out.prod_qty[p.product_code] = qty;
      }

      return out;
    };

    // ライフ（life.js の AU_CATS keys に合わせる）
    const LIFE_KEYS = [
      "silver","gold","rankup","family","jibun",
      "denki","gas","jitensya","wannyann","ouchi","seibo",
      "shopsup_shot","shopsup_fixed"
    ];

    const genLifeDaily = (empSeed, ymd, phones)=>{
      const base = seedTag(empSeed, `ymd|${ymd}`);
      const out = { phones: Number(phones||0), cat_qty:{} };
      if(!out.phones) return out;

      for(const key of LIFE_KEYS){
        const rnd = mulberry32(seedTag(base, `life|${key}`));
        const max = (key==="silver"||key==="gold"||key==="rankup") ? 0.30 : 0.22;
        const rate = rnd()*max;
        let qty = Math.floor(out.phones * rate + (rnd()<0.10 ? 1 : 0));
        if(qty < 0) qty = 0;
        if(qty > out.phones) qty = out.phones;
        out.cat_qty[key] = qty;
      }
      return out;
    };

    // NW（network.js の 25列キーに合わせる）
    const NETWORK_KEYS = [
      "auh_shop_net","auh_shop_tel","auh_shop_tv",
      "auh_toss_net","auh_toss_tel","auh_toss_tv",
      "com_shop_net","com_shop_tel","com_shop_tv",
      "com_toss_net","com_toss_tel","com_toss_tv",
      "big_shop","big_toss",
      "catv_new","catv_add",
      "jcom_new","jcom_add",
      "fixed_alt_new",
      "wimax_router_new",
    ];

    const genNetworkDaily = (empSeed, ymd, phones)=>{
      const base = seedTag(empSeed, `ymd|${ymd}`);

      const o = {};
      const baseMax = phones ? 1 : 0;
      for(const k of NETWORK_KEYS){
        const rr = mulberry32(seedTag(base, `n|${k}`));
        const p = phones ? (0.08 + rr()*0.22) : 0.02;
        o[k] = (rr() < p) ? ri(rr,0,baseMax) : 0;
      }

      const fixed_new_all =
        o.auh_shop_net + o.auh_shop_tel + o.auh_shop_tv +
        o.auh_toss_net + o.auh_toss_tel + o.auh_toss_tv +
        o.com_shop_net + o.com_shop_tel + o.com_shop_tv +
        o.com_toss_net + o.com_toss_tel + o.com_toss_tv +
        o.big_shop + o.big_toss +
        o.catv_new + o.jcom_new +
        o.fixed_alt_new;

      const router_all = o.wimax_router_new;

      return { ...o, fixed_new_all, router_all };
    };

    // 値引き（discount.js の rows 形式に合わせる）
    const genDiscountDaily = (empSeed, ymd, store_code, phones, discountMaster)=>{
      const base = seedTag(empSeed, `ymd|${ymd}`);
      const rnd = mulberry32(seedTag(base, "discount"));

      if(!phones) return [];

      const hit = rnd() < 0.08;
      if(!hit) return [];

      const dm = discountMaster && discountMaster.length ? discountMaster : [
        { discount_code:"D001", discount_name:"（未登録）", discount_type:"" }
      ];
      const pick = dm[Math.floor(rnd()*dm.length)];

      const amt = Math.round((500 + rnd()*4500) / 100) * 100;

      return [{
        ymd,
        store_code: norm(store_code),
        discount_code: norm(pick.discount_code),
        discount_amt: amt,
        note: rnd() < 0.35 ? "端末値引" : ""
      }];
    };

    // ------------------------------------------------------------
    // 3) 集計（期間×フィルタ）
    // ------------------------------------------------------------
    const buildAgg = (masters, f)=>{
      const mastersSafe = masters || {};
      const stores = filterStores(mastersSafe, f || {});

      const storeSet = new Set(stores.map(s=>s.store_code));

      const empsAll = activeEmployees(mastersSafe);
      let emps = empsAll.filter(e => storeSet.has(norm(e.store_code)));

      const kw = norm((f||{}).keyword).toLowerCase();
      if(kw){
        emps = emps.filter(e=>{
          const hitEmp =
            e.emp_id.toLowerCase().includes(kw) ||
            e.emp_name.toLowerCase().includes(kw);
          const hitStore = storeDisplayName(mastersSafe, e.store_code).toLowerCase().includes(kw);
          return hitEmp || hitStore || storeSet.has(e.store_code);
        });
      }

      const empSeeds = ensureEmpSeeds(mastersSafe);
      const products = plus1Products(mastersSafe);
      const discountMaster = loadDiscountMaster();

      const dates = ymdRange(norm((f||{}).start), norm((f||{}).end));
      const datesSafe = dates.length ? dates : [new Date().toISOString().slice(0,10)];

      const storeAgg = {};
      const empAgg = {};

      for(const s of stores){
        const code = s.store_code;
        storeAgg[code] = {
          store_code: code,
          store_name: s.store_name_display,
          group: s.group,
          leader_emp_id: s.leader_emp_id,
          phones: 0,
          souhan: {},
          plus1: { sales_amt:0, gp_amt:0, prod_qty:{}, onecolle_qty:0 },
          life: { hs_total_qty:0, cat_qty:{} },
          network: {},
          discount: { discount_amt:0, discount_cnt:0 },
        };
        for(let k=4;k<=46;k++) storeAgg[code].souhan[k]=0;
        for(const key of LIFE_KEYS) storeAgg[code].life.cat_qty[key]=0;
        for(const key of NETWORK_KEYS) storeAgg[code].network[key]=0;
        storeAgg[code].network.fixed_new_all = 0;
        storeAgg[code].network.router_all = 0;
      }

      for(const e of emps){
        empAgg[e.emp_id] = {
          emp_id: e.emp_id,
          emp_name: e.emp_name,
          store_code: e.store_code,
          store_name: storeDisplayName(mastersSafe, e.store_code),
          phones: 0,
          souhan: {},
          plus1: { sales_amt:0, gp_amt:0, prod_qty:{}, onecolle_qty:0 },
          life: { hs_total_qty:0, cat_qty:{} },
          network: {},
          discount: { discount_amt:0, discount_cnt:0 },
        };
        for(let k=4;k<=46;k++) empAgg[e.emp_id].souhan[k]=0;
        for(const key of LIFE_KEYS) empAgg[e.emp_id].life.cat_qty[key]=0;
        for(const key of NETWORK_KEYS) empAgg[e.emp_id].network[key]=0;
        empAgg[e.emp_id].network.fixed_new_all = 0;
        empAgg[e.emp_id].network.router_all = 0;
      }

      const discountRows = [];

      for(const ymd of datesSafe){
        for(const e of emps){
          const empId = e.emp_id;
          const storeCode = e.store_code;
          const seed0 = empSeeds.get(empId) ?? fnv1a32(`seed|${VERSION}|${empId}`);

          const sday = genSouhanDaily(seed0, ymd);
          const phones = phonesFromSouhan(sday);

          const pday = genPlus1Daily(seed0, ymd, phones, products);
          const lday = genLifeDaily(seed0, ymd, phones);
          const nday = genNetworkDaily(seed0, ymd, phones);
          const drows = genDiscountDaily(seed0, ymd, storeCode, phones, discountMaster);

          const ea = empAgg[empId];
          if(ea){
            ea.phones += phones;

            for(let k=4;k<=46;k++){
              ea.souhan[k] = (ea.souhan[k]||0) + Number(sday[k]||0);
            }

            ea.plus1.sales_amt += pday.sales_amt;
            ea.plus1.gp_amt += pday.gp_amt;
            for(const code of Object.keys(pday.prod_qty||{})){
              ea.plus1.prod_qty[code] = (ea.plus1.prod_qty[code]||0) + Number(pday.prod_qty[code]||0);
            }

            for(const key of LIFE_KEYS){
              ea.life.cat_qty[key] = (ea.life.cat_qty[key]||0) + Number(lday.cat_qty[key]||0);
            }

            for(const key of NETWORK_KEYS){
              ea.network[key] = (ea.network[key]||0) + Number(nday[key]||0);
            }
            ea.network.fixed_new_all += Number(nday.fixed_new_all||0);
            ea.network.router_all += Number(nday.router_all||0);

            if(drows.length){
              for(const r of drows){
                ea.discount.discount_amt += Number(r.discount_amt||0);
                ea.discount.discount_cnt += 1;
                discountRows.push(r);
              }
            }
          }

          const sa = storeAgg[storeCode];
          if(sa){
            sa.phones += phones;

            for(let k=4;k<=46;k++){
              sa.souhan[k] = (sa.souhan[k]||0) + Number(sday[k]||0);
            }

            sa.plus1.sales_amt += pday.sales_amt;
            sa.plus1.gp_amt += pday.gp_amt;
            for(const code of Object.keys(pday.prod_qty||{})){
              sa.plus1.prod_qty[code] = (sa.plus1.prod_qty[code]||0) + Number(pday.prod_qty[code]||0);
            }

            for(const key of LIFE_KEYS){
              sa.life.cat_qty[key] = (sa.life.cat_qty[key]||0) + Number(lday.cat_qty[key]||0);
            }

            for(const key of NETWORK_KEYS){
              sa.network[key] = (sa.network[key]||0) + Number(nday[key]||0);
            }
            sa.network.fixed_new_all += Number(nday.fixed_new_all||0);
            sa.network.router_all += Number(nday.router_all||0);

            if(drows.length){
              for(const r of drows){
                sa.discount.discount_amt += Number(r.discount_amt||0);
                sa.discount.discount_cnt += 1;
              }
            }
          }
        }
      }

      const finalizeSouhan = (x)=>{
        const s = x.souhan;
        const denomSouhan = Number(s[41]||0);
        const denomNew = Number(s[21]||0);
        const newDev = Number(s[4]||0) + Number(s[8]||0);
        const mnpDev = Number(s[6]||0) + Number(s[10]||0);
        const mnpSub = Number(s[13]||0);
        const auTotal = Number(s[4]||0)+Number(s[5]||0)+Number(s[6]||0)+Number(s[7]||0);

        s[42] = denomSouhan ? round1((newDev + mnpDev) / denomSouhan * 100) : 0;
        s[43] = denomNew ? round1(newDev / denomNew * 100) : 0;
        s[44] = denomNew ? round1(mnpDev / denomNew * 100) : 0;
        s[45] = denomNew ? round1(mnpSub / denomNew * 100) : 0;
        s[46] = denomNew ? round1(auTotal / denomNew * 100) : 0;
      };

      const finalizePlus1 = (x)=>{
        const p = x.plus1;
        const phones = Number(x.phones||0);

        let onecolle = 0;
        for(const code of Object.keys(p.prod_qty||{})){
          onecolle += Number(p.prod_qty[code]||0);
        }
        p.onecolle_qty = onecolle;
        p.sp_souhan = phones;

        const seed0 = fnv1a32(`target|${VERSION}|${x.emp_id || x.store_code || ""}|${norm((f||{}).start)}|${norm((f||{}).end)}`);
        const rndT = mulberry32(seed0);
        const st = 0.90 + rndT()*0.40;
        const gt = 0.90 + rndT()*0.40;
        p.sales_target_amt = Math.round((p.sales_amt * st)/1000)*1000;
        p.gp_target_amt = Math.round((p.gp_amt * gt)/1000)*1000;

        p.sales_achv_rate = p.sales_target_amt ? (p.sales_amt / p.sales_target_amt * 100) : 0;
        p.gp_achv_rate = p.gp_target_amt ? (p.gp_amt / p.gp_target_amt * 100) : 0;
        p.souhan_unit_price = phones ? Math.round(p.sales_amt / phones) : 0;
        p.souhan_attach_rate = phones ? (onecolle / phones * 100) : 0;

        p.prod_attach_rate = {};
        for(const code of Object.keys(p.prod_qty||{})){
          p.prod_attach_rate[code] = phones ? (Number(p.prod_qty[code]||0) / phones * 100) : 0;
        }
      };

      const finalizeLife = (x)=>{
        const phones = Number(x.phones||0);
        let sum = 0;
        for(const key of LIFE_KEYS){
          const q = Number(x.life.cat_qty[key]||0);
          sum += q;
        }
        x.life.hs_total_qty = sum;

        x.life.cat_rate = {};
        for(const key of LIFE_KEYS){
          const q = Number(x.life.cat_qty[key]||0);
          x.life.cat_rate[key] = phones ? round1(q / phones * 100) : 0;
        }
      };

      for(const code of Object.keys(storeAgg)){
        finalizeSouhan(storeAgg[code]);
        finalizePlus1(storeAgg[code]);
        finalizeLife(storeAgg[code]);
      }
      for(const empId of Object.keys(empAgg)){
        finalizeSouhan(empAgg[empId]);
        finalizePlus1(empAgg[empId]);
        finalizeLife(empAgg[empId]);
      }

      return {
        version: VERSION,
        filters: f,
        dates: datesSafe,
        masters: mastersSafe,
        stores,
        employees: emps,
        products,
        discountMaster,
        storeAgg,
        empAgg,
        discountRows,
        storeDisplayName: (code)=>storeDisplayName(mastersSafe, code),
      };
    };

    return {
      VERSION,
      LIFE_KEYS,
      NETWORK_KEYS,
      storeDisplayName,
      filterStores,
      activeEmployees,
      plus1Products,
      loadDiscountMaster,
      buildAgg,
    };
  })();

  window.Storage = { LS, loadJSON, saveJSON, Perf };
})();
