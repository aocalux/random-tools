'use strict';

// Application lifecycle and event initialization.

function switchTab(tab) {
    state.tab = tab;
    document.querySelectorAll('[data-tab]').forEach(b => {
        b.classList.toggle('active', b.dataset.tab === tab);
        b.setAttribute('aria-selected', b.dataset.tab === tab)
    });
    document.querySelectorAll('[data-view]').forEach(el => el.hidden = el.dataset.view !== tab);
    if (tab === 'hex') {
        renderHex();
        if (isHexDetached()) focusHexPopup();
    }
    if (tab === 'text') renderText();
    if (tab === 'hashes') ensureHashes();
    if (tab === 'strings' && !state.extracted) extractStrings();
    if (tab === 'tools') {
        renderPatches();
        interpretBytes()
    }
}

function reset() {
    closeHexPopup(false);
    stopHash();
    state.version++;
    state.searchRun++;
    state.compareRun++;
    state.convertRun++;
    state.stringExportRun++;
    state.file = null;
    state.editor = null;
    state.hashes = {};
    state.hashIdentity = null;
    state.hashMeta = null;
    state.strings = [];
    state.extracted = false;
    state.match = null;
    revoke();
    $('fileInput').value = '';
    $('workspace').hidden = true;
    $('empty').hidden = false;
    $('clear').hidden = true;
    $('export').disabled = true;
    $('fileName').textContent = tr('Keine Datei geöffnet');
    $('fileSub').textContent = tr('Datei hierher ziehen oder auswählen')
}

async function openFile(file) {
    if (!file) return;
    stopHash();
    const version = ++state.version;
    state.searchRun++;
    state.compareRun++;
    state.convertRun++;
    state.stringExportRun++;
    state.file = file;
    state.editor = new BinaryDocument(file);
    state.editorCursor = 0;
    state.editorAnchor = 0;
    state.editorHasSelection = false;
    state.editorColumn = "hex";
    state.editorNibble = "";
    state.page = 0;
    state.hashes = {};
    state.hashIdentity = null;
    state.hashMeta = null;
    state.strings = [];
    state.extracted = false;
    state.match = null;
    state.selected = null;
    state.hexBytes = null;
    state.detected = null;
    state.stats = null;
    state.textOffset = 0;
    state.patches = new Map();
    state.stringPages = [];
    state.stringPage = 0;
    state.compare = null;
    state.firstDiff = null;
    state.currentDiff = null;
    $('hashSource').value = 'editor';
    $('hashTestStatus').hidden = true;
    revoke();
    resetExtras(file);
    $('fileName').textContent = file.name;
    $('fileSub').textContent = size(file.size) + ' · ' + (file.type || tr('MIME-Typ nicht angegeben'));
    $('clear').hidden = false;
    $('empty').hidden = true;
    $('workspace').hidden = false;
    $('export').disabled = true;
    $('searchStatus').textContent = '';
    $('searchValue').value = '';
    $('expected').value = '';
    $('verifyResult').textContent = '';
    $('stringsList').replaceChildren();
    $('stringsStatus').textContent = '';
    $('hexTable').replaceChildren();
    $('textPreview').textContent = '';
    $('encoding').value = 'utf-8';
    $('offset').value = '';
    $('sizeStat').textContent = size(file.size);
    $('typeStat').textContent = '…';
    $('entropyStat').textContent = '…';
    $('hist').replaceChildren();
    $('entropyValue').textContent = '…';
    $('entropyDescription').textContent = tr('Analyse läuft …');
    $('overviewProgress').textContent = tr('Analyse läuft …');
    $('entropyBar').style.width = '0%';
    $('sampleLabel').textContent = '';
    $('byteMeta').replaceChildren();
    $('signature').replaceChildren();
    $('signatureStatus').textContent = tr('Analyse läuft …');
    $('signatureStatus').className = 'status';
    switchTab('overview');
    if (isHexDetached()) refreshHexPopup();
    renderFileMetadata();
    renderHashes();
    try {
        const checked = await inspectFileFormat(file,() => version === state.version);
        if (version !== state.version || !checked) return;
        const {format: detected, head: a} = checked;
        if (detected.encoding && detected.encoding !== '–' && file.size > a.length) detected.note += ' Textprüfung anhand der ersten ' + size(a.length) + '.';
        state.detected = detected;
        state.detectedHead = a;
        renderFileFormat();
        if (detected.decoder && ['utf-8', 'utf-16le', 'utf-16be', 'utf-32le', 'utf-32be', 'windows-1252'].includes(detected.decoder)) $('encoding').value = detected.decoder;
        $('export').disabled = false;
        if (state.tab === 'text') renderText();
    } catch (e) {
        if (version === state.version) {
            $('signatureStatus').textContent = tr('Datei konnte nicht vollständig gelesen werden.');
            notify(tr('Lesefehler: ') + e.message)
        }
    }
    if (version === state.version && !state.hashRunning && !state.hashIdentity) calculateHashes();
}


