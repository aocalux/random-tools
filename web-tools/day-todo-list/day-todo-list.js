
const colorScheme = win.matchMedia("(prefers-color-scheme: dark)"); 
const draftPrefix = "draft1.";
const listPrefix = "todo1.";
const maxTasks = 60;
const maxTitle = 80;
const maxName = 60;
const maxTask = 180;
const taskColors = ["pink", "purple", "red", "gray", "green", "orange"];
const minuteMs = 60000;

const defaultReminder = () => ({ minutes: 45, started: 0 });
const blankDraft = () => ({
    title: "",
    tasks: [""],
    allowEdit: false,
    checks: [false],
    name: "",
    colors: [""],
    reminder: defaultReminder(),
});

let draft = blankDraft();
let list = null;
let listToken = "";
let checked = [];
let editingField = null;
let visibleHash = null;
let navigation = 0;
let clockTimer;
let reminder = defaultReminder();
let reminderTimer;
let nextReminder = 0;
let reminderAudio;
let popWin;
let popVid;
let popFrameTimers = [];

function toBase64(bytes) {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);

    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64(encoded) {
    if (!/^[A-Za-z0-9_-]*$/.test(encoded)) throw new Error("base64");
    const binary = atob(encoded.replace(/-/g, "+").replace(/_/g, "/"));

    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function packChecks(values) {
    const bytes = new Uint8Array(Math.ceil(values.length / 8));
    values.forEach((value, index) => { if (value) bytes[index >> 3] |= 1 << (index % 8); });

    return toBase64(bytes);
}

function unpackChecks(token, length) {
    const bytes = fromBase64(token);
    if (bytes.length !== Math.ceil(length / 8)) throw new Error("checks");

    const values = Array.from({ length }, (_, index) =>
        Boolean(bytes[index >> 3] & (1 << (index % 8))), );

    if (packChecks(values) !== token) throw new Error("checks");

    return values;
}

function packReminder(settings) {
    return settings.started || settings.minutes !== 45 ? settings.minutes + "-" + settings.started : "";
}

function unpackReminder(token = "") {
    if (token === "") return defaultReminder();

    const match = /^(\d{1,3})-(\d{1,13})$/.exec(token);
    if (!match) throw new Error("reminder");

    const minutes = Number(match[1]);
    const started = Number(match[2]);

    if (minutes < 1 || minutes > 240) throw new Error("minutes");

    return { minutes, started };
}

function listHash(token, values, settings) {
    const packedReminder = packReminder(settings);
    const base = listPrefix + token + "." + packChecks(values);

    return packedReminder ? base + "." + packedReminder : base;
}

function readList(data, isDraft) {
    if (
        !Array.isArray(data) ||
        data.length < 2 ||
        data.length > (isDraft ? 7 : 5)
    ) throw new Error("list");

    const [title, tasks, allowEdit = false, extra, fifth, sixth, seventh] = data;
    const name = (isDraft ? fifth : extra) ?? "";
    const savedColors = isDraft ? sixth : fifth;

    if (typeof title !== "string" || title.length > maxTitle || !Array.isArray(tasks) ||
        tasks.length < 1 || tasks.length > maxTasks ||
        tasks.some(
            (task) =>
                typeof task !== "string" ||
                task.length > maxTask ||
                (!isDraft && !task.trim()),
        )
    ) { throw new Error("list"); }

    if (typeof allowEdit !== "boolean") throw new Error("edit");
    if (typeof name !== "string" || name.length > maxName) throw new Error("name");

    const colors = savedColors ?? tasks.map(() => "");
    if (!Array.isArray(colors) || colors.length !== tasks.length ||
        colors.some((color) => color !== "" && !taskColors.includes(color))
    ) throw new Error("colors");

    if (!isDraft) return { title, tasks, allowEdit, name, colors };

    return { title, tasks, allowEdit, name, colors, reminder: unpackReminder(seventh),
        checks:
            extra === undefined
                ? tasks.map(() => false)
                : unpackChecks(extra, tasks.length),
    };
}

function draftHash() {
    const bytes = new TextEncoder().encode(
        JSON.stringify([draft.title, draft.tasks, draft.allowEdit,
            packChecks(draft.checks), draft.name, draft.colors,
            packReminder(draft.reminder),
        ]),
    );

    return draftPrefix + toBase64(bytes);
}

async function encodeList(state) {
    const stream = new Blob([
        JSON.stringify([ state.title, state.tasks, state.allowEdit, state.name, state.colors, ]),
    ]).stream().pipeThrough(new CompressionStream("deflate"));

    return toBase64(new Uint8Array(await new Response(stream).arrayBuffer()));
}

async function decodeList(token) {
    const stream = new Blob([fromBase64(token)]).stream().pipeThrough(new DecompressionStream("deflate"));

    const reader = stream.getReader();
    const decoder = new TextDecoder();

    let json = "";

    while (true) {
        const { value, done } = await reader.read();

        if (done) break;

        json += decoder.decode(value, { stream: true });

        if (json.length > 70000) { await reader.cancel(); throw new Error("size"); }
    }

    return readList(JSON.parse(json + decoder.decode()), false);
}

function clearFormFeedback() {
    getByID("form-error").textContent = "";
    getByID("open-fallback").hidden = true;
}

function writeHistory(hash, replace = false) {
    const url = new URL(location.href);
    url.hash = hash;

    if (url.href === location.href) return true;

    try {
        if (replace) history.replaceState(null, "", url.href);
        else history.pushState(null, "", url.href);
        visibleHash = hash;
        return true;
    } catch {
        try {
            if (replace) location.replace(url.href);
            else location.hash = hash;
            visibleHash = hash;
            return true;
        } catch { console.warn(textLang("historyError")); return false; }
    }
}

function persistDraft(field = null) {
    clearFormFeedback();

    if (writeHistory(draftHash(), field !== null && editingField === field)) editingField = field;
}

function element(tag, props = {}) {
    const node = newElement(tag);
    Object.assign(node, props);

    return node;
}

function updateTitle() {
    const title = colorScheme.matches ? "Night Todo List" : "Day Todo List";
    doc.title = title;

    getByID("builder-heading").textContent = title;
    getByID("list-title").textContent = list?.title || title;
}

function renderDraftName() {
    getByID("name").textContent = textLang(draft.name ? "changeName" : "name");
    getByID("draft-owner").hidden = !draft.name;
    getByID("draft-owner").textContent = draft.name;
}

function applyTaskColor(row, color) {
    if (color) row.dataset.color = color; else delete row.dataset.color;
}

function renderColorSelect(row, index) {
    const select = element("select", { className: "task-color" });

    select.setAttribute(
        "aria-label", textLang("color") + " · " + textLang("task") + " " + (index + 1),
    );

    for (const color of ["", ...taskColors]) {
        select.append(
            element("option", { value: color, textContent: textLang(color || "noColor"), }),
        );
    }

    select.value = draft.colors[index];
    applyTaskColor(row, select.value);

    select.addEventListener("change", () => {
        draft.colors[index] = select.value;
        applyTaskColor(row, select.value);
        persistDraft();
    });

    return select;
}

function renderDraft(focusIndex) {
    closePopout();

    win.clearTimeout(clockTimer);

    stopReminder();

    getByID("builder").hidden = false;
    getByID("viewer").hidden = true;
    getByID("viewer").inert = false;
    getByID("editor-fields").disabled = false;

    updateTitle();

    getByID("title").value = draft.title;
    getByID("allow-edit").checked = draft.allowEdit;

    renderDraftName();

    getByID("remind").checked = Boolean(draft.reminder.started);
    getByID("reminder-minutes").value = String(draft.reminder.minutes);

    updateNotificationFeedback();
    getByID("draft-tasks").replaceChildren();

    draft.tasks.forEach((task, index) => {
        const row = element("div", { className: "draft-row" });
        const input = element("input", { type: "text", value: task, maxLength: maxTask, });

        input.setAttribute("aria-label", textLang("task") + " " + (index + 1));
        input.addEventListener("input", () => {
            draft.tasks[index] = input.value;
            persistDraft(input);
        });

        input.addEventListener("blur", () => { if (editingField === input) editingField = null; });

        const remove = element("button", {
            type: "button", className: "remove", textContent: "×",
        });

        remove.setAttribute("aria-label", textLang("remove") + " " + (index + 1));
        
        remove.addEventListener("click", () => {
            draft.tasks.splice(index, 1);
            draft.checks.splice(index, 1);
            draft.colors.splice(index, 1);

            if (!draft.tasks.length) {
                draft.tasks.push("");
                draft.checks.push(false);
                draft.colors.push("");
            }

            persistDraft();
            renderDraft(Math.min(index, draft.tasks.length - 1));
        });

        row.append(input, renderColorSelect(row, index), remove);
        getByID("draft-tasks").append(row);

        if (index === focusIndex) input.focus();
    });

    getByID("add").disabled = draft.tasks.length >= maxTasks;
}

function greeting(name, done, total, hour = new Date().getHours()) {
    const partOfDay =
        hour >= 5 && hour < 11 ? "morning" : hour >= 11 && hour < 17
              ? "afternoon" : hour >= 17 && hour < 23 ? "evening" : "hello";

    const percent = Math.floor((done / total) * 100);
    const { lines } = progressMessages.find((group) => percent <= group.until);
    const line = lines[(done + total) % lines.length][english ? 1 : 0];

    return `${textLang(partOfDay)}, ${name}! ${line}`;
}

function popoutData() {
    const index = checked.indexOf(false);

    return {
        clock: getByID("clock").textContent,
        caption: textLang(index === -1 ? "popoutComplete" : "popoutNext"),
        task: index === -1 ? "" : list.tasks[index],
        pause: !getByID("reminder-banner").hidden,
    };
}

const popoutFrame = { width: 384, height: 216, scale: 2 };

function drawPopoutVideo() {
    if (!popVid) return;

    const { clock, caption, task, pause } = popoutData();
    const context = popVid.context;
    const { width, height } = popoutFrame;
    const textWidth = width - 36;
    const pauseHeight = 36;
    const dark = colorScheme.matches;

    context.fillStyle = dark ? "#251f25" : "#fff";
    context.fillRect(0, 0, width, height);
    context.fillStyle = dark ? "#ff91c4" : "#a72565";
    context.font = "650 29px system-ui, sans-serif";
    context.fillText(clock, 17, 40);
    context.fillStyle = dark ? "#cbbcc6" : "#6d606a";
    context.font = "550 14px system-ui, sans-serif";
    context.fillText(caption, 18, 68);
    context.fillStyle = dark ? "#faf1f7" : "#2a2228";
    context.font = "650 19px system-ui, sans-serif";

    let line = ""; let y = 93;

    const lastLine = pause ? height - pauseHeight - 21 : height - 31;

    for (const word of task.split(/\s+/)) {
        const next = line ? line + " " + word : word;
        if (line && context.measureText(next).width > textWidth) {
            if (y >= lastLine) {
                context.fillText(line + "…", 18, y, textWidth);
                line = "";
                break;
            }
            context.fillText(line, 18, y, textWidth);
            y += 22; line = word;
        } else line = next;
    }

    if (line) context.fillText(line, 18, y, textWidth);

    if (pause) {
        context.fillStyle = dark ? "#49263b" : "#f8e9f1";
        context.fillRect(0, height - pauseHeight, width, pauseHeight);
        context.fillStyle = dark ? "#ffb2d8" : "#8b194f";
        context.font = "650 16px system-ui, sans-serif";
        context.fillText(textLang("breakTitle"), 18, height - 12);
    }

    popVid.stream.getVideoTracks()[0]?.requestFrame?.();
}

function refreshPopout() {
    if (!list || getByID("viewer").hidden) return;

    if (popWin && !popWin.window.closed) {
        const { clock, caption, task, pause } = popoutData();
        popWin.clock.textContent = clock;
        popWin.caption.textContent = caption;
        popWin.task.textContent = task;
        popWin.pause.hidden = !pause;
    }

    drawPopoutVideo();
}

function clearPopoutFrames() {
    for (const timer of popFrameTimers) win.clearTimeout(timer);
    popFrameTimers = [];
}

function primePopoutFrames() {
    const source = popVid;

    if (!source) return;

    clearPopoutFrames();
    drawPopoutVideo();

    popFrameTimers = [100, 270, 500].map((delay) =>
        win.setTimeout(() => { if (popVid === source) drawPopoutVideo(); }, delay),
    );
}

function prepareVideoPopout() {
    if (popVid || win.documentPictureInPicture?.requestWindow) return;

    const canvas = newElement("canvas");
    const video = newElement("video");

    if ( typeof canvas.captureStream !== "function" ||
        (typeof video.webkitSetPresentationMode !== "function" && !doc.pictureInPictureEnabled)
    ) return;

    const { width, height, scale } = popoutFrame;
    canvas.width = width * scale;
    canvas.height = height * scale;
    video.width = canvas.width;
    video.height = canvas.height;

    const context = canvas.getContext("2d", { alpha: false });

    if (!context) return;

    context.scale(scale, scale);
    const stream = canvas.captureStream(4);

    video.className = "popout-video";
    video.setAttribute("aria-hidden", "true");
    video.defaultMuted = true;
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.srcObject = stream;

    doc.body.append(video);

    popVid = { video, stream, context };

    video.addEventListener("loadeddata", drawPopoutVideo, { once: true });
    video.addEventListener("webkitpresentationmodechanged", () => {
        if (video.webkitPresentationMode === "picture-in-picture") {
            getByID("popout-fallback").hidden = true;
            primePopoutFrames();
        }
    });

    video.addEventListener("enterpictureinpicture", primePopoutFrames);
    video.play().catch(() => {});
    primePopoutFrames();
}

function closePopout() {
    clearPopoutFrames();
    popWin?.window.close();
    popWin = null;

    if (!popVid) return;

    const { video, stream } = popVid;

    if (video.webkitPresentationMode === "picture-in-picture") video.webkitSetPresentationMode("inline");

    if (doc.pictureInPictureElement === video) doc.exitPictureInPicture().catch(() => {});

    for (const track of stream.getTracks()) track.stop();

    video.remove();
    popVid = null;
}

function populatePopout(target) {
    const doc = target.document;

    doc.documentElement.lang = english ? "en" : "de";
    doc.title = textLang("popout");
    const style = doc.createElement("style");

    style.textContent =
        "html{color-scheme:light dark}body{margin:0;padding:14px;font:1rem/1.35 system-ui,sans-serif;background:#fff;color:#2a2228}" +
        "time{font-size:1.75rem;font-weight:650;font-variant-numeric:tabular-nums;color:#a72565}" +
        "p{margin:6px 0 0;overflow-wrap:anywhere}.caption{font-size:.85rem;opacity:.78}.task{font-weight:600}" +
        ".pause{margin-top:10px;padding:5px 8px;border-radius:4px;background:#f8e9f1;color:#8b194f;font-weight:650}" +
        "@media(prefers-color-scheme:dark){body{background:#251f25;color:#faf1f7}time{color:#ff91c4}.pause{background:#49263b;color:#ffb2d8}}";
    doc.head.append(style);

    const clock = doc.createElement("time");
    const caption = doc.createElement("p");   
    caption.className = "caption";

    const task = doc.createElement("p");
    task.className = "task";

    const pause = doc.createElement("p");
    pause.className = "pause";
    pause.textContent = textLang("breakTitle");

    doc.body.replaceChildren(clock, caption, task, pause);

    const content = { window: target, clock, caption, task, pause };

    popWin = content;

    target.addEventListener(
        "pagehide",
        () => { if (popWin === content) popWin = null; }, { once: true },
    ); 
    
    refreshPopout();
}

async function openPopout() {
    getByID("popout-fallback").hidden = true;

    if (popWin && !popWin.window.closed) { popWin.window.focus(); return; }

    const request = navigation;

    try {
        if (win.documentPictureInPicture?.requestWindow) {
            const target = await win.documentPictureInPicture.requestWindow({
                width: 360, height: 190, });

            if (request !== navigation || getByID("viewer").hidden) target.close();
            else populatePopout(target);

            return;
        }
        prepareVideoPopout();
        const video = popVid?.video;

        if (video) {
            if ( video.webkitPresentationMode === "picture-in-picture" || doc.pictureInPictureElement === video
            ) return;

            const playback = video.paused || video.readyState === 0 ? video.play() : null;

            primePopoutFrames();

            if (video.readyState === 0) {
                let startTimeout;

                try { await Promise.race([
                        playback,
                        new Promise((_, reject) => {
                            startTimeout = win.setTimeout(
                                () => reject(new Error("Video did not start")),
                                800,
                            );
                        }),
                    ]);
                } finally { win.clearTimeout(startTimeout); }
            } else playback?.catch(() => {});

            if (request !== navigation || getByID("viewer").hidden) return;

            if (video.webkitSupportsPresentationMode?.("picture-in-picture")) {
                video.webkitSetPresentationMode("picture-in-picture");
                if (video.webkitPresentationMode === "picture-in-picture") return;

                win.setTimeout(() => {
                    if (request === navigation && video.webkitPresentationMode !== "picture-in-picture"
                    ) { getByID("popout-fallback").hidden = false; }
                }, 600);

                return;
            }

            if (doc.pictureInPictureEnabled && video.requestPictureInPicture) 
                { await video.requestPictureInPicture(); return; }
        }
    } catch (error) { console.info(textLang("popoutUnavailable"), error); }

    if (request === navigation && !getByID("viewer").hidden) getByID("popout-fallback").hidden = false;
}

function openNormalPopup() {
    const target = win.open("", "_blank", "popup,width=360,height=220");

    if (target) populatePopout(target);
    else win.alert(textLang("popupBlocked"));
}

getByID("popout").addEventListener("click", openPopout);
getByID("popup").addEventListener("click", openNormalPopup);
win.addEventListener("pagehide", closePopout);

function showClock(now = new Date()) {
    const clock = getByID("clock");
    clock.textContent = clockFormat.format(now);
    clock.dateTime = clock.textContent;

    const today = getByID("today");
    today.textContent = dateFormat.format(now);

    refreshPopout();

    today.dateTime = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
        .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, "0")).join("-");
}

