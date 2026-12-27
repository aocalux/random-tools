'use strict';

// Blockwise binary comparison and difference navigation.

async function compareFiles() {
    const f = state.file,
    g = state.compare;
    if (!f || !g) return;
    const v = state.version,
    run = ++state.compareRun,
    overlap = Math.min(f.size, g.size),
    max = Math.max(f.size, g.size),
    alive = () => v === state.version && run === state.compareRun;
    $('cancelCompare').hidden = false;
    $('runCompare').disabled = true;
    $('jumpDiff').disabled = $('nextDiff').disabled = $('diffHex').disabled = true;
    $('compareProgress').style.width = '0%';
    let mismatches = 0,
    first = null,
    last = null,
    pos = 0;
    try {
        for (; pos < overlap;) {
            const [a, b] = await Promise.all([read(f, pos, Math.min(overlap, pos + SCAN_CHUNK)), read(g, pos, Math.min(overlap, pos + SCAN_CHUNK))]);
            if (!alive()) return;
            for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) {
                mismatches++;
                if (first === null) first = pos + i;
                last = pos + i
            }
            pos += a.length;
            $('compareProgress').style.width = (max ? pos / max * 100: 100) + '%';
            $('compareStatus').textContent = size(pos) + ' / ' + size(max) + tr(' verglichen')
        }
        if (!alive()) return;
        if (f.size !== g.size) {
            if (first === null) first = overlap;
            last = max - 1;
            mismatches += max - overlap
        }
        state.firstDiff = first;
        state.currentDiff = null;
        $('compareStatus').textContent = mismatches ? tr('Dateien unterscheiden sich.'): tr('Dateien sind byteweise identisch.');
        $('compareStatus').className = 'status' + (!mismatches ? ' good': '');
        $('compareProgress').style.width = '100%';
        setMeta('compareDetails', [
            [tr('Abweichende Bytes'), mismatches.toLocaleString(uiLocale())],
            [tr('Gemeinsame Größe'), size(overlap)],
            [tr('Größendifferenz'), size(Math.abs(f.size - g.size))],
            [tr('Erste Abweichung'), first === null ? '–': '0x' + hex(first, 8)],
            [tr('Letzte Abweichung'), last === null ? '–': '0x' + hex(last, 8)]
        ]);
        $('compareDetails').className = 'meta';
        $('jumpDiff').disabled = first === null;
        $('nextDiff').disabled = first === null;
        $('diffHex').disabled = first === null || first >= f.size;
    } catch (e) {
        if (alive()) $('compareStatus').textContent = e.message
    } finally {
        if (alive()) {
            $('cancelCompare').hidden = true;
            $('runCompare').disabled = false
        }
    }
}

async function showDiff(offset) {
    const f = state.file,
    g = state.compare;
    state.currentDiff = offset;
    if (offset === null) return;
    $('diffHex').disabled = offset >= f.size;
    const [a, b] = await Promise.all([read(f, offset, offset + 16), read(g, offset, offset + 16)]);
    if (f !== state.file || g !== state.compare) return;
    $('compareStatus').textContent = tr('Abweichung bei 0x') + hex(offset, 8) + ' · Original: ' + (bytesHex(a) || tr('Dateiende')) + tr(' · Vergleich: ') + (bytesHex(b) || tr('Dateiende'));
    if (offset < f.size && offset <= state.editor.size) {
        state.page = Math.floor(offset / pageLength()) * pageLength();
        state.selected = offset;
        state.editorCursor = state.editorAnchor = offset;
        state.editorHasSelection = false
    }
}

async function nextDifference() {
    const f = state.file,
    g = state.compare;
    if (!f || !g) return;
    let pos = (state.currentDiff ?? - 1) + 1;
    const over = Math.min(f.size, g.size),
    max = Math.max(f.size, g.size),
    run = ++state.compareRun;
    while (pos < over) {
        const [a, b] = await Promise.all([read(f, pos, Math.min(over, pos + SCAN_CHUNK)), read(g, pos, Math.min(over, pos + SCAN_CHUNK))]);
        if (run !== state.compareRun || f !== state.file || g !== state.compare) return;
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) {
            showDiff(pos + i);
            return
        }
        pos += a.length
    }
    if (pos < max) showDiff(pos);
    else $('compareStatus').textContent = tr('Keine weitere Abweichung.')
}

// Wire feature controls after the page is available.
function initCompare() {
    $('chooseCompare').onclick = () => $('compareInput').click();
    $('compareInput').onchange = e => {
        const f = e.target.files[0];
        e.target.value = '';
        if (!f) return;
        state.compareRun++;
        state.compare = f;
        state.firstDiff = null;
        state.currentDiff = null;
        $('compareProgress').style.width = '0%';
        $('compareDetails').replaceChildren();
        $('compareStatus').className = 'status';
        $('compareStatus').textContent = tr('Bereit zum Vergleich.');
        setMeta('compareMeta', [['Original', state.file.name + ' · ' + size(state.file.size)], [tr('Vergleich'), f.name + ' · ' + size(f.size)]]);
        $('runCompare').disabled = false;
        $('jumpDiff').disabled = $('nextDiff').disabled = $('diffHex').disabled = true;
        $('cancelCompare').hidden = true;
        compareFiles()
    };
    $('runCompare').onclick = compareFiles;
    $('cancelCompare').onclick = () => {
        state.compareRun++;
        $('cancelCompare').hidden = true;
        $('runCompare').disabled = false;
        $('compareStatus').textContent = tr('Vergleich gestoppt.')
    };
    $('jumpDiff').onclick = () => showDiff(state.firstDiff);
    $('nextDiff').onclick = nextDifference;
    $('diffHex').onclick = () => gotoOffset(state.currentDiff ?? state.firstDiff);
}
