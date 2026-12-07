const getByID = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const embedView = params.get("embed") === "1";
const english = params.get("lang") === "en";
const message = (german, englishText) => (english ? englishText : german);

function translateStaticText() {
    if (!english) return;

    document.documentElement.lang = "en";
    for (const root of [document, getByID("event-template").content]) {
        for (const node of root.querySelectorAll("[data-en]")) node.textContent = node.dataset.en;
        for (const node of root.querySelectorAll("[data-en-label]")) node.setAttribute("aria-label", node.dataset.enLabel);
    }
}

const minimumPreviewScale = 0.75;
const svgNS = "http://www.w3.org/2000/svg";
const font = "Arial, sans-serif";
const measure = document.createElement("canvas").getContext("2d");

const examples = [
    { date: "1989-03", title: "Vorschlag für das Web",
        description: "Tim Berners-Lee schlägt am CERN ein System vor, das Dokumente über Hyperlinks verbindet.", },
    { date: "1990", title: "Erster Browser und Webserver",
        description: "Berners-Lee entwickelt den ersten Webbrowser und den ersten Webserver.", },
    { date: "30.04.1993", title: "CERN gibt die Websoftware frei",
        description: "Die Software darf frei genutzt und weiterentwickelt werden. [Quelle: CERN](https://home.cern/science/computing/the-birth-of-the-web/)", },
];

const englishExamples = [
    { date: "1989-03", title: "A proposal for the Web",
        description: "At CERN, Tim Berners-Lee proposes a system that connects documents through hyperlinks.",
    },
    { date: "1990", title: "First browser and web server",
        description: "Berners-Lee develops the first web browser and web server.", },
    { date: "1993-04-30", title: "CERN releases the Web software",
        description: "The software can be used and developed freely. [Source: CERN](https://home.cern/science/computing/the-birth-of-the-web/)", },
];

let events = english ? englishExamples : examples;
let graphic;
let pendingRender;

