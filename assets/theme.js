(function(){
  const { LS } = window.Storage;

  function applyTheme(theme){
    document.body.dataset.theme = theme; // dark/light
    localStorage.setItem(LS.theme, theme);
    const btn = document.getElementById("themeBtn");
    if(btn) btn.textContent = (theme==="light") ? "🌙 ダーク" : "☀️ ライト";
  }

  function initTheme(){
    const saved = localStorage.getItem(LS.theme) || "dark";
    applyTheme(saved);
    document.getElementById("themeBtn")?.addEventListener("click", ()=>{
      const cur = document.body.dataset.theme || "dark";
      applyTheme(cur==="light" ? "dark" : "light");
    });
  }

  window.Theme = { applyTheme, initTheme };
})();
