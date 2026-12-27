'use strict';

// Paged extraction and streaming export of readable strings.

function setStringButtons() {
    $('stringPrev').disabled = state.stringPage === 0;
    $('stringNext').disabled = !state.stringNext;
    $('cancelStrings').hidden = true
}

async function extractStrings(restart = true, direction = 0) {
    const file = state.file;
    if (!file) return;
    const min = Number($('minString').value);
    if (!Number.isSafeInteger(min) || min < 1) {
        notify(tr('Bitte eine positive Mindestlänge eingeben.'));
        return
    }
    if (restart) {
        state.stringPages = [0];
        state.stringPage = 0
    } else if (direction === 1) {
        if (!state.stringNext) return;
        state.stringPage++;
        state.stringPages[state.stringPage] = state.stringNext
    } else if (direction === - 1 && state.stringPage > 0) state.stringPage--;
    const mode = $('stringMode').value,
    stride = mode === 'ascii' ? 1: 2,
    v = state.version,
    run = ++state.stringRun,
    origin = state.stringPages[state.stringPage] || 0;
    let start = - 1,
    pos = origin,
    found = [],
    next = null;
    state.extracted = true;
    state.strings = [];
    $('stringsList').replaceChildren();
    $('stringsStatus').textContent = tr('Extraktion läuft …');
    $('cancelStrings').hidden = false;
    $('stringNext').disabled = $('stringPrev').disabled = true;
    function finish(end) {
        if (start >= 0 && ((end - start) / stride) >= min) {
            found.push({offset: start, length: end - start});
            if (found.length >= STRING_PAGE) {
                next = end + stride;
                return true
            }
        }
        start = - 1;
        return false
    }
    try {
        outer: while (pos < file.size) {
            const a = await read(file, pos, Math.min(file.size, pos + SCAN_CHUNK));
            if (v !== state.version || run !== state.stringRun) return;
            let i = 0;
            for (; i + stride <= a.length; i += stride) {
                const b = mode === 'be' ? a[i + 1]: a[i],
                other = mode === 'ascii' ? 0: mode === 'le' ? a[i + 1]: a[i];
                if (b >= 32 && b <= 126 && other === 0) {
                    if (start < 0) start = pos + i
                } else if (finish(pos + i)) break outer
            }
            pos += i;
            if (i === 0) break;
            $('stringsStatus').textContent = tr('Gelesen bis ') + size(pos) + ' / ' + size(file.size)
        }
        if (!next) finish(pos);
        if (next >= file.size) next = null;
        state.stringNext = next;
        const frag = document.createDocumentFragment();
        for (const item of found) {
            if (v !== state.version || run !== state.stringRun) return;
            const a = await read(file, item.offset, item.offset + Math.min(item.length, 512 * stride));
            const decoded = new TextDecoder(mode === 'ascii' ? 'utf-8': mode === 'le' ? 'utf-16le': 'utf-16be').decode(a);
            item.text = decoded;
            const row = document.createElement('div');
            row.className = 'string-row';
            const btn = document.createElement('button');
            btn.textContent = '0x' + hex(item.offset, 8);
            btn.onclick = () => gotoOffset(item.offset);
            const text = document.createElement('span');
            text.className = 'string-preview';
            text.textContent = decoded + (item.length > a.length ? ' … (' + size(item.length) + ')': '');
            const action = document.createElement('button');
            action.className = 'string-action';
            action.textContent = 'Export';
            action.onclick = () => saveBlob(file.slice(item.offset, item.offset + item.length), 'string-' + hex(item.offset, 8) + '.txt');
            row.append(btn, text, action);
            frag.append(row)
        }
        if (v !== state.version || run !== state.stringRun) return;
        state.strings = found;
        $('stringsList').append(frag);
        $('stringsStatus').textContent = tr('Seite ') + (state.stringPage + 1) + ' · ' + found.length + tr(' Treffer · Bereich ab ') + size(origin) + (next ? tr(' · weitere Datei durchsuchen mit ›'): tr(' · Dateiende erreicht'));
        setStringButtons();
    } catch (e) {
        if (v === state.version && run === state.stringRun) {
            $('stringsStatus').textContent = tr('Lesefehler: ') + e.message;
            setStringButtons()
        }
    }
}

