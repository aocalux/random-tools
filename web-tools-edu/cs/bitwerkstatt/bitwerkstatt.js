const getByID = (id) => document.getElementById(id);
const systems = { 2: "Binär", 10: "Dezimal", 16: "Hexadezimal" };
const bases = [2, 10, 16];

// there may be a more elegant way of doing this but i don't care
const baseMark = { 2: "₂", 10: "₁₀", 16: "₁₆" };
const superscript = "⁰¹²³⁴⁵⁶⁷⁸⁹";

// formats n
function notation(value, base) {
    return value.toString(base).toUpperCase();
}

function parseValue(text, base) {
    let digits = text.trim().toUpperCase();

    if (base !== 10) digits = digits.replace(/\s+/g, "");
    if (base === 2) digits = digits.replace(/^0B/, "");
    if (base === 16) digits = digits.replace(/^0X/, "");

    const patterns = { 2: /^[01]+$/, 10: /^[0-9]+$/, 16: /^[0-9A-F]+$/ };
    const allowed = { 2: "0 und 1", 10: "0 bis 9", 16: "0 bis 9 und A bis F" };

    if (!digits) throw new Error("Gib eine Zahl ein.");

    if (!patterns[base].test(digits)) {
        throw new Error("Erlaubte Ziffern in diesem System sind " + allowed[base] + ".");
    }

    if (digits.length > 32) throw new Error("Verwende höchstens 32 Ziffern.");

    const prefix = { 2: "0b", 10: "", 16: "0x" }[base];
    return { digits, value: BigInt(prefix + digits) };
}

function appendElement(tag, parent, content, className) {
    const node = document.createElement(tag);

    if (content !== undefined) node.textContent = content;
    if (className) node.className = className;
    parent.append(node);
    return node;
}

// tabs
function showPanel(id) {
    document.querySelectorAll("nav button[aria-controls]").forEach((button) => {
        const panel = button.getAttribute("aria-controls");
        const active = panel === id;
        button.setAttribute("aria-pressed", String(active));
        getByID(panel).hidden = !active;
    });
}

document.querySelectorAll("nav button[aria-controls]").forEach((button) => {
    button.onclick = () => showPanel(button.getAttribute("aria-controls"));
});

// hex patterns
let byte = 42;
const bitButtons = [];

for (let group = 0; group < 2; group++) {
    const container = appendElement("div", getByID("board"), undefined, "bits");

    for (let column = 0; column < 4; column++) {
        const exponent = 7 - (group * 4 + column);
        const weight = 2 ** exponent;
        const cell = appendElement("div", container);
        appendElement("span", cell, String(weight), "weight");
        const button = appendElement("button", cell, "", "bit");

        button.type = "button";
        button.setAttribute("aria-label", "Bit mit Stellenwert " + weight);
        button.onclick = () => {
            byte ^= weight;
            renderBoard();
        };
        bitButtons.push(button);
    }
}

function renderBoard() {
    const binary = notation(byte, 2).padStart(8, "0");
    const hex = notation(byte, 16).padStart(2, "0");

    bitButtons.forEach((button, index) => {
        button.textContent = binary[index];
        const active = binary[index] === "1";
        button.setAttribute("aria-pressed", String(active));
    });

    getByID("board-bin").textContent = binary.slice(0, 4) + " " + binary.slice(4);
    getByID("board-dec").textContent = byte;
    getByID("board-hex").textContent = hex;
}

function updateVisibleNotations() {
    const binary = getByID("show-bin").checked;
    const decimal = getByID("show-dec").checked;
    const hex = getByID("show-hex").checked;

    getByID("binary-result").hidden = !binary;
    getByID("decimal-result").hidden = !decimal;
    getByID("hex-result").hidden = !hex;
    getByID("board-results").hidden = !(binary || decimal || hex);
}

for (const id of ["show-bin", "show-dec", "show-hex"]) {
    getByID(id).onchange = updateVisibleNotations;
}

for (let digit = 0; digit < 16; digit++) {
    const button = appendElement("button", getByID("digit-table"));
    button.type = "button";
    appendElement("strong", button, notation(digit, 16));
    button.append(notation(digit, 2).padStart(4, "0"));

    button.onclick = () => {
        byte = digit;
        renderBoard();
    };
}

function option(select, value, label) {
    appendElement("option", select, label).value = String(value);
}

function updateTargets(preferred) {
    const available = bases.filter((base) => base !== Number(getByID("source").value));
    getByID("target").replaceChildren();
    available.forEach((base) => option(getByID("target"), base, systems[base]));
    if (available.includes(preferred)) getByID("target").value = String(preferred);
}

