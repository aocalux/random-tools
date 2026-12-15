// JP (julia@aocalux.com)
// if you think this needs to be split up in multiple js files, you are right, but im to lazy to refactor it

const getByID = (id) => document.getElementById(id);

const isPressed = (id) => getByID(id).getAttribute("aria-pressed") === "true";
const setPressed = (id, value) => getByID(id).setAttribute("aria-pressed", String(value));

// modes: explore, compare, equivalent, operator, share, ratio, pattern, calc
// and config
const modes = {
    explore: {
        label: "Darstellen",
        models: [
            "Streifen",
            "Kreise",
            "Zahlenstrahl",
            "Menge",
            "Aus mehreren Ganzen",
        ],
        examples: [
            ["Drei Viertel", 3, 4],
            ["Über ein Ganzes", 7, 4],
            ["Ein Stammbruch", 1, 5],
        ],
    },
    compare: {
        label: "Vergleichen",
        models: ["Streifen", "Kreise", "Zahlenstrahl"],
        examples: [
            ["Gleicher Zähler", 2, 3, 2, 5, null, null, "Zähler"],
            ["An der Hälfte", 3, 8, 4, 7, null, null, "Hälfte"],
            ["Gleich groß", 2, 3, 4, 6],
            ["Verschiedene Nenner", 3, 4, 5, 6],
        ],
    },
    equivalent: {
        label: "Erweitern & Kürzen",
        models: ["Streifen", "Kreise", "Zahlenstrahl"],
        examples: [
            ["Viertel und Achtel", 3, 4, 1, 2, null, 2],
            ["Sechs Achtel kürzen", 6, 8, 1, 2, null, 2, "Kürzen"],
            ["Neun Sechstel kürzen", 9, 6, 1, 2, null, 3, "Kürzen"],
        ],
    },
    operator: {
        label: "Anteil von einer Menge",
        models: ["Plättchen", "Streifen", "Rechenweg"],
        examples: [
            ["¾ von 20", 3, 4, 1, 2, null, 20],
            ["⅔ von 12", 2, 3, 1, 2, null, 12],
            ["⅖ von 12", 2, 5, 1, 2, null, 12],
        ],
    },
    share: {
        label: "Gerecht verteilen",
        models: ["Streifen", "Anteile je Person", "Gleichung"],
        examples: [
            ["3 Ganze an 4 Personen", 3, 4],
            ["5 Ganze an 3 Personen", 5, 3],
            ["2 Ganze an 6 Personen", 2, 6],
            [
                "7 Ganze an 3 Personen",
                7,
                3,
                null,
                null,
                null,
                null,
                "Ganze zuerst",
            ],
        ],
    },
    ratio: {
        label: "Verhältnis",
        models: ["Plättchen", "Streifen"],
        examples: [
            ["3 grüne zu 5 braunen", 3, 5],
            ["2 grüne zu 3 braunen", 2, 3],
        ],
    },
    pattern: {
        label: "Jedes n-te",
        models: ["Perlenkette"],
        examples: [
            ["Jedes vierte", 1, 4, 1, 2, null, 3],
            ["Jedes dritte", 1, 3, 1, 2, null, 4],
        ],
    },
    calc: {
        label: "Bruchrechnen",
        examples: [
            ["Addieren", 1, 3, 1, 4, "+"],
            ["Subtrahieren", 5, 6, 1, 4, "−"],
            ["Unter null", 1, 4, 2, 3, "−"],
            ["Multiplizieren", 2, 3, 3, 4, "×"],
            ["Wie oft passt ⅓ in ¾?", 3, 4, 1, 3, "÷"],
            ["Mit Restgruppe", 5, 6, 1, 3, "÷"],
        ],
    },
};

// method: compare, equivalent, share
const methods = {
    compare: ["Vergleichsweg", ["Gemeinsame Einteilung", "Hälfte", "Zähler"]],
    equivalent: ["Vorgang", ["Erweitern", "Kürzen"]],
    share: ["Verteilweg", ["Jedes Ganze teilen", "Ganze zuerst"]],
};

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// default config
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

// default mode and model
let mode = "explore",
    model = "Streifen",
    step = 0;

let projector = null,
    projectorMonitor;

let tasks = [],
    taskIndex = -1,
    taskVisible = false,
    testRevealed = false,
    beforeTest;

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// ui features
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

const taskFields = ["a", "b", "c", "d", "extra"];
const beamFields = ["beamTitle", "beamLeft", "beamRight"];
const palettes = [
    "pink",
    "violet",
    "blue",
    "green",
    "red",
    "yellow",
    "neutral",
];

let pendingHashChange = null;
const linkFields = [
    "mode",
    "model",
    "method",
    "op",
    "display",
    ...taskFields,
    "mixed",
];

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// link features for different views
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

const testHashPrefix = "#test=v1.";
const selfHashPrefix = "#selbsttest=v1.",
        exploreHashPrefix = "#e=";

const legacyExploreHashPrefix = "#entdecken=v1.";
const linkAlphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const linkModes = [
    "explore",
    "compare",
    "equivalent",
    "operator",
    "share",
    "ratio",
    "pattern",
    "calc",
];

const linkOperations = ["+", "−", "×", "÷"],
    linkDisplays = ["all", "formula", "picture"];

let learnerMode = "",
    selfAnswers = [],
    reviewIndex = 0;

let testTabOpen = false,
    currentTestHash = "";

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// functions to simplify code
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

const displayMode = () => getByID("displayMode").value || "all";
const showLabels = () => displayMode() === "all";
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
const lcm = (a, b) => (a / gcd(a, b)) * b;
const reduce = (a, b) => [a / gcd(a, b), b / gcd(a, b)];
const minus = (n) => String(n).replace("-", "−");
const frac = (a, b, cls = "") =>
    '<span class="frac ' +
    cls +
    '" aria-label="' +
    a +
    " durch " +
    b +
    '"><span>' +
    minus(a) +
    "</span><span>" +
    b +
    "</span></span>";

const simple = (a, b) => (b === 1 ? minus(a) : frac(a, b));

function mixedValue(a, b, color = "") {

    if (a <= b) return frac(a, b, color);

    const whole = Math.floor(a / b),
        remainder = a % b;

    return (
        '<span class="' +
        color +
        '">' +
        whole +
        (remainder ? " " + frac(remainder, b) : "") +
        "</span>"
    );
}

const number = (id) => {

    const field = getByID(id);

    return Math.max(
        +field.min,
        Math.min(+field.max, Math.trunc(field.valueAsNumber || 0)),
    );
};

const repeat = (n, renderer) => Array.from({ length: n }, (_, i) => renderer(i)).join("");
const colorClass = (color) => color ? (color === "removed" ? color : "on-" + color) : "";

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// buttons
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

const buttons = (items, selected) =>
    items
        .map(
            ([value, label]) =>
                '<button type="button" data-value="' +
                value +
                '" aria-pressed="' +
                (value === selected) +
                '">' +
                label +
                "</button>",
        )
        .join("");

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// presenter view features
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

const title = (text) => "<h2>" + text + "</h2>";
const block = (label, html) =>
    '<div class="visual-row">' +
    (showLabels() && label ? title(label) : "") +
    html +
    "</div>";

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// render stripes
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

function strips(
    den,
    units,
    color,
    interactive = false,
    coarse = 0,
    wholeUnits = 0,
) {

    return (
        '<div class="track-scroll"><div class="track" data-units="' +
        units +
        '" data-den="' +
        den +
        '">' +
        repeat(
            units,
            (u) =>
                '<div class="unit">' +
                repeat(u < wholeUnits ? 1 : den, (i) => {
                    const index = u * den + i,
                        cls =
                            colorClass(color(index, u, i)) +
                            (coarse && (i + 1) % coarse === 0
                                ? " major-cut"
                                : "");
                    return interactive && index < 36
                        ? '<button data-piece="' +
                              index +
                              '" class="' +
                              cls +
                              '" aria-label="Abschnitt ' +
                              (index + 1) +
                              ' markieren"></button>'
                        : '<span class="' + cls + '"></span>';
                }) +
                "</div>",
        ) +
        "</div></div>"
    );
}

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// render discs
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

function discs(n, d, units, color) {
    return (
        '<div class="circles">' +
        repeat(units, (u) => {
            const count = Math.max(0, Math.min(d, n - u * d));
            const stop = (count / d) * 100;
            const fill =
                count === 0
                    ? "var(--empty)"
                    : count === d
                      ? "var(--" + color + ")"
                      : "conic-gradient(var(--" +
                        color +
                        ") 0% " +
                        stop +
                        "%,var(--empty) " +
                        stop +
                        "% 100%)";
            const lines =
                d === 1
                    ? ""
                    : repeat(d, (i) => {
                          const filled = count === d || (i > 0 && i < count);
                          return (
                              '<span class="disc-cut' +
                              (filled ? " filled" : "") +
                              '" style="--angle:' +
                              (360 * i) / d +
                              'deg"></span>'
                          );
                      });
            return (
                '<div class="disc" style="background:' +
                fill +
                ";--cut-width:" +
                (d > 24 ? 1 : 2) +
                'px">' +
                lines +
                "</div>"
            );
        }) +
        "</div>"
    );
}

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// render dots model
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

function dots(total, color, interactive = false, groupSize = total) {
    return (
        '<div class="dots">' +
        repeat(
            Math.ceil(total / groupSize),
            (g) =>
                '<div class="dot-group">' +
                repeat(Math.min(groupSize, total - g * groupSize), (i) => {
                    const index = g * groupSize + i,
                        cls = "dot " + colorClass(color(index));
                    return interactive
                        ? '<button class="' +
                              cls +
                              '" data-piece="' +
                              index +
                              '" aria-label="Plättchen ' +
                              (index + 1) +
                              ' markieren"></button>'
                        : '<span class="' + cls + '"></span>';
                }) +
                "</div>",
        ) +
        "</div>"
    );
}

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// render axis
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

