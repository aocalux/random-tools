let frame = null,
  timer = null,
  token = "",
  count = 0;
function log(kind, msg) {
  if (count++ >= 300) return;
  const d = document.createElement("div");
  d.className =
    "entry " + (kind === "error" ? "error" : kind === "warn" ? "warn" : "");
  d.textContent = String(msg).slice(0, 8000);
  output.append(d);
  output.scrollTop = output.scrollHeight;
}
function finish(status) {
  clearTimeout(timer);
  frame?.remove();
  frame = null;
  $("stop").disabled = true;
  $("run").disabled = false;
}
// The opaque-origin iframe owns the worker. Its CSP is inherited by blob workers.
function sandbox() {
  const workerSource = `const send = self.postMessage.bind(self); const format = v => {try {return typeof v==='string'?v:typeof v==='undefined'?'undefined':typeof v==='bigint'?String(v)+'n':typeof v==='function'?String(v):JSON.stringify(v)??String(v)}catch{return '[nicht darstellbar]'}}; let n=0; for(const k of ['log','info','warn','error','table']) console[k]=(...a)=>{if(n++<300)send({kind:k,text:a.map(format).join(' ').slice(0,8000)})}; console.clear=()=>send({kind:'clear'}); self.onmessage=async e=>{self.onmessage=null;try{const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;await new AsyncFunction(e.data)();send({kind:'done'})}catch(err){send({kind:'error',text:String(err)});send({kind:'failed'})}};`;
  const script = `const workerCode=${JSON.stringify(workerSource)};let worker;addEventListener('message',e=>{if(e.source!==parent||worker)return;const token=e.data.token;try{const url=URL.createObjectURL(new Blob([workerCode],{type:'text/javascript'}));worker=new Worker(url);setTimeout(()=>URL.revokeObjectURL(url),1000);worker.onmessage=m=>parent.postMessage({token,...m.data},'*');worker.onerror=m=>{parent.postMessage({token,kind:'error',text:m.message},'*');parent.postMessage({token,kind:'failed'},'*')};worker.postMessage(e.data.code)}catch(err){parent.postMessage({token,kind:'error',text:String(err)},'*');parent.postMessage({token,kind:'failed'},'*')}});`;
  return (
    "<!doctype html><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'\"><script>" +
    script +
    "<\/script>"
  );
}
function run(source = code.value, keep = false) {
  if (current === null && !keep) return;
  if (frame) finish("Abgebrochen");
  if (!keep) output.replaceChildren();
  count = 0;
  token = globalThis.crypto?.randomUUID?.() || String(Math.random());
  frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.hidden = true;
  frame.srcdoc = sandbox();
  const activeFrame = frame;
  frame.onload = () => {
    if (frame === activeFrame)
      activeFrame.contentWindow.postMessage(
        { token, code: prelude + "\n;\n" + source },
        "*",
      );
  };
  document.body.append(frame);
  $("stop").disabled = false;
  $("run").disabled = true;
  timer = setTimeout(() => {
    log("error", "Zeitlimit erreicht (5 Sekunden).");
    finish("Zeitlimit erreicht");
  }, 5000);
}
window.addEventListener("message", (e) => {
  if (
    !frame ||
    e.source !== frame.contentWindow ||
    e.origin !== "null" ||
    e.data?.token !== token
  )
    return;
  const { kind, text } = e.data;
  if (kind === "done" || kind === "failed")
    finish(kind === "done" ? "Fertig" : "Fehler");
  else if (kind === "clear") output.replaceChildren();
  else if (
    ["log", "info", "warn", "error", "table"].includes(kind) &&
    typeof text === "string"
  )
    log(kind, text);
});
$("run").onclick = () => {
  if (current !== null) {
    try {
      run();
    } catch (error) {
      log("error", String(error));
      finish("Fehler");
    }
  }
};
const history = [];
let historyIndex = 0;
$("repl").onsubmit = (e) => {
  e.preventDefault();
  const cmd = $("command").value;
  if (!cmd.trim()) return;
  if (cmd.trim() === ":prelude") {
    $("command").value = "";
    openPrelude();
    return;
  }
  history.push(cmd);
  historyIndex = history.length;
  $("command").value = "";
  if (frame) finish("Abgebrochen");
  count = 0;
  log("log", "› " + cmd);
  try {
    run(
      "try { const __jslabResult = await eval(" +
        JSON.stringify(cmd) +
        "); if (__jslabResult !== undefined) console.log(__jslabResult); } catch(e) { throw e; }",
      true,
    );
  } catch (error) {
    log("error", String(error));
    finish("Fehler");
  }
};
$("command").onkeydown = (e) => {
  if (e.key === "ArrowUp" || e.key === "ArrowDown") {
    e.preventDefault();
    historyIndex = Math.max(
      0,
      Math.min(history.length, historyIndex + (e.key === "ArrowUp" ? -1 : 1)),
    );
    $("command").value = history[historyIndex] || "";
  }
};
$("stop").onclick = () => {
  log("warn", "Ausführung abgebrochen.");
  finish("Abgebrochen");
};
render();