function tickClock() {
    const now = new Date();
    showClock(now);

    if (list.name) {
        getByID("list-owner").textContent = greeting(
            list.name,
            checked.filter(Boolean).length,
            checked.length,
            now.getHours(),
        );
    }

    clockTimer = win.setTimeout(tickClock, 60000 - (now.getTime() % 60000));
}

function updateProgress() {
    const done = checked.filter(Boolean).length;

    getByID("progress").max = checked.length;
    getByID("progress").value = done;

    getByID("progress-text").textContent = done + " / " + checked.length + " " + textLang("done");

    getByID("progress-percent").textContent = percentFormat.format(done / checked.length,);

    getByID("list-owner").textContent = list.name ? greeting(list.name, done, checked.length) : "";

    refreshPopout();
}

function hideReminder() {
    getByID("reminder-banner").hidden = true;
    getByID("reminder-message").textContent = "";
    refreshPopout();
}

function stopReminder() {
    win.clearTimeout(reminderTimer);
    nextReminder = 0;
    hideReminder();
}

function notificationPermission() {
    if (win.isSecureContext === false || typeof Notification !== "function") return "unavailable";
    return Notification.permission;
}

function updateNotificationFeedback(result) {
    getByID("reminder-notifications").hidden = !draft.reminder.started;
    const permission = notificationPermission();

    const key =
        result ??
        (permission === "granted"
            ? "notificationSound"
            : permission === "denied"
              ? "notificationBlocked"
              : permission === "default"
                ? "notificationPending"
                : "notificationUnavailable");

    getByID("notification-feedback").textContent = textLang(key);
}