function axis(min, max, den, points = [], runs = [], references = []) {
    const pos = (x) => (100 * (x - min)) / (max - min);
    const labels = showLabels();
    const count = max - min;
    const tickDen = den * count <= 160 ? den : 1;
    const labelEvery = Math.max(1, Math.ceil(count / 7));

    return (
        '<div class="axis">' +
        repeat((max - min) * tickDen + 1, (i) => {
            const major = i % tickDen === 0;
            return (
                '<div class="tick ' +
                (major ? "major" : "") +
                '" style="left:' +
                pos(min + i / tickDen) +
                '%">' +
                (major &&
                labels &&
                ((i / tickDen) % labelEvery === 0 ||
                    i === count * tickDen ||
                    min + i / tickDen === 0)
                    ? "<span>" + minus(min + i / tickDen) + "</span>"
                    : "") +
                "</div>"
            );
        }) +
        references
            .map(
                ([x, label]) =>
                    '<span class="reference" style="left:' +
                    pos(x) +
                    '%">' +
                    (labels ? "<span>" + label + "</span>" : "") +
                    "</span>",
            )
            .join("") +
        runs
            .filter(([start, end]) => start !== end)
            .map(
                ([start, end, secondary]) =>
                    '<span class="axis-run ' +
                    (secondary
                        ? end < start
                            ? "second back"
                            : "second"
                        : "") +
                    '" style="left:' +
                    pos(Math.min(start, end)) +
                    "%;width:" +
                    Math.abs(pos(end) - pos(start)) +
                    '%"></span>',
            )
            .join("") +
        points
            .map(
                ([x, cls, label]) =>
                    '<span class="marker ' +
                    cls +
                    '" style="left:' +
                    pos(x) +
                    '%">' +
                    (labels ? "<span>" + label + "</span>" : "") +
                    "</span>",
            )
            .join("") +
        "</div>"
    );
}

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// draw representation
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

function draw(n, d, units, color, label, interactive = false) {
    if (model === "Kreise") return block(label, discs(n, d, units, color));

    if (model === "Menge")
        return block(
            label,
            dots(units * d, (i) => (i < n ? color : ""), interactive, d),
        );

    return block(
        label,
        strips(d, units, (i) => (i < n ? color : ""), interactive),
    );
}

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// equal denominator
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

function appendEqualDenominator(steps, a, b, c, d, op) {
    const common = lcm(b, d),
        leftFactor = common / b,
        rightFactor = common / d;

    const x = a * leftFactor,
        y = c * rightFactor;

    const A = frac(a, b, "a"),
        B = frac(c, d, "b"),
        left = frac(x, common, "a"),
        right = frac(y, common, "b");

    if (b === d) {
        steps.push({
            formula: A + " " + op + " " + B,
            label: "Beide Brüche haben schon den Nenner " + common + ".",
        });
        return;
    }

    const multiples = (den) =>
        Array.from({ length: common / den }, (_, i) => (i + 1) * den).join(
            ", ",
        );

    steps.push({
        formula: A + " " + op + " " + B,
        label: "Vielfache von " + b + " → " + multiples(b),
    });

    steps.push({
        formula: A + " " + op + " " + B,
        label: "Vielfache von " + d + " → " + multiples(d),
    });

    steps.push({
        formula: A + " " + op + " " + B,
        label:
            "Das kleinste gemeinsame Vielfache ist " +
            common +
            ". Es wird der gemeinsame Nenner.",
    });

    if (leftFactor > 1) {
        steps.push({
            formula: A + " " + op + " " + B,
            label:
                "Erweiterungsfaktor für A → " +
                common +
                " : " +
                b +
                " = " +
                leftFactor +
                ".",
        });

        steps.push({
            formula:
                frac(a + " · " + leftFactor, b + " · " + leftFactor, "a") +
                " " +
                op +
                " " +
                B,
            label:
                "Zähler und Nenner von A mit " +
                leftFactor +
                " multiplizieren.",
            leftExpanded: true,
        });

        steps.push({
            formula: left + " " + op + " " + B,
            label: "A hat jetzt den Nenner " + common + ".",
            leftExpanded: true,
        });
    }
    if (rightFactor > 1) {
        steps.push({
            formula: left + " " + op + " " + B,
            label:
                "Erweiterungsfaktor für B → " +
                common +
                " : " +
                d +
                " = " +
                rightFactor +
                ".",
            leftExpanded: true,
        });

        steps.push({
            formula:
                left +
                " " +
                op +
                " " +
                frac(c + " · " + rightFactor, d + " · " + rightFactor, "b"),
            label:
                "Zähler und Nenner von B mit " +
                rightFactor +
                " multiplizieren.",
            leftExpanded: true,
            rightExpanded: true,
        });

        steps.push({
            formula: left + " " + op + " " + right,
            label: "Beide Brüche haben jetzt den Nenner " + common + ".",
            leftExpanded: true,
            rightExpanded: true,
        });
    }
}

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// reduced result
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

function appendReducedResult(steps, n, d, state) {
    const divisor = gcd(n, d),
        [r, s] = reduce(n, d);

    if (divisor > 1) {
        steps.push({
            ...state,
            formula: frac(n, d, "mix"),
            label:
                "Zähler und Nenner sind beide teilbar durch " + divisor + ".",
        });

        steps.push({
            ...state,
            formula: frac(
                minus(n) + " : " + divisor,
                d + " : " + divisor,
                "mix",
            ),
            label: "Zähler und Nenner durch " + divisor + " teilen.",
        });

        steps.push({
            ...state,
            formula: frac(r, s, "mix"),
            label: "Gekürzter Bruch",
        });
    }

    if (s === 1) {
        steps.push({
            ...state,
            formula: frac(r, s, "mix") + " = " + simple(r, s),
            label: "Der Nenner ist 1. Das Ergebnis ist eine ganze Zahl.",
        });
    } else if (r > s) {
        const whole = Math.floor(r / s),
            remainder = r % s;

        steps.push({
            ...state,
            formula:
                frac(r, s, "mix") + " = " + whole + " + " + frac(remainder, s),
            label: "Ganze und Restbruch trennen.",
        });

        steps.push({
            ...state,
            formula:
                frac(r, s, "mix") +
                " = <span>" +
                whole +
                " " +
                frac(remainder, s) +
                "</span>",
            label: "Gemischte Schreibweise",
        });
    }
}

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// product
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

function appendProduct(steps, a, b, c, d, state) {
    const n = a * c,
        den = b * d;

    steps.push({
        ...state,
        formula: frac(a + " · " + c, b + " · " + d, "mix"),
        label: "Zähler mal Zähler und Nenner mal Nenner.",
    });
    
    steps.push({
        ...state,
        formula: frac(n, b + " · " + d, "mix"),
        label: "Zähler ausrechnen → " + a + " · " + c + " = " + n + ".",
    });

    steps.push({
        ...state,
        formula: frac(n, den, "mix"),
        label: "Nenner ausrechnen → " + b + " · " + d + " = " + den + ".",
    });

    appendReducedResult(steps, n, den, state);
}

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// calc models (div and mul speical)
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

function calculationModels(op) {
    return op === "×"
        ? ["Flächenmodell", "Rechenweg"]
        : op === "÷"
          ? ["Messen am Streifen", "Rechenweg", "Umkehraufgabe"]
          : ["Streifen", "Zahlenstrahl", "Rechenweg"];
}

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// mode select
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

function selectMode(value, refresh = true) {
    mode = value;
    step = 0;

    if (!learnerMode && !getByID("exploreLinkPanel").hidden) updateExploreLink();

    getByID("taskType").value = mode;

    model = (modes[mode].models || calculationModels(getByID("op").value))[0];

    getByID("examples").innerHTML =
        '<option value="">Auswählen …</option>' +
        modes[mode].examples
            .map(
                ([label], i) =>
                    '<option value="' + i + '">' + label + "</option>",
            )
            .join("");

    const method = methods[mode];
    getByID("methodField").hidden = !method;

    if (method) {
        getByID("methodLabel").textContent = method[0];
        getByID("method").innerHTML = method[1]
            .map((value) => "<option>" + value + "</option>")
            .join("");
        getByID("method").value = method[1][0];
    }

    getByID("extra").max = ["equivalent", "pattern"].includes(mode) ? 12 : 48;
    getByID("a").max = mode === "share" ? 12 : 36;
    getByID("a").min = mode === "share" ? 1 : 0;
    getByID("a").closest("label").hidden = mode === "pattern";
    getByID("a").value = number("a");
    getByID("extra").value = { equivalent: 2, pattern: 3 }[mode] || 12;

    getByID("firstLabel").textContent =
        { share: "Verteilung", ratio: "Zwei Mengen", pattern: "Muster" }[
            mode
        ] || "Bruch A";

    getByID("a").closest("label").firstChild.textContent =
        { share: "Ganze ", ratio: "Grün " }[mode] || "Zähler ";

    getByID("b").closest("label").firstChild.textContent =
        { share: "Personen ", ratio: "Braun ", pattern: "Abstand " }[mode] ||
        "Nenner ";

    getByID("extraLabel").textContent =
        { equivalent: "Faktor", pattern: "Wiederholungen" }[mode] ||
        "Anzahl im Ganzen";

    getByID("second").hidden = !["compare", "calc"].includes(mode);
    getByID("opField").hidden = mode !== "calc";

    if (refresh) render();
}

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// render global
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

