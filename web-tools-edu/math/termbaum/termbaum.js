function tokenize(source) {
    const tokens = [];
    const aliases = { "−": "-", "·": "*", "×": "*", "÷": "/", ":": "/" };
    const raisedDigits = "⁰¹²³⁴⁵⁶⁷⁸⁹";
    const pattern = /\s+|\d+(?:[.,]\d+)?|\p{L}|[⁰¹²³⁴⁵⁶⁷⁸⁹]+|./gu;

    for (const match of source.matchAll(pattern)) {
        const raw = match[0];
        const start = match.index;
        const end = start + raw.length;

        if (/^\s/u.test(raw)) continue;

        if (raisedDigits.includes(raw[0])) {
            tokens.push({
                type: "raised",
                value: [...raw]
                    .map((digit) => raisedDigits.indexOf(digit))
                    .join(""),
                start,
                end,
            });
            continue;
        }

        const value = aliases[raw] ?? raw;
        const type = /^\d/u.test(raw)
            ? "number"
            : /^\p{L}$/u.test(raw)
              ? "letter"
              : value;
        tokens.push({ type, value, start, end });
    }

    tokens.push({ type: "end", start: source.length, end: source.length });
    return tokens;
}

const symbols = { "+": "+", "-": "−", "*": "·", "/": "÷", "^": "^" };
const names = {
    "+": "Summe",
    "-": "Differenz",
    "*": "Produkt",
    "/": "Quotient",
    "^": "Potenz",
};

const kinds = {
    Summe: "sum",
    Differenz: "difference",
    Produkt: "product",
    Quotient: "quotient",
    Potenz: "power",
    Negation: "sign",
    "Positives Vorzeichen": "sign",
    Variable: "variable",
    Zahl: "number",
};

const priorities = { "+": 10, "-": 10, "*": 20, "/": 20, "^": 40 };

function parse(source) {
    const tokens = tokenize(source);
    let index = 0;
    const peek = () => tokens[index];
    const take = () => tokens[index++];

    const startsAtom = (token) =>
        ["number", "letter", "("].includes(token.type);

    function fail(message, token = peek()) {
        throw new Error(message + " (Zeichen " + (token.start + 1) + ").");
    }

    function prefix() {
        const token = take();

        if (token.type === "(") {
            const inner = expression(0);
            if (peek().type !== ")")
                fail("Hier fehlt eine schließende Klammer");
            return { ...inner, start: token.start, end: take().end };
        }

        if (token.type === "+" || token.type === "-") {
            const child = expression(30);
            return {
                label: symbols[token.type],
                name: token.type === "-" ? "Negation" : "Positives Vorzeichen",
                children: [child],
                start: token.start,
                end: child.end,
            };
        }

        if (token.type === "number" || token.type === "letter") {
            return {
                label: token.value,
                name: token.type === "number" ? "Zahl" : "Variable",
                children: [],
                start: token.start,
                end: token.end,
                bareNumber: token.type === "number",
            };
        }

        fail("Hier wird eine Zahl, Variable oder Klammer erwartet", token);
    }

    // binding powers (+, −, · and ÷ left-associative and ^ right-associative)
    function expression(minimum) {
        let left = prefix();
        while (true) {
            const next = peek();
            if (next.type === "raised") {
                if (40 < minimum) break;
                take();

                const exponent = {
                    ...next,
                    label: next.value,
                    name: "Zahl",
                    children: [],
                };

                left = {
                    label: "^",
                    name: "Potenz",
                    children: [left, exponent],
                    start: left.start,
                    end: next.end,
                };

                continue;
            }

            const implicit = startsAtom(next);
            const operator = implicit ? "*" : next.type;

            const priority = Object.hasOwn(priorities, operator)
                ? priorities[operator]
                : -1;

            if (priority < minimum) break;

            if (
                implicit &&
                left.bareNumber &&
                next.type === "number" &&
                source[left.start] !== "("
            ) {
                fail("Zwischen diesen Zahlen fehlt ein Rechenzeichen");
            }

            if (!implicit) take();

            const right = expression(priority + (operator === "^" ? 0 : 1));
            left = {
                label: symbols[operator],
                name: names[operator],
                children: [left, right],
                start: left.start,
                end: right.end,
            };
        }

        return left;
    }

    if (!source.trim()) throw new Error("Gib zuerst einen Term ein.");
    const root = expression(0);

    if (peek().type !== "end")
        fail("Unerwartetes Zeichen „" + peek().value + "“");

    return root;
}

const byId = (id) => document.getElementById(id);
const input = byId("term");
const tree = byId("tree");
const error = byId("error");
const practiceButton = byId("practice");
const revealButton = byId("reveal");
let source, root, selected;
let practice = false;
let revealed = new Set();

