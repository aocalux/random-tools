"use strict";
const $ = (id) => document.getElementById(id);
const code = $("code"),
  output = $("output"),
  suggest = $("suggest");
code.value = "";
const escapeHTML = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const keywords =
  "const let var function return if else for while do switch case break continue new class extends async await try catch finally throw typeof instanceof in of true false null undefined import export default delete void this".split(
    " ",
  );
function render() {
  const pattern =
    /(\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:0[xX][\da-fA-F]+|0[bB][01]+|0[oO][0-7]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)(?:n)?\b|\b[A-Za-z_$][\w$]*\b)/g;
  let result = "",
    last = 0;
  for (const m of code.value.matchAll(pattern)) {
    result += escapeHTML(code.value.slice(last, m.index));
    const t = m[0];
    const cls =
      t.startsWith("//") || t.startsWith("/*")
        ? "comment"
        : /^["'`]/.test(t)
          ? "str"
          : /^\d/.test(t)
            ? "num"
            : keywords.includes(t)
              ? "kw"
              : /^(console|Math|JSON|Object|Array|String|Number|Promise|Date|Map|Set|RegExp|Error|Symbol|BigInt)$/.test(
                    t,
                  )
                ? "builtin"
                : /^\s*\(/.test(code.value.slice(m.index + t.length))
                  ? "fn"
                  : /^[A-Za-z_$]/.test(t)
                    ? "variable"
                    : "";
    result += cls
      ? `<span class="${cls}">${escapeHTML(t)}</span>`
      : escapeHTML(t);
    last = m.index + t.length;
  }
  $("highlight").innerHTML = result + escapeHTML(code.value.slice(last)) + "\n";
  $("lines").textContent = code.value
    .split("\n")
    .map((_, i) => i + 1)
    .join("\n");
  sync();
  position();
}
function sync() {
  $("highlight").scrollTop = code.scrollTop;
  $("highlight").scrollLeft = code.scrollLeft;
  $("lines").scrollTop = code.scrollTop;
  if (!suggest.hidden) placeSuggestions();
}
function position() {
  const s = code.value.slice(0, code.selectionStart).split("\n");
  $("position").textContent = s.length + ":" + (s.at(-1).length + 1);
}
let choices = [],
  active = 0,
  prefix = "";
const members = {
  console: ["log", "warn", "error", "info", "table", "clear"],
  Math: Object.getOwnPropertyNames(Math),
  JSON: ["parse", "stringify"],
  Object: Object.getOwnPropertyNames(Object),
  Array: Object.getOwnPropertyNames(Array),
  Number: Object.getOwnPropertyNames(Number),
  String: Object.getOwnPropertyNames(String),
};
function complete(force = false) {
  if (code.selectionStart !== code.selectionEnd) return hide();
  const before = code.value.slice(0, code.selectionStart),
    m = before.match(/([\w$]+)\.([\w$]*)$/);
  prefix = m ? m[2] : (before.match(/[\w$]+$/) || [""])[0];
  if (!force && !prefix && !m) return hide();
  const names = m
    ? members[m[1]] || [
        "length",
        "map",
        "filter",
        "reduce",
        "push",
        "pop",
        "slice",
        "includes",
        "forEach",
        "join",
        "split",
        "trim",
        "toUpperCase",
      ]
    : [
        ...keywords,
        ...Object.keys(members),
        "Date",
        "Promise",
        "Set",
        "Map",
        "RegExp",
        "input",
        "parseInt",
        "parseFloat",
        "setTimeout",
        "clearTimeout",
        ...Array.from(
          (prelude + "\n" + code.value).matchAll(
            /\b(?:let|const|var|function|class)\s+([\w$]+)/g,
          ),
          (x) => x[1],
        ),
      ];
  choices = [...new Set(names)]
    .filter((x) => x.startsWith(prefix) && x !== prefix)
    .sort()
    .slice(0, 30);
  active = 0;
  drawChoices();
}
// With wrapping disabled, each newline advances the caret by one editor line.
function placeSuggestions() {
  const rect = code.getBoundingClientRect(),
    style = getComputedStyle(code);
  const before = code.value.slice(0, code.selectionStart);
  const lineHeight = parseFloat(style.lineHeight);
  const row = before.split("\n").length - 1;
  const y =
    rect.top +
    code.clientTop +
    parseFloat(style.paddingTop) +
    row * lineHeight -
    code.scrollTop;

  // Measure only the current line, preserving tabs and trailing spaces.
  const mirror = document.createElement("span");
  Object.assign(mirror.style, {
    position: "fixed",
    visibility: "hidden",
    left: "0",
    top: "0",
    whiteSpace: "pre",
    fontFamily: style.fontFamily,
    fontSize: style.fontSize,
    fontWeight: style.fontWeight,
    letterSpacing: style.letterSpacing,
    tabSize: style.tabSize,
    fontVariantLigatures: style.fontVariantLigatures,
    fontKerning: style.fontKerning,
    width: "max-content",
  });
  mirror.textContent = before.slice(before.lastIndexOf("\n") + 1);
  document.body.append(mirror);
  const x =
    rect.left +
    code.clientLeft +
    parseFloat(style.paddingLeft) +
    mirror.getBoundingClientRect().width -
    code.scrollLeft;
  mirror.remove();
  if (y < rect.top - 2 || y > rect.bottom || x < rect.left || x > rect.right) {
    hide();
    return;
  }
  const width = Math.min(240, window.innerWidth - 16);
  suggest.style.width = width + "px";
  suggest.style.left =
    Math.max(8, Math.min(x, window.innerWidth - width - 8)) + "px";
  const below = window.innerHeight - y - lineHeight - 4,
    above = y - 8;
  const upward = below < Math.min(180, suggest.scrollHeight) && above > below;
  suggest.style.maxHeight =
    Math.max(24, Math.min(180, upward ? above : below)) + "px";
  suggest.style.top =
    (upward ? Math.max(8, y - suggest.offsetHeight) : y + lineHeight) + "px";
}
window.addEventListener("resize", () => {
  if (!suggest.hidden) placeSuggestions();
});
function hide() {
  suggest.hidden = true;
  choices = [];
}
function drawChoices() {
  suggest.replaceChildren();
  suggest.hidden = !choices.length;
  choices.forEach((v, i) => {
    const b = document.createElement("button");
    b.textContent = v;
    b.className = i === active ? "active" : "";
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = () => accept(i);
    suggest.append(b);
  });
  if (choices.length) {
    placeSuggestions();
    const item = suggest.children[active];
    if (item.offsetTop < suggest.scrollTop) suggest.scrollTop = item.offsetTop;
    else if (
      item.offsetTop + item.offsetHeight >
      suggest.scrollTop + suggest.clientHeight
    )
      suggest.scrollTop =
        item.offsetTop + item.offsetHeight - suggest.clientHeight;
  }
}
function insert(
  s,
  start = code.selectionStart,
  end = code.selectionEnd,
  offset = s.length,
) {
  code.setRangeText(s, start, end, "end");
  code.setSelectionRange(start + offset, start + offset);
  render();
}
function accept(i = active) {
  if (!choices[i]) return;
  insert(choices[i], code.selectionStart - prefix.length);
  hide();
  code.focus();
}
code.addEventListener("input", () => {
  render();
  complete();
});
code.addEventListener("scroll", sync);
code.addEventListener("click", () => {
  position();
  hide();
});
code.addEventListener("keyup", (e) => {
  position();
  if (
    ["ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"].includes(
      e.key,
    )
  )
    hide();
});
code.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault();
    run();
    return;
  }
  if (e.ctrlKey && e.code === "Space") {
    e.preventDefault();
    complete(true);
    return;
  }
  if (e.key === "Escape") {
    hide();
    return;
  }
  if (
    choices.length &&
    ["ArrowDown", "ArrowUp", "Tab", "Enter"].includes(e.key)
  ) {
    e.preventDefault();
    if (e.key === "Tab" || e.key === "Enter") accept();
    else {
      active =
        (active + (e.key === "ArrowDown" ? 1 : -1) + choices.length) %
        choices.length;
      drawChoices();
    }
    return;
  }
  if (e.key === "Tab") {
    e.preventDefault();
    insert("  ");
  } else if (e.key === "Enter") {
    e.preventDefault();
    const line = code.value.slice(0, code.selectionStart).split("\n").at(-1);
    insert(
      "\n" +
        (line.match(/^\s*/) || [""])[0] +
        (/[\{\[]\s*$/.test(line) ? "  " : ""),
    );
  } else if (
    !e.ctrlKey &&
    !e.metaKey &&
    "([{\"'".includes(e.key) &&
    e.key.length === 1
  ) {
    e.preventDefault();
    const pairs = { "(": ")", "[": "]", "{": "}", '"': '"', "'": "'" };
    const selected = code.value.slice(code.selectionStart, code.selectionEnd);
    insert(
      e.key + selected + pairs[e.key],
      code.selectionStart,
      code.selectionEnd,
      1 + selected.length,
    );
    hide();
  }
});