// controls
function makeControls(host) {
    host.replaceChildren();
    const bar = appendElement("div", host, undefined, "controls");
    const next = appendElement("button", bar, "Nächster Schritt", "primary");
    const back = appendElement("button", bar, "Schritt zurück");
    const all = appendElement("button", bar, "Alles zeigen");
    const reset = appendElement("button", bar, "Zurücksetzen");

    return { next, back, all, reset };
}

function progressive(host, count, render) {
    let visible = 0;
    const controls = makeControls(host);

    function update() {
        render(visible);
        controls.next.disabled = visible === count;
        controls.back.disabled = visible === 0;
        controls.all.disabled = visible === count;
        controls.reset.disabled = visible === 0;
    }

    controls.next.onclick = () => {
        visible++;
        update();
    };

    controls.back.onclick = () => {
        visible--;
        update();
    };

    controls.all.onclick = () => {
        visible = count;
        update();
    };

    controls.reset.onclick = () => {
        visible = 0;
        update();
    };
    update();
}

// conversion
function conversionLines({ digits, value }, from, to) {
    if (from !== 10 && to !== 10) {
        const groups = from === 2
            ? digits.padStart(Math.ceil(digits.length / 4) * 4, "0").match(/.{4}/g)
            : [...digits];
        const mapped = groups.map((group) =>
            notation(parseInt(group, from), to).padStart(to === 2 ? 4 : 1, "0"),
        );

        const marks = groups.map((group) => group + baseMark[from]);
        const lines = marks.map((mark, index) => mark + " = " + mapped[index] + baseMark[to]);
        return [groups.join(" | ") + baseMark[from], ...lines];
    }

    if (to === 10) {
        const lines = [];
        const products = [];

        [...digits].reverse().forEach((digit, exponent) => {
            const decimalDigit = parseInt(digit, from);
            const power = String(exponent).replace(/./g, (digit) => superscript[Number(digit)]);
            const product = BigInt(decimalDigit) * BigInt(from) ** BigInt(exponent);
            const factor = decimalDigit >= 10 ? digit + "₁₆ (= " + decimalDigit + "₁₀)" : digit;
            lines.push({ prompt: factor + " × " + from + power + " =", solution: String(product) });
            products.push(product);
        });

        lines.push({ conclusion: products.join(" + ") + " = " + notation(value, to) + baseMark[to] });
        return lines;
    }

    const lines = [];
    const divisor = BigInt(to);
    let remaining = value;

    do {
        const quotient = remaining / divisor;
        const rest = remaining % divisor;
        const digit = notation(rest, to);
        lines.push({
            division: [remaining, ":", to, "=", quotient, "Rest", rest + (rest >= 10n ? " (= " + digit + "₁₆)" : "")],
        });
        remaining = quotient;
    } while (remaining > 0n);

    lines.push("Reste von unten nach oben lesen ↑");
    return lines;
}

function renderConverter() {
    getByID("convert-error").textContent = "";
    const host = getByID("convert-steps");
    host.replaceChildren();

    try {
        const from = Number(getByID("source").value);
        const to = Number(getByID("target").value);
        const parsed = parseValue(getByID("value").value, from);
        const controls = appendElement("div", host);
        const paper = appendElement("div", host, undefined, "paper");
        appendElement("p", paper, parsed.digits + baseMark[from] + " → " + systems[to], "paper-problem");
        const steps = [];
        let divisionBody;
        const lines = conversionLines(parsed, from, to);

        lines.forEach((line) => {
            if (line.division) {
                if (!divisionBody) {
                    const scroller = appendElement("div", paper, undefined, "scroller");
                    const table = appendElement("table", scroller, undefined, "division");
                    table.setAttribute("aria-label", "Divisionen mit Rest");
                    divisionBody = appendElement("tbody", table);
                }
                const row = appendElement("tr", divisionBody);
                const cells = line.division.map((part, index) =>
                    appendElement("td", row, String(part), [0, 2, 4].includes(index) ? "numeric" : ""));
                steps.push((visible) => { row.hidden = !visible; });
                steps.push((visible) => { cells[4].classList.toggle("unrevealed", !visible); });
                steps.push((visible) => {
                    cells[5].classList.toggle("unrevealed", !visible);
                    cells[6].classList.toggle("unrevealed", !visible);
                });
                return;
            }

            if (line.conclusion) {
                const row = appendElement("p", paper, line.conclusion, "paper-result");
                steps.push((visible) => { row.hidden = !visible; });
                return;
            }

            if (typeof line === "string") {
                const row = appendElement("p", paper, line, "paper-line");
                steps.push((visible) => { row.hidden = !visible; });
                return;
            }

            const row = appendElement("p", paper, line.prompt, "paper-line");
            const solution = appendElement("span", row, " " + line.solution);
            steps.push((visible) => { row.hidden = !visible; });
            steps.push((visible) => { solution.hidden = !visible; });
        });

        if (to !== 10) {
            const result = appendElement("p", paper, "= " + notation(parsed.value, to) + baseMark[to], "paper-result");
            steps.push((visible) => { result.hidden = !visible; });
        }

        progressive(controls, steps.length, (visible) => {
            steps.forEach((show, index) => show(index < visible));
        });

    } catch (error) {
        getByID("convert-error").textContent = error.message;
    }
}