function renderFileMetadata() {
    const file = state.file;
    if (!file) return;
    $('sizeStat').textContent = size(file.size);
    $('fileSub').textContent = size(file.size) + ' · ' + (file.type || tr('MIME-Typ nicht angegeben'));
    setMeta('metadata', [
        ['Name', file.name],
        [tr('Größe'), file.size.toLocaleString(uiLocale()) + ' Bytes'],
        [tr('Erweiterung'), extension(file) || '–'],
        ['Browser-MIME', file.type || tr('Nicht angegeben')],
        [tr('Geändert'), file.lastModified ? new Date(file.lastModified).toLocaleString(uiLocale()): tr('Unbekannt')]
    ]);
}

function renderFileFormat() {
    const file = state.file, detected = state.detected, a = state.detectedHead;
    if (!file || !detected || !a) return;
        $('typeStat').textContent = tr(detected.name);
        const ext = extension(file);
        const mismatch = detected.ext.length > 0 && ext && !detected.ext.includes(ext) && !detected.kind.includes('Dateiname') && detected.kind !== 'Text + Dateiendung' && !detected.kind.includes('unbestätigt');
        const meta = [
            ['Format', tr(detected.name)],
            [tr('Erkennung'), tr(detected.kind)],
            [tr('Kategorie'), tr(detected.category || categoryOf(detected.mime, detected.name))],
            [tr('MIME-Typ (erkannt)'), detected.mime],
            [tr('Kodierung'), tr(detected.encoding || '–')],
            [tr('Typische Endungen'), detected.ext.length ? detected.ext.map(e => '.' + e).join(', '): '–'],
            ['Magic Bytes', translateFormatText(detected.magic)],
            [tr('Erste Bytes'), bytesHex(a.subarray(0, 16)) || '–']
        ];
        setMeta('signature', meta);
        $('signatureStatus').className = 'status' + (mismatch || detected.kind.includes('unbestätigt') ? ' warn': '');
        $('signatureStatus').textContent = (mismatch ? tr('Dateiendung .') + ext + tr(' passt möglicherweise nicht zum erkannten Format. '): '') + (translateFormatText(detected.note) || tr('Formatbestimmung ist keine Sicherheitsprüfung.'));
}

// Re-label existing results without resetting the file, undo history or operations.
function refreshLanguageView(previous) {
    const pairs = Object.entries(translations).filter(([a,b]) => a !== b).sort((a,b) => b[0].length - a[0].length);
    function relabel(text) {
        const from = previous === 'de' ? 0 : 1, to = 1 - from;
        const exact = pairs.find(p => p[from] === text);
        if (exact) return exact[to];
        // Replace only known phrases within generated status messages.
        for (const p of pairs) if (p[from].length > 8) text = text.split(p[from]).join(p[to]);
        return text;
    }
    for (const id of ['hashStatus','hashTestStatus','overviewProgress','verifyResult','searchStatus','stringsStatus','textStatus','compareStatus','convertStatus','rangeInfo','signatureStatus','dialogTitle','dialogConfirm','dialogError','toast','hexPopupToast']) {
        const el = $(id);
        if (el?.textContent) el.textContent = relabel(el.textContent);
    }
    for (const id of ['compareMeta','compareDetails','dialogFields']) {
        const el = $(id);
        el?.querySelectorAll?.('dt, label, option').forEach(node => {
            if (node.childNodes.length === 1 && node.firstChild.nodeType === 3) node.textContent = relabel(node.textContent);
        });
    }
    if (!state.file) {
        $('fileName').textContent = tr('Keine Datei geöffnet');
        $('fileSub').textContent = tr('Datei hierher ziehen oder auswählen');
        return;
    }
    renderFileMetadata();
    renderFileFormat();
    renderHashes();
    if (state.stats) showStats({counts: state.stats.byteCounts, position: state.stats.sampleBytes, print: state.stats.printableAscii, kind: state.stats.complete ? 'done' : 'progress'});
    $('popoutHex').textContent = tr(isHexDetached() ? '↙ Ins Hauptfenster' : 'In Fenster öffnen ↗');
    $('popoutHex').title = tr(isHexDetached() ? 'Hex Editor ins Hauptfenster zurückholen' : 'Hex Editor in einem eigenen Fenster öffnen');
    $('searchValue').placeholder = tr($('searchType').value === 'hex' ? 'z. B. 89 50 4E 47' : 'Text suchen …');
    refreshEditorStatus();
    if (isHexEditorVisible()) renderHex();
    renderPatches();
    if (state.tab === 'tools') interpretBytes();
    if (state.tab === 'text') renderText();
}

