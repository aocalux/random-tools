'use strict';

// Text and image previews, character decoding and text export.

function revoke() {
    if (state.imageUrl) {
        if (state.imageUrl.startsWith('blob:')) URL.revokeObjectURL(state.imageUrl);
        state.imageUrl = null
    }
    $('imagePreview').removeAttribute('src');
    $('imagePanel').hidden = true
}

function makeTextDecoder(enc) {
    if (!enc.startsWith('utf-32')) return new TextDecoder(enc);
    let pending = new Uint8Array(),
    first = true;
    return {
        decode(input = new Uint8Array(), opts = {}) {
            const data = new Uint8Array(pending.length + input.length);
            data.set(pending);
            data.set(input, pending.length);
            let out = '',
            n = data.length - data.length % 4;
            const v = viewOf(data);
            for (let i = 0; i < n; i += 4) {
                const cp = v.getUint32(i, enc === 'utf-32le');
                if (first) {
                    first = false;
                    if (cp === 0xfeff) continue
                }
                out += cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff) ? String.fromCodePoint(cp): '�'
            }
            pending = opts.stream ? data.slice(n): new Uint8Array();
            if (!opts.stream && n < data.length) out += '�';
            return out
        }
    }
}

async function renderText() {
    const file = state.file;
    if (!file) return;
    const v = state.version,
    run = ++state.textRun;
    try {
        const enc = $('encoding').value;
        let start = Math.min(state.textOffset, file.size),
        end = Math.min(file.size, start + TEXT_PAGE);
        if (enc.startsWith('utf-16') || enc.startsWith('utf-32')) {
            const step = enc.startsWith('utf-32') ? 4: 2;
            start -= start % step;
            if (end < file.size) end -= end % step;
        }
        if (enc === 'utf-8' && start > 0) {
            const lead = await read(file, start, Math.min(file.size, start + 4));
            let i = 0;
            while (i < lead.length && (lead[i] & 192) === 128) i++;
            start += i
        }
        if (enc === 'utf-8' && end < file.size) {
            const lead = await read(file, end, Math.min(file.size, end + 4));
            let i = 0;
            while (i < lead.length && (lead[i] & 192) === 128) i++;
            end += i
        }
        const a = await read(file, start, Math.max(start, end));
        if (v !== state.version || run !== state.textRun) return;
        state.textOffset = start;
        state.textEnd = end;
        const content = makeTextDecoder(enc).decode(a);
        $('textPreview').textContent = content;
        $('textOffset').value = '0x' + hex(start, 8);
        $('textFirst').disabled = $('textPrev').disabled = start === 0;
        $('textNext').disabled = $('textLast').disabled = end >= file.size;
        $('textStatus').textContent = 'Bytes ' + start.toLocaleString(uiLocale()) + '–' + end.toLocaleString(uiLocale()) + tr(' (Ende exklusiv) / ') + size(file.size) + tr(' · Binärdateien können unlesbare Zeichen enthalten.');
        const mime = state.detected?.mime;
        if (['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/bmp', 'image/x-icon'].includes(mime) && !state.imageUrl) {
            const url = typeof location !== 'undefined' && location.protocol === 'file:' && typeof FileReader === 'function' ? await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = () => reject(reader.error);
                reader.readAsDataURL(file)
            }): URL.createObjectURL(file);
            if (v !== state.version || run !== state.textRun) {
                if (url.startsWith('blob:')) URL.revokeObjectURL(url);
                return
            }
            state.imageUrl = url;
            $('imagePanel').hidden = false;
            $('imageInfo').textContent = '';
            const img = $('imagePreview');
            img.onload = () => {
                if (v === state.version) $('imageInfo').textContent = img.naturalWidth + ' × ' + img.naturalHeight + ' px'
            };
            img.onerror = () => {
                if (v === state.version) $('imageInfo').textContent = tr('Bild konnte nicht dekodiert werden.')
            };
            img.src = url
        }
    }
    catch (e) {
        if (v === state.version && run === state.textRun) $('textStatus').textContent = tr('Lesefehler: ') + e.message
    }
}

function moveText(n) {
    if (!state.file) return;
    state.textOffset = Math.max(0, Math.min(n, state.file.size));
    renderText()
}

async function exportDecodedText() {
    const f = state.file;
    if (!f) return;
    const enc = $('encoding').value,
    alive = () => state.file === f,
    filename = f.name + '.utf8.txt';
    try {
        const handle = await chooseOutput(filename);
        const dec = makeTextDecoder(enc);
        async function * decoded() {
            for (let p = 0; p < f.size; p += SCAN_CHUNK) {
                if (!alive()) throw Error(tr('Datei gewechselt.'));
                yield dec.decode(await read(f, p, Math.min(f.size, p + SCAN_CHUNK)), {stream: true})
            }
            yield dec.decode()
        }
        await outputChunks(decoded(), filename, 'text/plain;charset=utf-8', alive, handle);
        notify(tr('UTF-8-Text exportiert'))
    } catch (e) {
        notify(e.message)
    }
}

// Wire feature controls after the page is available.
function initPreview() {
    $('encoding').onchange = renderText;
    $('copyText').onclick = () => copy($('textPreview').textContent);
    $('textFirst').onclick = () => moveText(0);
    $('textPrev').onclick = () => moveText(state.textOffset - TEXT_PAGE);
    $('textNext').onclick = () => moveText(state.textEnd);
    $('textLast').onclick = () => moveText(Math.max(0, state.file.size - TEXT_PAGE));
    $('textGo').onclick = () => {
        const n = parseOffset($('textOffset').value);
        if (!Number.isSafeInteger(n) || n < 0 || n > state.file.size) notify(tr('Ungültiger Offset.'));
        else moveText(n)
    };
    $('textOffset').onkeydown = e => {
        if (e.key === 'Enter') $('textGo').click()
    };
    $('exportText').onclick = exportDecodedText;
}