function render() {
    const a = number("a"),
        b = number("b"),
        c = number("c"),
        d = number("d"),
        extra = number("extra"),
        op = getByID("op").value;

    const method = getByID("method").value;

    const A = frac(a, b, "a"),
        B = frac(c, d, "b"),
        common = lcm(b, d);

    const mixed = isPressed("mixedView");
    const shownA = mixed ? mixedValue(a, b, "a") : A;
    const shownB = mixed ? mixedValue(c, d, "b") : B;

    getByID("extraField").hidden =
        !["equivalent", "operator", "pattern"].includes(mode) ||
        (mode === "equivalent" && method === "Kürzen");

    const options = modes[mode].models || calculationModels(op);

    if (!options.includes(model)) model = options[0];

    let formula = A,
        visual = "",
        label = "",
        last = 0;

    const units = Math.max(1, Math.ceil(a / b));

    switch (mode) {
        case "explore": {
            if (model === "Aus mehreren Ganzen") {
                last = 2;
                formula =
                    step === 0
                        ? String(a)
                        : a + " : " + b + (step === 2 ? " = " + shownA : "");

                if (a)
                    visual = strips(step ? b : 1, a, (i) =>
                        step === 2 && i % b === 0 ? "a" : "",
                    );
                label = [
                    "Ganze vervielfachen",
                    "Jedes Ganze gleich einteilen",
                    "Aus jedem Ganzen ein Teilstück nehmen",
                ][step];
                break;
            }

            formula = shownA;
            if (a > b && !mixed) {
                last = 1;
                if (step) formula += " = " + mixedValue(a, b);
            }

            visual =
                model === "Zahlenstrahl"
                    ? axis(
                          0,
                          units,
                          b,
                          [[a / b, "a", "A"]],
                          [[0, a / b, false]],
                      )
                    : draw(a, b, units, "a", "", taskIndex < 0);
            label = step ? (a % b ? "Ganze und Restbruch" : "Ganze") : "";
            break;
        }
        case "compare": {
            const x = a / b,
                y = c / d,
                end = Math.max(units, Math.ceil(y), 1);
            const relation = (u, v) => (u < v ? "&lt;" : u > v ? "&gt;" : "=");
            const half = method === "Hälfte",
                numerator = method === "Zähler";
            last = 2;

            formula =
                shownA +
                " " +
                (step === 2 ? relation(a * d, c * b) : "?") +
                " " +
                shownB;

            let left = [a, b],
                right = [c, d];

            if (step && half) {
                const H = frac(1, 2, "mix");
                const aSide = relation(2 * a, b),
                    bSide = relation(2 * c, d);

                label =
                    aSide === bSide && aSide !== "="
                        ? "Beide liegen auf derselben Seite der Hälfte."
                        : "Vergleich mit der Hälfte";

                visual = block(
                    "",
                    '<div class="formula">' +
                        A +
                        " " +
                        aSide +
                        " " +
                        H +
                        " &nbsp; " +
                        B +
                        " " +
                        bSide +
                        " " +
                        H +
                        "</div>",
                );

                if (step === 2 && aSide === bSide && aSide !== "=") {
                    left = [a * (common / b), common];
                    right = [c * (common / d), common];
                    formula +=
                        " &nbsp; → &nbsp; " +
                        frac(...left, "a") +
                        " " +
                        relation(a * d, c * b) +
                        " " +
                        frac(...right, "b");
                    label = "Gemeinsame Einteilung";
                }

            } else if (step && numerator && a === c && a > 0) {
                label = "Gleich viele Teile. Welches Teilstück ist größer?";
            } else if (step) {
                left = [a * (common / b), common];
                right = [c * (common / d), common];
                formula +=
                    " &nbsp; → &nbsp; " +
                    frac(...left, "a") +
                    " " +
                    (step === 2 ? relation(a * d, c * b) : "?") +
                    " " +
                    frac(...right, "b");
                label = "Gemeinsame Einteilung";
            }

            if (model === "Zahlenstrahl") {
                visual += axis(
                    0,
                    end,
                    step && left[1] === right[1] ? left[1] : 1,
                    [
                        [x, "a", "A"],
                        [y, "b", "B"],
                    ],
                    [],
                    half && step ? [[0.5, "½"]] : [],
                );
            } else {
                const comparison =
                    draw(...left, end, "a", "A") +
                    (half && step ? draw(1, 2, end, "mix", "½") : "") +
                    draw(...right, end, "b", "B");
                visual +=
                    model === "Kreise"
                        ? '<div class="circle-comparison" style="--comparison-disc:' +
                          Math.min(216, 220 / Math.min(end, 3)) +
                          'px">' +
                          comparison +
                          "</div>"
                        : comparison;
            }
            break;
        }
        case "equivalent": {
            const cutting = method === "Kürzen",
                divisor = gcd(a, b);

            const possible = cutting ? divisor > 1 : extra > 1;

            last = possible ? 2 : 0;

            if (!possible)
                label = cutting
                    ? "Vollständig gekürzt"
                    : "Faktor 1 lässt die Einteilung unverändert";

            const n = cutting ? a / divisor : a * extra,
                d2 = cutting ? b / divisor : b * extra;

            const sign = cutting ? " : " : " · ",
                factor = cutting ? divisor : extra;

            if (step) {
                formula +=
                    " = " +
                    frac(a + sign + factor, b + sign + factor) +
                    (step === 2 ? " = " + frac(n, d2, "b") : "");
                label = cutting
                    ? "Teilstücke zusammenfassen"
                    : "Einteilung verfeinern";
            }

            if (model === "Zahlenstrahl") {
                visual =
                    axis(0, units, b, [[a / b, "a", "A"]]) +
                    (step ? axis(0, units, d2, [[a / b, "b", "B"]]) : "");
            } else {
                visual = draw(a, b, units, "a", "Ausgangsbruch");
                if (step)
                    visual +=
                        model === "Streifen" && !cutting
                            ? block(
                                  "Erweitert",
                                  strips(
                                      d2,
                                      units,
                                      (i) => (i < n ? "a" : ""),
                                      false,
                                      extra,
                                  ),
                              )
                            : draw(
                                  n,
                                  d2,
                                  units,
                                  "a",
                                  cutting ? "Gekürzt" : "Erweitert",
                              );
            }
            break;
        }
        case "operator": {
            last = 2;

            const [r, s] = reduce(a * extra, b),
                per = extra / b;

            formula =
                shownA +
                " · " +
                extra +
                (step === 2 ? " = " + simple(r, s) : "");
            label =
                step === 1
                    ? "Ein " +
                      (b === 1
                          ? "Ganzes"
                          : "Teil von " + b + " gleich großen Teilen")
                    : step === 2
                      ? "Die gewählten Teile zusammen"
                      : "Das Ganze";

            const unitCount = Math.max(1, step === 2 ? units : 1);
            if (model === "Rechenweg") {
                visual = step
                    ? block(
                          "",
                          '<div class="formula">' +
                              extra +
                              " ÷ " +
                              b +
                              " = " +
                              simple(...reduce(extra, b)) +
                              (step === 2
                                  ? " &nbsp; → &nbsp; " +
                                    a +
                                    " · " +
                                    simple(...reduce(extra, b)) +
                                    " = " +
                                    simple(r, s)
                                  : "") +
                              "</div>",
                      )
                    : "";
            } else if (
                model === "Plättchen" &&
                Number.isInteger(per) &&
                extra * unitCount <= 120
            ) {
                const count = step === 1 ? per : step === 2 ? a * per : 0;
                visual = step
                    ? dots(
                          extra * unitCount,
                          (i) => (i < count ? "a" : ""),
                          false,
                          per,
                      )
                    : dots(extra, () => "", false);
            } else {
                visual = strips(step ? b : 1, unitCount, (i) =>
                    i < (step === 1 ? 1 : step === 2 ? a : 0) ? "a" : "",
                );
                if (model === "Plättchen" && step && !Number.isInteger(per))
                    label += " · Ein Plättchen müsste geteilt werden";
            }
            break;
        }
        case "share": {
            last = 2;
            const wholeFirst = method === "Ganze zuerst",
                whole = Math.floor(a / b),
                remainder = a % b;

            formula = a + " : " + b + (step === 2 ? " = " + shownA : "");

            if (step === 2 && wholeFirst && whole && !mixed)
                formula +=
                    " = " + whole + (remainder ? " " + frac(remainder, b) : "");

            if (model === "Gleichung") {
                const unknown = step === 2 ? A : "□";
                if (step)
                    visual = block(
                        "",
                        '<div class="formula">' +
                            b +
                            " · " +
                            unknown +
                            " = " +
                            a +
                            "</div>",
                    );
                label = step === 1 ? "Wie viel bekommt eine Person?" : "";
                break;
            }

            label =
                step === 0
                    ? "Ganze zum Verteilen"
                    : step === 2
                      ? "Anteil pro Person"
                      : wholeFirst
                        ? "Ganze verteilen, dann den Rest teilen"
                        : "Jedes Ganze gleich einteilen";

            if (step === 0) visual = strips(1, a, () => "");

            if (step === 1 || (step === 2 && model === "Streifen")) {
                const wholeCount = wholeFirst ? whole * b : 0;
                visual = strips(
                    b,
                    a,
                    (_index, unit, piece) =>
                        step === 2 &&
                        (unit < wholeCount ? unit % b === 0 : piece === 0)
                            ? "a"
                            : "",
                    false,
                    0,
                    wholeCount,
                );
            }

            if (step === 2 && model === "Anteile je Person") {
                const wholeCount = wholeFirst ? whole * b : 0;
                visual = repeat(b, (i) =>
                    block(
                        "Person " + (i + 1),
                        strips(
                            b,
                            a,
                            (_index, unit, piece) =>
                                (
                                    unit < wholeCount
                                        ? unit % b === i
                                        : piece === i
                                )
                                    ? "a"
                                    : "",
                            false,
                            0,
                            wholeCount,
                        ),
                    ),
                );
            }
            break;
        }
        case "ratio": {
            last = 2;

            formula =
                '<span class="a">' +
                a +
                '</span> : <span class="b">' +
                b +
                "</span>";

            const total = a + b;

            if (step === 1)
                formula = A + " <span>mal so viele Grüne wie Braune</span>";

            if (step === 2)
                formula =
                    frac(a, total, "a") +
                    " <span>der gesamten Menge sind grün</span>";

            const both = (i) => (i < a ? "a" : "b");

            if (step === 2)
                visual =
                    model === "Plättchen"
                        ? dots(total, both)
                        : strips(total, 1, both);

            else if (model === "Streifen") {
                const width = Math.max(a, b);
                visual =
                    block(
                        "Grün",
                        strips(width, 1, (i) => (i < a ? "a" : "")),
                    ) +
                    block(
                        "Braun",
                        strips(width, 1, (i) => (i < b ? "b" : "")),
                    );
            } else
                visual =
                    (a
                        ? block(
                              "Grün",
                              dots(a, () => "a"),
                          )
                        : "") +
                    block(
                        "Braun",
                        dots(b, () => "b"),
                    );
            break;
        }
        case "pattern": {

            last = 2;
            const total = b * extra;

            const scattered = (i) => {
                const position = i % b,
                    group = Math.floor(i / b);
                return position === group % b;
            };
            const chain = (marked) =>
                '<div class="sequence">' +
                repeat(
                    total,
                    (i) =>
                        '<span class="dot ' +
                        (marked(i) ? "on-a" : "") +
                        '"></span>',
                ) +
                "</div>";

            formula = step
                ? frac(1, b, "a") + " = " + frac(extra, total)
                : "Jedes " + b + ".";
            visual = block(
                "Regelmäßig",
                chain((i) => (i + 1) % b === 0),
            );

            if (step === 2) {
                visual += block(
                    "Gleicher Anteil, anders verteilt",
                    chain(scattered),
                );
                if (b === 1) label = "Alle Perlen sind markiert";
            }

            break;
        }
        case "calc": {
            const sign = op === "÷" ? ":" : op;
            const steps = [{ formula: A + " " + sign + " " + B, label: "" }];

            const x = a * (common / b),
                y = c * (common / d);

            if (op === "+" || op === "−") {
                const n = x + (op === "+" ? y : -y);
                const expanded = { leftExpanded: true, rightExpanded: true };
                const result = { ...expanded, result: true };

                appendEqualDenominator(steps, a, b, c, d, op);

                steps.push({
                    ...expanded,
                    formula: frac(x + " " + op + " " + y, common, "mix"),
                    label:
                        op === "+"
                            ? "Zähler addieren. Der Nenner bleibt gleich."
                            : "Zweiten Zähler vom ersten abziehen. Der Nenner bleibt gleich.",
                });

                steps.push({
                    ...result,
                    formula: frac(n, common, "mix"),
                    label:
                        "Zähler ausrechnen → " +
                        x +
                        " " +
                        op +
                        " " +
                        y +
                        " = " +
                        minus(n) +
                        ".",
                });

                appendReducedResult(steps, n, common, result);
                const phase = steps[step];
                const end = Math.max(
                    units,
                    Math.ceil(c / d),
                    phase.result ? Math.ceil(n / common) : 0,
                    1,
                );

                if (model === "Zahlenstrahl") {
                    visual = axis(
                        phase.result ? Math.min(0, Math.floor(n / common)) : 0,
                        end,
                        phase.leftExpanded || phase.rightExpanded || b === d
                            ? common
                            : 1,
                        phase.result
                            ? [
                                  [a / b, "a", "A"],
                                  [n / common, "b", "Ergebnis"],
                              ]
                            : [
                                  [a / b, "a", "A"],
                                  [c / d, "b", "B"],
                              ],
                        phase.result
                            ? [
                                  [0, a / b, false],
                                  [a / b, n / common, true],
                              ]
                            : [],
                    );
                } else if (model === "Streifen") {
                    visual =
                        block(
                            "A",
                            strips(
                                phase.leftExpanded ? common : b,
                                end,
                                (i) =>
                                    i < (phase.leftExpanded ? x : a) ? "a" : "",
                                false,
                                phase.leftExpanded && common > b
                                    ? common / b
                                    : 0,
                            ),
                        ) +
                        block(
                            "B",
                            strips(
                                phase.rightExpanded ? common : d,
                                end,
                                (i) =>
                                    i < (phase.rightExpanded ? y : c)
                                        ? "b"
                                        : "",
                                false,
                                phase.rightExpanded && common > d
                                    ? common / d
                                    : 0,
                            ),
                        );

                    if (phase.result && n >= 0)
                        visual += block(
                            "Ergebnis",
                            strips(common, end, (i) =>
                                op === "+"
                                    ? i < x
                                        ? "a"
                                        : i < n
                                          ? "b"
                                          : ""
                                    : i < n
                                      ? "a"
                                      : i < x
                                        ? "removed"
                                        : "",
                            ),
                        );

                    if (phase.result && n < 0)
                        visual += axis(
                            Math.floor(n / common),
                            end,
                            common,
                            [[n / common, "b", "Ergebnis"]],
                            [[a / b, n / common, true]],
                        );
                }
            } else if (op === "×") {
                if (model === "Flächenmodell") {
                    steps.push({
                        formula: steps[0].formula,
                        label: "Das Ganze auch in der zweiten Richtung einteilen.",
                        vertical: true,
                    });
                    steps.push({
                        formula: steps[0].formula,
                        label: "Die Überlappung beider Markierungen zeigt das Produkt.",
                        vertical: true,
                        overlap: true,
                    });
                }

                appendProduct(steps, a, b, c, d, {
                    vertical: true,
                    overlap: true,
                });

                if (model === "Flächenmodell") {
                    const { vertical, overlap } = steps[step];
                    const verticalUnits = Math.max(1, Math.ceil(c / d));

                    const cols = b * units,
                        rows = vertical ? d * verticalUnits : verticalUnits;

                    const maxWidth = Math.min(
                        560,
                        (560 * units) / verticalUnits,
                    );
                    visual =
                        '<div class="grid" style="grid-template-columns:repeat(' +
                        cols +
                        ",minmax(0,1fr));grid-template-rows:repeat(" +
                        rows +
                        ",minmax(0,1fr));aspect-ratio:" +
                        units +
                        "/" +
                        verticalUnits +
                        ";width:min(100%," +
                        maxWidth +
                        "px);min-height:" +
                        Math.min(110, rows * 10) +
                        "px;min-width:" +
                        Math.min(76, cols * 9) +
                        'px">' +
                        repeat(cols * rows, (i) => {
                            const x = i % cols,
                                y = Math.floor(i / cols),
                                inA = x < a,
                                inB = y < c;
                            const cls =
                                overlap && inA && inB
                                    ? "on-mix"
                                    : inA
                                      ? "soft-a"
                                      : vertical && inB
                                        ? "soft-b"
                                        : "";

                            return (
                                '<span class="' +
                                cls +
                                '" style="' +
                                (x % b === 0 && x > 0
                                    ? "border-left:3px solid var(--ink);"
                                    : "") +
                                (y % (vertical ? d : 1) === 0 && y > 0
                                    ? "border-top:3px solid var(--ink);"
                                    : "") +
                                '"></span>'
                            );
                        }) +
                        "</div>";
                }
            } else if (c === 0) {
                steps[0].label = "Division durch 0 ist nicht definiert";
            } else if (model === "Messen am Streifen") {
                const measured = {
                    leftExpanded: true,
                    rightExpanded: true,
                    measured: true,
                };
                
                appendEqualDenominator(steps, a, b, c, d, sign);

                steps.push({
                    ...measured,
                    formula:
                        frac(x, common, "a") + " : " + frac(y, common, "b"),
                    label:
                        "Eine Gruppe besteht aus " +
                        y +
                        " der gleich großen Teilstücke. Insgesamt sind es " +
                        x +
                        ".",
                });

                steps.push({
                    ...measured,
                    formula: x + " : " + y,
                    label:
                        "Wie oft passen " +
                        y +
                        " Teilstücke in " +
                        x +
                        " Teilstücke?",
                });

                steps.push({
                    ...measured,
                    formula: frac(x, y, "mix"),
                    label: "Die Anzahl der Gruppen als Bruch schreiben.",
                });

                appendReducedResult(steps, x, y, measured);
                const phase = steps[step],
                    end = Math.max(units, Math.ceil(c / d), 1);
                visual =
                    draw(
                        phase.leftExpanded ? x : a,
                        phase.leftExpanded ? common : b,
                        end,
                        "a",
                        "A",
                    ) +
                    draw(
                        phase.rightExpanded ? y : c,
                        phase.rightExpanded ? common : d,
                        end,
                        "b",
                        "Größe einer Gruppe · B",
                    );

                if (phase.measured) {
                    const groups = Math.ceil(x / y);
                    
                    if (groups && groups <= 48)
                        visual += block(
                            "Gruppen in A",
                            strips(y, groups, (i) => (i < x ? "a" : "")),
                        );
                    else if (groups)
                        visual += block(
                            "Größe einer Gruppe",
                            strips(y, 1, () => "b") +
                                (showLabels()
                                    ? "<p>" +
                                      Math.floor(x / y) +
                                      " volle Gruppen" +
                                      (x % y
                                          ? " und " +
                                            frac(x % y, y) +
                                            " einer Gruppe"
                                          : "") +
                                      "</p>"
                                    : ""),
                        );
                }
            } else {
                const reciprocal = frac(d, c, "b");
                if (model === "Umkehraufgabe") {
                    steps.push({
                        formula: B + " · □ = " + A,
                        label: "Welcher Faktor ergibt zusammen mit B den Bruch A?",
                    });
                    steps.push({
                        formula: B + " · " + reciprocal + " = 1",
                        label: "Mit dem Kehrbruch wird aus B eine 1.",
                    });
                    steps.push({
                        formula: "□ = " + A + " · " + reciprocal,
                        label: "Beide Seiten der Gleichung mit dem Kehrbruch multiplizieren.",
                    });
                } else {
                    steps.push({
                        formula: B + " → " + reciprocal,
                        label: "Kehrbruch von B bilden. Zähler und Nenner tauschen.",
                    });
                    steps.push({
                        formula: A + " · " + reciprocal,
                        label: "Die Division durch die Multiplikation mit dem Kehrbruch ersetzen.",
                    });
                }
                appendProduct(steps, a, b, d, c, {});
            }
            last = steps.length - 1;
            ({ formula, label } = steps[step]);
            break;
        }
    }
    renderNavigation();
    getByID("models").innerHTML = buttons(
        options.map((v) => [v, v]),
        model,
    );

    getByID("heading").textContent = modes[mode].label;
    const testing = taskIndex >= 0,
        questionOnly = testing && !testRevealed;

    const testPrompt = {
        explore: {
            Streifen: "Stelle den Bruch mit Bruchstreifen dar.",
            Kreise: "Stelle den Bruch mit Kreisen dar.",
            Zahlenstrahl: "Markiere den Bruch am Zahlenstrahl.",
            Menge: "Stelle den Bruch mit einer Menge dar.",
            "Aus mehreren Ganzen": "Stelle den Bruch aus mehreren Ganzen dar.",
        }[model],
        compare: "Setze das passende Vergleichszeichen ein.",
        equivalent:
            method === "Kürzen"
                ? "Kürze vollständig."
                : "Erweitere mit " + extra + ".",
        operator:
            displayMode() === "picture"
                ? "Berechne " + a + "/" + b + " von " + extra + "."
                : "Berechne den Anteil.",
        share:
            "Wie viel bekommt jede Person, wenn gerecht an " +
            b +
            " Personen verteilt wird?",
        ratio: "Welcher Anteil der gesamten Menge ist grün?",
        pattern:
            "Wie viele von " +
            b * extra +
            " Perlen werden markiert, wenn jede " +
            b +
            ". markiert wird?",
        calc:
            displayMode() === "picture"
                ? {
                      "+": "Berechne die Summe.",
                      "−": "Berechne die Differenz A − B.",
                      "×": "Berechne das Produkt.",
                      "÷": "Berechne den Quotienten A : B.",
                  }[op]
                : "Berechne.",
    };

    const drawingTask = testing && mode === "explore";

    const showFormula =
        (drawingTask && questionOnly) ||
        displayMode() !== "picture" ||
        (testing && !visual);

    const showPicture = drawingTask
        ? !questionOnly
        : displayMode() !== "formula";

    getByID("formula").innerHTML = showFormula
        ? questionOnly && drawingTask
            ? shownA
            : formula
        : "";

    getByID("formula").hidden = !showFormula;
    getByID("stage").classList.toggle("ratio", mode === "ratio");
    getByID("visual").innerHTML = showPicture ? visual : "";
    getByID("visual").hidden = !showPicture;
    getByID("testCounter").hidden = !testing;

    getByID("testCounter").textContent = testing
        ? "Aufgabe " + (taskIndex + 1) + " / " + tasks.length
        : "";

    getByID("testPrompt").hidden = !questionOnly;
    getByID("testPrompt").textContent = questionOnly ? testPrompt[mode] : "";
    sizeTracks(getByID("visual"));
    getByID("stepLabel").textContent = showLabels() && !questionOnly ? label : "";
    getByID("stepCount").textContent = step + 1 + " / " + (last + 1);
    getByID("prev").disabled = step === 0;
    getByID("next").disabled = step >= last;
    getByID("reset").disabled = step === 0;

    document.querySelector(".stage-actions").hidden =
        last === 0 || questionOnly;
    syncProjector();
}

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// tracks
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

