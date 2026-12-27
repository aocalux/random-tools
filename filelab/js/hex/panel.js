'use strict';

// Hex/ASCII view, selection, editing, inspection and save operations.

const rowWidth = () => Number($('rowWidth').value) || 16;

function editorSnapshot() {
    return {
        cursor: state.editorCursor,
        anchor: state.editorAnchor,
        hasSelection: state.editorHasSelection,
        column: state.editorColumn
    }
}

function selection() {
    const doc = state.editor;
    if (!doc) return {start: 0, end: 0, length: 0};
    const start = Math.min(state.editorCursor, state.editorAnchor),
    end = Math.min(doc.size, Math.max(state.editorCursor, state.editorAnchor) + (state.editorHasSelection || state.editorCursor !== state.editorAnchor ? 1: 0));
    return {start, end, length: end - start}
}

function selectedOrByte() {
    const s = selection(),
    doc = state.editor;
    if (s.length) return s;
    const start = state.editorCursor,
    end = Math.min(doc?.size ?? 0, start + 1);
    return {start, end, length: end - start}
}

function clampCursor(n) {
    return Math.max(0, Math.min(state.editor?.size ?? 0, n))
}

function setCursor(n, extend = false, column = state.editorColumn, focus = false, render = true) {
    if (!state.editor) return;
    state.editorNibble = '';
    state.editorCursor = clampCursor(n);
    if (!extend) state.editorAnchor = state.editorCursor;
    state.editorHasSelection = extend;
    state.editorColumn = column;
    state.selected = state.editorCursor;
    const old = state.page;
    state.page = Math.floor(state.editorCursor / pageLength()) * pageLength();
    if (focus) $('hexViewport').focus({preventScroll: true});
    if (render) {
        if (old === state.page && state.hexBytes && state.hexPage === state.page) paintEditorSelection(true);
        else renderHex(true)
    }
}

function gotoOffset(n) {
    if (!state.editor || !Number.isSafeInteger(n) || n < 0 || n > state.editor.size) {
        notify(tr('Offset außerhalb der Datei.'));
        return
    }
    if (isHexDetached()) {
        setCursor(n, false, state.editorColumn, true);
        focusHexPopup();
    } else if (state.tab !== 'hex') {
        state.editorCursor = state.editorAnchor = n;
        state.editorHasSelection = false;
        state.selected = n;
        state.page = Math.floor(n / pageLength()) * pageLength();
        switchTab('hex');
        $('hexViewport').focus({preventScroll: true})
    } else setCursor(n, false, state.editorColumn, true)
}

function selectEditorRange(start, end) {
    const d = state.editor;
    if (!d) return;
    start = clampCursor(start);
    end = clampCursor(end);
    if (end < start)[start, end] = [end, start];
    state.editorNibble = '';
    state.editorAnchor = start;
    state.editorHasSelection = end > start;
    state.editorCursor = end > start ? end - 1: start;
    state.selected = state.editorCursor;
    state.page = Math.floor(start / pageLength()) * pageLength();
    if (isHexDetached()) {
        renderHex();
        focusHexPopup();
    } else if (state.tab !== 'hex') switchTab('hex');
    else renderHex();
    $('hexViewport').focus({preventScroll: true})
}

function navigatePage(p) {
    if (!state.editor) return;
    setCursor(clampCursor(Math.max(0, p)), false, state.editorColumn, true)
}

function setEditorMode(mode) {
    state.editorMode = mode;
    state.editorNibble = '';
    refreshEditorStatus();
    paintEditorSelection()
}

