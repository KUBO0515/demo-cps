(function(){
  const { esc } = window.Utils;
  const { notice } = window.UI;

  function render(title, note){
    const f = window.App.getState().filters;

    const html = `
      ${notice(`${title}（モック）`, [
        note,
        "導線: 上部「TOPへ戻る」→TOPから別ページ選択（要件通り）",
        "左ツール: 期間/店舗/キーワード（共通）",
      ])}

      <div class="tableWrap">
        <div class="thead">
          <div>
            <div class="tTitle">${esc(title)}</div>
            <div class="muted small">期間: ${esc(f.start)} 〜 ${esc(f.end)} / 店舗: ${esc(f.store_code)}</div>
          </div>
          <div class="tTools">
            <button class="btn" data-csv="tblPlaceholder">CSV出力（モック）</button>
          </div>
        </div>
        <div class="scrollX">
          <table id="tblPlaceholder">
            <thead><tr><th>（仮）キー</th><th>（仮）値</th><th>備考</th></tr></thead>
            <tbody>
              <tr><td>status</td><td>未作成</td><td>列構成の共有後に実装</td></tr>
              <tr><td>keyword</td><td>${esc(f.keyword||"")}</td><td>共通フィルタ反映例</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
    return { html };
  }

  window.Pages = window.Pages || {};
  window.Pages.placeholder = { render };
})();