function sizeTracks(container) {
    const tracks = container.querySelectorAll(".track");
    const minimumByUnits = new Map();
    for (const track of tracks) {
        const units = Number(track.dataset.units),
            den = Number(track.dataset.den);
        const minimum =
            units * Math.max(48, Math.ceil((den * 8 + 4) / 24) * 24) +
            (units - 1) * 24;
        minimumByUnits.set(
            units,
            Math.max(minimum, minimumByUnits.get(units) || 0),
        );
    }
    for (const track of tracks) {
        const minimum = minimumByUnits.get(Number(track.dataset.units));
        track.style.setProperty("--track-min", minimum + "px");

        if (minimum > track.parentElement.clientWidth) {
            track.parentElement.tabIndex = 0;
            track.parentElement.setAttribute(
                "aria-label",
                "Bruchstreifen horizontal verschieben",
            );
        } else {
            track.parentElement.removeAttribute("tabindex");
            track.parentElement.removeAttribute("aria-label");
        }
    }
}

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// projector controls
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

function updateProjectorControls() {
    const open = Boolean(projector && !projector.closed);
    getByID("present").textContent = open ? "Beamer zeigen" : "Beamer öffnen";
    getByID("closePresent").hidden = !open;

    if (!open) getByID("freezeProjector").disabled = true;

    if (!open) {
        setPressed("freezeProjector", false);
        projector = null;
        clearInterval(projectorMonitor);
    }
}

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// projector
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

