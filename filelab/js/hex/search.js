'use strict';

// Binary search, reverse search and replacement.

async function searchBytes(next = false) {
    const file = state.editor;
    if (!file) return;
    const raw = $('searchValue').value;
    let needle;
    if ($('searchType').value === 'hex') {
        const clean = raw.replace(/\s/g, '');
        if (!/^(?:[\da-f]{2})+$/i.test(clean)) {
            $('searchStatus').textContent = tr('Bitte vollständige Hex-Bytes eingeben, z. B. 89 50.');
            return
        }
        needle = Uint8Array.from(clean.match(/../g), s => parseInt(s, 16))
    } else needle = new TextEncoder().encode(raw);
    if (!needle.length) {
        $('searchStatus').textContent = tr('Bitte einen Suchbegriff eingeben.');
        return
    }
    const run = ++state.searchRun,
    version = state.version;
    const key = $('searchType').value + ':' + raw;
    let pos = next && state.match?.key === key ? state.match.start + 1: 0;
    state.match = null;
    $('searchStatus').textContent = tr('Suche läuft …');
    const chunk = 1024 * 1024;
    $('cancelSearch').hidden = false;
    const skip = new Uint32Array(256).fill(needle.length);
    for (let i = 0; i < needle.length - 1; i++) skip[needle[i]] = needle.length - 1 - i;
    try {
        while (pos + needle.length <= file.size) {
            const a = await read(file, pos, Math.min(file.size, pos + chunk + needle.length - 1));
            if (run !== state.searchRun || version !== state.version) return;
            let j = 0;
            while (j <= a.length - needle.length && j < chunk) {
                let k = needle.length - 1;
                while (k >= 0 && a[j + k] === needle[k]) k--;
                if (k < 0) {
                    state.match = {start: pos + j, length: needle.length, key};
                    $('searchStatus').textContent = tr('Treffer bei 0x') + hex(pos + j, offsetWidth()) + ' (' + (pos + j) + ')';
                    selectEditorRange(pos + j, pos + j + needle.length);
                    return
                }
                j += skip[a[j + needle.length - 1]]
            }
            pos += chunk;
            $('searchStatus').textContent = tr('Suche läuft … ') + Math.min(100, Math.floor(pos / file.size * 100)) + ' %'
        }
        if (run === state.searchRun) {
            $('searchStatus').textContent = tr('Kein weiterer Treffer.');
            renderHex()
        }
    }
    catch (e) {
        if (run === state.searchRun) $('searchStatus').textContent = tr('Suchfehler: ') + e.message
    } finally {
        if (run === state.searchRun) $('cancelSearch').hidden = true
    }
}

function invalidateEditorSearch() {
    invalidateHashIfChanged();
    state.searchRun++;
    state.match = null;
    $('cancelSearch').hidden = true;
    $('searchStatus').textContent = ''
}

