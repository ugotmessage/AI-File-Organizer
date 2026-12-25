import React,{useEffect,useMemo,useRef,useState} from "react";
import {invoke} from "@tauri-apps/api/core";
import {visibleEntries,selectEntry,PAGE_SIZE} from "./workbench.mjs";
import "./workbench.css";
type Entry={id:number;name:string;directory:boolean;size:number};
type Listing={generation:number;rootLabel:string;relativePath:string[];entries:Entry[];truncated:boolean;skipped:number};
type Preview={kind:"text"|"image"|"native"|"unsupported";content:string};
const sizeLabel=(n:number)=>n<1024?n+" B":n<1048576?(n/1024).toFixed(1)+" KB":(n/1048576).toFixed(1)+" MB";
let queue:Promise<unknown>=Promise.resolve();
function serialize<T>(call:()=>Promise<T>):Promise<T>{
  const next=queue.then(call,call);queue=next.catch(()=>{});return next;
}
export function Workbench({back}:{back:()=>void}){
  const [view,setView]=useState<Listing|null>(null),[query,setQuery]=useState(""),[sort,setSort]=useState("asc");
  const [page,setPage]=useState(0),[ids,setIds]=useState<number[]>([]),[anchor,setAnchor]=useState<number|null>(null),[focus,setFocus]=useState<number|null>(null);
  const [open,setOpen]=useState(false),[preview,setPreview]=useState<Preview|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const listRef=useRef<HTMLDivElement>(null);
  const entries=useMemo(()=>visibleEntries(view?.entries??[],query,sort) as Entry[],[view,query,sort]);
  const selected=entries.find(e=>e.id===focus);
  const safePage=Math.min(page,Math.max(0,Math.ceil(entries.length/PAGE_SIZE)-1));
  const rows=entries.slice(safePage*PAGE_SIZE,(safePage+1)*PAGE_SIZE);
  const pages=Math.max(1,Math.ceil(entries.length/PAGE_SIZE));
  useEffect(()=>{
    let active=true;
    setPreview(null);
    if(!open||!view||!selected||selected.directory){
      serialize(()=>invoke("close_workbench_preview")).catch(()=>{});
    }else{
      const generation=view.generation,id=selected.id;
      serialize(async()=>{
        await invoke("close_workbench_preview");
        if(!active)return null;
        return invoke<Preview>("preview_selected",{generation,id});
      }).then(p=>{if(active&&p)setPreview(p)}).catch(e=>{if(active)setError(String(e))});
    }
    return ()=>{active=false};
  },[open,view?.generation,selected?.id,selected?.directory]);
  useEffect(()=>()=>{serialize(()=>invoke("close_workbench_preview")).catch(()=>{});},[]);
  async function navigate(command:string,args:Record<string,unknown>={}){
    if(busy)return;
    setBusy(true);setError("");setOpen(false);
    try{
      await serialize(()=>invoke("close_workbench_preview"));
      const next=await invoke<Listing|null>(command,args);
      if(next){setView(next);setQuery("");setPage(0);setIds([]);setFocus(null);setAnchor(null);}
    }catch(e){setError(String(e));}finally{setBusy(false);listRef.current?.focus();}
  }
  function choose(entry:Entry,extend=false,toggle=false){
    setError("");setIds(selectEntry(ids,entry.id,entries.map(x=>x.id),anchor,extend,toggle));
    if(!extend)setAnchor(entry.id);
    setFocus(entry.id);setPage(Math.floor(entries.findIndex(x=>x.id===entry.id)/PAGE_SIZE));
  }
  function activate(entry:Entry){
    if(!view)return;
    if(entry.directory)void navigate("browse_enter",{generation:view.generation,id:entry.id});
    else{choose(entry);setOpen(true);}
  }
  function key(e:React.KeyboardEvent){
    if(e.nativeEvent.isComposing||busy)return;
    if(e.key==="Escape"){setOpen(false);return;}
    if(e.target!==listRef.current)return;
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      e.preventDefault();if(!entries.length)return;
      const i=entries.findIndex(x=>x.id===focus);
      choose(entries[Math.max(0,Math.min(entries.length-1,i<0?0:i+(e.key==="ArrowDown"?1:-1)))],e.shiftKey);return;
    }
    if(e.key===" "&&!e.repeat&&selected&&!selected.directory){e.preventDefault();setOpen(v=>!v);}
    if(e.key==="Enter"&&selected){e.preventDefault();activate(selected);}
  }
  return <main className="wb" onKeyDown={key}>
    <header><div><h1>AI File Organizer</h1><small>檔案整理工作台</small></div><div className="wb-actions"><button disabled={busy} onClick={()=>void navigate("choose_root")}>選擇資料夾</button><button disabled={busy} onClick={back}>預覽測試</button></div></header>
    <div className="wb-columns">
      <aside><h2>來源</h2>{view?<><div className="root-label">{view.rootLabel}</div><div className="crumbs">{view.relativePath.map((p,i)=><p key={i}>↳ {p}</p>)}</div><button disabled={busy||!view.relativePath.length} onClick={()=>void navigate("browse_up",{generation:view.generation})}>上一層</button><h3>子資料夾</h3><div className="folders">{entries.filter(e=>e.directory).slice(0,100).map(e=><button key={e.id} onClick={()=>activate(e)}>{e.name}</button>)}</div></>:<p>尚未選擇資料夾。</p>}<hr/><small>↑ ↓ 選取　Space 預覽<br/>Enter 開啟資料夾<br/>Shift 範圍選取；⌘ / Ctrl 多選</small></aside>
      <section className="wb-list"><div className="wb-toolbar"><h2>{view?.relativePath.at(-1)??view?.rootLabel??"檔案清單"}</h2>{view&&<button disabled={busy} onClick={()=>void navigate("browse_refresh",{generation:view.generation})}>重新整理</button>}</div><div className="filters"><input aria-label="搜尋" placeholder="搜尋目前資料夾" disabled={!view} value={query} onChange={e=>{setQuery(e.target.value);setPage(0);setIds([]);setFocus(null);setOpen(false);}}/><select aria-label="排序" value={sort} onChange={e=>{setSort(e.target.value);setPage(0);setFocus(null);setIds([]);setOpen(false)}}><option value="asc">名稱 A–Z</option><option value="desc">名稱 Z–A</option><option value="size">大小</option></select></div>
      {error&&<p role="alert" className="wb-error">{error}</p>}
      {view?.truncated&&<p role="status">資料夾項目過多，僅列出前 20,000 項。</p>}
      <div className="list-head"><span>名稱</span><span>大小</span></div><div className="wb-rows" tabIndex={0} role="listbox" aria-multiselectable="true" aria-label="檔案清單" ref={listRef}>
      {rows.map(e=><div key={e.id} role="option" aria-selected={ids.includes(e.id)} className={"wb-entry "+(ids.includes(e.id)?"wb-selected ":"")+(focus===e.id?"wb-focus":"")} onClick={event=>{choose(e,event.shiftKey,event.metaKey||event.ctrlKey);listRef.current?.focus()}} onDoubleClick={()=>activate(e)}><span title={e.name}>{e.directory?"📁":"📄"} {e.name}</span><small>{e.directory?"—":sizeLabel(e.size)}</small></div>)}
      {!rows.length&&<p className="empty">{busy?"讀取中…":view?"沒有符合項目":"選擇家目錄內的資料夾開始瀏覽"}</p>}</div>
      <div className="wb-pagination"><small>{entries.length} 項 · 選取 {ids.length} 項</small><button disabled={safePage===0} onClick={()=>setPage(safePage-1)}>上一頁</button><span>{safePage+1} / {pages}</span><button disabled={safePage+1>=pages} onClick={()=>setPage(safePage+1)}>下一頁</button></div>
      </section>
      <section className="wb-detail"><h2>檔案詳細資訊</h2>{selected?<><h3>{selected.name}</h3><p>{selected.directory?"資料夾":sizeLabel(selected.size)}</p><button disabled={busy} onClick={()=>{if(selected.directory)activate(selected);else setOpen(v=>!v);listRef.current?.focus()}}>{selected.directory?"開啟":open?"關閉預覽":"預覽"}</button>{open&&!selected.directory&&<div className="wb-preview">{error?<p>無法預覽</p>:!preview?<p>正在預覽…</p>:preview.kind==="native"?<p>請查看 macOS Quick Look 浮動視窗。</p>:preview.kind==="text"?<pre>{preview.content}</pre>:preview.kind==="image"?<img src={preview.content} alt={selected.name}/>:<p>此格式目前沒有內建預覽。</p>}</div>}</>:<p className="empty">請選取檔案</p>}</section>
    </div><footer>唯讀模式 · 不搬移、不刪除、不上傳 · 隱藏及特殊項目已排除{view?("（略過 "+view.skipped+" 項）"):""}</footer>
  </main>;
}