function fitProjector() {
    if (!projector || projector.closed) return;

    const board = projector.document.querySelector(".stage");
    const canvas = projector.document.getElementById("projectorCanvas");

    const width = Math.max(1, canvas.clientWidth - 32),
        height = Math.max(1, canvas.clientHeight - 32);

    const scale = Math.min(
        width / Math.max(1, board.offsetWidth),
        height / Math.max(1, board.offsetHeight),
    );

    board.style.setProperty("--fit", String(scale));
    board.style.setProperty("--board-visibility", "visible");
}

function syncProjector() {
    if (!projector || projector.closed) return;

    const doc = projector.document,
        sheet = doc.querySelector(".sheet");

    const privateScreen = taskIndex >= 0 ? !taskVisible : testTabOpen;

    const blank = isPressed("blankProjector"),
        frozen = isPressed("freezeProjector");

    doc.body.toggleAttribute("data-blank", privateScreen || blank);
    getByID("freezeProjector").disabled = privateScreen || (blank && !frozen);

    if (privateScreen) {
        setPressed("freezeProjector", false);
        sheet.hidden = true;
        sheet.replaceChildren();
        return;
    }

    sheet.hidden = blank;

    if (sheet.hidden) {
        if (!frozen) sheet.replaceChildren();
        return;
    }

    if (frozen) {
        fitProjector();
        return;
    }

    const previous = [...sheet.querySelectorAll(".track-scroll")].map(
        (track) => track.scrollLeft,
    );

    const copy = getByID("stage").querySelector(".sheet").cloneNode(true);

    copy.querySelectorAll("[data-piece]").forEach((button) => {
        const piece = doc.createElement("span");
        piece.className = button.className;
        button.replaceWith(piece);
    });

    doc.documentElement.setAttribute("data-palette", getByID("colorPalette").value);
    const [title, left, right] = getProjectorTexts();
    doc.getElementById("projectorTitle").textContent = title;
    doc.getElementById("projectorTitle").hidden = !title;
    doc.getElementById("projectorLeft").textContent = left;
    doc.getElementById("projectorRight").textContent = right;
    doc.getElementById("projectorFooter").hidden = !left && !right;
    sheet.replaceWith(copy);
    const board = doc.querySelector(".stage");
    board.classList.toggle("ratio", mode === "ratio");

    board.classList.toggle(
        "compact",
        !copy.querySelector(".track,.axis,.grid"),
    );

    copy.querySelectorAll(".track-scroll").forEach((track, i) => {
        track.scrollLeft = previous[i] || 0;
    });

    fitProjector();
}

function openProjector() {
    if (learnerMode) return;

    if (projector && !projector.closed) {
        projector.focus();
        return;
    }

    projector = window.open(
        "",
        "bruchlabor-beamer",
        "popup,width=1000,height=720",
    );

    if (!projector || projector.closed) {
        projector = null;
        getByID("presentStatus").textContent =
            "Das Beamerfenster wurde blockiert. Erlaube Pop-ups für diese Seite.";
        updateProjectorControls();
        return;
    }

    const doc = projector.document;
    doc.open();
    doc.write(
        '<!doctype html><html lang="de"><head><meta charset="utf-8">' +
            '<meta name="viewport" content="width=device-width, initial-scale=1"><title>Bruchlabor · Beamer</title> <link rel="stylesheet" href="bruchlabor.css"></head>' +
            '<body class="presentation"><main><div id="projectorTitle" class="projector-meta projector-title" hidden></div>' +
            '<div id="projectorCanvas" class="projector-canvas"><section class="stage" aria-label="Tafelbild"><div class="sheet"></div></section></div>' +
            '<div id="projectorFooter" class="projector-meta projector-footer" hidden><span id="projectorLeft"></span><span id="projectorRight"></span></div>' +
            "</main></body></html>",
    );
    doc.close();
    doc.head.append(document.querySelector("style").cloneNode(true));

    projector.addEventListener("resize", fitProjector);

    fitProjector();
    getByID("presentStatus").textContent = "";
    updateProjectorControls();
    syncProjector();

    clearInterval(projectorMonitor);
    projectorMonitor = setInterval(updateProjectorControls, 500);
    projector.focus();
}

function getProjectorTexts() {
    return beamFields.map((id) => getByID(id).value.trim().slice(0, 120));
}

function loadProjectorTexts() {
    const packed = new URLSearchParams(location.hash.slice(1)).get("beamer");
    let texts = [];

    try {
        const values = JSON.parse(packed || "[]");
        if (Array.isArray(values)) texts = values;
    } catch {}

    beamFields.forEach((id, i) => {
        getByID(id).value =
            typeof texts[i] === "string" ? texts[i].slice(0, 120) : "";
    });

    getByID("projectorLinkStatus").textContent = "";
    syncProjector();
}

function addProjectorTexts(url) {
    const fragment = new URLSearchParams(url.hash.slice(1));
    const texts = getProjectorTexts();

    if (texts.some(Boolean)) fragment.set("beamer", JSON.stringify(texts));
    else fragment.delete("beamer");

    url.hash = fragment.toString();
    return url;
}

function saveProjectorTexts() {
    const url = addProjectorTexts(addPalette(new URL(location.href)));

    replacePageURL(url);

    getByID("projectorUrl").value = url.href;
    getByID("projectorLinkField").hidden = false;
    getByID("projectorLinkStatus").textContent =
        "Beamertexte in der URL gespeichert.";

    if (
        !getByID("testLinkPanel").hidden &&
        getByID("testUrl").value.includes(testHashPrefix)
    ) {
        showLink("test", url.href, "Test-Link mit Beamertexten aktualisiert.");
    }
}

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// tasks
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