function refreshEditorStatus() {
    const doc = state.editor;
    if (!doc) return;
    const s = selection(),
    sel = s.length > 0,
    at = state.editorCursor,
    canByte = at < doc.size;
    $('editorDirty').textContent = doc.dirty ? (doc.exportedRevision === doc.revision ? tr('• Download gestartet'): tr('• Ungespeichert')): doc.changed ? tr('Gespeichert'): '';
    $('editorDirty').className = doc.dirty ? 'dirty': 'muted';
    $('editorCursor').textContent = 'Offset 0x' + hex(at, offsetWidth()) + ' · ' + at.toLocaleString(uiLocale());
    $('editorSelection').textContent = sel ? tr('Auswahl: ') + s.length.toLocaleString(uiLocale()) + ' B': tr('Keine Auswahl');
    $('editorSize').textContent = doc.size.toLocaleString(uiLocale()) + ' B';
    $('editorMode').textContent = (state.editorMode === 'insert' ? 'INS': 'OVR') + ' · ' + state.editorColumn.toUpperCase();
    $('modeOverwrite').setAttribute('aria-pressed', String(state.editorMode === 'overwrite'));
    $('modeInsert').setAttribute('aria-pressed', String(state.editorMode === 'insert'));
    $('undoByte').disabled = doc.undoStack.length === 0;
    $('redoByte').disabled = doc.redoStack.length === 0;
    $('cutBytes').disabled = $('copyHex').disabled = $('copyAscii').disabled = $('deleteBytes').disabled = $('fillBytes').disabled = $('saveSelection').disabled = !(sel || canByte);
    $('analyseEdited').disabled = !doc.changed;
    $('downloadPatch').disabled = $('clearPatches').disabled = !doc.changed;
    $('patchStatus').textContent = doc.changed ? (doc.dirty ? tr('Ungespeicherte Änderungen.'): tr('Bearbeitete Datei gespeichert.')) + tr(' Analysen zeigen das Original, bis du Änderungen übernimmst.'): tr('Originaldatei unverändert.');
    const n = state.page,
    cap = pageLength();
    $('first').disabled = $('prev').disabled = n === 0;
    $('next').disabled = $('last').disabled = n + cap > doc.size;
}

let inspectorRun = 0;

async function updateInspector() {
    const doc = state.editor;
    if (!doc) return;
    const run = ++inspectorRun,
    at = state.editorCursor;
    try {
        const a = await doc.readRange(at, Math.min(doc.size, at + 8));
        if (run !== inspectorRun || doc !== state.editor || at !== state.editorCursor) return;
        const view = new DataView(a.buffer, a.byteOffset, a.byteLength);
        const le = $('inspectorEndian').value === 'little',
        items = [];
        if (a.length) {
            items.push(['Hex', hex(a[0])], [tr('Binär'), a[0].toString(2).padStart(8, '0')], ['ASCII', ascii(a[0])], ['Int8', String(view.getInt8(0))], ['UInt8', String(a[0])]);
            if (a.length >= 2) items.push(['Int16', String(view.getInt16(0, le))], ['UInt16', String(view.getUint16(0, le))]);
            if (a.length >= 4) items.push(['Int32', String(view.getInt32(0, le))], ['UInt32', String(view.getUint32(0, le))], ['Float32', String(view.getFloat32(0, le))]);
            if (a.length >= 8) items.push(['Int64', String(view.getBigInt64(0, le))], ['UInt64', String(view.getBigUint64(0, le))], ['Float64', String(view.getFloat64(0, le))]);
            $('byteDetails').textContent = bytesHex(a)
        } else {
            items.push(['Offset', tr('Dateiende')]);
            $('byteDetails').textContent = tr('Hier können neue Bytes eingefügt werden.')
        }
        setMeta('inspector', items)
    } catch (e) {
        if (run === inspectorRun) $('byteDetails').textContent = tr('Lesefehler: ') + e.message
    }
}

function paintEditorSelection(scroll = false) {
    const doc = state.editor;
    if (!doc) return;
    const s = selection(),
    caret = state.editorCursor,
    m = state.match;
    const table = $('hexTable');
    let active = null;
    table.querySelectorAll('[data-offset]').forEach(el => {
        const off = Number(el.dataset.offset),
        isCaret = off === caret,
        isActive = el.dataset.column === state.editorColumn;
        el.classList.toggle('range-selected', s.length > 0 && off >= s.start && off < s.end);
        el.classList.toggle('caret', isCaret);
        el.classList.toggle('inactive', isCaret && !isActive);
        el.classList.toggle('found', !!m && off >= m.start && off < m.start + m.length);
        if (isCaret && isActive) active = el;
        if (el.dataset.column === 'hex') {
            const v = el.dataset.value;
            el.textContent = isCaret && state.editorNibble ? state.editorNibble + '_': v || '--'
        }
    });
    if (scroll && active) {
        const vp = $('hexViewport'),
        r = active.getBoundingClientRect(),
        vr = vp.getBoundingClientRect();
        if (r.top < vr.top + 30) vp.scrollTop -= vr.top + 35 - r.top;
        else if (r.bottom > vr.bottom) vp.scrollTop += r.bottom - vr.bottom + 8;
        if (r.left < vr.left + 35) vp.scrollLeft = Math.max(0, vp.scrollLeft - (vr.left + 35 - r.left));
        else if (r.right > vr.right) vp.scrollLeft += r.right - vr.right + 8
    }
    refreshEditorStatus();
    updateInspector();
}

