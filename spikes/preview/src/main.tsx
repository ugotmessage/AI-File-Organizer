import React, {useEffect,useRef,useState} from "react";
import {invoke} from "@tauri-apps/api/core";
import {createPreviewQueue} from "./native-queue.mjs";
import {createRoot} from "react-dom/client";
import {transition} from "./keyboard.mjs";
import "./style.css";
import {Workbench} from "./FileWorkbench";
const entries=[
  {name:"sample.txt",kind:"text",label:"文字"},
  {name:"sample.png",kind:"image",label:"圖片"},
  {name:"sample.pdf",kind:"pdf",label:"PDF"},
  {name:"sample.docx",kind:"office",label:"Word"},
  {name:"sample.unknown",kind:"unknown",label:"未知格式"}
] as const;
function Preview({file}:{file:typeof entries[number]}) {
  const [error,setError]=useState(false);
  const [body,setBody]=useState("");
  const url="/fixtures/"+file.name;
  useEffect(()=>{
    const controller=new AbortController();
    if(file.kind==="text") fetch(url,{signal:controller.signal})
      .then(r=>{if(!r.ok) throw Error("missing fixture"); return r.text()})
      .then(setBody).catch(()=>{if(!controller.signal.aborted)setError(true)});
    return ()=>controller.abort();
  },[url,file.kind]);
  if(error)return <p role="alert">預覽失敗；檔案未變更。請確認 fixture 已產生。</p>;
  if(file.kind==="text")return <pre>{body}</pre>;
  if(file.kind==="image")return <img src={url} alt="合成圖片" onError={()=>setError(true)}/>;
  // Keep PDF out of an iframe: embedded WebViews differ and may steal Escape.
  // Native PDF rendering is requested through the fixture-only bridge on macOS.
  return <div className="fallback"><h3>尚無內建預覽：{file.label}</h3><p>保留選取與檔案名稱；不啟動外部程式、不執行檔案。</p><p>macOS 可啟用原生 Quick Look；其他平台保留安全 fallback。</p></div>;
}
const requestNative = createPreviewQueue((name: string | null) =>
  invoke<void>("set_native_preview", {name}));
function FixtureApp({back}:{back:()=>void}){
  const [state,setState]=useState({index:0,open:false});
  const [query,setQuery]=useState("");
  const [nativeAvailable,setNativeAvailable]=useState(false);
  const [nativeMode,setNativeMode]=useState(true);
  const [nativeStatus,setNativeStatus]=useState<"idle"|"pending"|"requested"|"error">("idle");
  const fileList=useRef<HTMLElement>(null);
  const useNative=nativeAvailable && nativeMode;
  useEffect(()=>{
    let active=true;
    invoke<boolean>("native_available").then(value=>{if(active)setNativeAvailable(value)})
      .catch(()=>{if(active)setNativeAvailable(false)});
    return ()=>{active=false};
  },[]);
  const visible=entries.filter(e=>e.name.toLowerCase().includes(query.toLowerCase()));
  const selected=visible[state.index];
  const previewName=state.open && useNative ? selected?.name ?? null : null;
  useEffect(()=>{
    if(!nativeAvailable) return;
    let active=true;
    setNativeStatus(previewName ? "pending" : "idle");
    requestNative(previewName).then(applied=>{
      if(active && applied && previewName)setNativeStatus("requested");
    }).catch(()=>{if(active)setNativeStatus("error")});
    return ()=>{active=false};
  },[nativeAvailable,previewName]);

  useEffect(()=>{
    function key(e:KeyboardEvent){
      const target=e.target as HTMLElement|null;
      if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
      if(e.key!=="Escape" && target?.closest("input,textarea,select,[contenteditable],button"))return;
      if(!["ArrowDown","ArrowUp"," ","Escape"].includes(e.key))return;
      e.preventDefault();
      if(e.repeat&&e.key===" ")return;
      setState(s=>transition(s,e.key,visible.length));
    }
    window.addEventListener("keydown",key);
    return ()=>window.removeEventListener("keydown",key);
  },[visible.length]);
  return <main><header><div><small>AI FILE ORGANIZER / P0</small><h1>檔案預覽實驗室</h1></div><button onClick={()=>{requestNative(null).finally(back)}}>回到工作台</button></header>
    <div className="workspace"><aside><h2>來源</h2><p className="folder">▾ 測試資料夾</p><small>不掃描本機檔案</small><hr/><p>↑ ↓ 切換</p><p>Space 預覽</p><p>Esc 關閉</p></aside>
    <section ref={fileList} className="list" tabIndex={0} aria-label="檔案清單"><h2>檔案清單 <small>{visible.length} 筆</small></h2><input aria-label="搜尋檔案" placeholder="搜尋測試檔案" value={query} onChange={e=>{setQuery(e.target.value);setState({index:0,open:false})}}/>
    <div role="listbox" aria-label="測試檔案">{visible.map((f,i)=><div role="option" aria-selected={i===state.index} className={i===state.index?"selected":"entry"} key={f.name} onClick={e=>{setState(s=>({...s,index:i}));e.currentTarget.closest("section")?.focus()}} onDoubleClick={()=>setState({index:i,open:true})}><strong>{f.name}</strong><small>{f.label}</small></div>)}</div>{!visible.length&&<p>無符合項目</p>}</section>
    <section className="detail"><h2>預覽</h2>{nativeAvailable&&<label className="native-option"><input type="checkbox" checked={nativeMode} onChange={e=>{setNativeMode(e.target.checked);fileList.current?.focus()}}/> macOS 原生 Quick Look</label>}{selected?<><div className="toolbar"><strong>{selected.name}</strong><button onClick={()=>{setState(s=>({...s,open:!s.open}));fileList.current?.focus()}}>{state.open?"關閉":"預覽"}</button></div>{state.open ? (useNative && nativeStatus!=="error" ? <div className="fallback" role="status"><h3>{nativeStatus==="pending"?"正在要求原生預覽…":"Quick Look 浮動視窗"}</h3><p>請在原生視窗查看。回到主清單使用方向鍵切換，Space 或 Esc 關閉。</p><p>若內容未出現，關閉原生模式，改用內嵌預覽。</p></div> : <><Preview key={selected.name} file={selected}/>{useNative&&nativeStatus==="error"&&<p role="alert">原生預覽請求失敗，已使用內嵌 fallback。</p>}</>) : <p className="hint">按空白鍵開始預覽</p>}</>:<p>請選取檔案</p>}</section></div>
    <footer>此版本只允許五個內建合成檔案，沒有使用者資料掃描、搬移或 AI。</footer></main>;
}
function App(){const [test,setTest]=useState(false);return test?<FixtureApp back={()=>setTest(false)}/>:<Workbench back={()=>setTest(true)}/>;}
createRoot(document.getElementById("root")!).render(<App/>);