function captureTask() {
    return {
        mode,
        model,
        method: getByID("method").value,
        op: getByID("op").value,
        display: displayMode(),
        ...Object.fromEntries(taskFields.map((id) => [id, number(id)])),
        mixed: isPressed("mixedView"),
    };
}

function loadTask(task, targetStep = 0) {
    getByID("op").value = task.op;
    selectMode(task.mode, false);

    for (const id of taskFields) getByID(id).value = task[id];

    if (methods[mode]) getByID("method").value = task.method;

    getByID("displayMode").value = task.display;
    setPressed("mixedView", task.mixed === true);

    model = task.model;
    step = targetStep;

    render();
}

function taskName(task) {
    const { mode: m, a, b, c, d, op, extra, method } = task;

    const first = a + "/" + b,
        second = c + "/" + d;

    const expression = {
        explore: first,
        compare: first + " ? " + second,
        equivalent:
            first +
            (method === "Kürzen" ? " kürzen" : " mit " + extra + " erweitern"),
        operator: first + " von " + extra,
        share: a + " : " + b,
        ratio: a + " : " + b,
        pattern: "Jedes " + b + ". bei " + b * extra + " Perlen",
        calc: first + " " + (op === "÷" ? ":" : op) + " " + second,
    }[m];

    return modes[m].label + " · " + expression;
}

function updateTaskButtons() {
    const index = Number(getByID("testList").value);
    const selected = getByID("testList").value !== "" && Boolean(tasks[index]);

    for (const id of ["loadTask", "replaceTask", "removeTask"])
        getByID(id).disabled = !selected;

    getByID("moveEarlier").disabled = !selected || index === 0;
    getByID("moveLater").disabled = !selected || index === tasks.length - 1;
    getByID("startTest").disabled = !tasks.length;
    getByID("saveTestUrl").disabled = !tasks.length;
    getByID("makeSelfTestUrl").disabled = !tasks.length;
}

function refreshTaskList(selected = -1) {
    getByID("testList").innerHTML = tasks
        .map(
            (task, i) =>
                '<option value="' +
                i +
                '">' +
                (i + 1) +
                ". " +
                taskName(task) +
                "</option>",
        )
        .join("");
    getByID("testList").value = tasks[selected] ? String(selected) : "";

    updateTaskButtons();
}

function isTask(task) {
    return (
        task &&
        Object.hasOwn(modes, task.mode) &&
        ["+", "−", "×", "÷"].includes(task.op) &&
        ["all", "formula", "picture"].includes(task.display) &&
        (modes[task.mode].models || calculationModels(task.op)).includes(
            task.model,
        ) &&
        (!methods[task.mode] || methods[task.mode][1].includes(task.method)) &&
        taskFields.every(
            (id) =>
                Number.isInteger(task[id]) && task[id] >= 0 && task[id] <= 48,
        ) &&
        (task.mixed === undefined || typeof task.mixed === "boolean") &&
        Math.min(task.b, task.d, task.extra) >= 1 &&
        Math.max(task.b, task.d) <= 12
    );
}

function saveTasks(selected) {

    refreshTaskList(selected);

    getByID("testLinkPanel").hidden = true;
    getByID("testLinkStatus").textContent = tasks.length
        ? "Änderungen bleiben bis zum Neuladen offen. Speichere den Test in der URL, um sie zu behalten."
        : "";
}

function moveTask(offset) {
    const index = Number(getByID("testList").value),
        next = index + offset;

    if (getByID("testList").value === "" || !tasks[index] || !tasks[next])
        return;

    [tasks[next], tasks[index]] = [tasks[index], tasks[next]];
    saveTasks(next);
}

function visitTask(index) {

    if (!tasks[index]) return;

    const selfTest = learnerMode === "self";

    if (selfTest && taskIndex >= 0)
        selfAnswers[taskIndex] = getByID("selfAnswer").value;

    taskIndex = index;
    taskVisible = selfTest;
    testRevealed = false;

    getByID("previousTask").disabled = index === 0;
    getByID("nextTask").disabled = index === tasks.length - 1;
    getByID("nextTask").hidden = selfTest && index === tasks.length - 1;
    getByID("finishSelfTest").hidden = !selfTest || index !== tasks.length - 1;
    updateExploreAccess();
    getByID("showTask").disabled = false;
    getByID("revealTask").disabled = !selfTest;

    const answerable = selfTest && Boolean(expectedAnswer(tasks[index]));

    getByID("selfAnswerForm").hidden = !answerable;
    getByID("selfAnswer").value = selfAnswers[index] || "";
    getByID("selfAnswer").placeholder =
        tasks[index].mode === "compare" ? "<, = oder >" : "z. B. 3/4";
    getByID("answerStatus").textContent = "";

    loadTask(tasks[index]);

    (answerable
        ? getByID("selfAnswer")
        : selfTest
          ? getByID("revealTask")
          : getByID("showTask")
    ).focus();
}

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// nav
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

function renderNavigation() {
    const items = Object.entries(modes).map(([key, value]) => [
        key,
        value.label,
    ]);

    if (!learnerMode) items.push(["test", "Test erstellen"]);

    getByID("tabs").innerHTML = buttons(items, testTabOpen ? "test" : mode);
}

function showWorkspace(test) {
    test = test && !learnerMode;
    testTabOpen = test;

    getByID("taskTypeField").hidden = !test;
    getByID("testPlanner").hidden = !test || taskIndex >= 0;
    getByID("licenseFooter").hidden = test;

    updateExploreAccess();
    renderNavigation();

    if (test) syncProjector();
}

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// costom color
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

function addPalette(url) {
    const fragment = new URLSearchParams(url.hash.slice(1));
    const selected = getByID("colorPalette").value;

    if (selected && selected !== "pink") fragment.set("farbe", selected);
    else fragment.delete("farbe");

    url.hash = fragment.toString();

    return url;
}

function loadPalette() {
    const saved = new URLSearchParams(location.hash.slice(1)).get("farbe");
    const color = palettes.includes(saved) ? saved : "pink";

    getByID("colorPalette").value = color;
    document.documentElement.setAttribute("data-palette", color);
}

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// custom links
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

function encodeTest(list) {

    const rows = list.map((task) =>
        linkFields.map((key) =>
            key === "mixed" ? task.mixed === true : task[key],
        ),
    );

    const bytes = new TextEncoder().encode(JSON.stringify(rows));
    let text = "";

    for (const byte of bytes) text += String.fromCharCode(byte);

    return btoa(text)
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
}

function decodeTest(value) {
    if (!/^[A-Za-z0-9_-]+$/.test(value))
        throw new Error("Ungültiger Test-Link");

    const text = atob(value.replace(/-/g, "+").replace(/_/g, "/"));

    const rows = JSON.parse(
        new TextDecoder().decode(
            Uint8Array.from(text, (char) => char.charCodeAt(0)),
        ),
    );

    if (!Array.isArray(rows) || !rows.length) throw new Error("Keine Aufgaben");

    return rows.map((row) => {
        if (
            !Array.isArray(row) ||
            ![linkFields.length, linkFields.length - 1].includes(row.length)
        )
            throw new Error("Ungültige Aufgabe");
        const task = Object.fromEntries(
            linkFields.map((key, i) => [key, row[i]]),
        );
        if (!isTask(task)) throw new Error("Ungültige Aufgabe");
        return task;
    });
}

function replacePageURL(url) {
    if (url.hash.startsWith(testHashPrefix)) currentTestHash = url.hash;

    if (location.hash === url.hash) return;

    try {
        history.replaceState(null, "", url.href);
    } catch {
        pendingHashChange = url.hash;
        location.hash = url.hash;
    }
}

function readTestLink() {
    const hash = location.hash.split("&", 1)[0];

    if (!hash.startsWith("#test=") || location.hash === currentTestHash)
        return false;
    try {
        if (!hash.startsWith(testHashPrefix))
            throw new Error("Unbekanntes Format");
        const loaded = decodeTest(hash.slice(testHashPrefix.length));
        tasks = loaded;
        currentTestHash = location.hash;
        if (taskIndex >= 0) stopTest();
        showWorkspace(true);
        refreshTaskList(0);
        loadTask(tasks[0]);
        showLink("test", location.href, "Test aus dem Link geladen.");
        return true;
    } catch {
        showWorkspace(true);
        getByID("testLinkStatus").textContent =
            "Dieser Test-Link konnte nicht geladen werden.";
        return false;
    }
}

function saveTestLink() {
    if (!tasks.length) return;

    const url = addProjectorTexts(makeLink(testHashPrefix, tasks));
    replacePageURL(url);
    showLink("test", url.href, "Test in der URL gespeichert.");
}

function makeLink(prefix, list) {
    const url = new URL(location.href);
    url.hash = prefix + encodeTest(list);

    return addPalette(url);
}

function showLink(type, url, message) {
    getByID(type + "Url").value = url;
    getByID(type === "test" ? "openTestUrl" : "openExploreUrl").href = url;
    getByID(type + "LinkPanel").hidden = false;
    getByID(type + "LinkStatus").textContent = message;
}

async function copyLink(type) {
    const input = getByID(type + "Url"),
        status = getByID(type + "LinkStatus");

    try {
        await navigator.clipboard.writeText(input.value);

        status.textContent = "Link kopiert.";
    } catch {
        input.focus();
        input.select();
        status.textContent = "Der Link ist markiert und kann kopiert werden.";
    }
}

function decodeExplore(payload) {
    const values = Array.from(payload, (char) => linkAlphabet.indexOf(char));

    if (values.length !== 11 || values.includes(-1))
        throw new Error("Ungültiger Aufgabenlink");

    const [
        modeIndex,
        opIndex,
        modelIndex,
        methodIndex,
        displayIndex,
        a,
        b,
        c,
        d,
        extra,
        mixed,
    ] = values;
    const mode = linkModes[modeIndex],
        op = linkOperations[opIndex];
    const options =
        modes[mode]?.models || (mode === "calc" && calculationModels(op));
    const task = {
        mode,
        op,
        model: options?.[modelIndex],
        method: methods[mode]?.[1][methodIndex] || "",
        display: linkDisplays[displayIndex],
        a,
        b,
        c,
        d,
        extra,
        mixed: mixed === 1,
    };

    if (mixed > 1 || !isTask(task)) throw new Error("Ungültige Aufgabe");

    return task;
}