function replaceDialog() {
    const doc = state.editor;
    if (!doc) return;
    const initial = state.match,
    rev = doc.revision;
    editorDialog(tr('Suchen und ersetzen'), [
        {
            id: 'kind',
            label: 'Format',
            type: 'select',
            options: [['hex', 'Hex'], ['text', 'Text (UTF-8)']],
            value: $('searchType').value
        },
        {id: 'find', label: tr('Suchen nach'), value: $('searchValue').value},
        {id: 'data', label: tr('Ersetzen durch (leer = löschen)'), type: 'textarea'},
        {
            id: 'scope',
            label: tr('Bereich'),
            type: 'select',
            options: [['one', tr('Aktueller / nächster Treffer')], ['all', tr('Alle Treffer')]],
            value: 'one'
        }
    ], async v => {
        if (state.editor !== doc || doc.revision !== rev) throw Error(tr('Datei wurde geändert.'));
        const needle = parsePaste(v.find, v.kind),
        bytes = v.data === '' ? new Uint8Array(): parsePaste(v.data, v.kind);
        if (!needle.length) throw Error(tr('Suchbegriff darf nicht leer sein.'));
        const positions = [],
        chunk = SCAN_CHUNK,
        startAt = v.scope === 'all' ? 0: initial?.key === v.kind + ':' + v.find ? initial.start: state.editorCursor;
        let endPos = startAt;
        const run = ++state.searchRun;
        $('cancelSearch').hidden = false;
        $('searchStatus').textContent = tr('Suche läuft …');
        try {
            while (endPos + needle.length <= doc.size) {
                const a = await doc.readRange(endPos, Math.min(doc.size, endPos + chunk + needle.length - 1));
                if (state.editor !== doc || doc.revision !== rev || run !== state.searchRun) throw Error(tr('Suche abgebrochen.'));
                let j = 0;
                while (j < chunk && j <= a.length - needle.length) {
                    let k = 0;
                    while (k < needle.length && a[j + k] === needle[k]) k++;
                    if (k === needle.length) {
                        positions.push(endPos + j);
                        j += needle.length;
                        if (v.scope === 'one') break
                    } else j++
                }
                if (v.scope === 'one' && positions.length) break;
                endPos += Math.max(chunk, j);
                $('searchStatus').textContent = tr('Suchen … ') + size(Math.min(doc.size, endPos))
            }
            if (!positions.length) throw Error(tr('Kein Treffer gefunden.'));
            if (v.scope === 'one') performEdit(positions[0], needle.length, bytes, positions[0] + bytes.length);
            else {
                const cursor = positions[0],
                snap = editorSnapshot();
                doc.replaceAll(positions, needle.length, bytes, snap, {
                    cursor,
                    anchor: cursor,
                    column: state.editorColumn,
                    hasSelection: false
                });
                invalidateEditorSearch();
                state.hexBytes = null;
                state.editorCursor = state.editorAnchor = cursor;
                state.editorHasSelection = false;
                state.selected = cursor;
                state.page = Math.floor(cursor / pageLength()) * pageLength();
                renderPatches();
                renderHex(true)
            }
            $('searchStatus').textContent = positions.length.toLocaleString(uiLocale()) + tr(' Treffer ersetzt.');
        } finally {
            $('cancelSearch').hidden = true
        }
    }, tr('Ersetzen'))
}

async function searchPrevious() {
    const file = state.editor;
    if (!file) return;
    const raw = $('searchValue').value,
    needle = $('searchType').value === 'hex' ? parseBytes(raw): new TextEncoder().encode(raw);
    if (!needle?.length) {
        $('searchStatus').textContent = tr('Bitte einen gültigen Suchbegriff eingeben.');
        return
    }
    const key = $('searchType').value + ':' + raw,
    run = ++state.searchRun,
    v = state.version,
    chunk = SCAN_CHUNK;
    let end = state.match?.key === key ? state.match.start: file.size - needle.length + 1;
    end = Math.min(end, file.size - needle.length + 1);
    state.match = null;
    $('cancelSearch').hidden = false;
    try {
        while (end > 0) {
            const start = Math.max(0, end - chunk),
            a = await file.readRange(start, Math.min(file.size, end + needle.length - 1));
            if (run !== state.searchRun || v !== state.version) return;
            outer: for (let j = end - start - 1; j >= 0; j--) {
                for (let k = 0; k < needle.length; k++) if (a[j + k] !== needle[k]) continue outer;
                state.match = {start: start + j, length: needle.length, key};
                $('searchStatus').textContent = tr('Treffer bei 0x') + hex(start + j, offsetWidth());
                selectEditorRange(start + j, start + j + needle.length);
                return
            }
            end = start;
            $('searchStatus').textContent = tr('Rückwärtssuche … ') + size(end)
        }
        if (run === state.searchRun) {
            $('searchStatus').textContent = tr('Kein vorheriger Treffer.');
            paintEditorSelection()
        }
    }
    catch (e) {
        if (run === state.searchRun) $('searchStatus').textContent = tr('Suchfehler: ') + e.message
    } finally {
        if (run === state.searchRun) $('cancelSearch').hidden = true
    }
}

// Wire feature controls after the page is available.
function initHexSearch() {
    $('find').onclick = () => searchBytes();
    $('findNext').onclick = () => searchBytes(true);
    $('searchType').onchange = () => {
        $('searchValue').placeholder = $('searchType').value === 'hex' ? tr('z. B. 89 50 4E 47'): tr('Text suchen …')
    };
    $('searchValue').onkeydown = e => {
        if (e.key === 'Enter') searchBytes()
    };
    $('cancelSearch').onclick = () => {
        state.searchRun++;
        $('cancelSearch').hidden = true;
        $('searchStatus').textContent = tr('Suche gestoppt.')
    };
    $('replaceMatches').onclick = replaceDialog;
    $('findPrevious').onclick = searchPrevious;
}
