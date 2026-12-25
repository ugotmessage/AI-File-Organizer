export const PAGE_SIZE = 100;
export function visibleEntries(entries, query, sort) {
  const q=query.trim().toLocaleLowerCase();
  return entries.filter(e=>e.name.toLocaleLowerCase().includes(q)).sort((a,b)=>{
    if(a.directory!==b.directory)return a.directory?-1:1;
    const name=a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:"base"});
    return sort==="size" ? b.size-a.size || name : sort==="desc" ? -name : name;
  });
}
export function selectEntry(ids,id,ordered,anchor,extend,toggle) {
  if(extend && ordered.includes(anchor)){
    const a=ordered.indexOf(anchor), b=ordered.indexOf(id);
    if(b>=0)return ordered.slice(Math.min(a,b),Math.max(a,b)+1);
  }
  if(toggle)return ids.includes(id)?ids.filter(x=>x!==id):[...ids,id];
  return [id];
}

// A branch replacement keeps ancestor state (including independent scroll/page
// and selection), but discards the replaced column and every deeper column.
export function replaceBranch(columns, depth, next) {
  return [...columns.slice(0,depth),next];
}
export function collapseAfter(columns, depth) {
  return columns.slice(0,depth+1);
}
export function shouldExpand(entry, extend=false, toggle=false) {
  return entry.directory && !extend && !toggle;
}
