// The previous assistant kept display names and POS positions but discarded the detail URLs.
// Never trust a pasted link or an ordinal by itself. Resolve only against this agent's fresh inbox.
const normalize = s => s.trim().replace(/\s+/g,' ').toUpperCase();
export function parseHeld(text) {
  const rows = text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const positions = new Set();
  if(!rows.length)throw Error('Paste the numbered held entries first.');
  return rows.map(line=>{
    const m=line.match(/^[•·*-]?\s*(\d+)\.\s+(.+?)\s+\([^()]+\)$/);
    if(!m || !Number.isSafeInteger(+m[1]) || +m[1]<1 || positions.has(+m[1]) || !normalize(m[2]))
      throw Error('Paste each numbered held entry once, including its name and reason. Leave out the summary.');
    positions.add(+m[1]);
    return {position:+m[1],name:normalize(m[2])};
  });
}
export function selectHeld(requests,names,urls) {
  const unique=new Map();
  for(const name of names){
    const key=normalize(name);
    unique.set(key,(unique.get(key)||0)+1);
  }
  const selected = requests.map(({position,name})=>{
    const i=position-1;
    if(!urls[i] || !names[i] || normalize(names[i])!==name || unique.get(name)!==1 || names[i].length>=60)
      throw Error('The inbox cannot uniquely confirm POS entry '+position+'. Check the order, names and agent before retrying. No details opened.');
    return i;
  });
  return {urls:selected.map(i=>urls[i]),names:selected.map(i=>names[i]),positions:selected.map(i=>i+1)};
}
