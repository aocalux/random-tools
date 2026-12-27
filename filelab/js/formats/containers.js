'use strict';

// Structural inspection of ZIP, OLE and disk-image containers.

// Access only directory structure and metadata, not compressed file contents.
function safeUint64(v, at) {
    const n = v.getBigUint64(at, true);
    if (n > BigInt(Number.MAX_SAFE_INTEGER)) throw Error('64-bit offset exceeds safe integer range');
    return Number(n)
}

async function inspectZip(file, alive) {
    const tailStart = Math.max(0, file.size - 65557),
    tail = await read(file, tailStart, file.size);
    if (!alive()) return null;
    const t = viewOf(tail);
    let eocd = - 1;
    for (let i = tail.length - 22; i >= 0; i--) if (t.getUint32(i, true) === 0x06054b50 && i + 22 + t.getUint16(i + 20, true) === tail.length) {
        eocd = i;
        break
    }
    if (eocd < 0) return null;
    let count = t.getUint16(eocd + 10, true),
    length = t.getUint32(eocd + 12, true),
    offset = t.getUint32(eocd + 16, true);
    if (t.getUint16(eocd + 4, true) !== 0 || t.getUint16(eocd + 6, true) !== 0) return null;
    // split archive
    if (count === 65535 || length === 0xffffffff || offset === 0xffffffff) {
        const at = tailStart + eocd - 20;
        if (at < 0) return null;
        const locator = await read(file, at, at + 20);
        if (!alive()) return null;
        const l = viewOf(locator);
        if (locator.length !== 20 || l.getUint32(0, true) !== 0x07064b50 || l.getUint32(4, true) !== 0) return null;
        const rec = safeUint64(l, 8),
        head = await read(file, rec, rec + 56);
        if (head.length !== 56) return null;
        const h = viewOf(head);
        if (h.getUint32(0, true) !== 0x06064b50 || h.getUint32(16, true) !== 0 || h.getUint32(20, true) !== 0) return null;
        count = safeUint64(h, 32);
        length = safeUint64(h, 40);
        offset = safeUint64(h, 48)
    }
    const end = offset + length;
    if (!Number.isSafeInteger(end) || offset < 0 || end > file.size) return null;
    let pos = offset,
    buffer = new Uint8Array(),
    base = offset,
    seen = 0,
    mimetype = null;
    const flags = {
        word: false,
        excel: false,
        excelBinary: false,
        ppt: false,
        office: false,
        macro: false,
        odf: false,
        epub: false,
        container: false,
        jar: false,
        classes: false,
        android: false,
        androidBundle: false,
        ipa: false,
        npy: false,
        kmz: false,
        threeMF: false,
        iwork: false,
        freecad: false,
        vsix: false,
        whl: false,
        nupkg: false,
        content: false
    };
    const decoder = new TextDecoder('utf-8');
    async function get(at, n) {
        if (at < base || at + n > base + buffer.length) {
            base = at;
            buffer = await read(file, at, Math.min(end, at + Math.max(65536, n)))
        }
        return buffer.subarray(at - base, at - base + n)
    }
    for (; pos + 46 <= end && seen < count;) {
        if (!alive()) return null;
        const header = await get(pos, 46);
        if (header.length !== 46) break;
        const v = viewOf(header);
        if (v.getUint32(0, true) !== 0x02014b50) break;
        const n = v.getUint16(28, true),
        extra = v.getUint16(30, true),
        comment = v.getUint16(32, true),
        method = v.getUint16(10, true),
        localOffset = v.getUint32(42, true),
        compressed = v.getUint32(20, true);
        if (pos + 46 + n + extra + comment > end) break;
        const name = decoder.decode(await get(pos + 46, n)).replace(/\\/g, '/'),
        lower = name.toLowerCase();
        seen++;
        pos += 46 + n + extra + comment;
        if (seen % 256 === 0) await new Promise(r => setTimeout(r, 0));
        if (lower === '[content_types].xml') flags.office = true;
        if (lower === 'word/document.xml') flags.word = true;
        if (lower === 'xl/workbook.xml') flags.excel = true;
        if (lower === 'xl/workbook.bin') flags.excelBinary = true;
        if (lower === 'ppt/presentation.xml') flags.ppt = true;
        if (lower.endsWith('/vbaproject.bin')) flags.macro = true;
        if (lower === 'meta-inf/manifest.xml') flags.odf = true;
        if (lower === 'content.xml') flags.content = true;
        if (lower === 'meta-inf/container.xml') flags.container = true;
        if (lower.endsWith('.opf')) flags.epub = true;
        if (lower === 'meta-inf/manifest.mf') flags.jar = true;
        if (lower.endsWith('.class')) flags.classes = true;
        if (lower === 'androidmanifest.xml' || /^classes\d*\.dex$/.test(lower)) flags.android = true;
        if (lower === 'bundleconfig.pb' || lower === 'base/manifest/androidmanifest.xml') flags.androidBundle = true;
        if (/^payload\/[^/]+\.app\//.test(lower)) flags.ipa = true;
        if (lower.endsWith('.npy')) flags.npy = true;
        if (lower.endsWith('.kml')) flags.kmz = true;
        if (lower === '3d/3dmodel.model') flags.threeMF = true;
        if (/^index\/.*\.iwa$/.test(lower)) flags.iwork = true;
        if (lower === 'document.xml' && /\.fcstd$/i.test(file.name)) flags.freecad = true;
        if (lower === 'extension.vsixmanifest') flags.vsix = true;
        if (/\.dist-info\/wheel$/.test(lower)) flags.whl = true;
        if (lower.endsWith('.nuspec')) flags.nupkg = true;
        // EPUB/ODF specify a short, uncompressed mimetype member. Verify the local header.
        if (lower === 'mimetype' && method === 0 && compressed > 0 && compressed <= 256 && localOffset + 30 <= file.size) {
            const local = await read(file, localOffset, localOffset + 30);
            if (local.length === 30) {
                const lv = viewOf(local);
                if (lv.getUint32(0, true) === 0x04034b50 && lv.getUint16(8, true) === 0 && (lv.getUint16(6, true) & 1) === 0) {
                    const dataOffset = localOffset + 30 + lv.getUint16(26, true) + lv.getUint16(28, true);
                    if (dataOffset + compressed <= file.size) mimetype = decoder.decode(await read(file, dataOffset, dataOffset + compressed)).trim()
                }
            }
        }
    }
    if (seen !== count) return null;
    const matches = (name, mime, ext, note) => result(name, mime, ext, 'Containerstruktur', 'PK · Zentralverzeichnis', note + ' · ' + count.toLocaleString('de-DE') + ' Einträge. Keine vollständige Archivprüfung.', '–', 'Archiv / Container');
    const hint = filenameHint(file),
    e = hint.ext;
    if (mimetype === 'application/epub+zip') return matches('EPUB', 'application/epub+zip', 'epub', 'EPUB-MIME-Eintrag im ZIP gefunden');
    const odfTypes = {
        text: ['OpenDocument Text', 'odt ott'],
        spreadsheet: ['OpenDocument Spreadsheet', 'ods ots'],
        presentation: ['OpenDocument Presentation', 'odp otp'],
        graphics: ['OpenDocument Drawing', 'odg otg'],
        formula: ['OpenDocument Formula', 'odf'],
        chart: ['OpenDocument Chart', 'odc'],
        database: ['OpenDocument Database', 'odb']
    };
    if (mimetype?.startsWith('application/vnd.oasis.opendocument.')) {
        const suffix = mimetype.slice('application/vnd.oasis.opendocument.'.length),
        key = suffix.replace(/-template$/, '');
        if (odfTypes[key]) return matches(odfTypes[key][0], mimetype, odfTypes[key][1], 'OpenDocument-MIME-Eintrag im ZIP gefunden')
    }
    if (flags.office) {
        if (flags.word) return matches(flags.macro ? 'Microsoft Word (Makros)': 'Microsoft Word (OOXML)', flags.macro ? 'application/vnd.ms-word.document.macroEnabled.12': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', flags.macro ? 'docm dotm': 'docx dotx', 'Word-Dokumentstruktur erkannt');
        if (flags.excelBinary) return matches('Microsoft Excel Binary', 'application/vnd.ms-excel.sheet.binary.macroEnabled.12', 'xlsb', 'Binäre Excel-Arbeitsmappe erkannt');
        if (flags.excel) return matches(flags.macro ? 'Microsoft Excel (Makros)': 'Microsoft Excel (OOXML)', flags.macro ? 'application/vnd.ms-excel.sheet.macroEnabled.12': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', flags.macro ? 'xlsm xltm': 'xlsx xltx', 'Excel-Arbeitsmappenstruktur erkannt');
        if (flags.ppt) return matches(flags.macro ? 'Microsoft PowerPoint (Makros)': 'Microsoft PowerPoint (OOXML)', flags.macro ? 'application/vnd.ms-powerpoint.presentation.macroEnabled.12': 'application/vnd.openxmlformats-officedocument.presentationml.presentation', flags.macro ? 'pptm ppsm potm': 'pptx ppsx potx', 'PowerPoint-Präsentationsstruktur erkannt');
        if (flags.threeMF) return matches('3MF 3D-Modell', 'model/3mf', '3mf', '3MF-Modellstruktur erkannt')
    }
    if (flags.androidBundle) return matches('Android App Bundle', 'application/zip', 'aab', 'Android-Bundle-Struktur erkannt');
    if (flags.android) return matches('Android Package (APK)', 'application/vnd.android.package-archive', 'apk', 'Android-Manifest oder DEX-Eintrag erkannt');
    if (flags.ipa) return matches('iOS App (IPA)', 'application/zip', 'ipa', 'iOS-App-Verzeichnis erkannt');
    if (flags.container && flags.epub) return matches('EPUB', 'application/epub+zip', 'epub', 'EPUB-Containerstruktur erkannt');
    if (flags.odf && flags.content) return matches('OpenDocument-Container', 'application/zip', 'odt ods odp odg odf', 'OpenDocument-Struktur erkannt; genaue Variante unbestätigt');
    if (flags.jar || flags.classes) return matches('Java-Archiv', 'application/java-archive', 'jar war ear', 'Java-Manifest oder Class-Datei im ZIP erkannt');
    if (flags.npy) return matches('NumPy NPZ', 'application/x-numpy', 'npz', 'NumPy-NPY-Einträge gefunden');
    if (flags.kmz) return matches('KMZ', 'application/vnd.google-earth.kmz', 'kmz', 'KML-Eintrag im ZIP gefunden');
    if (flags.iwork) return matches('Apple iWork-Container', 'application/zip', 'pages numbers key', 'IWA-Dokumentstruktur erkannt');
    if (flags.freecad) return matches('FreeCAD-Dokument', 'application/zip', 'fcstd', 'FreeCAD-Dokumentstruktur erkannt');
    if (flags.vsix) return matches('Visual Studio Extension', 'application/vsix', 'vsix', 'VSIX-Manifest erkannt');
    if (flags.whl) return matches('Python Wheel', 'application/zip', 'whl', 'Python-Wheel-Metadaten erkannt');
    if (flags.nupkg) return matches('NuGet-Paket', 'application/zip', 'nupkg', 'NuGet-Paketmanifest erkannt');
    return result('ZIP-Archiv', 'application/zip', 'zip cbz xpi usdz', 'Containerstruktur', 'PK · Zentralverzeichnis', count.toLocaleString('de-DE') + ' Einträge im zentralen Verzeichnis. Kein spezifischer Untertyp nachweisbar.', '–', 'Archiv');
}

async function inspectOle(file, head, alive) {
    if (head.length < 512) return null;
    const h = viewOf(head),
    shift = h.getUint16(30, true),
    sector = 2 ** shift;
    if (![512, 4096].includes(sector) || h.getUint16(28, true) !== 0xfffe) return null;
    let id = h.getUint32(48, true),
    seen = new Set(),
    names = new Set();
    const max = Math.floor(file.size / sector) - 1;
    const fatIds = [];
    for (let i = 0; i < 109; i++) {
        const x = h.getUint32(76 + i * 4, true);
        if (x < max) fatIds.push(x)
    }
    let difat = h.getUint32(68, true),
    difatCount = h.getUint32(72, true);
    const visitedDifat = new Set();
    for (let i = 0; i < difatCount && difat < max && !visitedDifat.has(difat); i++) {
        if (!alive()) return null;
        visitedDifat.add(difat);
        const a = await read(file,(difat + 1) * sector,(difat + 2) * sector);
        if (a.length !== sector) return null;
        const d = viewOf(a);
        for (let j = 0; j < sector / 4 - 1; j++) {
            const f = d.getUint32(j * 4, true);
            if (f < max) fatIds.push(f)
        }
        difat = d.getUint32(sector - 4, true)
    }
    const decoder = new TextDecoder('utf-16le'),
    fatCache = new Map();
    while (id < max && !seen.has(id)) {
        if (!alive()) return null;
        seen.add(id);
        const a = await read(file,(id + 1) * sector,(id + 2) * sector);
        if (a.length !== sector) break;
        const d = viewOf(a);
        for (let i = 0; i + 128 <= a.length; i += 128) {
            const n = d.getUint16(i + 64, true),
            type = a[i + 66];
            if (type && n >= 2 && n <= 64 && n % 2 === 0) names.add(decoder.decode(a.subarray(i, i + n - 2)).toLowerCase())
        }
        const per = sector / 4,
        fi = Math.floor(id / per),
        fatId = fatIds[fi];
        if (fatId == null) break;
        let fat = fatCache.get(fatId);
        if (!fat) {
            const raw = await read(file,(fatId + 1) * sector,(fatId + 2) * sector);
            if (raw.length !== sector) break;
            fat = viewOf(raw);
            fatCache.set(fatId, fat)
        }
        id = fat.getUint32((id % per) * 4, true)
    }
    const match = (name, mime, ext, entry) => result(name, mime, ext, 'Containerstruktur', 'D0 CF 11 E0 A1 B1 1A E1', 'OLE-Verzeichniseintrag erkannt: ' + entry + '.', '–', 'Dokument / Container');
    if (names.has('worddocument')) return match('Microsoft Word (binär)', 'application/msword', 'doc dot', 'WordDocument');
    if (names.has('workbook') || names.has('book')) return match('Microsoft Excel (binär)', 'application/vnd.ms-excel', 'xls xlt', 'Workbook / Book');
    if (names.has('powerpoint document')) return match('Microsoft PowerPoint (binär)', 'application/vnd.ms-powerpoint', 'ppt pot pps', 'PowerPoint Document');
    if (names.has('visiodocument')) return match('Microsoft Visio', 'application/vnd.visio', 'vsd vss vst', 'VisioDocument');
    if (names.has('__properties_version1.0')) return match('Microsoft Outlook MSG', 'application/vnd.ms-outlook', 'msg', '__properties_version1.0');
    if (names.has('encryptedpackage') && names.has('encryptioninfo')) return match('Verschlüsseltes Office-Dokument', 'application/x-ole-storage', 'docx xlsx pptx docm xlsm pptm', 'EncryptedPackage / EncryptionInfo');
    return null
}

async function inspectFileFormat(file, alive = () => true) {
    const head = await read(file, 0, Math.min(file.size, 256 * 1024));
    if (!alive()) return null;
    let format = detect(head, file);
    try {
        if (format.name === 'ZIP-Container') {
            const zip = await inspectZip(file, alive);
            if (zip) format = zip
        }
        else if (format.name === 'OLE Compound File') {
            const ole = await inspectOle(file, head, alive);
            if (ole) format = ole
        }
        else if (format.name === 'DOS MZ / mögliche PE-Datei' && head.length >= 64) {
            const off = viewOf(head).getUint32(60, true);
            if (off >= 64 && off + 4 <= file.size) {
                const sig = await read(file, off, off + 4);
                if (str(sig, 0, 'PE\0\0')) format = result('Windows PE', 'application/vnd.microsoft.portable-executable', 'exe dll sys scr ocx cpl efi', 'Signatur', 'MZ · PE @ 0x' + hex(off), 'PE-Signatur an der im DOS-Kopf angegebenen Position erkannt.', '–', 'Programm / System')
            }
        }
        if (format.kind === 'Keine Signatur' || format.kind.includes('unbestätigt')) {
            if (file.size >= 26) {
                const tail = await read(file, Math.max(0, file.size - 512), file.size);
                if (tail.length >= 512 && str(tail, 0, 'koly')) format = result('Apple Disk Image', 'application/x-apple-diskimage', 'dmg', 'Signatur', 'koly @ Dateiende − 512', 'UDIF-Footer erkannt.', '–', 'Disk-Image');
                else if (tail.length >= 512 && str(tail, 0, 'conectix')) format = result('VHD', 'application/x-vhd', 'vhd', 'Signatur', 'conectix @ Dateiende − 512', 'VHD-Footer erkannt.', '–', 'Disk-Image');
                else if (str(tail, tail.length - 18, 'TRUEVISION-XFILE.\0')) format = result('Targa (TGA)', 'image/x-tga', 'tga', 'Signatur', 'TRUEVISION-XFILE. @ Dateiende', 'TGA-Footer erkannt.', '–', 'Bild')
            }
        }
    } catch (e) {
        format.note = (format.note || '') + ' Vertiefte Prüfung nicht möglich: ' + (e.message || String(e)) + '.'
    }
    if (!alive()) return null;
    return {format, head}
}
