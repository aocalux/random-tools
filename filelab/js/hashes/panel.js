'use strict';

// Hash results, source selection, verification state and entropy display.

const HASH_NAMES = streamHashNames;

function currentHashTarget() {
    if (!state.file || !state.editor) return null;
    const original = $('hashSource').value === 'original' || !state.editor.changed;
    const target = original ? state.file: state.editor;
    return {
        target,
        original,
        key: original ? 'original:' + state.version: 'editor:' + state.version + ':' + state.editor.revision,
        label: original ? state.file.name + tr(' · Originaldatei'): state.file.name + tr(' · bearbeiteter Inhalt'),
        bytes: target.size
    }
}

function selectedHashNames() {
    return Array.from(document.querySelectorAll('#hashOptions input:checked'), el => el.value)
}

function renderHashSource() {
    const t = currentHashTarget();
    $('hashSourceInfo').textContent = t ? t.label + ' · ' + t.bytes.toLocaleString(uiLocale()) + ' Bytes': ''
}

function renderHashes() {
    const list = $('hashList');
    list.replaceChildren();
    const selected = new Set(selectedHashNames());
    const t = currentHashTarget(),
    valid = t && t.key === state.hashIdentity;
    for (const name of HASH_NAMES) {
        const row = document.createElement('div');
        row.className = 'hash';
        const label = document.createElement('span');
        label.className = 'hash-label';
        label.textContent = name;
        const code = document.createElement('code');
        const value = valid ? state.hashes[name]: null;
        code.textContent = value || (state.hashRunning && selected.has(name) ? tr('Berechnung läuft …'): selected.has(name) ? tr('Nicht berechnet'): tr('Nicht ausgewählt'));
        const btn = document.createElement('button');
        btn.textContent = tr('Kopieren');
        btn.disabled = !value;
        btn.onclick = () => copy(value);
        row.append(label, code, btn);
        list.append(row)
    }
    $('copyAllHashes').disabled = !valid || !Object.keys(state.hashes).length;
    renderHashSource();
}

function stopHash(show = false) {
    state.hashRun++;
    state.hashRunning = false;
    state.hashActive = null;
    $('calcHashes').disabled = false;
    $('cancelHash').hidden = true;
    if (show) {
        $('hashStatus').textContent = tr('Berechnung gestoppt. Unvollständige Hashwerte werden nicht angezeigt.');
        if (!state.stats?.complete) $('overviewProgress').textContent = tr('Analyse gestoppt. Statistiken zeigen den gelesenen Bereich.');
        renderHashes()
    }
}

function invalidateHashIfChanged() {
    const t = currentHashTarget();
    if (!t) return;
    if (state.hashActive && state.hashActive !== t.key) stopHash();
    if (state.hashIdentity && state.hashIdentity !== t.key) {
        state.hashIdentity = null;
        state.hashes = {};
        state.hashMeta = null;
        $('hashProgress').style.width = '0%';
        $('verifyResult').textContent = '';
        $('hashStatus').textContent = tr('Dateiinhalt geändert. Hashes müssen neu berechnet werden.')
    }
    renderHashes()
}

function ensureHashes() {
    const t = currentHashTarget();
    if (!t) return;
    invalidateHashIfChanged();
    if (!state.hashRunning && (!state.hashIdentity || selectedHashNames().some(n => !state.hashes[n]))) calculateHashes()
}