async function renderHex(scroll = false) {
    const doc = state.editor;
    if (!doc) return;
    const v = state.version,
    run = ++state.hexRun,
    rev = doc.revision,
    cap = pageLength(),
    width = rowWidth();
    const p = Math.min(state.page, Math.floor(doc.size / cap) * cap);
    state.page = p;
    try {
        const {bytes: a, flags} = await doc.readRange(p, Math.min(p + cap, doc.size), true);
        if (v !== state.version || run !== state.hexRun || doc !== state.editor || doc.revision !== rev) return;
        state.hexBytes = a;
        state.hexPage = p;
        $('hexRange').textContent = '0x' + hex(p, offsetWidth()) + ' – 0x' + hex(p + a.length, offsetWidth()) + ' / ' + size(doc.size);
        if ($('offset').ownerDocument?.activeElement !== $('offset')) $('offset').value = '0x' + hex(p, offsetWidth());
        const table = $('hexTable');
        let html = '<thead><tr><th class="addr">Offset</th>' + Array.from({length: width},(_, i) => '<th' + (i % 8 === 7 && i !== width - 1 ? ' class="group-end"': '') + '>' + hex(i) + '</th>').join('') + '<th class="ascii-col">ASCII</th></tr></thead><tbody>';
        const hasEOF = p + a.length === doc.size,
        rows = Math.max(1, Math.ceil((a.length + (hasEOF ? 1: 0)) / width));
        for (let row = 0; row < rows; row++) {
            const x = row * width;
            html += '<tr><td class="addr">' + hex(p + x, offsetWidth()) + '</td>';
            let asc = '';
            for (let i = 0; i < width; i++) {
                const j = x + i,
                off = p + j,
                valid = j < a.length,
                eof = hasEOF && j === a.length,
                group = i % 8 === 7 && i !== width - 1 ? ' group-end': '';
                if (!valid && !eof) {
                    html += '<td class="blank' + group + '"></td>';
                    asc += '<span class="ascii-byte blank"> </span>';
                    continue
                }
                const b = valid ? a[j]: 0,
                cls = (valid ? 'byte': 'eof') + (valid && b === 0 ? ' zero': '') + (valid && flags[j] ? ' patched': '');
                const val = valid ? hex(b): '--';
                html += '<td class="' + cls + group + '" data-offset="' + off + '" data-column="hex" data-value="' + val + '">' + val + '</td>';
                const char = valid ? ascii(b): '·';
                const safe = char === '&' ? '&amp;': char === '<' ? '&lt;': char === '>' ? '&gt;': char === ' ' ? '&nbsp;': char;
                asc += '<span class="ascii-byte' + (valid && flags[j] ? ' patched': '') + (!valid ? ' eof': '') + '" data-offset="' + off + '" data-column="ascii">' + safe + '</span>'
            }
            html += '<td class="ascii-col">' + asc + '</td></tr>'
        }
        table.innerHTML = html + '</tbody>';
        if (!scroll) $('hexViewport').scrollTop = 0;
        paintEditorSelection(scroll)
    } catch (e) {
        if (v === state.version && run === state.hexRun) {
            $('hexTable').replaceChildren();
            $('searchStatus').textContent = tr('Lesefehler: ') + e.message
        }
    }
}

function performEdit(start, remove, bytes, afterCursor = start + bytes.length) {
    const doc = state.editor;
    if (!doc) return false;
    const before = editorSnapshot(),
    after = {
        cursor: Math.min(doc.size - remove + bytes.length, afterCursor),
        anchor: Math.min(doc.size - remove + bytes.length, afterCursor),
        column: state.editorColumn
    };
    try {
        if (!doc.edit(start, remove, bytes, before, after)) return false;
        invalidateEditorSearch();
        state.hexBytes = null;
        state.editorCursor = after.cursor;
        state.editorAnchor = after.anchor;
        state.editorHasSelection = false;
        state.selected = after.cursor;
        state.page = Math.floor(after.cursor / pageLength()) * pageLength();
        state.editorNibble = '';
        renderPatches();
        if (isHexEditorVisible()) renderHex(true);
        return true
    } catch (e) {
        notify(e.message);
        return false
    }
}

function writeEditorBytes(bytes, mode = state.editorMode) {
    const d = state.editor;
    if (!d || !bytes.length) return;
    const s = selection();
    const start = s.length ? s.start: state.editorCursor;
    const remove = s.length ? s.length: mode === 'overwrite' ? Math.min(bytes.length, d.size - start): 0;
    performEdit(start, remove, bytes, start + bytes.length)
}