function sendNotification(body, onError) {
    if (notificationPermission() !== "granted") return false;

    try {
        const notification = new Notification(textLang("breakTitle"), {
            body,
            tag: "todo-break",
        });
        notification.addEventListener("error", () => onError?.(), { once: true, });

        return true;
    } catch { return false; }
}

async function enableNotifications(test = false) {
    try {
        if (notificationPermission() === "default") await Notification.requestPermission();
        if (test && notificationPermission() === "granted") {
            const sent = sendNotification(textLang("testMessage"), () =>
                updateNotificationFeedback("notificationUnavailable"), );
            updateNotificationFeedback(
                sent ? "notificationSent" : "notificationUnavailable", );

        } else updateNotificationFeedback();
    } catch { updateNotificationFeedback("notificationUnavailable"); }
}

function unlockReminderSound() {
    if (!reminder.started) return;

    const Audio = win.AudioContext || win.webkitAudioContext;

    if (!Audio) return;

    try {
        reminderAudio ??= new Audio();
        if (reminderAudio.state === "suspended") reminderAudio.resume().catch(() => {});
    } catch { console.info("no sound support"); }
}

function playReminderSound() {
    if (reminderAudio?.state !== "running") return;

    const at = reminderAudio.currentTime;

    for (const [index, frequency] of [660, 880].entries()) {
        const start = at + index * 0.2;
        const oscillator = reminderAudio.createOscillator();
        const volume = reminderAudio.createGain();

        oscillator.frequency.value = frequency;
        volume.gain.setValueAtTime(0.0001, start);
        volume.gain.exponentialRampToValueAtTime(0.12, start + 0.035);
        volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.19);
        oscillator.connect(volume);
        volume.connect(reminderAudio.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.2);
    }
}

