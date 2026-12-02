const getByID = (id) => document.getElementById(id);

getByID("theme").value = "system";

getByID("theme").addEventListener("change", (event) => {
    const theme = event.target.value;
    if (theme === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
});

const dayMs = 86400000;
const maxEntries = 60;
const maxEntryLength = 100;
const base = new URL(location.href);
base.hash = "";

function localDate(date = new Date()) {
    const year = String(date.getFullYear()).padStart(4, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return year + "-" + month + "-" + day;
}

function dayNumber(date) {
    const time = Date.parse(date + "T00:00:00Z");
    if (
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !Number.isFinite(time) ||
        new Date(time).toISOString().slice(0, 10) !== date ||
        date.startsWith("0000")
    ) { throw new Error("datum ungültig!"); }
    return time / dayMs;
}

function validate_data(data) {
    if (
        !data ||
        data.v !== 1 ||
        typeof data.title !== "string" ||
        data.title.length > 80 ||
        typeof data.start !== "string" ||
        !Number.isInteger(data.days) ||
        data.days < 1 ||
        data.days > 365
    ) { throw new Error("Einstellungen ungültig."); }

    dayNumber(data.start);

    for (const [entries, label] of [
        [data.people, "Personen"],
        [data.tasks, "Aufgaben"],
    ]) {
        if (
            !Array.isArray(entries) ||
            entries.length < 1 ||
            entries.length > maxEntries ||
            entries.some(
                (item) =>
                    typeof item !== "string" ||
                    !item.trim() ||
                    item.length > maxEntryLength ||
                    /[\r\n]/.test(item),
            )
        ) { throw new Error(label + ": zwichen 1 bis 60 Einträge mit max 100 Zeichen pro eintrag angeben.", );
        }
    }
    return data;
}

function encode(data) {
    const bytes = new TextEncoder().encode(JSON.stringify(validate_data(data)));
    const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join(
        "",
    );

    return btoa(binary)
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
}

function decode(input) {
    const hash = input.indexOf("#");
    const token = hash < 0 ? "" : input.slice(hash + 1).trim();

    if (!/^p\.[A-Za-z0-9_-]+$/.test(token) || token.length > 100000) {
        throw new Error("link ungültig!");
    }

    let data;

    try {
        const binary = atob(
            token.slice(2).replace(/-/g, "+").replace(/_/g, "/"),
        );
        const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
        data = JSON.parse(
            new TextDecoder("utf-8", { fatal: true }).decode(bytes),
        );
    } catch { throw new Error("link ungültig!"); }

    return validate_data(data);
}

function entries(id) {
    return getByID(id)
        .value.split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
}

function readEditor() {
    return {
        v: 1,
        title: getByID("title").value.trim(),
        start: getByID("start").value,
        days: Number(getByID("days").value),
        people: entries("people"),
        tasks: entries("tasks"),
    };
}

function loadEditor(data) {
    for (const field of ["title", "start", "days"])
        getByID(field).value = data[field];
    for (const field of ["people", "tasks"])
        getByID(field).value = data[field].join("\n");
    getByID("result").hidden = true;
}

const formatter = new Intl.DateTimeFormat("de-DE", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
});

function node(tag, value, className) {
    const element = document.createElement(tag);
    if (value) element.textContent = value;
    if (className) element.className = className;
    return element;
}

let activePlan;
let selectedPeriod = null;

function currentPeriod(data, today = localDate()) {
    return Math.floor((dayNumber(today) - dayNumber(data.start)) / data.days);
}

function renderPeriods(data, today = localDate()) {
    const start = dayNumber(data.start);
    const current = currentPeriod(data, today);
    const center = selectedPeriod ?? current;
    const upcoming = current < 0;

    getByID("subtitle").textContent = upcoming
        ? "Der Plan startet am " + formatter.format(start * dayMs) + "."
        : "Wechsel alle " + data.days + (data.days === 1 ? " Tag" : " Tage");

    const periods = [
        [center - 1, "Vorheriger Zeitraum"],
        [center, "Ausgewählter Zeitraum"],
        [center + 1, "Nächster Zeitraum"],
    ];

    getByID("plan").replaceChildren(
        ...periods.map(([index, label], position) => {
            const card = node(
                "span",
                "",
                position === 1 ? "card-task current" : "card-task",
            );

            const isCurrent = index === current;

            card.append(node("h2", isCurrent ? "Aktueller Zeitraum" : label));

            const first = start + index * data.days;
            const last = first + data.days - 1;
            const range =
                formatter.format(first * dayMs) +
                (first === last ? "" : " – " + formatter.format(last * dayMs));

            card.append(node("p", range, "period"));

            if (index < 0) {
                card.append(
                    node(
                        "p",
                        "Dieser Zeitraum liegt vor dem Start des Putzplans.",
                    ),
                );

                return card;
            }

            const assignments = node("dl");

            data.tasks.forEach((task, position) => {
                const row = node("div", "", "assignment");
                const person =
                    data.people[(index + position) % data.people.length];

                row.append(node("dt", task), node("dd", person));
                assignments.append(row);
            });

            card.append(assignments);

            return card;
        }),
    );
}

function pStatus(message) {
    getByID("pStatus").textContent = message;
}

function showRoute() {
    pStatus("");
    selectedPeriod = null;

    let data;

    if (location.hash) {
        try {
            data = decode(location.hash);
        } catch (error) {
            getByID("import-link").value = location.href;
            pStatus(error.message);
        }
    }

    getByID("editor").hidden = Boolean(data);

    activePlan = data;

    getByID("plan-v").hidden = !data;
    getByID("heading").textContent = data?.title || "Putzplan erstellen";

    document.title = getByID("heading").textContent;

    if (data) renderPeriods(data);
    else getByID("subtitle").textContent = "Erstelle einen automatisch rotierenden Putzplan.";
}

function navigatePeriod(step) {
    if (!activePlan) return;

    const center = selectedPeriod ?? currentPeriod(activePlan);

    selectedPeriod = step === 0 ? null : center + step;

    renderPeriods(activePlan);

    const card = getByID("plan").children[1];

    pStatus(
        card.querySelector("h2").textContent +
            ": " +
            card.querySelector(".period").textContent,
    );
}

async function copyLink(link) {
    try {
        await navigator.clipboard.writeText(link);
        alert("Planlink kopiert.");
    } catch { window.prompt("Kopiere den Planlink aus diesem Feld.", link); }
}

getByID("start").value = localDate();

getByID("plan-form").addEventListener("submit", (event) => {
    event.preventDefault();
    pStatus("");

    try {
        const url = new URL(base);
        url.hash = "p." + encode(readEditor());
        getByID("share-link").value = url.href;
        getByID("open-plan").href = url.href;
        getByID("result").hidden = false;
    } catch (error) { pStatus(error.message); }
});

getByID("plan-form").addEventListener("input", () => {
    getByID("result").hidden = true;
    pStatus("");
});

getByID("import-form").addEventListener("submit", (event) => {
    event.preventDefault();

    try {
        loadEditor(decode(getByID("import-link").value));
        getByID("title").focus();
        pStatus("Plan geladen. Du kannst ihn jetzt bearbeiten.");
    } catch (error) { pStatus(error.message); }
});

getByID("copy-editor").addEventListener("click", () =>
    copyLink(getByID("share-link").value),
);

getByID("period-back").addEventListener("click", () => navigatePeriod(-1));
getByID("period-today").addEventListener("click", () => navigatePeriod(0));
getByID("period-forward").addEventListener("click", () => navigatePeriod(1));

window.addEventListener("hashchange", showRoute);

let lastDay = localDate();

setInterval(() => {
    const today = localDate();
    if (today === lastDay) return;
    lastDay = today;
    if (activePlan) renderPeriods(activePlan, today);
}, 15000);

showRoute();