function deleteEditor(back = false) {
    const d = state.editor;
    if (!d) return;
    let s = selection();
    if (!s.length) {
        const at = state.editorCursor,
        start = back ? Math.max(0, at - 1): at,
        end = back ? at: Math.min(d.size, at + 1);
        s = {start, end, length: end - start}
    }
    if (s.length) performEdit(s.start, s.length, new Uint8Array(), s.start)
}

function restoreEdit(which) {
    const d = state.editor;
    if (!d) return;
    const snap = d[which]();
    if (!snap) return;
    invalidateEditorSearch();
    state.editorCursor = clampCursor(snap.cursor);
    state.editorAnchor = clampCursor(snap.anchor);
    state.editorHasSelection = !!snap.hasSelection;
    state.editorColumn = snap.column;
    state.selected = state.editorCursor;
    state.editorNibble = '';
    state.page = Math.floor(state.editorCursor / pageLength()) * pageLength();
    state.hexBytes = null;
    renderPatches();
    renderHex(true);
    $('hexViewport').focus({preventScroll: true})
}

function rangeDialog() {
    const s = selectedOrByte();
    editorDialog(tr('Byte-Bereich markieren'), [
        {id: 'start', label: tr('Start-Offset (inklusive)'), value: '0x' + hex(s.start, 8)},
        {id: 'end', label: tr('End-Offset (exklusiv)'), value: '0x' + hex(s.end, 8)}
    ], v => {
        const a = parseOffset(v.start),
        b = parseOffset(v.end);
        if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a < 0 || b < a || b > state.editor.size) throw Error(tr('Ungültiger Bereich.'));
        selectEditorRange(a, b)
    })
}

function parsePaste(text, mode) {
    if (mode === 'text') return new TextEncoder().encode(text);
    const b = parseBytes(text);
    if (!b) throw Error(tr('Bitte vollständige Hex-Bytes eingeben.'));
    return b
}

function pasteDialog() {
    editorDialog(tr('Bytes einfügen'), [
        {
            id: 'kind',
            label: 'Format',
            type: 'select',
            options: [['hex', 'Hex-Bytes'], ['text', 'Text (UTF-8)']],
            value: state.editorColumn === 'ascii' ? 'text': 'hex'
        },
        {
            id: 'mode',
            label: tr('Modus'),
            type: 'select',
            options: [['insert', tr('Einfügen')], ['overwrite', tr('Überschreiben')]],
            value: state.editorMode
        },
        {
            id: 'data',
            label: tr('Daten'),
            type: 'textarea',
            placeholder: 'DE AD BE EF'
        }
    ], v => {
        writeEditorBytes(parsePaste(v.data, v.kind), v.mode)
    }, tr('Einfügen'))
}

async function copyEditor(cut = false, format = state.editorColumn) {
    const doc = state.editor,
    s = selectedOrByte();
    if (!doc || !s.length) return;
    const rev = doc.revision;
    const uiDoc = $('hexViewport').ownerDocument || document;
    const uiNavigator = uiDoc.defaultView?.navigator || navigator;
    try {
        const bytes = await doc.readRange(s.start, s.end);
        const text = format === 'ascii' ? new TextDecoder('utf-8').decode(bytes): bytesHex(bytes);
        let ok = false;
        try {
            if (uiNavigator.clipboard) {
                await uiNavigator.clipboard.writeText(text);
                ok = true
            }
        } catch {}
        if (!ok) {
            const t = uiDoc.createElement('textarea');
            t.value = text;
            t.style.position = 'fixed';
            t.style.opacity = '0';
            uiDoc.body.append(t);
            t.select();
            try {
                ok = uiDoc.execCommand('copy')
            } catch {}
            t.remove()
        }
        if (!ok) {
            editorDialog(tr('Auswahl kopieren'), [{
                id: 'data',
                label: tr('Daten manuell kopieren'),
                type: 'textarea',
                value: text
            }],() => {}, tr('Schließen'));
            return
        }
        notify(tr('Kopiert'));
        if (cut && doc === state.editor && doc.revision === rev) performEdit(s.start, s.length, new Uint8Array(), s.start)
    } catch (e) {
        notify(e.message)
    }
}

