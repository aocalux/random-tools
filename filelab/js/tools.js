'use strict';

// Range extraction, patch controls, byte interpretation and conversion.

function range() {
    const f = state.file,
    start = parseOffset($('rangeStart').value),
    end = parseOffset($('rangeEnd').value);
    if (!f || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || end > f.size) throw Error(tr('Ungültiger Byte-Bereich.'));
    return {start, end}
}

function patchAt(offset, bytes) {
    const doc = state.editor;
    if (!doc || !Number.isSafeInteger(offset) || offset < 0 || !bytes || offset + bytes.length > doc.size) {
        notify(tr('Ungültiger Offset oder ungültige Hex-Bytes.'));
        return false
    }
    performEdit(offset, bytes.length, bytes, offset + bytes.length);
    return true
}

function renderPatches() {
    refreshEditorStatus();
    const list = $('patchList');
    list.replaceChildren();
    list.className = 'patch-list muted';
    list.textContent = state.editor?.changed ? tr('Bearbeitete Größe: ') + size(state.editor.size) + ' · ' + state.editor.undoStack.length + tr(' Änderungen. Rückgängig und Wiederholen im Hex Editor.'): tr('Keine Änderungen.')
}

function patchedBlob() {
    return state.editor.slice()
}

function savePatched() {
    saveEditor()
}

function interpretBytes() {
    const a = parseBytes($('interpretHex').value);
    if (!a || a.length > 8) {
        setMeta('interpretResult', [[tr('Eingabe'), tr('1 bis 8 vollständige Hex-Bytes eingeben.')]]);
        return
    }
    const little = $('endian').value === 'little',
    ordered = little ? Array.from(a).reverse(): Array.from(a);
    let unsigned = 0n;
    for (const b of ordered) unsigned = unsigned * 256n + BigInt(b);
    const signed = BigInt.asIntN(a.length * 8, unsigned),
    items = [
        ['Unsigned', unsigned.toString()],
        ['Signed', signed.toString()],
        [tr('Binär'), Array.from(a, b => b.toString(2).padStart(8, '0')).join(' ')],
        ['ASCII', Array.from(a, ascii).join('')]
    ];
    if (a.length === 4 || a.length === 8) {
        const view = new DataView(a.buffer, a.byteOffset, a.byteLength);
        items.push(['Float ' + (a.length * 8), String(a.length === 4 ? view.getFloat32(0, little): view.getFloat64(0, little))])
    }
    setMeta('interpretResult', items)
}

const toB64 = a => {
    let str = '';
    for (let i = 0; i < a.length; i += 8192) str += String.fromCharCode(...a.subarray(i, i + 8192));
    return btoa(str)
};

async function * convertChunks(blob, mode, alive, prog) {
    if (mode === 'gzip' || mode === 'gunzip') {
        const cls = mode === 'gzip' ? globalThis.CompressionStream: globalThis.DecompressionStream;
        if (!cls) throw Error(tr('Dieser Browser unterstützt keine GZIP-Streams.'));
        const reader = blob.stream().pipeThrough(new cls('gzip')).getReader();
        let total = 0;
        try {
            for (;;) {
                if (!alive()) throw Error(tr('Abgebrochen'));
                const {value, done} = await reader.read();
                if (done) break;
                total += value.length;
                prog(tr('Ausgabe: ') + size(total));
                yield value
            }
        } finally {
            await reader.cancel().catch (() => {})
        }
        return
    }
    const chunk = mode === 'base64' ? 3 * 65536: 256 * 1024;
    let tail = '',
    position = 0,
    ended = false,
    decoder = new TextDecoder('utf-8', {fatal: true});
    for (; position < blob.size;) {
        if (!alive()) throw Error(tr('Abgebrochen'));
        const a = await read(blob, position, Math.min(blob.size, position + chunk));
        position += a.length;
        if (mode === 'base64') yield toB64(a);
        else if (mode === 'hex') {
            let result = '';
            for (let i = 0; i < a.length; i++) result += hex(a[i]);
            yield result
        }
        else if (mode === 'text') yield decoder.decode(a, {stream: true});
        else {
            const text = decoder.decode(a, {stream: true}).replace(/\s/g, '');
            if (ended && text) throw Error(tr('Weitere Daten nach Base64-Padding.'));
            let combined = tail + text;
            if (mode === 'base64decode') {
                if (/[^A-Za-z0-9+/=]/.test(combined)) throw Error(tr('Ungültiges Base64-Zeichen.'));
                const n = combined.length - combined.length % 4,
                part = combined.slice(0, n);
                tail = combined.slice(n);
                if (part) {
                    if (part.includes('=')) {
                        if (!/^[A-Za-z0-9+/]*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)$/.test(part) || tail) throw Error(tr('Ungültiges Base64-Padding.'));
                        ended = true
                    }
                    yield Uint8Array.from(atob(part), c => c.charCodeAt(0))
                }
            }
            else {
                if (/[^\da-f]/i.test(combined)) throw Error(tr('Ungültiges Hex-Zeichen.'));
                const n = combined.length - combined.length % 2,
                part = combined.slice(0, n);
                tail = combined.slice(n);
                const out = new Uint8Array(n / 2);
                for (let i = 0; i < n; i += 2) out[i / 2] = parseInt(part.slice(i, i + 2), 16);
                if (out.length) yield out
            }
        }
        prog(size(position) + ' / ' + size(blob.size));
    }
    if (mode === 'base64decode') {
        let end = decoder.decode().replace(/\s/g, '');
        if (end) throw Error(tr('Ungültiges Base64-Ende.'));
        if (tail) {
            if (tail.includes('=') || tail.length === 1) throw Error(tr('Ungültiges Base64-Ende.'));
            yield Uint8Array.from(atob(tail), c => c.charCodeAt(0))
        }
    }
    if (mode === 'hexdecode') {
        if (decoder.decode().trim() || tail) throw Error(tr('Unvollständiges Hex-Byte.'))
    }
}

