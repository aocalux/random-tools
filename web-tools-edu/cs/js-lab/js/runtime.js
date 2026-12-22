let frame = null,
  timer = null,
  token = "",
  count = 0,
  remaining = 86400000,
  timerStarted = 0;

const inputDialog = $("inputDialog");
const inputQueue = [];
let activeInput = null;

function log(kind, msg) {
  if (count++ >= 100000) return;
  const d = document.createElement("div");
  d.className =
    "entry " + (kind === "error" ? "error" : kind === "warn" ? "warn" : "");
  d.textContent = String(msg).slice(0, 8000);
  output.append(d);
  output.scrollTop = output.scrollHeight;
}
function pauseTimer() {
  if (timer === null) return;
  clearTimeout(timer);
  timer = null;
  remaining = Math.max(0, remaining - (performance.now() - timerStarted));
}
function resumeTimer() {
  if (!frame || timer !== null) return;
  timerStarted = performance.now();
  timer = setTimeout(() => {
    timer = null;
    log("error", "Zeitlimit erreicht (5 Sekunden).");
    finish();
  }, remaining);
}
function finish() {
  clearTimeout(timer);
  timer = null;
  inputQueue.length = 0;
  activeInput = null;
  if (inputDialog.open) inputDialog.close();
  frame?.remove();
  frame = null;
  $("stop").disabled = true;
  $("run").disabled = false;
}

// Only the main page presents UI; the Worker receives a string or null.
function nextInput() {
  if (activeInput || !frame) return;
  if (!inputQueue.length) {
    resumeTimer();
    return;
  }
  pauseTimer();
  activeInput = inputQueue.shift();
  $("inputMessage").textContent = activeInput.message;
  $("inputValue").value = activeInput.defaultValue;
  if (!inputDialog.open) inputDialog.showModal();
  $("inputValue").focus();
  $("inputValue").select();
}
function answerInput(value) {
  if (!activeInput || !frame) return;
  const id = activeInput.id;
  activeInput = null;
  frame.contentWindow.postMessage({ token, kind: "input-result", id, value }, "*");
  if (!inputQueue.length) inputDialog.close();
  nextInput();
}
$("inputForm").onsubmit = (e) => {
  e.preventDefault();
  answerInput($("inputValue").value);
};
$("inputCancel").onclick = () => answerInput(null);
inputDialog.addEventListener("cancel", (e) => {
  e.preventDefault();
  answerInput(null);
});

// Serialized into a dedicated Worker. This function has no DOM access.
function workerMain() {
  const send = self.postMessage.bind(self);
  const format = (v) => {
    try {
      return typeof v === "string" ? v
        : typeof v === "undefined" ? "undefined"
        : typeof v === "bigint" ? String(v) + "n"
        : typeof v === "function" ? String(v)
        : JSON.stringify(v) ?? String(v);
    } catch { return "[nicht darstellbar]"; }
  };
  let n = 0;
  for (const k of ["log", "info", "warn", "error", "table"])
    console[k] = (...a) => {
      if (n++ < 100000) send({ kind: k, text: a.map(format).join(" ").slice(0, 8000) });
    };
  console.clear = () => send({ kind: "clear" });

  let nextId = 0;
  const pending = new Map();
  self.input = (message = "", defaultValue = "") =>
    new Promise((resolve) => {
      const id = ++nextId;
      pending.set(id, resolve);
      send({
        kind: "input", id,
        message: String(message).slice(0, 8000),
        defaultValue: String(defaultValue).slice(0, 8000),
      });
    });

  let started = false;
  self.onmessage = async ({ data }) => {
    if (data.kind === "input-result") {
      const resolve = pending.get(data.id);
      if (resolve) {
        pending.delete(data.id);
        resolve(data.value);
      }
      return;
    }
    if (started || data.kind !== "start") return;
    started = true;
    try {
      const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
      const prefix = data.prelude + "\n;\n";
      if (!data.interactive) {
        await new AsyncFunction(prefix + data.source)();
      } else {
        // Compile an expression first to permit top-level await in the terminal.
        // Fall back to the existing eval behavior for ordinary statements.
        let execute;
        try {
          execute = new AsyncFunction(prefix + "return (" + data.source + "\n);");
        } catch {
          try {
            new Function(data.source);
            execute = new AsyncFunction(prefix + "return await eval(" + JSON.stringify(data.source) + ");");
          } catch {
            execute = new AsyncFunction(prefix + data.source);
          }
        }
        const result = await execute();
        if (result !== undefined) console.log(result);
      }
      send({ kind: "done" });
    } catch (err) {
      send({ kind: "error", text: String(err) });
      send({ kind: "failed" });
    }
  };
}