// dates / ordering
function dateKey(input) {
    const value = input.trim();

    if (/^\d{1,2}\.\d{1,2}\.\d{1,4}$/.test(value)) {
        const [day, month, year] = value.split(".").map(Number);
        return checkedDate(year, month, day);
    }

    const match = /^(\d{1,4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(value);
    return match ? checkedDate( Number(match[1]), Number(match[2] ?? 1), Number(match[3] ?? 1), ) : Infinity;
}

function checkedDate(year, month, day) {
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.getTime() : Infinity;
}

function chronological(items) {
    return [...items].sort((a, b) => dateKey(a.date) - dateKey(b.date));
}

function sortByDate() {
    return ( getByID("spacing").value === "scaled" || getByID("order").value === "date" );
}

function visibleOrder() {
    return sortByDate() ? chronological(events) : events;
}

const dayMilliseconds = 86400000;
const defaultGapThreshold = "4 * median";
const defaultGapFormula = "s/6 * log1p(6*x/s)";

function compileGapFormula(source) {
    const expression = source.replace(/\s+/g, "");
    const tokens = source.match(/(?:\d+(?:\.\d*)?|\.\d+)|[a-z][a-z0-9]*|[-+*/^(),]/gi) ?? [];

    if ( tokens.join("") !== expression || tokens.length === 0 || tokens.length > 120 ) throw new Error("formula");
    
    const precedence = { "+": 1, "-": 1, "*": 2, "/": 2, "^": 4 };
    const operators = {
        "+": (a, b) => a + b,
        "-": (a, b) => a - b,
        "*": (a, b) => a * b,
        "/": (a, b) => a / b,
        "^": (a, b) => a ** b,
    };

    const functions = {
        log: [Math.log, 1],
        log1p: [Math.log1p, 1],
        log10: [Math.log10, 1],
        sqrt: [Math.sqrt, 1],
        abs: [Math.abs, 1],
        min: [Math.min, 2],
        max: [Math.max, 2],
        pow: [Math.pow, 2],
    };

    let index = 0;

    function expect(token) {
        if (tokens[index++] !== token) throw new Error("formula");
    }

    function readTerm() {
        const token = tokens[index++];

        if (token === "+" || token === "-") {
            const term = readExpression(3);
            return (x, s) => (token === "-" ? -1 : 1) * term(x, s);
        }

        if (token === "(") {
            const term = readExpression(1);
            expect(")");
            return term;
        }

        if (token === "x") return (x) => x;
        if (token === "s") return (_, s) => s;

        if (/^(?:\d|\.)/.test(token ?? "")) {
            const number = Number(token);
            return () => number;
        }

        if (!Object.hasOwn(functions, token)) throw new Error("formula");

        const [fn, arity] = functions[token];

        expect("(");
        const args = [readExpression(1)];
        if (arity === 2) { expect(","); args.push(readExpression(1)); }
        expect(")");

        return (x, s) => fn(...args.map((arg) => arg(x, s)));
    }

    function readExpression(minimum) {
        let result = readTerm();
        while (Object.hasOwn(precedence, tokens[index]) &&precedence[tokens[index]] >= minimum) {
            const operator = tokens[index++];
            const left = result;
            const right = readExpression(precedence[operator] + (operator === "^" ? 0 : 1),);
            result = (x, s) => operators[operator](left(x, s), right(x, s));
        }

        return result;
    }

    const result = readExpression(1);
    if (index !== tokens.length) throw new Error("formula");

    return result;
}

function gapSettings() {
    const thresholdInput = (getByID("gap-threshold").value.trim() || defaultGapThreshold).replace(",", ".");
    const automatic = /^(?:(\d+(?:\.\d+)?|\.\d+)\s*\*\s*)?median$/i.exec(thresholdInput,);
    const number = Number(automatic ? (automatic[1] ?? 1) : thresholdInput);

    if ((!automatic && !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(thresholdInput)) || !(number > 0) || !Number.isFinite(number * dayMilliseconds)) {
        throw new Error("threshold");
    }

    const formulaText = getByID("gap-formula").value.trim() || defaultGapFormula;

    return { threshold: automatic ? null : number * dayMilliseconds, medianFactor: automatic ? number : undefined, 
        formula: compileGapFormula(formulaText),formulaText, thresholdInput, };
}

function timePositions(items, compressGaps, options = {}) {
    const ranges = items.map((event) => {
        const start = dateKey(event.date);
        const end = event.end?.trim() ? dateKey(event.end) : start;

        return { start, end };
    });

    if (ranges.some(({ start, end }) => !Number.isFinite(end) || end < start || !Number.isFinite(start), )) return null;

    const first = ranges[0].start;
    let last = first;
    const gaps = [];

    for (const range of ranges) {
        if (range.start > last) gaps.push({ from: last, to: range.start });
        last = Math.max(last, range.end);
    }

    const breaks = [];
    let removed = 0;
    let threshold = null;
    let median = null;
    
    if (compressGaps && (gaps.length > 1 || (gaps.length && options.threshold != null))) {
        const lengths = gaps.map((gap) => gap.to - gap.from).sort((a, b) => a - b);
        median = lengths[Math.floor((lengths.length - 1) / 2)];
        threshold = options.threshold ?? (options.medianFactor ?? 4) * median;
        const formula = options.formula ?? compileGapFormula(defaultGapFormula);

        for (const gap of gaps) {
            const length = gap.to - gap.from;

            if (length <= threshold) continue;

            const excess = (length - threshold) / dayMilliseconds;
            const remaining = formula(excess, threshold / dayMilliseconds);

            if (!Number.isFinite(remaining) || remaining < 0 || remaining > excess) {
                throw new Error("range", { cause: { from: gap.from, to: gap.to, x: excess, s: threshold / dayMilliseconds, result: remaining,},});
            }

            const scaledLength = threshold + remaining * dayMilliseconds;
            if (scaledLength >= length) continue;

            const reduction = length - scaledLength;
            const start = gap.from - first - removed;

            breaks.push({ start, end: start + scaledLength, after: gap.to, reduction, });
            removed += reduction;
        }
    }

    const total = last - first - removed;

    const fraction = (date) => {
        if (!total) return 0.5;

        const reduction = breaks.reduce((sum, gap) => (date >= gap.after ? sum + gap.reduction : sum), 0,);
        return (date - first - reduction) / total;
    };

    return {
        ranges: ranges.map(({ start, end }) => ({ start: fraction(start), end: fraction(end), })),
        breaks: breaks.map(({ start, end }) => ({ start: start / total, end: end / total, })),
        diagnostics: { gaps, threshold, median, original: last - first, total,
            thresholdInput: options.thresholdInput ?? defaultGapThreshold, formula: options.formulaText ?? defaultGapFormula,
            reductions: new Map( breaks.map((gap) => [gap.after, gap.reduction]), ),
        },
    };
}

function logGapScaling(report, fallback) {
    console.log(report); 
    console.log(fallback);
}

// editor
function eventEditor(focusEvent, focusSelector) {
    const ordered = visibleOrder();
    getByID("events").replaceChildren();

    ordered.forEach((event, index) => {
        const card = getByID("event-template").content.firstElementChild.cloneNode(true);
        const heading = message("Ereignis ", "Event ") + (index + 1);
        card.querySelector("strong").textContent = heading;
        card.setAttribute("aria-label", heading);

        for (const field of card.querySelectorAll("[data-field]")) {
            const key = field.dataset.field;
            field.value = event[key] ?? "";
            field.addEventListener("input", () => {
                event[key] = field.value;
                queueRender();
            });
        }

        for (const button of card.querySelectorAll("[data-move]")) {
            const direction = Number(button.dataset.move);
            button.hidden = sortByDate();
            button.disabled = !ordered[index + direction];
            button.addEventListener("click", () => { [events[index], events[index + direction]] = [ events[index + direction], events[index], ];
                eventEditor(event, '[data-move="' + direction + '"]:not(:disabled)',);
                queueRender();
            });
        }

        card.querySelector("[data-remove]").addEventListener("click", () => {
            events = events.filter((item) => item !== event);
            const next = ordered[index + 1] ?? ordered[index - 1];
            eventEditor(next, "[data-remove]");
            if (!next) getByID("add").focus();
            queueRender();
        });

        getByID("events").append(card);
        if (event === focusEvent) ( card.querySelector(focusSelector) ?? card.querySelector('[data-field="date"]')).focus();
    });
}

function inlineMarkdown(text, style = {}, depth = 0) {
    if (depth > 8) return [{ text, ...style }];

    const tokens = /\\([\\`*_~[\]])|(`+)(.+?)\2|\[([^\]]+)\]\((https?:\/\/[^\s()]+)\)|\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|\*([^*]+)\*|_([^_]+)_/g;
    const runs = [];
    let end = 0;

    for (const token of text.matchAll(tokens)) {
        if (token.index > end) runs.push({ text: text.slice(end, token.index), ...style });

        const [, escaped, , code, linkText, link, bold, strong, strike, italic, emphasis,] = token;

        if (escaped || code)
            runs.push({ text: escaped ?? code, ...style, ...(code ? { code: true } : {}),});
        else runs.push( ...inlineMarkdown(linkText ?? bold ?? strong ?? strike ?? italic ?? emphasis, { ...style,
                        ...(bold || strong ? { bold: true } : {}), ...(italic || emphasis ? { italic: true } : {}),
                        ...(strike ? { strike: true } : {}), ...(link ? { link } : {}), }, depth + 1, ), );
        end = token.index + token[0].length;
    }

    if (end < text.length) runs.push({ text: text.slice(end), ...style });

    return runs;
}

function runWidth(run, size) {
    measure.font = (run.italic ? "italic " : "") + (run.bold ? "bold " : "") + size + "px " + (run.code ? "monospace" : font);
    return measure.measureText(run.text).width;
}

function layoutText(text, baseSize, width, bold = false) {
    return text.replace(/\r/g, "").split("\n").flatMap((source) => {
            const heading = /^(#{1,6})\s+/.exec(source);
            const size = heading ? Math.max(baseSize, 21 - heading[1].length) : baseSize;
            const markdown = source.replace(/^#{1,6}\s+/, "").replace(/^\s*[-+*]\s+/, "• ");
            const rows = [];

            let line = [];
            let used = 0;
            let pending = [];
            let word = [];

            function breakLine() {
                rows.push({ runs: line, size });
                line = [];
                used = 0;
            }

            function append(runs) {
                for (const run of runs) {
                    line.push(run);
                    used += runWidth(run, size);
                }
            }

            function flushWord() {
                if (!word.length) return;

                const wordWidth = word.reduce((sum, run) => sum + runWidth(run, size), 0,);
                const spaceWidth = pending.reduce((sum, run) => sum + runWidth(run, size), 0,);

                if (line.length && used + spaceWidth + wordWidth > width) breakLine();
                if (line.length) append(pending);
                if (wordWidth <= width) append(word);
                else for (const run of word) {
                        for (const character of Array.from(run.text)) {
                            const part = { ...run, text: character };
                            if (used + runWidth(part, size) > width && line.length) breakLine();
                            append([part]);
                        }
                    }

                pending = [];
                word = [];
            }

            for (const run of inlineMarkdown(markdown, { bold: bold || Boolean(heading), })) {
                for (const piece of run.text.match(/\s+|\S+/g) ?? []) {
                    if (/^\s/.test(piece)) {
                        flushWord();
                        pending.push({ ...run, text: " " });
                    } else word.push({ ...run, text: piece });
                }
            }

            flushWord();
            breakLine();
            return rows;
        }
    );
}

// svg 
function svgNode(parent, tag, attributes = {}, text) {
    const node = document.createElementNS(svgNS, tag);

    for (const [key, value] of Object.entries(attributes)) {
        if (key === "xml:space") node.setAttributeNS("http://www.w3.org/XML/1998/namespace", key, value, );
        else node.setAttribute(key, value);
    }

    if (text !== undefined) node.textContent = text;
    parent.append(node);
    return node;
}

function layoutEvent(event, width) {
    const date = [event.date.trim(), event.end?.trim()].filter(Boolean).join(" – ");
    const rows = [];

    if (date) { for (const row of layoutText(date, 14, width, true)) rows.push({ ...row, date: true }); }
    if (event.title.trim()) rows.push(...layoutText(event.title, 19, width, true));
    if (event.description.trim()) rows.push(...layoutText(event.description, 15, width));

    const height = rows.reduce((sum, row) => sum + row.size + 6, 0);

    return { rows, height };
}

const textPalettes = { light: { text: "#241e28", date: "#605567", link: "#24529c" }, dark: { text: "#ffffff", date: "#ffffff", link: "#ffffff" },};

function drawEventText(svg, rows, x, top, anchor, palette) {
    let y = top;

    for (const row of rows) {
        const node = svgNode(svg, "text", { x, y: y + row.size, "font-size": row.size, "text-anchor": anchor, "xml:space": "preserve",
            fill: row.date ? palette.date : palette.text,
        });

        for (const run of row.runs) {
            const parent = run.link ? svgNode(node, "a", { href: run.link }) : node;
            svgNode(parent, "tspan", {
                    "font-weight": run.bold ? "bold" : "normal", "font-style": run.italic ? "italic" : "normal",
                    ...(run.code ? { "font-family": "monospace" } : {}), ...(run.link ? { fill: palette.link, "text-decoration": "underline" }
                        : {}),
                    ...(run.strike ? { "text-decoration": "line-through" } : {}),
                },
                run.text,
            );
        }
        y += row.size + 6;
    }
}

function placeLabels(labels, min, max, gap) {
    let next = min;
    for (const label of labels) {
        label.start = Math.max(next, label.preferred);
        next = label.start + label.size + gap;
    }

    let edge = max;
    for (let i = labels.length - 1; i >= 0; i--) {
        const label = labels[i];
        label.start = Math.min(label.start, edge - label.size);
        edge = label.start - gap;
    }
}

function scaledLabels(cards, ticks, vertical, max, pad, column) {
    const labels = cards.map((card, i) => {
        const size = vertical ? card.height : Math.min( column, Math.max( 0, ...card.rows.map((row) => row.runs.reduce( (width, run) => width + runWidth(run, row.size), 0, ), ), ), );
        return { size, preferred: ticks[i] - (vertical ? 9 : size / 2), };
    });

    if (vertical) { placeLabels(labels, pad, max - pad, 18);} 
    else {
        for (const side of [0, 1]) {
            placeLabels(labels.filter((_, i) => i % 2 === side), pad, max - pad, 16, );
        }
    }

    return labels.map((label) => vertical ? label.start : label.start + label.size / 2,);
}

function drawAxis(svg, vertical, axis, from, to, breaks, color) {
    const point = (along, offset = 0) => vertical ? [axis + offset, along] : [along, axis + offset];
    let path = "M " + point(from).join(" ");

    for (const gap of breaks) {
        const center = (gap.start + gap.end) / 2;
        const half = Math.min(7, (gap.end - gap.start) / 3);
        const bump = Math.min(5, half * 1.5);
        path += " L " + point(center - half).join(" ");
        path += " L " + point(center - half / 2, -bump).join(" ");
        path += " L " + point(center + half / 2, bump).join(" ");
        path += " L " + point(center + half).join(" ");
    }

    path += " L " + point(to).join(" ");
    svgNode(svg, "path", { d: path, fill: "none", stroke: color, "stroke-width": 3, "stroke-linecap": "round", "stroke-linejoin": "round", });
}

function render() {
    const items = visibleOrder().filter(
        (event) => event.date.trim() || event.end?.trim() || event.title.trim() || event.description.trim(),
    );

    const preview = getByID("preview");
    preview.replaceChildren();
    const scaled = getByID("spacing").value === "scaled";
    getByID("order").disabled = scaled;
    getByID("gap-option").hidden = !scaled;
    const compressGaps = scaled && getByID("compress-gaps").checked;
    getByID("gap-settings").hidden = !compressGaps;
    getByID("scale-status").textContent = "";
    getByID("svg").disabled = getByID("png").disabled = !items.length;
    graphic = null;

    if (!items.length) {
        const empty = document.createElement("p");
        empty.id = "empty";
        empty.textContent = embedView ? message("Keine Ereignisse vorhanden.", "No events to display.") : message(
                  "Füge ein Ereignis hinzu, um den Zeitstrahl zu sehen.",
                  "Add an event to see the timeline.",
              );
        preview.append(empty);
        return;
    }

    let timeScale = null;
    let scaleFallback = null;

    if (scaled) { try {
            timeScale = timePositions(items, compressGaps, compressGaps ? gapSettings() : undefined, );
        } catch (error) {
            const errors = {
                threshold: message(
                    "Gib eine positive Anzahl von Tagen oder ein Vielfaches wie 4 * median ein.",
                    "Enter a positive number of days or a multiple such as 4 * median.",
                ),
                formula: message(
                    "Die Formel konnte nicht gelesen werden.",
                    "Could not read the formula.",
                ),
                range: message(
                    "Die Formel muss für jede große Lücke einen Wert zwischen 0 und x ergeben.",
                    "The formula must return a value between 0 and x for every large gap.",
                ),
            };

            getByID("scale-status").textContent = (errors[error.message] ?? errors.formula) + " " +
                message("Die Lücken werden vorerst linear angezeigt.", "Gaps are shown on a linear scale for now.",);

            scaleFallback = { text: getByID("scale-status").textContent, details: error.cause, };

            timeScale = timePositions(items, false, {
                thresholdInput: getByID("gap-threshold").value,
                formulaText: getByID("gap-formula").value,
            });
        }
    }
    if (compressGaps && timeScale) logGapScaling(timeScale.diagnostics, scaleFallback);

    const positions = timeScale?.ranges;

    if (scaled && !positions) {
        getByID("scale-status").textContent = message(
            "Die Abstände bleiben gleichmäßig, bis jedes Ereignis ein gültiges Datum und jeder Zeitraum ein passendes Enddatum hat.",
            "Spacing stays even until all events have valid dates and all date ranges have valid end dates.",
        );
    }

    if (compressGaps && !positions) console.info(getByID("scale-status").textContent);

    const vertical = getByID("direction").value === "vertical";
    const color = getByID("color").value;
    const column = vertical ? 380 : 208;
    const pad = 24;
    const gap = 28;
    const cards = items.map((event) => layoutEvent(event, column - 8));
    const upperHeight = Math.max( 0, ...cards.map((card, i) => (i % 2 === 0 ? card.height : 0)), );
    const lowerHeight = Math.max(0, ...cards.map((card, i) => (i % 2 === 1 ? card.height : 0)), );
    const axis = vertical ? pad + 8 : pad + upperHeight + gap;
    const width = vertical ? axis + gap + column + pad : 2 * pad + cards.length * column + (cards.length - 1) * 16;
    const stackedHeight = cards.reduce((sum, card) => sum + card.height, 0) + (cards.length - 1) * 18;
    const scaleSpace = vertical && positions ? Math.max(80, Math.ceil(stackedHeight / 4)) : 0;
    const lastCardHeight = cards.at(-1).height;
    const height = vertical ? 2 * pad + stackedHeight + scaleSpace : axis + (lowerHeight ? gap + lowerHeight : 12) + pad;
    const palette = getByID("preview-panel").dataset.theme === "dark" ? textPalettes.dark : textPalettes.light;

    graphic = svgNode(preview, "svg", { width, height, viewBox: "0 0 " + width + " " + height, role: "img",
        "aria-label": message("Zeitstrahl", "Timeline"), "font-family": font, fill: palette.text,
    });

    const line = (x1, y1, x2, y2, thickness) =>
        svgNode(graphic, "line", { x1, y1, x2, y2, stroke: color, "stroke-width": thickness, "stroke-linecap": "round", } );
    const horizontalInset = cards.length === 1 ? column / 3 : column / 2;
    const scaleStart = pad + (vertical ? 9 : horizontalInset);
    const scaleEnd = vertical ? height - pad - lastCardHeight + 9 : width - pad - horizontalInset;
    const axisPosition = (fraction) => scaleStart + (scaleEnd - scaleStart) * fraction;
    const axisEnd = vertical ? positions ? Math.min(height - pad, scaleEnd + 12) : height - pad : width - pad;
    const breaks = (timeScale?.breaks ?? []).map((gap) => ({ start: axisPosition(gap.start), end: axisPosition(gap.end), }));
    drawAxis(graphic, vertical, axis, pad, axisEnd, breaks, color);
    const ticks = positions?.map((range) => axisPosition(range.start));
    const labels = ticks ? scaledLabels( cards, ticks, vertical, vertical ? height : width, pad, column,) : null;
    
    if (positions) {
        for (const range of positions) {
            if (range.end <= range.start) continue;

            const start = axisPosition(range.start);
            const end = axisPosition(range.end);

            if (vertical) line(axis, start, axis, end, 7);
            else line(start, axis, end, axis, 7);

            svgNode(graphic, "circle", { cx: vertical ? axis : end, cy: vertical ? end : axis, r: 4, fill: color, });
        }
    }

    let nextTop = pad;
    cards.forEach((card, i) => {
        const left = vertical ? axis + gap : pad + i * (column + 16);
        const top = vertical ? (labels?.[i] ?? nextTop) : i % 2 === 0 ? axis - gap - card.height : axis + gap;
        const labelX = vertical ? left : (labels?.[i] ?? left + column / 2);
        const labelY = top + 9;
        const timestamp = ticks?.[i];
        const dotX = vertical ? axis : (timestamp ?? labelX);
        const dotY = vertical ? (timestamp ?? labelY) : axis;
        const endY = i % 2 === 0 ? top + card.height + 4 : top - 4;

        if (vertical) line(dotX, dotY, left - 7, labelY, 2);
        else line(dotX, dotY, labelX, endY, 2);

        svgNode(graphic, "circle", { cx: dotX, cy: dotY, r: 5, fill: color });
        drawEventText(graphic, card.rows, vertical ? left : labelX, top, vertical ? "start" : "middle", palette,);
        nextTop += card.height + 18;
    });

    fitPreview();
}

function previewScale(width, height, availableWidth, availableHeight) {
    return Math.max(minimumPreviewScale, Math.min(1, availableWidth / width, availableHeight / height), );
}

function fitPreview() {
    if (!graphic) return;

    const preview = getByID("preview");
    const styles = getComputedStyle(preview);
    const horizontalPadding = parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight);
    const verticalPadding = parseFloat(styles.paddingTop) + parseFloat(styles.paddingBottom);
    const verticalBorder = parseFloat(styles.borderTopWidth) + parseFloat(styles.borderBottomWidth);
    const heightLimit = embedView ? preview.clientHeight : parseFloat(styles.maxHeight) - verticalBorder;
    const width = Number(graphic.getAttribute("width"));
    const height = Number(graphic.getAttribute("height"));
    const scale = previewScale( width, height, preview.clientWidth - horizontalPadding, heightLimit - verticalPadding, );

    preview.style.setProperty("--preview-width", width * scale + "px");
}

function queueRender() {
    cancelAnimationFrame(pendingRender);
    pendingRender = requestAnimationFrame(render);
}

// local download
function svgBlob() {
    return new Blob([new XMLSerializer().serializeToString(graphic)], { type: "image/svg+xml;charset=utf-8", });
}

function download(blob, extension) {
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);

    link.href = url;
    link.download = "zeitstrahl." + extension;
    document.body.append(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 30000);
}

getByID("svg").addEventListener("click", () => {
    render();
    if (graphic) download(svgBlob(), "svg");
});

getByID("png").addEventListener("click", async () => {
    render();

    if (!graphic) return;

    const width = graphic.width.baseVal.value;
    const height = graphic.height.baseVal.value;
    const scale = Math.min(3, 8192 / Math.max(width, height), Math.sqrt(16000000 / (width * height)),);
    const url = URL.createObjectURL(svgBlob());
    try {
        const image = new Image();
        image.src = url;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise((resolve) =>canvas.toBlob(resolve, "image/png"), );

        if (!blob) throw new Error("PNG");
        download(blob, "png");
    } catch {
        getByID("status").textContent = message("Der PNG-Export ist fehlgeschlagen. SVG steht weiterhin zur Verfügung.", "PNG export failed. SVG is still available.",);
    } finally { URL.revokeObjectURL(url);}
});

function setPreviewTheme(value) {
    const dark = value === "dark";
    getByID("preview-panel").dataset.theme = dark ? "dark" : "light";
    getByID("preview-theme").setAttribute("aria-pressed", String(dark));
}

getByID("preview-theme").addEventListener("click", () => {
    setPreviewTheme( getByID("preview-panel").dataset.theme === "dark" ? "light" : "dark", );
    queueRender();
});

// z1 = JSON compressed as Base64url.
const compressedPrefix = "z1.";

async function encodeFragment(data) {
    const stream = new Blob([JSON.stringify(data)]).stream().pipeThrough(new CompressionStream("deflate"));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    let binary = "";
    
    for (const byte of bytes) binary += String.fromCharCode(byte);

    return (compressedPrefix + btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") );
}

async function decodeFragment(fragment) {
    if (!fragment.startsWith(compressedPrefix)) { throw new Error("Unbekanntes Linkformat"); }

    const base64 = fragment.slice(compressedPrefix.length).replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0), );
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));

    return JSON.parse(await new Response(stream).text());
}

