import { gridFor } from "./lib/bingo";
(async()=>{ let fb=0,tg=0; for (let d=10; d<40; d++){ const g=await gridFor("2031-02-"+d); if(g.cols[0].value==="Albanija")fb++; if(g.cols.some(c=>c.kind==="tag"))tg++; } console.log({fb,tg,of:30}); process.exit(0)})();