function readLearnerLink() {

    const hash = location.hash.split("&", 1)[0];
    const selfTest = hash.startsWith("#selbsttest=");
    const compact = hash.startsWith(exploreHashPrefix);

    if (!selfTest && !compact && !hash.startsWith("#entdecken=")) return false;

    learnerMode = selfTest ? "self" : "explore";
    document.body.classList.toggle("learner", true);

    updateExploreAccess();
    renderNavigation();

    const prefix = selfTest
        ? selfHashPrefix
        : compact
          ? exploreHashPrefix
          : legacyExploreHashPrefix;

    try {
        if (!hash.startsWith(prefix)) throw new Error("Unbekanntes Format");
        const payload = hash.slice(prefix.length);
        if (!selfTest) {
            const topic = compact
                ? Object.hasOwn(modes, payload)
                    ? payload
                    : decodeExplore(payload).mode
                : decodeTest(payload)[0].mode;
            selectMode(topic);
            return true;
        }
        tasks = decodeTest(payload);
        getByID("testRun").hidden = false;
        getByID("revealTask").textContent = "Lösung anzeigen";
        document.body.classList.toggle("testing", true);
        visitTask(0);
    } catch {
        getByID("testRun").hidden = true;
        getByID("formula").hidden = true;
        getByID("visual").hidden = true;
        getByID("stepLabel").textContent =
            "Dieser Aufgabenlink konnte nicht geladen werden.";
    }

    return true;
}

function initializeFromLink() {
    if (!readLearnerLink() && !readTestLink()) refreshTaskList();
}

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// tests
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

function parseAnswer(text) {
    const value = text.trim().replace(/−/g, "-");
    const mixed = value.match(
        /^(-?)([0-9]{1,6})\s+([0-9]{1,6})\s*\/\s*([0-9]{1,6})$/,
    );

    if (mixed) {
        const [, sign, whole, part, den] = mixed;
        if (+den > 0)
            return [
                (sign === "-" ? -1 : 1) * (whole * den + Number(part)),
                Number(den),
            ];
    }

    const fraction = value.match(/^(-?[0-9]{1,6})(?:\s*\/\s*([0-9]{1,6}))?$/);

    if (fraction && (!fraction[2] || +fraction[2] > 0))
        return [Number(fraction[1]), Number(fraction[2] || 1)];

    const decimal = value.match(/^(-?[0-9]{1,6})[,.]([0-9]{1,6})$/);

    if (decimal)
        return [Number(decimal[1] + decimal[2]), 10 ** decimal[2].length];
    return null;
}

function expectedAnswer(task) {
    const { mode: m, a, b, c, d, op, extra, method } = task;

    switch (m) {
        case "compare":
            return a * d < c * b ? "<" : a * d > c * b ? ">" : "=";
        case "equivalent":
            return method === "Kürzen" ? reduce(a, b) : [a * extra, b * extra];
        case "operator":
            return [a * extra, b];
        case "share":
            return [a, b];
        case "ratio":
            return [a, a + b];
        case "pattern":
            return [extra, 1];
        case "calc":
            if (op === "+") return [a * d + c * b, b * d];
            if (op === "−") return [a * d - c * b, b * d];
            if (op === "×") return [a * c, b * d];
            return c === 0 ? "nicht definiert" : [a * d, b * c];
    }

    return null;
}

const gradeLabels = {
    correct: "Richtig.",
    wrong: "Noch nicht richtig.",
    blank: "Ohne Antwort.",
    format: "Eingabe nicht erkannt.",
    form: "Wert richtig, Schreibweise noch prüfen.",
    manual: "Mit der Musterlösung vergleichen.",
};

function gradeAnswer(task, text) {
    const expected = expectedAnswer(task),
        answer = text.trim();

    if (!expected) return "manual";
    if (!answer) return "blank";

    if (typeof expected === "string")
        return answer.toLowerCase() === expected ? "correct" : "wrong";

    const result = parseAnswer(answer);

    if (!result) return "format";

    const [n, d] = result,
        [rightN, rightD] = expected;

    if (n * rightD !== rightN * d) return "wrong";

    const exact =
        n === rightN &&
        d === rightD &&
        (answer.includes("/") || (task.method === "Kürzen" && rightD === 1));

    return task.mode === "equivalent" && !exact ? "form" : "correct";
}

function checkSelfAnswer(event) {
    event.preventDefault();

    if (learnerMode !== "self" || taskIndex < 0) return;

    const answer = getByID("selfAnswer").value;
    selfAnswers[taskIndex] = answer;

    const grade = gradeAnswer(tasks[taskIndex], answer);
    getByID("answerStatus").textContent =
        {
            blank: "Gib zuerst eine Antwort ein.",
            format: "Gib deine Antwort als Zahl, Bruch oder gemischte Zahl ein.",
            form: "Der Wert stimmt. Prüfe, welchen Zähler und Nenner die Aufgabe verlangt.",
        }[grade] || gradeLabels[grade];
}

function practiceHint(task, grade) {
    if (grade === "format")
        return "Schreibe einen Bruch zum Beispiel als 3/4 und eine gemischte Zahl als 1 1/4.";

    if (grade === "blank")
        return "Versuche zuerst einen eigenen Ansatz und vergleiche ihn danach mit dem Lösungsweg.";

    if (grade === "manual")
        return "Vergleiche deine Zeichnung mit der Musterlösung. Sind die Teile gleich groß? Ist die richtige Anzahl markiert?";

    if (grade === "correct") return "";

    switch (task.mode) {
        case "explore":
            return "Zähle, in wie viele gleich große Teile ein Ganzes geteilt ist, und dann, wie viele Teile markiert sind.";
        case "compare":
            return "Prüfe zuerst, ob beide Brüche über oder unter der Hälfte liegen. Wenn das noch nicht reicht, bringe sie auf denselben Nenner.";
        case "equivalent":
            return task.method === "Kürzen"
                ? "Teile Zähler und Nenner durch dieselbe Zahl. Prüfe danach, ob beide noch einen gemeinsamen Teiler größer als 1 haben."
                : "Multipliziere Zähler und Nenner mit dem angegebenen Faktor. Am Streifen bleibt der markierte Anteil gleich.";
        case "operator":
            return "Teile die ganze Menge zuerst durch den Nenner. Nimm dann so viele dieser Teile wie der Zähler angibt.";
        case "share":
            return "Teile jedes Ganze in gleich viele Stücke wie es Personen gibt. Sammle die Stücke einer Person.";
        case "ratio":
            return "Zähle für den Nenner alle Plättchen zusammen. Der Zähler zählt nur die grünen.";
        case "pattern":
            return "Bilde Gruppen mit der angegebenen Länge. In jeder vollständigen Gruppe wird genau eine Perle markiert.";
        case "calc":
            return {
                "+": "Bringe die Brüche zuerst auf denselben Nenner. Addiere dann die Zähler.",
                "−": "Bringe die Brüche zuerst auf denselben Nenner. Ziehe dann den zweiten Zähler vom ersten ab.",
                "×": "Markiere die beiden Anteile im Flächenmodell. Welche Teile überlappen sich?",
                "÷":
                    task.c === 0
                        ? task.a === 0
                            ? "Frage dich, wie viele verschiedene Zahlen mit 0 multipliziert wieder 0 ergeben."
                            : "Frage dich, ob irgendeine Zahl mit 0 multipliziert den Dividenden ergeben kann."
                        : "Frage dich, wie oft der zweite Bruch in den ersten passt. Beim Rechenweg bildest du den Kehrbruch des zweiten Bruchs.",
            }[task.op];
    }

    return "";
}

function finishSelfTest() {

    if (learnerMode !== "self" || taskIndex < 0) return;

    selfAnswers[taskIndex] = getByID("selfAnswer").value;

    const grades = tasks.map((task, i) =>
        gradeAnswer(task, selfAnswers[i] || ""),
    );

    const correct = grades.filter((grade) => grade === "correct").length;
    const checkable = grades.filter((grade) => grade !== "manual").length;
    const blank = grades.filter((grade) => grade === "blank").length;
    const manual = grades.length - checkable;

    const needsPractice = grades.findIndex(
        (grade) => !["correct", "manual"].includes(grade),
    );

    reviewIndex = needsPractice >= 0 ? needsPractice : 0;

    getByID("selfResultCount").textContent =
        (checkable
            ? correct +
              " von " +
              checkable +
              " automatisch prüfbaren Aufgaben richtig."
            : "") +
        (blank ? " Offen: " + blank + "." : "") +
        (manual ? " Zeichnungen zum Selbstvergleich: " + manual + "." : "");

    getByID("selfResultFeedback").textContent =
        checkable && correct === checkable
            ? "Gut gemacht, alle überprüfbaren Antworten stimmen. Erkläre bei einer Aufgabe, warum dein Rechenweg funktioniert."
            : needsPractice >= 0
              ? "Schau dir Aufgabe " +
                (needsPractice + 1) +
                " noch einmal an. Unten findest du einen Hinweis für deinen nächsten Versuch."
              : "Vergleiche deine Zeichnungen mit den Musterlösungen und erkläre, wofür Zähler und Nenner in deinem Bild stehen.";

    getByID("selfResultTasks").innerHTML = tasks
        .map((task, i) => {
            const hint = practiceHint(task, grades[i]);
            return (
                "<li><strong>" +
                modes[task.mode].label +
                "</strong> · " +
                gradeLabels[grades[i]] +
                (hint ? " " + hint : "") +
                "</li>"
            );
        })
        .join("");

    getByID("testRun").hidden = true;
    getByID("stage").hidden = true;
    getByID("selfResults").hidden = false;
    getByID("selfResultsTitle").focus();
}