async function shareUrl(embed) {
    const url = new URL(location.href);

    if (embed) url.searchParams.set("embed", "1");
    else url.searchParams.delete("embed");

    url.hash = await encodeFragment({
        direction: getByID("direction").value,
        order: getByID("order").value,
        color: getByID("color").value,
        spacing: getByID("spacing").value,
        compressGaps: getByID("compress-gaps").checked,
        gapThreshold: getByID("gap-threshold").value,
        gapFormula: getByID("gap-formula").value,
        theme: getByID("preview-panel").dataset.theme ?? "light",
        events,
    });

    return url.href;
}

async function copyLink(embed) {
    const copied = embed ? message("Embed-Link kopiert.", "Embed link copied.") : message("Bearbeitbarer Link kopiert.", "Editable link copied.");
    const promptLabel = embed ? message("Embed-Link kopieren", "Copy embed link") : message("Bearbeitbaren Link kopieren", "Copy editable link");
    const link = shareUrl(embed);
    try {
        if (typeof ClipboardItem === "function" && navigator.clipboard?.write) {
            await navigator.clipboard.write([ new ClipboardItem({ "text/plain": link.then(
                        (url) => new Blob([url], { type: "text/plain" }),
                    ),
                }),
            ]);
        } else { await navigator.clipboard.writeText(await link); }
        
        getByID("status").textContent = copied;
    } catch {
        try { window.prompt(promptLabel, await link); } 
        catch {
            getByID("status").textContent = message( "Der komprimierte Link konnte nicht erstellt werden.", "Could not create the compressed link.", );
        }
    }
}