function showReminder() {
    getByID("reminder-banner").hidden = false;

    getByID("reminder-message").textContent =
        textLang("breakTitle") + " · " + textLang("breakText");

    sendNotification(textLang("breakText"));

    playReminderSound();
    refreshPopout();
}

function scheduleReminder() {
    win.clearTimeout(reminderTimer);

    if (!nextReminder) return;
    const now = Date.now();

    if (now >= nextReminder) {
        showReminder();
        const interval = reminder.minutes * minuteMs;
        nextReminder += (Math.floor((now - nextReminder) / interval) + 1) * interval;
    }

    reminderTimer = win.setTimeout(
        scheduleReminder,
        Math.max(0, nextReminder - now),
    );
}

function resetReminder() {
    stopReminder();

    if (!reminder.started) return;

    const now = Date.now();
    const interval = reminder.minutes * minuteMs;
    const elapsed = Math.max(0, now - reminder.started);

    nextReminder = Math.min(now, reminder.started) + (Math.floor(elapsed / interval) + 1) * interval;
    
    scheduleReminder();
}

function updateReminder(requestPermission) {
    const minutes = Number(getByID("reminder-minutes").value);

    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) {
        getByID("reminder-minutes").reportValidity();
        getByID("remind").checked = Boolean(draft.reminder.started);
        getByID("reminder-minutes").value = String(draft.reminder.minutes);
        return;
    }

    draft.reminder = { minutes, started: getByID("remind").checked ? Date.now() : 0 };

    persistDraft();
    updateNotificationFeedback();

    if (requestPermission && draft.reminder.started) enableNotifications();
}