// maths
function arithmeticColumns(left, right, base, subtract) {
    const width = Math.max(left.length, right.length);
    const a = left.padStart(width, "0");
    const b = right.padStart(width, "0");
    const columns = [];
    let incoming = 0;

    for (let index = width - 1; index >= 0; index--) {
        const first = parseInt(a[index], base);
        const second = parseInt(b[index], base);
        const total = subtract ? first - second - incoming : first + second + incoming;
        const outgoing = subtract ? Number(total < 0) : Number(total >= base);
        const digit = (total + base) % base;
        columns.push({ index, incoming, outgoing, digit });
        incoming = outgoing;
    }

    return columns;
}

function drawArithmetic(left, right, base, subtract, columns, visible, negative) {
    const host = getByID("arithmetic-board");
    host.replaceChildren();
    const table = appendElement("table", host, undefined, "arithmetic");
    table.setAttribute("aria-label", "Schriftliche " + (subtract ? "Subtraktion" : "Addition") + " in " + systems[base]);
    const width = columns.length;
    const ordered = [...columns].reverse();
    const leftDigits = left.digits.padStart(width, " ");
    const rightDigits = right.digits.padStart(width, " ");
    const activeColumn = visible < width ? width - 1 - visible : -1;

    function row(label, extra, cells, className = "") {
        const tr = appendElement("tr", table, undefined, className);
        const heading = appendElement("th", tr, label);
        heading.scope = "row";
        if (className === "carry") heading.setAttribute("aria-label", subtract ? "Entlehnung" : "Übertrag");
        appendElement("td", tr, extra);
        cells.forEach((content, index) => appendElement("td", tr, content, index === activeColumn ? "active" : ""));
    }

    const carries = ordered.map(({ index, incoming }) => {
        const previousStep = width - 2 - index;
        return incoming && previousStep < visible ? String(incoming) : "";
    });

    const leading = !subtract && visible === width && ordered[0].outgoing ? "1" : "";
    row("", "", [...leftDigits]);
    row(subtract ? "−" : "+", "", [...rightDigits]);
    row("", leading, carries, "carry");
    const visibleDigits = ordered.map(({ index, digit }) => width - 1 - index < visible ? notation(digit, base) : "");

    if (visible === width) {
        const full = notation(subtract ? left.value - right.value : left.value + right.value, base);
        const aligned = full.padStart(width, " ");
        row("=", negative ? "−" : leading, [...aligned.slice(-width)], "answer-row");
    } else {
        row("=", "", visibleDigits, "answer-row");
    }
}

function renderArithmetic() {
    getByID("arithmetic-error").textContent = "";
    getByID("arithmetic-board").replaceChildren();
    getByID("arithmetic-controls").replaceChildren();
    getByID("arithmetic-board").classList.remove("arithmetic-frame");
    try {
        const base = Number(getByID("arithmetic-base").value);
        let left = parseValue(getByID("left").value, base);
        let right = parseValue(getByID("right").value, base);
        const subtract = getByID("operation").value === "-";
        const negative = subtract && left.value < right.value;
        if (negative) [left, right] = [right, left];
        const columns = arithmeticColumns(left.digits, right.digits, base, subtract);
        getByID("arithmetic-board").classList.add("arithmetic-frame");
        progressive(getByID("arithmetic-controls"), columns.length, (visible) => {
            drawArithmetic(left, right, base, subtract, columns, visible, negative);
            if (negative) appendElement("div", getByID("arithmetic-board"), "Für den Betrag sind die Operanden vertauscht.");
        });
    } catch (error) {
        getByID("arithmetic-error").textContent = error.message;
    }
}

// init
bases.forEach((base) => {
    option(getByID("source"), base, systems[base]);
    option(getByID("arithmetic-base"), base, systems[base]);
});

updateTargets(10);
getByID("source").onchange = () => {
    updateTargets(Number(getByID("target").value));
    renderConverter();
};

getByID("target").onchange = renderConverter;
getByID("value").oninput = renderConverter;
getByID("convert-form").onsubmit = (event) => event.preventDefault();
getByID("arithmetic-form").onsubmit = (event) => event.preventDefault();
getByID("arithmetic-base").onchange = renderArithmetic;
getByID("operation").onchange = renderArithmetic;
getByID("left").oninput = renderArithmetic;
getByID("right").oninput = renderArithmetic;

renderBoard();
updateVisibleNotations();
renderConverter();
renderArithmetic();
