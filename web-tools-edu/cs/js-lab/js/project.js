// A project is plain UTF-8 JSON with relative file paths.
let files = new Map([["main.js", code.value]]),
  current = "main.js",
  projectName = "Projekt",
  tabs = ["main.js"],
  collapsed = new Set();
function stash() {
  if (current !== null) files.set(current, code.value);
}
function showFile(p) {
  current = p;
  code.value = p === null ? "" : files.get(p);
  hide();
  render();
  drawTree();
}
function closeTab(p) {
  stash();
  const i = tabs.indexOf(p);
  tabs = tabs.filter((x) => x !== p);
  if (current === p) showFile(tabs[Math.min(i, tabs.length - 1)] ?? null);
  else drawTree();
}
function validPath(p) {
  return (
    typeof p === "string" &&
    p.length <= 240 &&
    p.endsWith(".js") &&
    p
      .split("/")
      .every((x) => x && x !== "." && x !== ".." && !/[\\:\x00-\x1f]/.test(x))
  );
}
function selectFile(p) {
  stash();
  current = p;
  code.value = files.get(p);
  if (!tabs.includes(p)) tabs.push(p);
  hide();
  render();
  drawTree();
}
function drawTree() {
  const tree = $("tree");
  tree.replaceChildren();
  $("projectname").textContent = projectName;
  $("filename").textContent = current ?? "";
  $("code").disabled = current === null;
  document.querySelector(".editor").hidden = current === null;
  $("empty").hidden = current !== null;
  const seen = new Set();
  for (const p of [...files.keys()].sort()) {
    const parts = p.split("/");
    for (let i = 0; i < parts.length; i++) {
      const path = parts.slice(0, i + 1).join("/");
      if (seen.has(path)) continue;
      seen.add(path);
      if (
        parts
          .slice(0, i)
          .some((_, j) => collapsed.has(parts.slice(0, j + 1).join("/")))
      )
        continue;
      const folder = i < parts.length - 1;
      const row = document.createElement("div");
      row.className = "treeitem" + (path === current ? " selected" : "");
      row.style.paddingLeft = 8 + i * 12 + (folder ? 0 : 14) + "px";
      const label = document.createElement("span");
      label.textContent =
        (folder ? (collapsed.has(path) ? "▸ " : "▾ ") : "") + parts[i];
      row.append(label);
      row.onclick = () => {
        if (folder) {
          collapsed.has(path) ? collapsed.delete(path) : collapsed.add(path);
          drawTree();
        } else selectFile(path);
      };
      if (!folder) {
        for (const [symbol, action] of [
          ["✎", () => renameFile(path)],
          ["×", () => removeFile(path)],
        ]) {
          const btn = document.createElement("button");
          btn.textContent = symbol;
          btn.title = symbol === "✎" ? "Umbenennen / verschieben" : "Löschen";
          btn.onclick = (e) => {
            e.stopPropagation();
            action();
          };
          row.append(btn);
        }
      }
      tree.append(row);
    }
  }
  $("tabs").replaceChildren();
  for (const p of tabs) {
    const tab = document.createElement("div");
    tab.className = "tab" + (p === current ? " selected" : "");
    const btn = document.createElement("button");
    btn.textContent = p.split("/").pop();
    btn.title = p;
    btn.onclick = () => selectFile(p);
    const close = document.createElement("button");
    close.className = "tabclose";
    close.textContent = "×";
    close.title = "Tab schließen";
    close.setAttribute("aria-label", p + " schließen");
    close.onclick = () => closeTab(p);
    tab.append(btn, close);
    $("tabs").append(tab);
  }
}
function available(p) {
  return (
    validPath(p) &&
    ![...files.keys()].some(
      (x) => x === p || x.startsWith(p + "/") || p.startsWith(x + "/"),
    )
  );
}
function renameFile(p) {
  stash();
  const n = prompt("Neuer Dateipfad:", p);
  if (!n || n === p) return;
  if (!available(n)) return alert("Ungültiger oder bereits vorhandener Pfad.");
  files.set(n, files.get(p));
  files.delete(p);
  tabs = tabs.map((x) => (x === p ? n : x));
  if (current === p) current = n;
  drawTree();
}
function removeFile(p) {
  if (!confirm(p + " löschen?")) return;
  stash();
  files.delete(p);
  tabs = tabs.filter((x) => x !== p);
  if (!files.size) files.set("main.js", "");
  if (current === p) showFile(tabs[0] ?? null);
  else drawTree();
}
$("add").onclick = () => {
  const p = prompt("Dateipfad, z. B. utils/math.js:", "");
  if (!p) return;
  if (!available(p)) return alert("Ungültiger oder bereits vorhandener Pfad.");
  files.set(p, "");
  selectFile(p);
};
let prelude = "";
function serialize() {
  stash();
  return JSON.stringify(
    {
      format: "jslab",
      version: 1,
      name: projectName,
      active: current,
      prelude,
      files: [...files].map(([path, source]) => ({ path, source })),
    },
    null,
    2,
  );
}
function loadProject(text) {
  const obj = JSON.parse(text);
  if (
    obj.format !== "jslab" ||
    obj.version !== 1 ||
    !Array.isArray(obj.files) ||
    !obj.files.length ||
    obj.files.length > 500
  )
    throw Error("Ungültiges Projekt");
  const next = new Map();
  for (const f of obj.files) {
    if (
      !validPath(f.path) ||
      typeof f.source !== "string" ||
      [...next.keys()].some(
        (x) =>
          x === f.path ||
          x.startsWith(f.path + "/") ||
          f.path.startsWith(x + "/"),
      )
    )
      throw Error("Ungültiger Dateipfad");
    next.set(f.path, f.source);
  }
  if (obj.prelude !== undefined && typeof obj.prelude !== "string")
    throw Error("Ungültiger Prelude");
  prelude = obj.prelude || "";
  files = next;
  projectName = String(obj.name || "Projekt").slice(0, 100);
  current =
    obj.active === null
      ? null
      : files.has(obj.active)
        ? obj.active
        : files.keys().next().value;
  tabs = current === null ? [] : [current];
  collapsed.clear();
  showFile(current);
}
$("projectname").onclick = () => {
  const n = prompt("Projektname:", projectName);
  if (n) {
    projectName = n;
    drawTree();
  }
};
$("save").onclick = () => {
  const url = URL.createObjectURL(
    new Blob([serialize()], { type: "text/plain;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = projectName.replace(/[^\w.-]/g, "_") + ".jslab";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$("open").onclick = () => $("file").click();
$("file").onchange = async () => {
  const f = $("file").files[0];
  try {
    if (!f) return;
    if (f.size > 5000000) throw Error("Maximal 5 MB");
    if (!confirm("Aktuelles Projekt ersetzen?")) return;
    const text = await f.text();
    if (f.name.endsWith(".jslab")) loadProject(text);
    else
      loadProject(
        JSON.stringify({
          format: "jslab",
          version: 1,
          name: f.name,
          files: [{ path: "main.js", source: text }],
        }),
      );
  } catch (e) {
    alert(e.message);
  } finally {
    $("file").value = "";
  }
};
drawTree();
