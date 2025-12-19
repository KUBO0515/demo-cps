(function(){
  const U = {};

  U.todayISO = () => new Date().toISOString().slice(0,10);
  U.todayMinus = (n) => { const d=new Date(); d.setDate(d.getDate()-n); return d.toISOString().slice(0,10); };
  U.fmt = (x) => Number(x||0).toLocaleString("ja-JP");
  U.round1 = (x) => Math.round(Number(x||0)*10)/10;

  U.esc = (s) => String(s??"")
    .replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
    .replaceAll('"',"&quot;").replaceAll("'","&#039;");

  U.tableToCSV = (table) => {
    const rows = [...table.querySelectorAll("tr")];
    return rows.map(tr => [...tr.children].map(td=>{
      const t=(td.innerText||"").replaceAll("\n"," ").trim();
      return `"${t.replaceAll('"','""')}"`;
    }).join(",")).join("\n");
  };

  U.downloadText = (text, filename, mime) => {
    const blob = new Blob([text], {type:mime||"text/plain"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href=url; a.download=filename;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  };

  // tiny CSV (1行目ヘッダ前提)
  U.splitCSVLine = (line) => {
    const res=[]; let cur=""; let inQ=false;
    for(let i=0;i<line.length;i++){
      const ch=line[i];
      if(ch === '"'){
        if(inQ && line[i+1]==='"'){ cur+='"'; i++; }
        else inQ=!inQ;
      }else if(ch===',' && !inQ){
        res.push(cur); cur="";
      }else cur+=ch;
    }
    res.push(cur);
    return res;
  };
  U.parseCSV = (text) => {
    const lines = text.replace(/\r\n/g,"\n").replace(/\r/g,"\n").split("\n").filter(Boolean);
    if(!lines.length) return [];
    const header = U.splitCSVLine(lines[0]).map(x=>x.trim());
    const out=[];
    for(let i=1;i<lines.length;i++){
      const cols = U.splitCSVLine(lines[i]);
      const row={};
      header.forEach((h,idx)=> row[h]=(cols[idx]??"").trim());
      out.push(row);
    }
    return out;
  };

  U.mulberry32 = (a) => function(){
    let t=a+=0x6D2B79F5;
    t=Math.imul(t^t>>>15,t|1);
    t^=t+Math.imul(t^t>>>7,t|61);
    return ((t^t>>>14)>>>0)/4294967296;
  };

  window.Utils = U;
})();

window.Utils.storeDisplayName = function(store_code, fallbackFull){
  try{
    const { LS, loadJSON } = window.Storage;
    const masters = loadJSON(LS.masters,{});
    const code = String(store_code||"").trim();

    const alias = (masters.store_alias||[])
      .find(r=>String(r.store_code||"").trim()===code);

    const short = String(alias?.store_short_name||"").trim();
    if(short) return short;

    if(fallbackFull){
      const full = String(fallbackFull||"").trim();
      return full || code;
    }

    const st = (masters.stores||[]).find(s=>String(s.store_code||"").trim()===code);
    const full = String(st?.store_name||"").trim();
    return full || code;
  }catch(e){
    return String(fallbackFull||store_code||"");
  }
};