// The opaque-origin iframe owns the Worker. Its CSP is inherited by blob workers.
function sandbox() {
  const workerSource = "(" + workerMain.toString() + ")();";
  const script = `const workerCode=${JSON.stringify(workerSource)};
  let worker, workerURL, token;
  addEventListener("pagehide", () => {
    worker?.terminate();
    if (workerURL) URL.revokeObjectURL(workerURL);
  });
  addEventListener("message", e => {
    if (e.source !== parent) return;
    if (worker) {
      if (e.data.token === token && e.data.kind === "input-result")
        worker.postMessage(e.data);
      return;
    }
    if (e.data.kind !== "start") return;
    token = e.data.token;
    try {
      // Keep the worker URL until teardown for Safari compatibility.
      workerURL = URL.createObjectURL(new Blob([workerCode], {type:"text/javascript"}));
      worker = new Worker(workerURL);
      worker.onmessage = m => parent.postMessage({...m.data, token}, "*");
      worker.onerror = m => {
        parent.postMessage({token,kind:"error",text:m.message},"*");
        parent.postMessage({token,kind:"failed"},"*");
      };
      worker.postMessage(e.data);
    } catch (err) {
      parent.postMessage({token,kind:"error",text:String(err)},"*");
      parent.postMessage({token,kind:"failed"},"*");
    }
  });`;
  return (
    "<!doctype html><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'\"><script>" +
    script +
    "<\/script>"
  );
}
function run(source = code.value, keep = false) {
  if (current === null && !keep) return;
  if (frame) finish();
  if (!keep) output.replaceChildren();
  count = 0;
  remaining = 86400000;
  token = globalThis.crypto?.randomUUID?.() || String(Math.random());
  frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.hidden = true;
  frame.srcdoc = sandbox();
  const activeFrame = frame;
  frame.onload = () => {
    if (frame === activeFrame)
      activeFrame.contentWindow.postMessage(
        { token, kind: "start", source, prelude, interactive: keep },
        "*",
      );
  };
  document.body.append(frame);
  $("stop").disabled = false;
  $("run").disabled = true;
  resumeTimer();
}
window.addEventListener("message", (e) => {
  if (
    !frame ||
    e.source !== frame.contentWindow ||
    e.origin !== "null" ||
    e.data?.token !== token
  ) return;
  const { kind, text } = e.data;
  if (kind === "done" || kind === "failed") finish();
  else if (kind === "clear") output.replaceChildren();
  else if (kind === "input") {
    const { id, message, defaultValue } = e.data;
    if (!Number.isSafeInteger(id) || id < 1 ||
        typeof message !== "string" || typeof defaultValue !== "string") return;
    if (inputQueue.length >= 30) {
      log("error", "Zu viele gleichzeitige Eingaben.");
      finish();
      return;
    }
    inputQueue.push({ id, message: message.slice(0, 8000), defaultValue: defaultValue.slice(0, 8000) });
    nextInput();
  } else if (
    ["log", "info", "warn", "error", "table"].includes(kind) &&
    typeof text === "string"
  ) log(kind, text);
});
$("run").onclick = () => {
  if (current !== null) {
    try { run(); }
    catch (error) { log("error", String(error)); finish(); }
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
  if (frame) finish();
  count = 0;
  log("log", "› " + cmd);
  try { run(cmd, true); }
  catch (error) { log("error", String(error)); finish(); }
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
  finish();
};
render();