function startTest() {
    if (!tasks.length || taskIndex >= 0) return;

    beforeTest = { task: captureTask(), step };

    getByID("testPlanner").hidden = true;
    getByID("testRun").hidden = false;

    document.body.classList.toggle("testing", true);
    visitTask(0);
}

function stopTest() {
    if (learnerMode || taskIndex < 0) return;

    taskIndex = -1;

    showWorkspace(testTabOpen);
    getByID("testRun").hidden = true;

    document.body.classList.toggle("testing", false);

    loadTask(beforeTest.task, beforeTest.step);
    getByID("startTest").focus();
}

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// explor
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

function updateExploreAccess() {
    const blocked = Boolean(learnerMode) || testTabOpen || taskIndex >= 0;
    const trigger = getByID("makeExploreUrl");

    trigger.hidden = blocked;

    if (blocked) {
        getByID("exploreLinkPanel").hidden = true;
        trigger.setAttribute("aria-expanded", "false");
        trigger.textContent = "Selbstentdecken-Link";
    }
}

function updateExploreLink() {
    const url = new URL(location.href);
    url.hash = exploreHashPrefix + mode;

    showLink("explore", addPalette(url).href, "");
}

getByID("makeExploreUrl").addEventListener("click", () => {
    if (learnerMode || testTabOpen || taskIndex >= 0) return;

    const trigger = getByID("makeExploreUrl"),
        panel = getByID("exploreLinkPanel"),
        opening = panel.hidden;

    if (opening) {
        updateExploreLink();
        getByID("exploreUrl").focus();
    } else {
        panel.hidden = true;
    }

    trigger.setAttribute("aria-expanded", String(opening));

    trigger.textContent = opening
        ? "Selbstentdecken-Link ausblenden"
        : "Selbstentdecken-Link";
});

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// init
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

getByID("taskType").addEventListener("change", () => selectMode(getByID("taskType").value));
getByID("saveTestUrl").addEventListener("click", saveTestLink);
getByID("copyTestUrl").addEventListener("click", () => copyLink("test"));
getByID("copyExploreUrl").addEventListener("click", () => copyLink("explore"));

getByID("makeSelfTestUrl").addEventListener("click", () => {
    if (tasks.length && !learnerMode)
        showLink(
            "test",
            makeLink(selfHashPrefix, tasks).href,
            "Selbsttest-Link erstellt.",
        );
});

getByID("finishSelfTest").addEventListener("click", finishSelfTest);

getByID("reviewSelfTest").addEventListener("click", () => {
    getByID("selfResults").hidden = true;
    getByID("stage").hidden = false;
    getByID("testRun").hidden = false;
    visitTask(reviewIndex);
});

getByID("hideExploreUrl").addEventListener("click", () => {
    getByID("exploreLinkPanel").hidden = true;
    getByID("makeExploreUrl").setAttribute("aria-expanded", "false");
    getByID("makeExploreUrl").textContent = "Selbstentdecken-Link";
    getByID("makeExploreUrl").focus();
});

getByID("selfAnswerForm").addEventListener("submit", checkSelfAnswer);

getByID("selfAnswer").addEventListener("input", () => {
    getByID("answerStatus").textContent = "";
});

window.addEventListener("hashchange", () => {
    if (location.hash === pendingHashChange) {
        pendingHashChange = null;
        return;
    }

    pendingHashChange = null;
    loadPalette();

    if (learnerMode || /^#(?:selbsttest|entdecken|e)=/.test(location.hash))
        location.reload();
    else {
        const loaded = readTestLink();
        if (loaded || location.hash !== currentTestHash) loadProjectorTexts();
    }
});

getByID("testList").addEventListener("change", updateTaskButtons);

getByID("addTask").addEventListener("click", () => {
    tasks.push(captureTask());
    saveTasks(tasks.length - 1);
});

getByID("loadTask").addEventListener("click", () => {
    if (getByID("testList").value !== "")
        loadTask(tasks[Number(getByID("testList").value)]);
});

getByID("replaceTask").addEventListener("click", () => {
    if (getByID("testList").value === "") return;

    const index = Number(getByID("testList").value);
    tasks[index] = captureTask();

    saveTasks(index);
});

getByID("removeTask").addEventListener("click", () => {
    if (getByID("testList").value === "") return;

    const index = Number(getByID("testList").value);
    tasks.splice(index, 1);

    saveTasks(Math.min(index, tasks.length - 1));
});

getByID("moveEarlier").addEventListener("click", () => moveTask(-1));
getByID("moveLater").addEventListener("click", () => moveTask(1));
getByID("startTest").addEventListener("click", startTest);
getByID("stopTest").addEventListener("click", stopTest);
getByID("previousTask").addEventListener("click", () => visitTask(taskIndex - 1));
getByID("nextTask").addEventListener("click", () => visitTask(taskIndex + 1));

getByID("showTask").addEventListener("click", () => {
    if (taskIndex < 0 || taskVisible) return;

    taskVisible = true;
    getByID("showTask").disabled = true;
    getByID("revealTask").disabled = false;

    syncProjector();

    getByID("revealTask").focus();
});

getByID("revealTask").addEventListener("click", () => {
    if (taskIndex < 0 || !taskVisible) return;

    testRevealed = true;
    getByID("revealTask").disabled = true;

    render();

    (getByID("next").disabled
        ? learnerMode
            ? getByID("testCounter")
            : getByID("stopTest")
        : getByID("next")
    ).focus();
});

getByID("tabs").addEventListener("click", (e) => {
    const target = e.target.dataset.value;

    if (!target) return;

    if (target === "test" && !learnerMode) showWorkspace(true);
    else if (Object.hasOwn(modes, target)) {
        showWorkspace(false);
        selectMode(target);
    }

    getByID("tabs").querySelector("[aria-pressed=true]").focus();
});

getByID("models").addEventListener("click", (e) => {
    if (e.target.dataset.value) {
        model = e.target.dataset.value;
        step = 0;
        render();
        getByID("models").querySelector("[aria-pressed=true]").focus();
    }
});

getByID("examples").addEventListener("change", () => {
    if (getByID("examples").value === "") return;

    const [, a, b, c, d, op, extra, method] =
        modes[mode].examples[+getByID("examples").value];

    Object.entries({ a, b, c, d, op, extra, method }).forEach(([id, value]) => {
        if (value != null) getByID(id).value = value;
    });

    step = 0;

    render();
});

document.querySelector(".controls").addEventListener("input", (e) => {
    step = 0;
    getByID("examples").value = "";

    render();
});

document.querySelector(".controls").addEventListener("change", (e) => {
    if (e.target.type === "number") e.target.value = number(e.target.id);
});

getByID("visual").addEventListener("click", (e) => {
    if (taskIndex >= 0) return;

    const piece = e.target.dataset.piece;

    if (piece === undefined) return;

    const count = Number(piece) + 1;
    getByID("a").value = number("a") === count ? count - 1 : count;
    step = 0;
    getByID("examples").value = "";

    render();

    const replacement = getByID("visual").querySelector(
        '[data-piece="' + piece + '"]',
    );

    if (replacement) replacement.focus();
});

getByID("displayMode").addEventListener("change", render);

getByID("colorPalette").addEventListener("change", () => {
    document.documentElement.setAttribute(
        "data-palette",
        getByID("colorPalette").value,
    );

    replacePageURL(addPalette(new URL(location.href)));

    if (!getByID("projectorLinkField").hidden)
        getByID("projectorUrl").value = location.href;

    if (!getByID("exploreLinkPanel").hidden) updateExploreLink();

    if (!getByID("testLinkPanel").hidden) {
        const href = addPalette(new URL(getByID("testUrl").value)).href;
        getByID("testUrl").value = href;
        getByID("openTestUrl").href = href;
    }

    syncProjector();
});

getByID("mixedView").addEventListener("click", () => {
    setPressed("mixedView", !isPressed("mixedView"));
    step = 0;

    render();
});

getByID("prev").addEventListener("click", () => {
    step--;
    render();

    if (getByID("prev").disabled) getByID("next").focus();
});

getByID("next").addEventListener("click", () => {
    step++;
    render();

    if (getByID("next").disabled) getByID("prev").focus();
});

getByID("reset").addEventListener("click", () => {
    step = 0;
    render();

    getByID("next").focus();
});

getByID("present").addEventListener("click", openProjector);

getByID("blankProjector").addEventListener("click", () => {
    setPressed("blankProjector", !isPressed("blankProjector"));
    syncProjector();
});

getByID("freezeProjector").addEventListener("click", () => {
    if (getByID("freezeProjector").disabled) return;
    setPressed("freezeProjector", !isPressed("freezeProjector"));
    syncProjector();
});

for (const id of beamFields)
    getByID(id).addEventListener("input", () => {
        getByID("projectorLinkStatus").textContent = "";
        getByID("projectorLinkField").hidden = true;
        syncProjector();
    });

getByID("saveProjectorTexts").addEventListener("click", saveProjectorTexts);

getByID("copyProjectorUrl").addEventListener("click", () => {
    saveProjectorTexts();
    return copyLink("projector");
});

getByID("closePresent").addEventListener("click", () => {
    if (projector && !projector.closed) projector.close();
    updateProjectorControls();
    getByID("present").focus();
});

getByID("visual").addEventListener(
    "scroll",
    (event) => {
        if (
            !projector ||
            projector.closed ||
            isPressed("freezeProjector") ||
            !event.target.matches?.(".track-scroll")
        )
            return;
        const tracks = [...getByID("visual").querySelectorAll(".track-scroll")];
        const target =
            projector.document.querySelectorAll(".track-scroll")[
                tracks.indexOf(event.target)
            ];
        if (target) target.scrollLeft = event.target.scrollLeft;
    },
    true,
);

getByID("taskType").innerHTML = Object.entries(modes)
    .map(
        ([key, value]) =>
            '<option value="' + key + '">' + value.label + "</option>",
    )
    .join("");

// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #
// startup
// # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # # #

loadPalette();
selectMode(mode);
loadProjectorTexts();
initializeFromLink();

document.head.querySelector("style").innerHTML = ".needs-js { display: none; }";