getByID("remind").addEventListener("click", () => updateReminder(true));
getByID("test-notification").addEventListener("click", () => enableNotifications(true), );
getByID("viewer").addEventListener("click", unlockReminderSound);
getByID("viewer").addEventListener("keydown", unlockReminderSound);
getByID("reminder-minutes").addEventListener("change", () => updateReminder(false));
getByID("dismiss-reminder").addEventListener("click", hideReminder);

addEvent("visibilitychange", () => { if (!doc.hidden && nextReminder) scheduleReminder(); });

function renderList() {
    getByID("builder").hidden = true;
    getByID("viewer").hidden = false;
    getByID("viewer").inert = false;

    updateTitle();

    getByID("edit").hidden = !list.allowEdit;
    getByID("list-owner").hidden = !list.name;
    getByID("checklist").replaceChildren();

    list.tasks.forEach((task, index) => {
        const row = element("li", { className: "check-row" });
        const label = element("label");

        const input = element("input", { type: "checkbox", checked: checked[index], });

        input.addEventListener("change", () => {
            const next = checked.slice();
            next[index] = input.checked;
            const hash = listHash(listToken, next, reminder);

            if (writeHistory(hash)) { checked = next; updateProgress(); } 
            else input.checked = checked[index];
        });

        const color = list.colors[index];
        applyTaskColor(row, color);
        label.append(input, element("span", { textContent: task }));

        if (color) {
            row.title = textLang("color") + " · " + textLang(color);
            label.append( element("span", {
                    className: "sr-only",
                    textContent: row.title,
                }),
            );
        }

        row.append(label);
        getByID("checklist").append(row);
    });

    updateProgress();

    win.clearTimeout(clockTimer);
    tickClock();
    resetReminder();

    try { prepareVideoPopout(); } catch { console.error("prepareVideoPopout() fail!"); }
}