async function copyStringPage() {
    const f = state.file,
    items = state.strings,
    mode = $('stringMode').value;
    if (!f) return;
    const parts = [];
    for (const item of items) {
        const a = await read(f, item.offset, item.offset + item.length);
        parts.push('0x' + hex(item.offset, 8) + '  ' + new TextDecoder(mode === 'ascii' ? 'utf-8': mode === 'le' ? 'utf-16le': 'utf-16be').decode(a))
    }
    if (f === state.file) copy(parts.join('\n'))
}

async function * allStrings(file, min, mode, alive, progress) {
    const stride = mode === 'ascii' ? 1: 2,
    enc = mode === 'ascii' ? 'utf-8': mode === 'le' ? 'utf-16le': 'utf-16be';
    let start = - 1,
    pos = 0;
    async function * emitString(end) {
        if (start < 0 || (end - start) / stride < min) return;
        yield '0x' + hex(start, 8) + '  ';
        const dec = new TextDecoder(enc);
        for (let p = start; p < end; p += SCAN_CHUNK) {
            if (!alive()) throw Error(tr('Abgebrochen'));
            yield dec.decode(await read(file, p, Math.min(end, p + SCAN_CHUNK)), {stream: true})
        }
        yield dec.decode() + '\n'
    }
    while (pos < file.size) {
        if (!alive()) throw Error(tr('Abgebrochen'));
        const a = await read(file, pos, Math.min(file.size, pos + SCAN_CHUNK));
        let i = 0;
        for (; i + stride <= a.length; i += stride) {
            const b = mode === 'be' ? a[i + 1]: a[i],
            other = mode === 'ascii' ? 0: mode === 'le' ? a[i + 1]: a[i];
            if (b >= 32 && b <= 126 && other === 0) {
                if (start < 0) start = pos + i
            } else if (start >= 0) {
                yield * emitString(pos + i);
                start = - 1
            }
        }
        if (i === 0) break;
        pos += i;
        progress(size(pos) + ' / ' + size(file.size) + ' exportiert')
    }
    if (start >= 0) yield * emitString(pos);
}

async function exportAllStrings() {
    const file = state.file,
    min = Number($('minString').value),
    mode = $('stringMode').value;
    if (!file || !Number.isSafeInteger(min) || min < 1) {
        notify(tr('Mindestlänge prüfen.'));
        return
    }
    const run = ++state.stringExportRun,
    alive = () => state.file === file && state.stringExportRun === run,
    name = file.name + '.strings.txt';
    $('exportStrings').disabled = true;
    $('stopStringExport').hidden = false;
    try {
        const handle = await chooseOutput(name);
        await outputChunks(allStrings(file, min, mode, alive, msg => {
            if (alive()) $('stringsStatus').textContent = msg
        }), name, 'text/plain;charset=utf-8', alive, handle);
        if (alive()) $('stringsStatus').textContent = tr('Alle Zeichenfolgen exportiert.')
    } catch (e) {
        if (alive()) $('stringsStatus').textContent = e.message
    } finally {
        if (alive()) {
            $('exportStrings').disabled = false;
            $('stopStringExport').hidden = true
        }
    }
}

// Wire feature controls after the page is available.
function initStrings() {
    $('extract').onclick = () => extractStrings();
    $('copyStrings').onclick = copyStringPage;
    $('stringNext').onclick = () => extractStrings(false, 1);
    $('stringPrev').onclick = () => extractStrings(false, - 1);
    $('stringMode').onchange = () => extractStrings();
    $('minString').onkeydown = e => {
        if (e.key === 'Enter') extractStrings()
    };
    $('cancelStrings').onclick = () => {
        state.stringRun++;
        $('cancelStrings').hidden = true;
        $('stringsStatus').textContent = tr('Extraktion gestoppt.');
        state.extracted = false
    };
    $('exportStrings').onclick = exportAllStrings;
    $('stopStringExport').onclick = () => {
        state.stringExportRun++;
        $('stopStringExport').hidden = true;
        $('exportStrings').disabled = false;
        $('stringsStatus').textContent = tr('Export gestoppt.')
    };
}