function showStats(msg) {
    const {counts, position, print} = msg;
    let entropy = 0;
    for (const n of counts) if (n) {
        let p = n / position;
        entropy -= p * Math.log2(p)
    }
    state.stats = {
        sampleBytes: position,
        totalBytes: state.file.size,
        complete: msg.kind === 'done',
        entropy,
        zeroBytes: counts[0],
        printableAscii: print,
        byteCounts: counts
    };
    $('entropyStat').textContent = position ? entropy.toLocaleString(uiLocale(), {minimumFractionDigits:3, maximumFractionDigits:3}): '–';
    $('entropyValue').textContent = position ? entropy.toLocaleString(uiLocale(), {minimumFractionDigits:3, maximumFractionDigits:3}): '–';
    $('entropyBar').style.width = (entropy / 8 * 100) + '%';
    $('entropyDescription').textContent = !position ? tr('Leere Datei.'): entropy > 7.5 ? tr('Hohe Entropie. Häufig bei komprimierten oder verschlüsselten Daten, aber kein Beweis dafür.'): entropy < 3 ? tr('Niedrige Entropie. Viele wiederkehrende Byte-Werte.'): tr('Mittlere Entropie. Unterschiedlich häufige Byte-Werte.');
    $('sampleLabel').textContent = msg.kind === 'done' ? tr('Gesamte Datei'): size(position) + ' / ' + size(state.file.size);
    const max = Math.max(1, ...counts);
    const frag = document.createDocumentFragment();
    counts.forEach((n, i) => {
        const bar = document.createElement('i');
        bar.style.height = n / max * 100 + '%';
        bar.title = '0x' + hex(i) + ': ' + n;
        frag.append(bar)
    });
    $('hist').replaceChildren(frag);
    setMeta('byteMeta', [
        [tr('Untersucht'), size(position)],
        [tr('Nullbytes'), counts[0].toLocaleString(uiLocale())],
        [tr('Druckbares ASCII'), position ? (print / position * 100).toFixed(1) + ' %': '–']
    ]);
}

async function calculateHashes() {
    const t = currentHashTarget();
    if (!t) return;
    stopHash();
    const run = state.hashRun,
    v = state.version,
    selected = selectedHashNames(),
    source = t.target;
    if (state.hashIdentity !== t.key) {
        state.hashes = {};
        state.hashIdentity = null;
        state.hashMeta = null
    }
    $('verifyResult').textContent = '';
    $('hashStatus').textContent = tr('Berechnung wird gestartet …');
    $('hashProgress').style.width = '0%';
    $('calcHashes').disabled = true;
    $('cancelHash').hidden = false;
    state.hashRunning = true;
    state.hashActive = t.key;
    renderHashes();
    const alive = () => v === state.version && run === state.hashRun && currentHashTarget()?.key === t.key;
    const started = Date.now(),
    modeLabel = {
        direct: tr('direktes Lesen'),
        stream: tr('Dateistream'),
        slices: tr('blockweises Lesen'),
        virtual: tr('Hex-Editor-Daten')
    };
    function receive(msg) {
        if (!alive()) return;
        if (t.original && msg.kind !== 'retry') {
            showStats(msg);
            $('overviewProgress').textContent = msg.kind === 'done' ? tr('Gesamte Datei analysiert · ') + size(t.bytes): tr('Analyse läuft · ') + size(msg.position) + ' / ' + size(t.bytes)
        }
        if (msg.kind === 'retry') {
            $('hashStatus').textContent = tr('Leseverfahren fehlgeschlagen. Alternativen werden versucht … ') + msg.message;
            return
        }
        $('hashProgress').style.width = (t.bytes ? msg.position / t.bytes * 100:(msg.kind === 'done' ? 100: 0)) + '%';
        if (msg.kind === 'done') {
            Object.assign(state.hashes, msg.hashes);
            state.hashIdentity = t.key;
            state.hashMeta = {
                source: t.original ? 'original': 'editor',
                name: state.file.name,
                bytes: t.bytes,
                revision: t.original ? null: state.editor.revision,
                algorithms: Object.keys(state.hashes)
            };
            stopHash();
            renderHashes();
            $('hashStatus').textContent = (selected.length ? selected.length + tr(' Hashwerte erfolgreich berechnet. '): tr('Byte-Statistik berechnet. ')) + t.bytes.toLocaleString(uiLocale()) + ' Bytes · ' + ((Date.now() - started) / 1000).toFixed(2) + ' s · ' + modeLabel[msg.mode] + '.';
        } else $('hashStatus').textContent = tr('Berechnung · ') + size(msg.position) + ' / ' + size(t.bytes) + ' · ' + modeLabel[msg.mode]
    }
    try {
        await scanFile(source, selected, receive, alive)
    }
    catch (e) {
        if (alive()) {
            stopHash();
            renderHashes();
            $('hashStatus').textContent = tr('Berechnung fehlgeschlagen: ') + (e.message || String(e)) + tr('. Bitte Datei erneut auswählen.');
            if (t.original) $('overviewProgress').textContent = tr('Analysefehler: ') + (e.message || String(e))
        }
    }
}