async function convertFile() {
    const f = state.file;
    if (!f) return;
    const mode = $('conversion').value;
    let blob = f;
    try {
        if ($('convertRange').checked) {
            const {start, end} = range();
            blob = f.slice(start, end)
        }
    } catch (e) {
        notify(e.message);
        return
    }
    const ext = {
        base64: '.base64',
        hex: '.hex',
        base64decode: '.bin',
        hexdecode: '.bin',
        gzip: '.gz',
        gunzip: '.unpacked'
    }
    [mode],
    name = f.name + ext,
    run = ++state.convertRun,
    v = state.version,
    alive = () => run === state.convertRun && v === state.version;
    $('convert').disabled = true;
    $('cancelConvert').hidden = false;
    $('convertStatus').textContent = tr('Konvertierung läuft …');
    try {
        const handle = await chooseOutput(name);
        await outputChunks(convertChunks(blob, mode, alive, s => {
            if (alive()) $('convertStatus').textContent = s
        }), name, 'application/octet-stream', alive, handle);
        if (alive()) $('convertStatus').textContent = tr('Konvertierung abgeschlossen.')
    }
    catch (e) {
        if (alive()) $('convertStatus').textContent = e.message
    } finally {
        if (alive()) {
            $('convert').disabled = false;
            $('cancelConvert').hidden = true
        }
    }
}

// Wire feature controls after the page is available.
function initTools() {
    $('addPatch').onclick = () => patchAt(parseOffset($('patchOffset').value), parseBytes($('patchData').value));
    $('clearPatches').onclick = () => {
        if (state.editor?.changed) confirmEditorReset()
    };
    $('extractRange').onclick = () => {
        try {
            const {start, end} = range();
            saveBlob(state.file.slice(start, end), state.file.name + '.' + start + '-' + end + '.bin')
        } catch (e) {
            notify(e.message)
        }
    };
    $('useRange').onclick = () => {
        $('rangeStart').value = Math.min(state.file.size, state.page);
        $('rangeEnd').value = Math.min(state.file.size, state.page + pageLength());
        $('rangeInfo').textContent = tr('Hex-Bereich übernommen.')
    };
    for (const id of ['rangeStart', 'rangeEnd']) $(id).oninput = () => {
        try {
            const {start, end} = range();
            $('rangeInfo').textContent = size(end - start)
        } catch {
            $('rangeInfo').textContent = tr('Ungültiger Bereich')
        }
    };
    $('interpretHex').oninput = $('endian').onchange = interpretBytes;
    $('interpretSelection').onclick = async() => {
        if (state.selected == null) {
            notify(tr('Zuerst im Hex Viewer ein Byte auswählen.'));
            return
        }
        const a = await state.editor.readRange(state.selected, state.selected + Math.min(8, state.editor.size - state.selected));
        $('interpretHex').value = bytesHex(a);
        interpretBytes()
    };
    $('convert').onclick = convertFile;
    $('cancelConvert').onclick = () => {
        state.convertRun++;
        $('cancelConvert').hidden = true;
        $('convert').disabled = false;
        $('convertStatus').textContent = tr('Konvertierung gestoppt.')
    };
}