async function openLocation() {
    const hash = location.hash.slice(1);

    if (hash === visibleHash) return;
    visibleHash = hash;

    const request = ++navigation;
    editingField = null;
    clearFormFeedback();

    try {
        if (hash.startsWith(listPrefix)) {
            const pieces = hash.slice(listPrefix.length).split(".");

            if (pieces.length < 2 || pieces.length > 3 || pieces[0].length > 70000) 
                throw new Error("format");

            const [token, checks, reminderToken] = pieces;

            getByID("editor-fields").disabled = true;
            getByID("viewer").inert = true;

            const state = token === listToken ? list : await decodeList(token);
            if (request !== navigation) return;
            const next = unpackChecks(checks, state.tasks.length);

            list = state;
            listToken = token;
            checked = next;
            reminder = unpackReminder(reminderToken);

            renderList(); return;
        }

        if (hash && !hash.startsWith(draftPrefix)) throw new Error("format");

        draft = hash ? readList(
                  JSON.parse( new TextDecoder().decode( fromBase64(hash.slice(draftPrefix.length)), ), ),
                  true,
              ) : blankDraft();
        renderDraft();
    } catch {
        if (request !== navigation) return;

        draft = blankDraft();
        renderDraft();
        getByID("form-error").textContent = textLang("invalid");
    }
}