getByID("copy").addEventListener("click", () => copyLink(false));
getByID("copy-embed").addEventListener("click", () => copyLink(true));

async function loadFragment() {
    if (!location.hash) return;

    try {
        const data = await decodeFragment(location.hash.slice(1));
        if (!Array.isArray(data.events)) throw new Error("Ungültiger Link");
        events = data.events.map((event) => ({ date: String(event?.date ?? "").slice(0, 24), end: String(event?.end ?? "").slice(0, 24),
            title: String(event?.title ?? "").slice(0, 160), description: String(event?.description ?? "").slice(0, 1500), }));
        getByID("direction").value = data.direction === "vertical" ? "vertical" : "horizontal";
        getByID("order").value = data.order === "manual" ? "manual" : "date";
        if (/^#[0-9a-f]{6}$/i.test(data.color)) getByID("color").value = data.color;
        getByID("spacing").value = data.spacing === "scaled" ? "scaled" : "even";
        getByID("compress-gaps").checked = data.compressGaps === true;
        getByID("gap-threshold").value = String(data.gapThreshold ?? "").slice(0, 24).trim() || defaultGapThreshold;
        getByID("gap-formula").value = String(data.gapFormula ?? "").slice(0, 160).trim() || defaultGapFormula;
        setPreviewTheme(data.theme);
    } catch {
        getByID("status").textContent = message("Dieser Link enthält keinen lesbaren Zeitstrahl.", "This link does not contain a readable timeline.", );
    }
}

getByID("order").addEventListener("change", () => {
    eventEditor(); queueRender();
});

getByID("spacing").addEventListener("change", () => {
    eventEditor(); queueRender();
});

getByID("compress-gaps").addEventListener("change", queueRender);
getByID("gap-threshold").addEventListener("input", queueRender);
getByID("gap-formula").addEventListener("input", queueRender);
getByID("direction").addEventListener("change", queueRender);
getByID("color").addEventListener("input", queueRender);

getByID("add").addEventListener("click", () => {
    const event = { date: "", end: "", title: "", description: "" };
    events.push(event);
    eventEditor(event, '[data-field="date"]');
    queueRender();
});

getByID("events").addEventListener("focusout", (event) => {
    if (!sortByDate() || getByID("events").contains(event.relatedTarget)) return;
    requestAnimationFrame(() => { if (!getByID("events").contains(document.activeElement)) eventEditor(); });
});

async function initialize() {
    translateStaticText();
    document.body.classList.toggle("embed-view", embedView);

    if (embedView) document.querySelector("title").remove();

    getByID("gap-threshold").value = defaultGapThreshold;
    getByID("gap-formula").value = defaultGapFormula;
    await loadFragment();

    if (!embedView) eventEditor();

    render();
    
    new ResizeObserver(fitPreview).observe(getByID("preview"));
    window.addEventListener("resize", fitPreview);
}

initialize();
