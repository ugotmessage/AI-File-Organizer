import React,{useEffect,useMemo,useRef,useState} from "react";
import {invoke} from "@tauri-apps/api/core";
import {visibleEntries,selectEntry,PAGE_SIZE,replaceBranch,collapseAfter,shouldExpand,dragSelection,draftKey} from "./workbench.mjs";
import "./workbench.css";
type Entry={id:number;name:string;directory:boolean;size:number};
type Listing={generation:number;rootLabel:string;directoryPath:string;relativePath:string[];entries:Entry[];truncated:boolean;skipped:number};
type Preview={kind:"text"|"image"|"native"|"unsupported";content:string};
type Destination={id:number;label:string;path:string};
type Selection={generation:number;ids:number[]};
type Target={kind:"shortcut";id:number}|{kind:"folder";generation:number;id:number};
type Draft={id:number;name:string;size:number;source:string;destination:string;status:"candidate"|"collision";reason:string};
type StageResult={drafts:Draft[];staged:number;omitted:number;plan:{destination:string;rows:{name:string;status:string;reason:string}[]}};
type Column={listing:Listing;query:string;sort:string;page:number;ids:number[];anchor:number|null;focus:number|null};
const makeColumn=(listing:Listing):Column=>({listing,query:"",sort:"asc",page:0,ids:[],anchor:null,focus:null});
const sizeLabel=(n:number)=>n<1024?n+" B":n<1048576?(n/1024).toFixed(1)+" KB":(n/1048576).toFixed(1)+" MB";
const shown=(column:Column)=>visibleEntries(column.listing.entries,column.query,column.sort) as Entry[];
let queue:Promise<unknown>=Promise.resolve();
function serialize<T>(call:()=>Promise<T>):Promise<T>{
  const next=queue.then(call,call);queue=next.catch(()=>{});return next;
}
export function Workbench({back}:{back:()=>void}){
  const [columns,setColumns]=useState<Column[]>([]),[active,setActive]=useState(0);
  const [open,setOpen]=useState(false),[preview,setPreview]=useState<Preview|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const pending=useRef(false);
  const planPending=useRef(false),dragRef=useRef<Selection|null>(null);
  const [destinations,setDestinations]=useState<Destination[]>([]),[drafts,setDrafts]=useState<Draft[]>([]);
  const [modal,setModal]=useState<"destination"|"review"|null>(null);
  const [pickerSource,setPickerSource]=useState<Selection|null>(null),[path,setPath]=useState("");
  const [planBusy,setPlanBusy]=useState(false),[planError,setPlanError]=useState(""),[notice,setNotice]=useState("");
  const [dragging,setDragging]=useState(false),[reviewPage,setReviewPage]=useState(0);
  const modalRef=useRef<HTMLDivElement>(null);
  const draftMap=useMemo(()=>new Map(drafts.map(item=>[draftKey(item.source,item.name),item])),[drafts]);
  const listRefs=useRef<(HTMLDivElement|null)[]>([]);
  const panelRefs=useRef<(HTMLElement|null)[]>([]);
  const focusRequest=useRef<number|null>(null);
  const current=columns[active],view=current?.listing,deepest=columns.at(-1)?.listing;
  const entries=useMemo(()=>current?shown(current):[],[current]);
  const selected=entries.find(e=>e.id===current?.focus);
  const activeGeneration=view?.generation;
  const selectedId=selected?.id;
  const activeFile=!!selected&&!selected.directory;
  const showDetail=!!current&&(activeFile||current.ids.length>1);
  const sourceSelection:Selection|null=current?.ids.length?{generation:current.listing.generation,ids:[...current.ids]}:null;
  const reviewPages=Math.max(1,Math.ceil(drafts.length/50)),visibleReviewPage=Math.min(reviewPage,reviewPages-1);
  const conflictCount=drafts.filter(item=>item.status==="collision").length;

  useEffect(()=>{
    let active=true;
    Promise.all([invoke<Destination[]>("list_destinations"),invoke<Draft[]>("list_drafts")])
      .then(([d,q])=>{if(active){setDestinations(d);setDrafts(q);}}).catch(e=>{if(active)setPlanError(String(e));});
    return ()=>{active=false};
  },[]);
  useEffect(()=>{
    if(modal)modalRef.current?.focus();
  },[modal]);


  useEffect(()=>{
    let valid=true;
    setPreview(null);
    if(!open||activeGeneration===undefined||selectedId===undefined||!activeFile){
      serialize(()=>invoke("close_workbench_preview")).catch(()=>{});
    }else{
      serialize(async()=>{
        await invoke("close_workbench_preview");
        if(!valid)return null;
        return invoke<Preview>("preview_selected",{generation:activeGeneration,id:selectedId});
      }).then(p=>{if(valid&&p)setPreview(p)}).catch(e=>{if(valid)setError(String(e))});
    }
    return ()=>{valid=false};
  },[open,activeGeneration,selectedId,activeFile]);
  useEffect(()=>()=>{serialize(()=>invoke("close_workbench_preview")).catch(()=>{});},[]);
  useEffect(()=>{
    if(focusRequest.current!==null){
      listRefs.current[focusRequest.current]?.focus({preventScroll:true});
      focusRequest.current=null;
    }
  },[columns,active,busy]);
  useEffect(()=>{
    if(current?.focus===null||current?.focus===undefined)return;
    listRefs.current[active]?.querySelector('[data-entry-id="'+current.focus+'"]')
      ?.scrollIntoView({block:"nearest",inline:"nearest"});
  },[active,current?.focus,current?.page]);
  useEffect(()=>{
    // Reveal the newly opened rightmost column; leave vertical scroll in
    // retained ancestor columns untouched (their generation keys stay stable).
    panelRefs.current[columns.length-1]?.scrollIntoView({block:"nearest",inline:"nearest"});
  },[deepest?.generation,columns.length]);

  function patchColumn(depth:number, patch:Partial<Column>){
    setColumns(old=>old.map((c,i)=>i===depth?{...c,...patch}:c));
  }
  function focusColumn(depth:number){
    if(depth<0||depth>=columns.length)return;
    if(depth!==active)setOpen(false);
    setActive(depth);
    listRefs.current[depth]?.focus({preventScroll:true});
    panelRefs.current[depth]?.scrollIntoView({block:"nearest",inline:"nearest"});
  }
  function openDestination(source:Selection|null){
    setOpen(false);setPath("");setPickerSource(source);setPlanError("");setModal("destination");
  }
  function closeModal(){
    if(planPending.current)return;
    setModal(null);setPlanError("");
    listRefs.current[active]?.focus({preventScroll:true});
  }
  async function record(source:Selection,target:Target){
    const result=await invoke<StageResult>("stage_move",{generation:source.generation,ids:source.ids,target});
    setDrafts(result.drafts);
    const omitted=result.plan.rows.filter(r=>r.status!=="candidate"&&r.status!=="collision").map(r=>r.name+"："+r.reason);
    setNotice("已暫存 "+result.staged+" 項分類"+(result.omitted?"；略過 "+result.omitted+" 項："+omitted.slice(0,2).join("；"):"")+"。尚未搬移檔案。");
  }
  async function stage(source:Selection,target:Target){
    if(pending.current||planPending.current)return;
    planPending.current=true;setPlanBusy(true);setPlanError("");setOpen(false);
    try{await record(source,target);setModal(null);}catch(e){setPlanError(String(e));}
    finally{planPending.current=false;setPlanBusy(false);}
  }
  async function register(fromDialog:boolean){
    if(planPending.current||(!fromDialog&&!path.trim()))return;
    planPending.current=true;setPlanBusy(true);setPlanError("");
    try{
      const item=fromDialog?await invoke<Destination|null>("choose_destination"):await invoke<Destination>("register_destination_path",{path});
      if(!item)return;
      setDestinations(old=>[...old.filter(d=>d.id!==item.id),item].sort((a,b)=>a.id-b.id));
      if(pickerSource)await record(pickerSource,{kind:"shortcut",id:item.id});
      else setNotice("已加入本次工作階段的目的地捷徑。");
      setModal(null);
    }catch(e){setPlanError(String(e));}
    finally{planPending.current=false;setPlanBusy(false);}
  }
  async function removeDraft(id:number){
    if(planPending.current)return;
    planPending.current=true;setPlanBusy(true);setPlanError("");
    try{setDrafts(await invoke<Draft[]>("remove_draft",{id}));}
    catch(e){setPlanError(String(e));}
    finally{planPending.current=false;setPlanBusy(false);}
  }
  function dragStart(e:React.DragEvent,depth:number,entry:Entry){
    if(busy||planBusy||modal||entry.directory){e.preventDefault();return;}
    const col=columns[depth],source=dragSelection(col.listing.generation,active===depth?col.ids:[],entry) as Selection|null;
    if(!source){e.preventDefault();return;}
    dragRef.current=source;setDragging(true);setOpen(false);
    e.dataTransfer.effectAllowed="copy";
    // Never export a file URL, path or real file content to another app.
    e.dataTransfer.setData("text/plain","AIFO 內部分類草稿");
    e.dataTransfer.setData("application/x-aifo-draft","local");
  }
  function finishDrag(){dragRef.current=null;setDragging(false);}
  function dragOverTarget(e:React.DragEvent){
    if(!dragRef.current||planPending.current)return;
    e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect="copy";
  }
  function dropTarget(e:React.DragEvent,target:Target){
    e.preventDefault();e.stopPropagation();
    const source=dragRef.current;
    finishDrag();
    if(source)void stage(source,target);
  }
  async function navigate(command:string,args:Record<string,unknown>,mode:"replace"|"trim",focusDepth:number){
    if(pending.current||planPending.current||modal)return;
    pending.current=true;setBusy(true);setError("");setOpen(false);
    try{
      await serialize(()=>invoke("close_workbench_preview"));
      const next=await invoke<Listing|null>(command,args);
      if(next){
        const depth=next.relativePath.length;
        setColumns(old=>mode==="trim"
          ?collapseAfter(old,depth)
          :replaceBranch(old,depth,makeColumn(next)));
        const nextFocus=mode==="trim"?depth:Math.min(focusDepth,depth);
        focusRequest.current=nextFocus;
        setActive(nextFocus);
      }
    }catch(e){setError(String(e));}
    finally{pending.current=false;setBusy(false);}
  }
  function collapse(depth:number){
    const column=columns[depth];
    if(!column)return;
    if(depth===columns.length-1){focusColumn(depth);return;}
    void navigate("browse_focus",{generation:column.listing.generation},"trim",depth);
  }
  function enter(depth:number,entry:Entry,focusChild=false){
    if(pending.current)return;
    const column=columns[depth];
    if(!column||!entry.directory)return;
    setOpen(false);
    const child=columns[depth+1];
    if(child?.listing.relativePath[depth]===entry.name){
      if(focusChild)focusColumn(depth+1);
      else panelRefs.current[depth+1]?.scrollIntoView({block:"nearest",inline:"nearest"});
      return;
    }
    void navigate("browse_enter",{generation:column.listing.generation,id:entry.id},"replace",focusChild?depth+1:depth);
  }
  function choose(depth:number,entry:Entry,extend=false,toggle=false,expand=true){
    if(pending.current)return;
    const column=columns[depth];
    if(!column)return;
    const ordered=shown(column).map(e=>e.id);
    if(!ordered.includes(entry.id))return;
    const ids=selectEntry(active===depth?column.ids:[],entry.id,ordered,active===depth?column.anchor:null,extend,toggle);
    setError("");
    if(depth!==active||entry.directory)setOpen(false);
    setActive(depth);
    patchColumn(depth,{ids,anchor:extend&&active===depth?column.anchor:entry.id,
      focus:ids.includes(entry.id)?entry.id:(ids.at(-1)??null),
      page:Math.floor(ordered.indexOf(entry.id)/PAGE_SIZE)});
    listRefs.current[depth]?.focus({preventScroll:true});
    if(expand&&shouldExpand(entry,extend,toggle))enter(depth,entry);
    else if(depth<columns.length-1)collapse(depth);
  }
  function key(e:React.KeyboardEvent){
    if(e.nativeEvent.isComposing||pending.current)return;
    if(e.key==="Escape"){if(modal)closeModal();else setOpen(false);return;}
    if(modal||planPending.current)return;
    const depth=listRefs.current.findIndex(ref=>ref===e.target);
    if(depth<0)return;
    const column=columns[depth],items=shown(column);
    const choice=items.find(x=>x.id===column.focus);
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      e.preventDefault();if(!items.length)return;
      const i=items.findIndex(x=>x.id===column.focus);
      choose(depth,items[Math.max(0,Math.min(items.length-1,i<0?0:i+(e.key==="ArrowDown"?1:-1)))],e.shiftKey);
      return;
    }
    if(e.key==="ArrowLeft"){e.preventDefault();focusColumn(depth-1);return;}
    if(e.key==="ArrowRight"){
      e.preventDefault();
      if(choice?.directory)enter(depth,choice,true);
      else if(columns[depth+1])focusColumn(depth+1);
      return;
    }
    if(e.key===" "&&!e.repeat&&choice&&!choice.directory){
      e.preventDefault();setActive(depth);setOpen(v=>!v);
    }
    if(e.key==="Enter"&&choice){
      e.preventDefault();
      if(choice.directory)enter(depth,choice,true);
      else{setActive(depth);setOpen(true);}
    }
  }
  function filter(patch:Partial<Column>){
    if(!current)return;
    setOpen(false);setError("");
    patchColumn(active,{...patch,page:0,ids:[],focus:null,anchor:null});
  }
  return <main className={"wb"+(dragging?" wb-dragging":"")} onKeyDown={key}
    onDragOver={e=>{e.preventDefault();e.dataTransfer.dropEffect="none";}}
    onDrop={e=>{e.preventDefault();finishDrag();}}>
    <header inert={modal!==null}><div><h1>AI File Organizer</h1><small>檔案整理工作台</small></div><div className="wb-actions"><button className="wb-primary" disabled={busy||planBusy} onClick={()=>void navigate("choose_root",{},"replace",0)}>選擇來源</button><button disabled={!sourceSelection||busy||planBusy} onClick={()=>openDestination(sourceSelection)}>指定目的地</button><button disabled={busy||planBusy} onClick={()=>{setOpen(false);setPlanError("");setReviewPage(0);setModal("review")}}>待整理 <strong>{drafts.length}</strong></button><button disabled={busy||planBusy} onClick={back}>預覽測試</button></div></header>
    <div className="wb-shell" inert={modal!==null}>
      <aside className="wb-source"><h2>來源</h2>{columns.length?<><button className="root-label" disabled={busy} onClick={()=>collapse(0)} title={columns[0].listing.rootLabel}>{columns[0].listing.rootLabel}</button><p className="wb-subtle">已授權資料夾</p></>:<p>尚未選擇資料夾</p>}<div className="wb-destination-list"><div className="wb-destination-title"><h2>目的地捷徑</h2><button aria-label="新增目的地" disabled={busy||planBusy} onClick={()=>openDestination(null)}>＋</button></div>
        {destinations.map(item=><button key={item.id} className="wb-destination wb-dropzone" title={item.path} disabled={busy||planBusy} onDragOver={dragOverTarget} onDrop={e=>dropTarget(e,{kind:"shortcut",id:item.id})} onClick={()=>sourceSelection?void stage(sourceSelection,{kind:"shortcut",id:item.id}):setNotice("請先選取要整理的檔案，或拖曳到此捷徑。")}><span className="wb-file-icon wb-folder-icon" aria-hidden="true"></span><span>{item.label.split(" / ").at(-1)??item.label}</span></button>)}
        {!destinations.length&&<p className="wb-subtle">新增常用位置，或直接拖到清單中的資料夾。</p>}
        </div><div className="wb-shortcuts"><small>單擊資料夾展開右側</small><small>↑ ↓ 選取　← → 切換欄位</small><small>Space 預覽　Esc 關閉</small><small>Shift 範圍選取</small><small>⌘ / Ctrl 多選</small></div></aside>
      <section className="wb-browser">
        <div className="wb-toolbar"><nav className="wb-breadcrumb" aria-label="目前資料夾">{columns.map((c,i)=><React.Fragment key={c.listing.generation}>{i>0&&<span aria-hidden="true">›</span>}<button disabled={busy} title={c.listing.relativePath.at(-1)??c.listing.rootLabel} className={i===active?"wb-current":""} onClick={()=>collapse(i)}>{c.listing.relativePath.at(-1)??c.listing.rootLabel}</button></React.Fragment>)}</nav><button disabled={busy||!view} onClick={()=>view&&void navigate("browse_refresh",{generation:view.generation},"replace",active)}>重新整理</button></div>
        <div className="wb-filters"><input aria-label="搜尋目前欄位" placeholder={view?"搜尋 "+(view.relativePath.at(-1)??view.rootLabel):"搜尋目前欄位"} disabled={!view||busy} value={current?.query??""} onChange={e=>filter({query:e.target.value})}/><select aria-label="目前欄位排序" disabled={!view||busy} value={current?.sort??"asc"} onChange={e=>filter({sort:e.target.value})}><option value="asc">名稱 A–Z</option><option value="desc">名稱 Z–A</option><option value="size">大小</option></select></div>
        {error&&<p role="alert" className="wb-error">{error}</p>}
        {!modal&&planError&&<p role="alert" className="wb-error">{planError}</p>}
        {notice&&<p role="status" className="wb-notice">{notice}</p>}
        <div className="wb-track" aria-label="資料夾欄位">
          {columns.map((column,depth)=>{
            const listing=column.listing,items=shown(column);
            const total=Math.max(1,Math.ceil(items.length/PAGE_SIZE)),page=Math.min(column.page,total-1);
            const rows=items.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE);
            const pathName=columns[depth+1]?.listing.relativePath[depth];
            const label=listing.relativePath.at(-1)??listing.rootLabel;
            return <section className={"wb-column"+(active===depth?" wb-active":"")} key={listing.generation} ref={el=>{panelRefs.current[depth]=el;}}>
              <div className="wb-column-header"><h2 title={label}>{label}</h2><small>{items.length} 項</small></div>
              {listing.truncated&&<p className="wb-warning">前 20,000 項</p>}
              <div className="wb-rows" tabIndex={0} role="listbox" aria-multiselectable="true" aria-label={label+" 檔案清單"} ref={el=>{listRefs.current[depth]=el;}} onFocus={()=>{if(active!==depth){setOpen(false);setActive(depth);}}}>
                {rows.map(entry=>{
                  const drafted=draftMap.get(draftKey(listing.directoryPath,entry.name));
                  return <div key={entry.id} data-entry-id={entry.id} role="option" aria-selected={column.ids.includes(entry.id)} draggable={!entry.directory&&!busy&&!planBusy}
                    className={"wb-entry "+(entry.directory?"wb-dropzone ":"")+(entry.name===pathName&&entry.directory?"wb-path ":"")+(column.ids.includes(entry.id)?"wb-selected ":"")+(active===depth&&column.focus===entry.id?"wb-focus":"")}
                    onDragStart={e=>dragStart(e,depth,entry)} onDragEnd={finishDrag}
                    onDragOver={entry.directory?dragOverTarget:undefined} onDrop={entry.directory?e=>dropTarget(e,{kind:"folder",generation:listing.generation,id:entry.id}):undefined}
                    onClick={e=>choose(depth,entry,e.shiftKey,e.metaKey||e.ctrlKey)} onDoubleClick={()=>{if(!pending.current&&!entry.directory){choose(depth,entry,false,false,false);setOpen(true);}}}>
                    <span className={"wb-file-icon "+(entry.directory?"wb-folder-icon":"wb-document-icon")} aria-hidden="true"></span><span className="wb-name" title={entry.name}>{entry.name}</span>{drafted&&<small className={"wb-draft-mark"+(drafted.status==="collision"?" wb-draft-conflict":"")} title={drafted.destination}>{drafted.status==="collision"?"衝突":"已暫存"}</small>}{entry.directory?<span className="wb-arrow" aria-hidden="true">›</span>:<small className="wb-size">{sizeLabel(entry.size)}</small>}
                   </div>;
                })}
                {!rows.length&&<p className="empty">沒有符合項目</p>}
              </div>
              <div className="wb-column-footer"><small>{column.ids.length>0&&depth===active?column.ids.length+" 項已選取":listing.skipped>0?"略過 "+listing.skipped+" 項":"唯讀"}</small>{total>1&&<div className="wb-pagination"><button aria-label="上一頁" disabled={page===0||busy} onClick={()=>patchColumn(depth,{page:page-1})}>‹</button><span>{page+1}/{total}</span><button aria-label="下一頁" disabled={page+1>=total||busy} onClick={()=>patchColumn(depth,{page:page+1})}>›</button></div>}</div>
            </section>;
          })}
          {!columns.length&&<div className="wb-empty"><h2>選擇一個資料夾開始</h2><p>單擊即可展開下一層，檔案仍保留在原本的位置。</p><button className="wb-primary" disabled={busy} onClick={()=>void navigate("choose_root",{},"replace",0)}>選擇資料夾</button></div>}
        </div>
        <div className="wb-status" role="status">{busy?"讀取資料夾中…":view?entries.length+" 項 · 選取 "+current.ids.length+" 項":"尚未授權來源"}</div>
      </section>
      {showDetail&&<section className="wb-detail"><h2>檔案詳細資訊</h2>{current.ids.length>1?<p>{current.ids.length} 項已選取（目前欄位）</p>:selected?<><h3 title={selected.name}>{selected.name}</h3><p>{selected.directory?"資料夾":sizeLabel(selected.size)}</p>{!selected.directory&&<button disabled={busy} onClick={()=>{setOpen(v=>!v);listRefs.current[active]?.focus({preventScroll:true});}}>{open?"關閉預覽":"預覽"}</button>}</>:null}
        {open&&activeFile&&<div className="wb-preview">{error?<p>無法預覽</p>:!preview?<p>正在預覽…</p>:preview.kind==="native"?<p>請查看 macOS Quick Look 浮動視窗。</p>:preview.kind==="text"?<pre>{preview.content}</pre>:preview.kind==="image"?<img src={preview.content} alt={selected?.name??"預覽"}/>:<p>此格式目前沒有內建預覽。</p>}</div>}
      </section>}
    </div><footer>整理計畫測試版 · 只暫存分類、不搬移、不刪除、不上傳 · 本次工作階段有效</footer>
    {modal&&<div className="wb-modal-backdrop"><div className="wb-modal" ref={modalRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={modal==="destination"?"指定目的地":"待整理清單"}>
      <div className="wb-modal-heading"><h2>{modal==="destination"?(pickerSource?"指定 "+pickerSource.ids.length+" 項的目的地":"新增目的地捷徑"):"待整理清單"}</h2><button disabled={planBusy} onClick={closeModal}>關閉</button></div>
      {planError&&<p role="alert" className="wb-error">{planError}</p>}
      {modal==="destination"?<>
        <p>只接受家目錄內已存在的普通資料夾；不會建立、搬移或修改檔案。</p>
        <button disabled={planBusy} onClick={()=>void register(true)}>選擇資料夾…</button>
        <div className="wb-paste"><label htmlFor="destination-path">或貼上目的地路徑</label><div><input id="destination-path" value={path} disabled={planBusy} placeholder="~/Documents/Archive" onChange={e=>setPath(e.target.value)}/><button className="wb-primary" disabled={planBusy||!path.trim()} onClick={()=>void register(false)}>使用此路徑</button></div></div>
        {pickerSource&&destinations.length>0&&<div className="wb-modal-destinations"><h3>已加入的捷徑</h3>{destinations.map(d=><button key={d.id} disabled={planBusy} onClick={()=>void stage(pickerSource,{kind:"shortcut",id:d.id})} title={d.path}>{d.label}</button>)}</div>}
        <p className="wb-subtle">捷徑目前僅保存於本次工作階段。</p>
      </>:<>
        <div className="wb-review-summary"><strong>{drafts.length} 項待整理</strong><span>{conflictCount} 項名稱衝突</span></div>
        <p>所有項目仍在原本位置。重選原檔並指定新位置即可更改草稿；最終批次搬移及復原尚未開放。</p>
        {drafts.length===0?<p className="empty">拖曳或指定目的地後，分類會出現在這裡。</p>:<div className="wb-review-list">
          {drafts.slice(visibleReviewPage*50,(visibleReviewPage+1)*50).map(item=><div className="wb-review-item" key={item.id}>
            <div className="wb-review-main"><strong>{item.name}</strong><small title={item.source}>來源：{item.source}</small><small title={item.destination}>目的地：{item.destination}</small><small className={item.status==="collision"?"wb-review-conflict":""}>{item.reason}</small></div><button disabled={planBusy} aria-label={"移除 "+item.name} onClick={()=>void removeDraft(item.id)}>移除</button>
          </div>)}</div>}
        {reviewPages>1&&<div className="wb-pagination"><button disabled={visibleReviewPage===0} onClick={()=>setReviewPage(visibleReviewPage-1)}>上一頁</button><span>{visibleReviewPage+1}/{reviewPages}</span><button disabled={visibleReviewPage+1>=reviewPages} onClick={()=>setReviewPage(visibleReviewPage+1)}>下一頁</button></div>}
        <p className="wb-subtle">關閉程式會清空此版本的暫存清單。這些暫時分類尚不會成為永久學習規則。</p>
      </>}
      {planBusy&&<p role="status" className="wb-subtle">驗證目的地與檔案狀態中…</p>}
    </div></div>}
  </main>;
}