async function saveEditor(selectionOnly = false) {
    const doc = state.editor;
    if (!doc) return;
    const s = selectionOnly ? selectedOrByte(): {start: 0, end: doc.size};
    if (selectionOnly && s.end === s.start) return;
    const name = selectionOnly ? doc.name + '.' + hex(s.start, 8) + '.bin': doc.changed ? 'edited-' + doc.name: doc.name,
    rev = doc.revision;
    try {
        const uiDoc = $('hexViewport').ownerDocument || document;
        const handle = await chooseOutput(name, uiDoc);
        if (handle) {
            const writer = await handle.createWritable();
            try {
                for (let p = s.start; p < s.end; p += SCAN_CHUNK) {
                    if (state.editor !== doc || doc.revision !== rev) throw Error(tr('Datei wurde während des Speicherns geändert.'));
                    await writer.write(await doc.readRange(p, Math.min(s.end, p + SCAN_CHUNK)))
                }
                await writer.close()
            } catch (e) {
                await writer.abort().catch (() => {});
                throw e
            }
        } else {
            if (state.editor !== doc || doc.revision !== rev) throw Error(tr('Datei wurde geändert.'));
            saveBlob(doc.slice(s.start, s.end), name, uiDoc)
        }
        if (!selectionOnly && state.editor === doc && doc.revision === rev) {
            if (handle) {
                doc.savedRevision = rev;
                renderPatches();
                notify(tr('Datei gespeichert'))
            } else {
                doc.exportedRevision = rev;
                refreshEditorStatus();
                notify(tr('Download gestartet'))
            }
        }
    } catch (e) {
        notify(e.message)
    }
}

function confirmEditorReset() {
    editorDialog(tr('Änderungen verwerfen?'), [],() => {
        if (!state.editor) return;
        state.editor.reset();
        state.editorCursor = state.editorAnchor = 0;
        state.editorHasSelection = false;
        state.page = 0;
        state.selected = 0;
        state.hexBytes = null;
        invalidateEditorSearch();
        renderPatches();
        if (isHexEditorVisible()) renderHex()
    }, tr('Verwerfen'))
}

function fillDialog() {
    const s = selectedOrByte();
    if (!s.length) return;
    editorDialog(tr('Auswahl füllen'), [{id: 'data', label: tr('Wiederholendes Hex-Muster'), value: '00'}], v => {
        const bytes = parseBytes(v.data);
        if (!bytes) throw Error(tr('Ungültige Hex-Bytes.'));
        const out = new RepeatSource(bytes, s.length);
        performEdit(s.start, s.length, out, s.start)
    }, tr('Füllen'))
}

function onHexKey(e) {
    if (!state.editor || e.isComposing) return;
    const key = e.key,
    ctrl = e.ctrlKey || e.metaKey,
    d = state.editor;
    let next = state.editorCursor;
    const width = rowWidth();
    if (ctrl) {
        switch (key.toLowerCase()) {case 'a': e.preventDefault();
        selectEditorRange(0, d.size);
        break;
        case 'c': e.preventDefault();
        copyEditor();
        break;
        case 'x': e.preventDefault();
        copyEditor(true);
        break;
        case 'v': /* use trusted paste event */ break;
        case 'z': e.preventDefault();
        restoreEdit(e.shiftKey ? 'redo': 'undo');
        break;
        case 'y': e.preventDefault();
        restoreEdit('redo');
        break;
        case 's': e.preventDefault();
        saveEditor();
        break;
        case 'f': e.preventDefault();
        $('searchValue').focus();
        break;
        case 'g': e.preventDefault();
        $('offset').focus();
        $('offset').select();
        break;
        case 'home': e.preventDefault();
        setCursor(0, e.shiftKey);
        break;
        case 'end': e.preventDefault();
        setCursor(d.size, e.shiftKey);
        break} return
    }
    if (key === 'Tab') {
        if (state.editorColumn === 'hex' && !e.shiftKey) {
            e.preventDefault();
            setCursor(next, false, 'ascii')
        } else if (state.editorColumn === 'ascii' && e.shiftKey) {
            e.preventDefault();
            setCursor(next, false, 'hex')
        }
        return
    }
    if (key === 'Escape') {
        e.preventDefault();
        state.editorNibble = '';
        setCursor(next, false);
        return
    }
    const movement = {
        ArrowLeft: - 1,
        ArrowRight: 1,
        ArrowUp: - width,
        ArrowDown: width,
        PageUp: - pageLength(),
        PageDown: pageLength()
    };
    if (key in movement) {
        e.preventDefault();
        setCursor(next + movement[key], e.shiftKey);
        return
    }
    if (key === 'Home' || key === 'End') {
        e.preventDefault();
        setCursor(key === 'Home' ? Math.floor(next / width) * width: Math.min(d.size, Math.floor(next / width) * width + width - 1), e.shiftKey);
        return
    }
    if (key === 'Insert') {
        e.preventDefault();
        setEditorMode(state.editorMode === 'insert' ? 'overwrite': 'insert');
        return
    }
    if (key === 'Delete' || key === 'Backspace') {
        e.preventDefault();
        if (state.editorNibble) {
            state.editorNibble = '';
            paintEditorSelection();
            return
        }
        deleteEditor(key === 'Backspace');
        return
    }
    if (e.altKey) return;
    if (state.editorColumn === 'hex' && /^[0-9a-f]$/i.test(key)) {
        e.preventDefault();
        if (state.editorNibble) {
            const byte = parseInt(state.editorNibble + key, 16);
            state.editorNibble = '';
            writeEditorBytes(Uint8Array.of(byte))
        } else {
            state.editorNibble = key.toUpperCase();
            paintEditorSelection()
        }
        return
    }
    if (state.editorColumn === 'ascii' && key.length === 1) {
        e.preventDefault();
        writeEditorBytes(new TextEncoder().encode(key));
        return
    }
}