function exportReport() {
    const f = state.file;
    if (!f) return;
    const report = {
        file: {
            name: f.name,
            size: f.size,
            extension: extension(f),
            browserMime: f.type,
            lastModified: new Date(f.lastModified).toISOString()
        },
        format: state.detected,
        statistics: state.stats,
        hashes: state.hashIdentity === currentHashTarget()?.key ? state.hashes: {},
        hashSource: state.hashIdentity === currentHashTarget()?.key ? state.hashMeta: null,
        generatedAt: new Date().toISOString(),
        note: tr('Formatbestimmung anhand von Signaturen und Heuristik; Statistik über die tatsächlich gelesenen Bytes, complete=true bei abgeschlossener Analyse.')
    };
    download(f.name + '.filelab.json', JSON.stringify(report, null, 2), 'application/json')
}

const drop = $('drop');

function resetExtras(file) {
    $('rangeStart').value = '0';
    $('rangeEnd').value = String(file.size);
    $('rangeInfo').textContent = tr('Gesamte Datei: ') + size(file.size);
    $('patchOffset').value = '0';
    $('patchData').value = '';
    $('compareInput').value = '';
    $('compareMeta').replaceChildren();
    $('compareDetails').replaceChildren();
    $('compareStatus').textContent = tr('Zweite Datei auswählen, um beide byteweise zu vergleichen.');
    $('compareProgress').style.width = '0%';
    $('runCompare').disabled = $('jumpDiff').disabled = $('nextDiff').disabled = $('diffHex').disabled = true;
    $('cancelCompare').hidden = $('cancelConvert').hidden = $('cancelSearch').hidden = $('cancelStrings').hidden = $('stopStringExport').hidden = true;
    $('exportStrings').disabled = false;
    $('convert').disabled = false;
    $('convertStatus').textContent = tr('Ausgabe als lokale Datei.');
    $('stringPrev').disabled = $('stringNext').disabled = true;
    $('verifyResult').style.color = 'var(--muted)';
    renderPatches();
}

function guardDirty(action) {
    if (!state.editor?.dirty) {
        action();
        return
    }
    editorDialog(tr('Ungespeicherte Änderungen verwerfen?'), [],() => {
        setTimeout(action, 0)
    }, tr('Verwerfen'))
}

function requestOpenFile(file) {
    if (file) guardDirty(() => openFile(file))
}

// Bind interface controls after all feature scripts have loaded.
function initFileLab() {
    initLanguage();
    $('open').onclick = $('browse').onclick = () => $('fileInput').click();
    $('fileInput').onchange = e => {
        requestOpenFile(e.target.files[0])
    };
    $('clear').onclick = () => guardDirty(reset);
    $('export').onclick = exportReport;
    $('demo').onclick = () => requestOpenFile(new File(['File Lab\n\nThis is a small example file.\nHello, world!\n\n', new Uint8Array([0, 1, 2, 3, 16, 32, 64, 128, 255]), '\nEnd of file.\n'], 'example.bin', {type: 'application/octet-stream'}));
    document.addEventListener('dragover', e => {
        if (e.dataTransfer?.types.includes('Files')) {
            e.preventDefault();
            drop.classList.add('drag')
        }
    });
    document.addEventListener('dragleave', e => {
        if (!e.relatedTarget) drop.classList.remove('drag')
    });
    document.addEventListener('drop', e => {
        if (e.dataTransfer?.files.length) {
            e.preventDefault();
            drop.classList.remove('drag');
            requestOpenFile(e.dataTransfer.files[0])
        }
    });
    document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => switchTab(b.dataset.tab));
    $('newFile').onclick = () => guardDirty(() => editorDialog(tr('Neue Binärdatei'), [{id: 'name', label: tr('Dateiname'), value: 'untitled.bin'}], async(v) => {
        if (!v.name.trim()) throw Error(tr('Dateiname fehlt.'));
        await openFile(new File([], v.name.trim(), {type: 'application/octet-stream'}));
        switchTab('hex');
        $('hexViewport').focus()
    }, tr('Erstellen')));
    window.addEventListener('beforeunload', e => {
        if (state.editor?.dirty && state.editor.exportedRevision !== state.editor.revision) {
            e.preventDefault();
            e.returnValue = ''
        }
    });
    initHashPanel();
    initHexSearch();
    initHexPanel();
    initHexPopup();
    initStrings();
    initPreview();
    initCompare();
    initTools();
}

initFileLab();