getByID("info").addEventListener("click", () => {
    win.alert( [textLang("infoHeading"), textLang("infoConcept"), textLang("infoLink")].join("\n\n"), );
});

getByID("name").addEventListener("click", () => {
    const input = win.prompt(textLang("namePrompt"), draft.name);
    if (input === null) return;

    const name = input.trim().slice(0, maxName);
    if (name === draft.name) return;

    draft.name = name;

    persistDraft();
    renderDraftName();
});

getByID("title").addEventListener("input", () => {
    draft.title = getByID("title").value;
    persistDraft(getByID("title"));
});

getByID("title").addEventListener("blur", () => { if (editingField === getByID("title")) editingField = null; });

getByID("add").addEventListener("click", () => {
    if (draft.tasks.length >= maxTasks) return;

    draft.tasks.push("");
    draft.checks.push(false);
    draft.colors.push("");
    persistDraft();
    renderDraft(draft.tasks.length - 1);
});

getByID("allow-edit").addEventListener("change", () => {
    draft.allowEdit = getByID("allow-edit").checked; persistDraft();
});

getByID("edit").addEventListener("click", () => {
    if (!list?.allowEdit) return;

    draft = {
        title: list.title,
        tasks: [...list.tasks],
        checks: [...checked],
        allowEdit: true,
        name: list.name,
        colors: [...list.colors],
        reminder: { ...reminder },
    };

    if (!writeHistory(draftHash())) return;

    editingField = null;
    clearFormFeedback();
    renderDraft();
    getByID("title").focus();
});

getByID("form").addEventListener("submit", async (event) => {
    event.preventDefault();
    editingField = null;

    const rows = draft.tasks.map((task, index) => ({
            task: task.trim(),
            checked: draft.checks[index],
            color: draft.colors[index],
        })).filter((row) => row.task);

    if (!rows.length) { getByID("form-error").textContent = textLang("required"); return; }

    const state = {
        title: draft.title.trim(),
        tasks: rows.map((row) => row.task),
        allowEdit: draft.allowEdit,
        name: draft.name,
        colors: rows.map((row) => row.color),
    };

    const reminderSettings = {
        minutes: draft.reminder.minutes,
        started: draft.reminder.started ? Date.now() : 0,
    };

    const request = ++navigation;
    getByID("editor-fields").disabled = true;
    clearFormFeedback();
    
    try {
        tab = win.open("about:blank", "_blank");
        if (tab) tab.opener = null;
    } catch { }

    try {
        const token = await encodeList(state);

        if (request !== navigation) { tab?.close(); return; }

        const url = new URL(location.href);
        url.hash = listHash(
            token,
            rows.map((row) => row.checked),
            reminderSettings,
        );

        if (tab && !tab.closed) {
            tab.location.replace(url.href);
            console.info(textLang("opened"));
        } else {
            getByID("open-fallback").href = url.href;
            getByID("open-fallback").hidden = false;
        }

    } catch {
        tab?.close();
        if (request === navigation) getByID("form-error").textContent = textLang("createError");
    } finally { if (request === navigation) getByID("editor-fields").disabled = false; }
});

getByID("copy").addEventListener("click", async () => {
    const link = location.href;
    try {
        await clipboard.writeText(link);
        console.info(textLang("copied"));
    } catch { win.prompt(textLang("copy"), link); }
});

win.addEventListener("popstate", openLocation);
win.addEventListener("hashchange", openLocation);

colorScheme.addEventListener("change", () => {
    updateTitle(); refreshPopout();
});

doc.documentElement.lang = english ? "en" : "de";
for (const node of querySelectAll("[data-lang]")) node.textContent = textLang(node.dataset.lang);

for (const id of ["edit", "copy", "clock", "popout"]) {
    getByID(id).title = textLang(id);
}

updateTitle(); openLocation();
