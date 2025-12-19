(function(){
  const { todayISO, todayMinus, fmt, round1, esc } = window.Utils;
  const { LS, loadJSON, saveJSON } = window.Storage;
  const { card, notice } = window.UI;

  const CANDS = [
    { key:"today", label:"本日", desc:"（モック）" },
    { key:"thisMonth", label:"今月", desc:"（モック）" },
    { key:"souhan", label:"総販計", desc:"（直近7日合計）" },
    { key:"life", label:"ライフ合計", desc:"（直近7日合計）" },
    { key:"plus1", label:"+1達成率", desc:"（直近7日平均）" },
    { key:"network", label:"NW合計", desc:"（直近7日合計）" },
  ];

  function topValue(key){
    if(key==="today") return todayISO();
    if(key==="thisMonth") return new Date().toISOString().slice(0,7);
    const perf = loadJSON(LS.perf, []);
    const end=todayISO(), start=todayMinus(6);
    const inRange = perf.filter(r=>r.ymd>=start && r.ymd<=end);
    const sum=(f)=> inRange.reduce((a,b)=>a+Number(b[f]||0),0);
    if(key==="souhan") return fmt(sum("souhan_qty"));
    if(key==="life") return fmt(sum("life_qty"));
    if(key==="network") return fmt(sum("network_qty"));
    if(key==="plus1"){
      const avg=inRange.length?inRange.reduce((a,b)=>a+Number(b.plus1_rate||0),0)/inRange.length:0;
      return `${round1(avg)}%`;
    }
    return "—";
  }

  function render(){
    const selected = loadJSON(LS.topCards, []);
    const cardsHtml = CANDS.filter(c=>selected.includes(c.key)).map(c=>card(c.label, topValue(c.key), c.desc)).join("");

    const chooser = CANDS.map(c=>`
      <label class="check">
        <input type="checkbox" data-topcard="${esc(c.key)}" ${selected.includes(c.key)?"checked":""}>
        <span>${esc(c.label)}</span>
      </label>
    `).join("");

    const links = [
      {route:"souhan", title:"総販集計", desc:"列構成は後で反映"},
      {route:"life", title:"ライフデザイン集計", desc:"列構成は後で反映"},
      {route:"plus1", title:"+1達成率", desc:"列構成は後で反映"},
      {route:"network", title:"ネットワーク集計", desc:"列構成は後で反映"},
      {route:"discount", title:"値引き実績", desc:"値引きマスタ取込あり（モック）"},
      {route:"ranking", title:"スタッフ個人実績ランキング", desc:"ページ→項目選択でランキング"},
      {route:"master", title:"マスタ", desc:"従業員/店舗/略称/グループ/商品"},
    ];

    const html = `
      ${notice("TOP（Hub）", [
        "要件: 他画面に飛ぶためのページ",
        "要件: 上部カードは「表示したい情報」を選択表示",
      ])}

      <div class="hubRow">
        <div style="flex:1; min-width:280px;">
          <div class="cards">
            ${cardsHtml || `<div class="notice"><h3>カード未選択</h3><div class="muted small">右のカード選択で表示項目を選んでください。</div></div>`}
          </div>
        </div>

        <div class="chooser">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
            <div style="font-weight:900;">カード選択</div>
            <button class="btn ghost" id="topCardReset">既定に戻す</button>
          </div>
          <div class="muted small" style="margin-top:8px;">※ 保存するとTOP上部カードが切り替わります（localStorage）</div>
          <div class="hr"></div>
          ${chooser}
          <div class="hr"></div>
          <button class="btn primary" id="topCardSave">保存</button>
        </div>
      </div>

      <div class="hubLinks">
        ${links.map(l=>`
          <a class="hubLink" href="#/${esc(l.route)}">
            <b>${esc(l.title)}</b>
            <span>${esc(l.desc)}</span>
          </a>
        `).join("")}
      </div>
    `;

    const onMount = () => {
      document.getElementById("topCardSave")?.addEventListener("click", ()=>{
        const sel = [...document.querySelectorAll("[data-topcard]")]
          .filter(x=>x.checked).map(x=>x.getAttribute("data-topcard"));
        saveJSON(LS.topCards, sel);
        window.App.render();
      });
      document.getElementById("topCardReset")?.addEventListener("click", ()=>{
        saveJSON(LS.topCards, ["today","thisMonth","souhan","life"]);
        window.App.render();
      });
    };

    return { html, onMount };
  }

  window.Pages = window.Pages || {};
  window.Pages.top = { render };
})();