const hashVectors = {
    'CRC32': '352441c2',
    'Adler-32': '024d0127',
    'MD5': '900150983cd24fb0d6963f7d28e17f72',
    'SHA-1': 'a9993e364706816aba3e25717850c26c9cd0d89d',
    'SHA-224': '23097d223405d8228642a477bda255b32aadbce4bda0b3f7e36c9da7',
    'SHA-256': 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    'SHA-384': 'cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7',
    'SHA-512': 'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
    'RIPEMD-160': '8eb208f7e05d987a9b044a8e98c6b087f15a0bfc'
};

// Wire feature controls after the page is available.
function initHashPanel() {
    $('verify').onclick = () => {
        const raw = $('expected').value.trim().toLowerCase(),
        valid = state.hashIdentity === currentHashTarget()?.key;
        const tokens = raw.match(/\b[0-9a-f]{8,128}\b/g) || [],
        compact = raw.replace(/\s+/g, '');
        const candidates = new Set([compact, ...tokens]);
        const found = valid ? Object.entries(state.hashes).filter(([, h]) => candidates.has(h)): [];
        $('verifyResult').textContent = found.length ? tr('Übereinstimmung: ') + found.map(([n]) => n).join(', '): !raw ? tr('Bitte einen Hash eingeben.'): !valid || !Object.keys(state.hashes).length ? tr('Für den ausgewählten Dateiinhalt liegen noch keine Hashes vor.'): tr('Keine Übereinstimmung mit den berechneten Hashes.');
        $('verifyResult').style.color = found.length ? 'var(--green)': 'var(--muted)'
    };
    for (const name of HASH_NAMES) {
        const label = document.createElement('label'),
        input = document.createElement('input');
        input.type = 'checkbox';
        input.value = name;
        input.checked = true;
        label.append(input, document.createTextNode(name));
        $('hashOptions').append(label)
    }
    $('cancelHash').onclick = () => stopHash(true);
    $('allHashes').onclick = () => {
        document.querySelectorAll('#hashOptions input').forEach(el => el.checked = true);
        renderHashes()
    };
    $('noHashes').onclick = () => {
        document.querySelectorAll('#hashOptions input').forEach(el => el.checked = false);
        renderHashes()
    };
    $('hashOptions').addEventListener('change', renderHashes);
    $('hashSource').onchange = () => {
        invalidateHashIfChanged();
        calculateHashes()
    };
    $('copyAllHashes').onclick = () => {
        if (state.hashIdentity === currentHashTarget()?.key) copy(Object.entries(state.hashes).map(([name, value]) => name + ': ' + value).join('\n'))
    };
    $('hashSelfTest').onclick = () => {
        const result = $('hashTestStatus');
        result.hidden = false;
        const errors = [];
        for (const [name, expected] of Object.entries(hashVectors)) {
            try {
                const h = makeHasher(name);
                h.update(Uint8Array.of(97));
                h.update(Uint8Array.of(98, 99));
                if (h.digest('hex') !== expected) errors.push(name)
            } catch (e) {
                errors.push(name + ': ' + e.message)
            }
        }
        result.className = 'status' + (errors.length ? ' warn': ' good');
        result.textContent = errors.length ? tr('Selbsttest fehlgeschlagen: ') + errors.join(', '): tr('Selbsttest bestanden: alle neun Verfahren liefern für abc den korrekten Referenzwert. Der Dateizugriff wird dabei nicht getestet.')
    };
}