let mouseSelecting = false;

// Wire feature controls after the page is available.
function initHexPanel() {
    $('savePatched').onclick = $('downloadPatch').onclick = savePatched;
    $('hexViewport').addEventListener('keydown', onHexKey);
    $('hexViewport').addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        const cell = e.target.closest('[data-offset]');
        if (!cell) return;
        e.preventDefault();
        $('hexViewport').focus({preventScroll: true});
        mouseSelecting = true;
        setCursor(Number(cell.dataset.offset), e.shiftKey, cell.dataset.column, false, true)
    });
    $('hexViewport').addEventListener('pointermove', e => {
        if (!mouseSelecting || !e.buttons) return;
        const cell = e.target.closest('[data-offset]');
        if (!cell) return;
        const n = Number(cell.dataset.offset);
        if (n !== state.editorCursor) setCursor(n, true, state.editorColumn, false, true)
    });
    document.addEventListener('pointerup',() => mouseSelecting = false);
    document.addEventListener('pointercancel',() => mouseSelecting = false);
    $('hexViewport').addEventListener('paste', e => {
        e.preventDefault();
        try {
            writeEditorBytes(parsePaste(e.clipboardData.getData('text/plain'), state.editorColumn === 'ascii' ? 'text': 'hex'))
        } catch (err) {
            notify(err.message)
        }
    });
    $('first').onclick = () => navigatePage(0);
    $('prev').onclick = () => navigatePage(state.page - pageLength());
    $('next').onclick = () => navigatePage(state.page + pageLength());
    $('last').onclick = () => navigatePage(Math.floor(state.editor.size / pageLength()) * pageLength());
    $('go').onclick = () => gotoOffset(parseOffset($('offset').value));
    $('offset').onkeydown = e => {
        if (e.key === 'Enter') $('go').click()
    };
    $('pageSize').onchange = () => {
        state.page = Math.floor(state.editorCursor / pageLength()) * pageLength();
        renderHex(true)
    };
    $('rowWidth').onchange = () => renderHex(true);
    $('modeOverwrite').onclick = () => {
        setEditorMode('overwrite');
        $('hexViewport').focus()
    };
    $('modeInsert').onclick = () => {
        setEditorMode('insert');
        $('hexViewport').focus()
    };
    $('undoByte').onclick = () => restoreEdit('undo');
    $('redoByte').onclick = () => restoreEdit('redo');
    $('selectAllBytes').onclick = () => selectEditorRange(0, state.editor.size);
    $('selectRange').onclick = rangeDialog;
    $('cutBytes').onclick = () => copyEditor(true);
    $('copyHex').onclick = () => copyEditor(false, 'hex');
    $('copyAscii').onclick = () => copyEditor(false, 'ascii');
    $('pasteBytes').onclick = pasteDialog;
    $('deleteBytes').onclick = () => deleteEditor();
    $('fillBytes').onclick = fillDialog;
    $('saveSelection').onclick = () => saveEditor(true);
    $('inspectorEndian').onchange = updateInspector;
    $('analyseEdited').onclick = () => editorDialog(tr('Bearbeitete Datei analysieren?'), [], async() => {
        const doc = state.editor;
        const file = new File([doc.slice()], doc.name, {type: doc.file.type, lastModified: Date.now()});
        await openFile(file);
        switchTab('overview')
    }, tr('Übernehmen'));
}