function showSelection(node) {
    selected = node;
    const mark = document.createElement("mark");
    mark.dataset.kind = kinds[node.name];
    mark.textContent = source.slice(node.start, node.end);

    byId("expression").replaceChildren(
        source.slice(0, node.start),
        mark,
        source.slice(node.end),
    );

    const childNames = {
        Summe: "Links und rechts stehen die Summanden.",
        Differenz: "Links steht der Minuend, rechts der Subtrahend.",
        Produkt: "Links und rechts stehen die Faktoren.",
        Quotient: "Links steht der Dividend, rechts der Divisor.",
        Potenz: "Links steht die Basis, rechts der Exponent.",
        Negation: "Das Vorzeichen wirkt auf den gesamten Teilterm darunter.",
    };

    byId("detail").textContent =
        node.name +
        (node === root && node.children.length
            ? "; Die Wurzel zeigt die Hauptoperation."
            : "") +
        (childNames[node.name] ? " " + childNames[node.name] : "");

    for (const button of tree.querySelectorAll("button")) {
        button.setAttribute("aria-pressed", String(button.termNode === node));
    }
}

function drawTree(focusNode) {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    const positions = new Map();
    const nodeHeight = 46;
    let horizontal = 20;
    let height = 0;

    // leaves and label
    function layout(node, depth) {
        const children = !practice || revealed.has(node) ? node.children : [];
        const width = Math.max(50, node.label.length * 13 + 20);
        const start = horizontal;
        children.forEach((child) => layout(child, depth + 1));
        horizontal = Math.max(horizontal, start + width + 18);
        const x = (start + horizontal - 18) / 2;
        const y = 18 + depth * 76;
        positions.set(node, { x, y, width, children });
        height = Math.max(height, y + nodeHeight + 10);
    }

    layout(root, 0);
    canvas.width = horizontal + 2;
    canvas.height = height;
    tree.style.width = canvas.width + "px";
    tree.style.height = canvas.height + "px";
    tree.replaceChildren(canvas);
    const edgeColor = getComputedStyle(tree).getPropertyValue("--edge").trim();
    context.lineWidth = 2;

    function render(node) {
        const { x, y, width, children } = positions.get(node);
        const button = document.createElement("button");
        const collapsed = children.length < node.children.length;
        button.className = "node";
        if (!collapsed) button.dataset.kind = kinds[node.name];
        button.style.left = x + "px";
        button.style.top = y + "px";
        button.style.width = width + "px";
        button.textContent = collapsed ? "?" : node.label;
        button.termNode = node;

        button.setAttribute(
            "aria-label",
            collapsed
                ? "Rechenoperation aufdecken"
                : node.name + " " + node.label,
        );

        button.addEventListener("click", () => {
            if (collapsed) {
                revealed.add(node);
                selected = node;
                drawTree(node);
            } else {
                showSelection(node);
            }
        });

        tree.append(button);
        if (node === focusNode) button.focus({ preventScroll: true });

        for (const child of children) {
            const position = positions.get(child);
            const childButton = render(child);
            context.strokeStyle =
                getComputedStyle(childButton)
                    .getPropertyValue("--kind-ink")
                    .trim() || edgeColor;
            context.beginPath();
            context.moveTo(x, y + nodeHeight);
            context.lineTo(position.x, position.y);
            context.stroke();
        }

        return button;
    }

    render(root);
    revealButton.hidden =
        !practice ||
        ![...positions].some(
            ([node, position]) =>
                node.children.length > position.children.length,
        );
    if (selected) {
        showSelection(selected);
    } else {
        byId("expression").textContent = source;
        byId("detail").textContent =
            "Welche Rechenoperation steht an der Wurzel? Klicke auf „?“, um sie und ihre Äste aufzudecken.";
        tree.querySelectorAll("button").forEach((button) =>
            button.setAttribute("aria-pressed", "false"),
        );
    }
}

function showTerm() {
    try {
        source = input.value;
        root = parse(source);
    } catch (problem) {
        error.textContent = problem.message;
        error.hidden = false;
        input.setAttribute("aria-invalid", "true");
        byId("result").hidden = true;
        revealButton.hidden = true;
        return;
    }

    input.removeAttribute("aria-invalid");
    error.hidden = true;
    byId("result").hidden = false;
    resetTree();
}

function resetTree() {
    revealed = new Set();
    selected = practice && root.children.length ? null : root;
    drawTree();
    const viewport = byId("viewport");
    viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth) / 2;
    viewport.scrollTop = 0;
}

byId("form").addEventListener("submit", (event) => {
    event.preventDefault();
    showTerm();
});

byId("examples").addEventListener("click", (event) => {
    if (!event.target.matches("button")) return;
    input.value = event.target.textContent;
    showTerm();
});

practiceButton.addEventListener("click", () => {
    practice = !practice;
    practiceButton.setAttribute("aria-pressed", String(practice));
    if (!byId("result").hidden) resetTree();
});

revealButton.addEventListener("click", () => {
    function reveal(node) {
        revealed.add(node);
        node.children.forEach(reveal);
    }
    reveal(root);
    selected = root;
    drawTree(root);
});

matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (root && !byId("result").hidden) drawTree();
});

showTerm();
