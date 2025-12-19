(function(){
  const { esc, fmt } = window.Utils;

  function card(k,v,sub=""){
    return `<div class="card"><div class="k">${esc(k)}</div><div class="v">${v}</div><div class="sub">${esc(sub)}</div></div>`;
  }

  function tableWrap(title, subtitle, id, cols, rows){
    return `
      <div class="tableWrap">
        <div class="thead">
          <div>
            <div class="tTitle">${esc(title)}</div>
            <div class="muted small">${esc(subtitle||"")}</div>
          </div>
          <div class="tTools">
            <button class="btn" data-csv="${esc(id)}">CSV出力（モック）</button>
          </div>
        </div>
        <div class="scrollX">
          <table id="${esc(id)}">
            <thead><tr>${cols.map(c=>`<th>${esc(c.label)}</th>`).join("")}</tr></thead>
            <tbody>
              ${
                (rows && rows.length)
                ? rows.map(r=>`<tr>${cols.map(c=>{
                    const v = r[c.key] ?? "";
                    return `<td class="${c.num?"num":""}">${c.num?fmt(v):esc(v)}</td>`;
                  }).join("")}</tr>`).join("")
                : `<tr><td colspan="${cols.length}" class="muted">データがありません（モック）</td></tr>`
              }
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function notice(title, items){
  // items は配列前提だったが、文字列1本でも使えるように吸収する
  const list = Array.isArray(items) ? items : (items == null ? [] : [items]);

  const t = String(title ?? "").trim();
  const body = list
    .map(v => String(v ?? "").trim())
    .filter(v => v !== "")
    .map(v => `<li>${esc(v)}</li>`)
    .join("");

  return `
    <div class="notice">
      ${t ? `<h3>${esc(t)}</h3>` : ``}
      ${body ? `<ul>${body}</ul>` : ``}
    </div>
  `;
}


  window.UI = { card, tableWrap, notice };
})();
