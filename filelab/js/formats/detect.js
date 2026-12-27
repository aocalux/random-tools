'use strict';

// Text encoding, syntax and binary signature identification.

function result(name, mime, ext, kind, magic = '–', note = '', encoding = '–', category = '') {
    return {
        name,
        mime,
        ext: typeof ext === 'string' ? ext.split(' ').filter(Boolean): ext,
        kind,
        magic,
        note,
        encoding,
        category
    }
}

function viewOf(a) {
    return new DataView(a.buffer, a.byteOffset, a.byteLength)
}

function signatureResult(t) {
    const p = typeof t.pattern === 'string' ? Array.from(t.pattern, c => c.charCodeAt(0)): t.pattern;
    return result(t.name, t.mime, t.ext, 'Signatur', bytesHex(p) + ' @ 0x' + hex(t.offset), 'Bekannte Signatur erkannt. Keine vollständige Formatvalidierung.')
}

function filenameHint(file) {
    const name = (file?.name || '').split(/[\\/]/).pop().toLowerCase(),
    ext = name.includes('.') ? name.split('.').pop(): '';
    const exact = exactTextNames.get(name) || (name.startsWith('.env.') ? 'INI / Konfiguration': name.startsWith('dockerfile.') ? 'Dockerfile': null);
    return {
        name,
        ext,
        text: exact ? textTypes.find(t => t.name === exact): textExtMap.get(ext),
        exact: !!exact,
        binary: binaryExtMap.get(ext)
    }
}

function categoryOf(mime, name) {
    if (mime.startsWith('image/')) return 'Bild';
    if (mime.startsWith('audio/')) return 'Audio';
    if (mime.startsWith('video/')) return 'Video';
    if (mime.startsWith('font/')) return 'Schrift';
    if (mime.startsWith('model/')) return '3D / CAD';
    if (mime.startsWith('text/') || /JSON|XML|YAML|TOML|Skript|Code|Markdown|Text|Konfiguration|HTML/.test(name)) return 'Text / Quellcode';
    if (/ZIP|RAR|Archiv|GZIP|BZIP|XZ|Zstandard|LZ4|CPIO|CAB|WIM/.test(name)) return 'Archiv / Kompression';
    if (/ELF|Mach-O|Windows|WebAssembly|Java Class|DEX|Programm/.test(name)) return 'Programm / System';
    if (/SQLite|Parquet|Avro|NetCDF|NumPy|Arrow|HDF|FITS|PostgreSQL|Datenbank/.test(name)) return 'Datenformat';
    return 'Dateiformat'
}

function textProbe(a, complete, hint) {
    const n = Math.min(a.length, 128 * 1024);
    if (!n) return null;
    const b = a.subarray(0, n),
    v = viewOf(b);
    let enc = 'utf-8',
    label = 'UTF-8',
    bom = 0,
    uncertain = false;
    if (prefix(b, 0, [255, 254, 0, 0])) {
        enc = 'utf-32le';
        label = 'UTF-32 LE';
        bom = 4
    } else if (prefix(b, 0, [0, 0, 254, 255])) {
        enc = 'utf-32be';
        label = 'UTF-32 BE';
        bom = 4
    } else if (prefix(b, 0, [239, 187, 191])) {
        bom = 3
    } else if (prefix(b, 0, [255, 254])) {
        enc = 'utf-16le';
        label = 'UTF-16 LE';
        bom = 2
    } else if (prefix(b, 0, [254, 255])) {
        enc = 'utf-16be';
        label = 'UTF-16 BE';
        bom = 2
    } else if (n >= 8) {
        let even = 0,
        odd = 0;
        for (let i = 0; i < Math.min(n, 4096); i++) if (b[i] === 0) i % 2 ? odd++: even++;
        const pairs = Math.floor(Math.min(n, 4096) / 2);
        if (odd / pairs > .6 && even / pairs < .08) {
            enc = 'utf-16le';
            label = 'UTF-16 LE (vermutet)';
            uncertain = true
        } else if (even / pairs > .6 && odd / pairs < .08) {
            enc = 'utf-16be';
            label = 'UTF-16 BE (vermutet)';
            uncertain = true
        }
    }
    let text = '';
    try {
        if (enc.startsWith('utf-32')) {
            for (let i = bom; i + 4 <= n; i += 4) {
                const code = v.getUint32(i, enc === 'utf-32le');
                if (code > 0x10ffff || code >= 0xd800 && code <= 0xdfff) throw Error('invalid UTF-32');
                text += String.fromCodePoint(code)
            }
        } else text = new TextDecoder(enc, {fatal: true}).decode(b.subarray(bom), {stream: !complete || n < a.length})
    } catch {
        if (bom || enc !== 'utf-8') return null;
        let asciiCount = 0,
        controls = 0;
        for (const x of b) {
            if (x === 0) return null;
            if (x >= 32 && x <= 126 || x === 9 || x === 10 || x === 13) asciiCount++;
            else if (x < 32 || x === 127) controls++
        }
        if (controls > n * .01 || (!hint.text && asciiCount / n < .85) || asciiCount / n < .25) return null;
        try {
            text = new TextDecoder('windows-1252').decode(b);
            enc = 'windows-1252';
            label = 'Windows-1252 / Latin-1 (vermutet)';
            uncertain = true
        } catch {
            return null
        }
    }
    let bad = 0;
    for (const c of text) {
        const x = c.codePointAt(0);
        if ((x < 32 && ![9, 10, 12, 13, 27].includes(x)) || x === 127 || x >= 128 && x <= 159) bad++
    }
    if (text.includes('\0') || bad > Math.floor(text.length * .01)) return null;
    if (!bom && !text.length) return null;
    return {
        text,
        encoding: label + (bom ? ' · BOM': ''),
        decoder: enc,
        bom,
        uncertain,
        complete: complete && n === a.length
    };
}

function contentText(probe, hint) {
    const text = probe.text,
    trim = text.trimStart(),
    low = trim.toLowerCase(),
    lines = text.split(/\r?\n/),
    first = lines[0] || '',
    ext = hint.ext;
    const hit = (name, mime, exts, note, kind = 'Inhalt') => result(name, mime, exts, kind, '–', note, probe.encoding, categoryOf(mime, name));
    const h = (name) => {
        const t = textTypes.find(x => x.name === name);
        return t ? hit(t.name, t.mime, t.ext, 'Dateiinhalt ist Text; Sprache durch typische Syntax erkannt.', 'Heuristik'): null
    };
    if (ext === 'jhtml') return hit('JuliaPagekit HTML', 'text/html', 'jhtml', 'Textinhalt und JuliaPagekit-Dateiendung erkannt.', 'Text + Dateiendung');
    if (/^<!doctype\s+html\b/i.test(trim) || /^<html(?:\s|>)/i.test(trim) || /^<head(?:\s|>)/i.test(trim) || /^<body(?:\s|>)/i.test(trim)) return hit('HTML', 'text/html', 'html htm shtml jhtml', 'HTML-Dokumentstruktur erkannt.');
    // XML declaration/comments can precede the root.
    const xmlRoot = trim.replace(/^<\?xml[\s\S]*?\?>\s*/i, '').replace(/^(?:<!--[\s\S]*?-->\s*)+/, '').replace(/^<!DOCTYPE[^>]*>\s*/i, '');
    const root = xmlRoot.match(/^<([\w:.-]+)(?:\s|\/?>)/);
    if (root) {
        const r = root[1].toLowerCase().split(':').pop();
        const xmlFormats = {
            svg: ['SVG', 'image/svg+xml', 'svg'],
            plist: ['Apple XML Plist', 'application/xml', 'plist'],
            rss: ['RSS Feed', 'application/rss+xml', 'rss xml'],
            feed: ['Atom Feed', 'application/atom+xml', 'atom xml'],
            gpx: ['GPX', 'application/gpx+xml', 'gpx'],
            kml: ['KML', 'application/vnd.google-earth.kml+xml', 'kml'],
            schema: ['XML Schema', 'application/xml', 'xsd'],
            stylesheet: ['XSLT', 'application/xslt+xml', 'xsl xslt'],
            collada: ['Collada', 'model/vnd.collada+xml', 'dae'],
            html: ['XHTML', 'application/xhtml+xml', 'xhtml xht html htm']
        };
        if (xmlFormats[r]) return hit(...xmlFormats[r], 'XML-Wurzelelement erkannt: ' + root[1]);
        if (/^<\?xml\b/i.test(trim) || hint.text?.name === 'XML' || (!hint.text && new RegExp('</' + root[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*>', 'i').test(text))) return hit('XML', 'application/xml', 'xml xsd xsl xslt xaml wsdl pom iml', 'XML-artige Dokumentstruktur erkannt.', 'Inhalt')
    }
    if (probe.complete && trim) {
        const records = lines.filter(x => x.trim());
        if ((ext === 'jsonl' || ext === 'ndjson' || records.length >= 2) && records.length > 0 && (ext === 'jsonl' || ext === 'ndjson' || records.every(line => line.trim().startsWith('{') || line.trim().startsWith('['))) && records.every(line => {
            try {
                JSON.parse(line);
                return true
            } catch {
                return false
            }
        })) return hit('JSON Lines', 'application/x-ndjson', 'jsonl ndjson', 'Jede nichtleere Zeile erfolgreich als JSON geparst.');
        try {
            const obj = JSON.parse(trim);
            if (obj !== null && typeof obj === 'object' || ext === 'json' || ext === 'webmanifest' || ext === 'gltf') {
                if (obj && typeof obj === 'object' && Array.isArray(obj.cells) && Number.isInteger(obj.nbformat)) return hit('Jupyter Notebook', 'application/x-ipynb+json', 'ipynb', 'JSON mit Notebook-Zellen und nbformat erkannt.');
                if (obj && typeof obj === 'object' && obj.asset?.version && ('scenes'in obj || 'nodes'in obj) && ext === 'gltf') return hit('glTF JSON', 'model/gltf+json', 'gltf', 'JSON erfolgreich geparst; glTF-Struktur erkannt.');
                if (ext === 'webmanifest') return hit('Web App Manifest', 'application/manifest+json', 'webmanifest json', 'JSON erfolgreich geparst.');
                return hit('JSON', 'application/json', 'json lock importmap', 'Gesamte Datei als JSON erfolgreich geparst.')
            }
        } catch {}
    }
    if (/^\s*Windows Registry Editor Version 5\.00|^REGEDIT4\b/i.test(trim)) return hit('Windows Registry Export', 'text/plain', 'reg', 'Registry-Exportkopf erkannt.');
    if (/^P[1-7](?:\s|$)/.test(trim) && hint.ext && ['pbm', 'pgm', 'ppm', 'pnm', 'pam'].includes(hint.ext)) return hit('Portable Anymap', 'image/x-portable-anymap', 'pbm pgm ppm pnm pam', 'PNM-Kopf und passende Dateiendung erkannt.');
    if (/^BEGIN:VCALENDAR\b/i.test(trim)) return hit('iCalendar', 'text/calendar', 'ics ical', 'BEGIN:VCALENDAR erkannt.');
    if (/^BEGIN:VCARD\b/i.test(trim)) return hit('vCard', 'text/vcard', 'vcf vcard', 'BEGIN:VCARD erkannt.');
    if (/^WEBVTT(?:\s|$)/.test(trim)) return hit('WebVTT', 'text/vtt', 'vtt', 'WEBVTT-Kopf erkannt.');
    if (/^-----BEGIN PGP (?:MESSAGE|PUBLIC KEY BLOCK|PRIVATE KEY BLOCK|SIGNATURE)-----/.test(trim)) return hit('ASCII-Armored OpenPGP', 'application/pgp-encrypted', 'asc pgp', 'OpenPGP-Armor-Kopf erkannt.');
    if (/^-----BEGIN [A-Z0-9 ]+-----/.test(trim)) return hit('PEM-Zertifikat / Schlüssel', 'application/x-pem-file', 'pem crt key csr cer', 'PEM-Blockkopf erkannt.');
    if (/^#EXTM3U\b/.test(trim)) return hit('M3U-Playlist', 'audio/x-mpegurl', 'm3u m3u8', 'EXTM3U-Kopf erkannt.');
    if (/^\d+\s*\r?\n\d{2}:\d{2}:\d{2},\d{3}\s+-->\s+\d{2}:\d{2}:\d{2},\d{3}/.test(trim)) return hit('SubRip', 'application/x-subrip', 'srt', 'Untertitel-Zeitstempel erkannt.');
    if (/^diff --git\s|^Index: .+\n={4,}/.test(trim) || /^--- .+\r?\n\+\+\+ /m.test(text)) return hit('Diff / Patch', 'text/x-diff', 'diff patch', 'Typische Diff-Kopfzeilen erkannt.');
    if (/^#![^\r\n]+/.test(first)) {
        const shebang = first.slice(2).trim().toLowerCase(),
        types = [
            [/\bpython\d*(?:\.\d+)?\b/, 'Python'],
            [/\bnode(?:js)?\b|\bdeno\b|\bbun\b/, 'JavaScript'],
            [/\b(?:bash|zsh|fish|ksh|csh|sh)\b/, 'Shell-Skript'],
            [/\bruby\b/, 'Ruby'],
            [/\bperl\b/, 'Perl'],
            [/\blua\b/, 'Lua'],
            [/\bjulia\b/, 'Julia'],
            [/\bphp\b/, 'PHP'],
            [/\bpwsh\b/, 'PowerShell'],
            [/\brscript\b/, 'R']
        ];
        for (const [re, type] of types) if (re.test(shebang)) {
            const t = textTypes.find(x => x.name === type);
            if (t) return hit(t.name, t.mime, t.ext, 'Interpreter aus Shebang: ' + first, 'Inhalt')
        }
    }
    if (/^<\?php(?:\s|$)/i.test(trim)) return hit('PHP', 'application/x-httpd-php', 'php php3 php4 php5 phtml', 'PHP-Startmarkierung erkannt.');
    // A text extension is stronger evidence than ambiguous source-code syntax.
    if (hint.text) {
        const t = hint.text;
        let note = 'Textinhalt erkannt; genaue Sprache/Format anhand ' + (hint.exact ? 'des Dateinamens': 'der Dateiendung') + ' zugeordnet.';
        if (t.name === 'JSON' && probe.complete) note = 'Dateiendung weist auf JSON hin, Inhalt ließ sich nicht als vollständiges JSON parsen.';
        return hit(t.name, t.mime, t.ext, note, hint.exact ? 'Dateiname': 'Text + Dateiendung')
    }
    if (/^\s*\{\s*"[^"\r\n]+"\s*:/.test(trim) || /^\s*\[\s*\{\s*"[^"\r\n]+"\s*:/.test(trim)) return hit('Mögliches JSON', 'application/json', 'json', 'JSON-artige Struktur; nur ein Ausschnitt oder kein gültiges vollständiges JSON.', 'Heuristik');
    if (/^FROM\s+\S+/m.test(text) && /^(?:RUN|COPY|WORKDIR|ENTRYPOINT|CMD|ENV)\s+/m.test(text)) return h('Dockerfile');
    if (/^\s*(?:from\s+[\w.]+\s+import\s+|import\s+[\w.]+\s*$|def\s+\w+\s*\([^)]*\)\s*:|class\s+\w+(?:\([^)]*\))?\s*:)/m.test(text) && /\b(?:def|print|import)\b/.test(text)) return h('Python');
    if (/^\s*package\s+[\w.]+\s*;/m.test(text) && /\b(?:public|private|protected)\s+(?:class|interface|enum)\s+\w+/.test(text)) return h('Java');
    if (/^\s*#include\s*[<"][^>"]+[>"]/m.test(text) && /\b(?:int|void)\s+\w+\s*\(/.test(text)) return h(/\bstd::|#include\s*<iostream>/.test(text) ? 'C++': 'C');
    if (/^\s*package\s+\w+\s*$/m.test(text) && /\bfunc\s+\w+\s*\(/.test(text)) return h('Go');
    if (/^\s*(?:pub\s+)?fn\s+\w+\s*\(/m.test(text) && /\b(?:let\s+mut|println!|use\s+std::|->)\b|println!/.test(text)) return h('Rust');
    if (/^\s*(?:export\s+)?(?:async\s+)?function\s+\w+\s*\(/m.test(text) || /^\s*(?:const|let)\s+\w+\s*=.+[;}]\s*$/m.test(text)) return h('JavaScript');
    if (/^\s*(?:SELECT\b.*\bFROM\b|CREATE\s+TABLE\b|INSERT\s+INTO\b|ALTER\s+TABLE\b|DROP\s+TABLE\b)/im.test(text)) return h('SQL');
    if (/^\s*\\(?:documentclass|begin\{document\})/m.test(text)) return h('LaTeX');
    if (/^\s*\[.+\]\s*$/m.test(text) && /^\s*[\w.-]+\s*=\s*[^=]/m.test(text)) return h('INI / Konfiguration');
    if (/^\s*---\s*$/m.test(text) && /^\s*[\w.-]+\s*:\s+\S/m.test(text)) return h('YAML');
    if (/^#{1,6}\s+\S/m.test(text) && (/\[[^\]]+\]\([^)]+\)/.test(text) || /^\s*(?:[-*+]\s+|\d+\.\s+|```)/m.test(text) || /^#{1,6}\s+\S[\s\S]*\n\n\S/m.test(text))) return h('Markdown');
    if (/^\s*(?:[.#][\w-]+|:root|body|html)\s*\{[^}]*[\w-]+\s*:[^}]+\}/m.test(text)) return h('CSS');
    const rows = lines.filter(x => x.trim()).slice(0, 12);
    if (rows.length >= 3) {
        for (const sep of ['\t', ',', ';']) {
            const fieldCount = line => {
                let count = 1,
                quoted = false;
                for (let i = 0; i < line.length; i++) {
                    if (line[i] === '"') {
                        if (quoted && line[i + 1] === '"') i++;
                        else quoted = !quoted
                    } else if (!quoted && line[i] === sep) count++
                }
                return quoted ? 0: count
            };
            const counts = rows.map(fieldCount);
            if (counts[0] >= 2 && counts.every(n => n === counts[0])) return hit(sep === '\t' ? 'TSV': 'CSV / getrennte Tabelle', sep === '\t' ? 'text/tab-separated-values': 'text/csv', sep === '\t' ? 'tsv tab': 'csv', 'Mehrere Zeilen mit gleicher Spaltenzahl und ' + (sep === '\t' ? 'Tabulator': sep) + ' als Trennzeichen.', 'Heuristik')
        }
    }
    return hit(probe.encoding.startsWith('UTF-8') ? 'UTF-8-Text': 'Textdatei', 'text/plain', [], probe.uncertain ? 'Textstruktur erkannt; Zeichenkodierung ist eine Vermutung.': 'Textstruktur und Zeichenkodierung erkannt. Kein spezieller Syntax-Treffer.', 'Text erkannt');
}

function detect(a, file = {}) {
    const hint = filenameHint(file),
    v = viewOf(a),
    complete = file.size == null || file.size <= a.length;
    const explicit = (name, mime, ext, magic, note = 'Bekannte Signatur erkannt. Keine vollständige Formatvalidierung.') => result(name, mime, ext, 'Signatur', magic, note, '–', categoryOf(mime, name));
    if (!a.length) return result('Leer', '–', [], 'Keine Signatur', '–', 'Die Datei enthält keine Bytes.');
    // container and variant-specific signatures before generic matches
    if (str(a, 0, 'RIFF') || str(a, 0, 'RIFX') || str(a, 0, 'RF64')) {
        for (const [tag, name, mime, ext] of [
            ['WEBP', 'WebP', 'image/webp', 'webp'],
            ['WAVE', 'WAV', 'audio/wav', 'wav wave'],
            ['AVI ', 'AVI', 'video/x-msvideo', 'avi'],
            ['ACON', 'Animierter Cursor', 'application/x-navi-animation', 'ani']
        ]) if (str(a, 8, tag)) return explicit(name, mime, ext, 'RIFF … ' + tag);
        return explicit('RIFF-Container', 'application/octet-stream', [], 'RIFF')
    }
    if (str(a, 0, 'FORM')) {
        if (str(a, 8, 'AIFF') || str(a, 8, 'AIFC')) return explicit('AIFF', 'audio/aiff', 'aif aiff aifc', 'FORM … AIFF');
        if (str(a, 8, 'ILBM')) return explicit('IFF Bitmap', 'image/x-ilbm', 'iff ilbm lbm', 'FORM … ILBM')
    }
    if (a.length >= 16 && str(a, 4, 'ftyp')) {
        const brands = [];
        for (let i = 8; i + 4 <= Math.min(a.length, v.getUint32(0) || 32, 256); i += 4) if (i !== 12) brands.push(String.fromCharCode(...a.subarray(i, i + 4)));
        const b = brands[0] || '',
        any = arr => arr.some(x => brands.includes(x));
        let [name, mime, ext] = ['ISO-BMFF-Container', 'application/mp4', 'mp4 m4a m4v mov qt heif heic avif 3gp 3g2 cr3'];
        if (any(['avif', 'avis']))[name, mime, ext] = ['AVIF', 'image/avif', 'avif'];
        else if (any(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis']))[name, mime, ext] = ['HEIC', 'image/heic', 'heic heif hif'];
        else if (any(['mif1', 'msf1']))[name, mime, ext] = ['HEIF', 'image/heif', 'heif heic hif'];
        else if (any(['crx ', 'cr3 ']))[name, mime, ext] = ['Canon CR3 RAW', 'image/x-canon-cr3', 'cr3'];
        else if (b === 'qt  ')[name, mime, ext] = ['QuickTime MOV', 'video/quicktime', 'mov qt'];
        else if (b === 'M4A ' || b === 'M4B ' || b === 'M4P ')[name, mime, ext] = ['MPEG-4 Audio', 'audio/mp4', 'm4a m4b m4p'];
        else if (/^3g[pe2]/i.test(b))[name, mime, ext] = ['3GPP', 'video/3gpp', '3gp 3g2'];
        else if (any(['isom', 'mp41', 'mp42', 'avc1', 'dash', 'M4V ']))[name, mime, ext] = ['MPEG-4 / MP4-Container', 'video/mp4', 'mp4 m4v m4a m4b'];
        return explicit(name, mime, ext, 'ftyp @ 0x04 · ' + brands.join(', '), 'Container-Marken gelesen, keine Codec- oder vollständige Containerprüfung.')
    }
    if (str(a, 0, 'OggS')) {
        const p = 27 + (a[26] || 0);
        if (str(a, p, 'OpusHead')) return explicit('Ogg Opus', 'audio/opus', 'opus ogg oga', 'OggS … OpusHead');
        if (prefix(a, p, [1, 118, 111, 114, 98, 105, 115])) return explicit('Ogg Vorbis', 'audio/ogg', 'ogg oga', 'OggS … vorbis');
        if (prefix(a, p, [128, 116, 104, 101, 111, 114, 97])) return explicit('Ogg Theora', 'video/ogg', 'ogv ogg', 'OggS … theora');
        return explicit('Ogg-Container', 'application/ogg', 'ogg oga ogv opus', 'OggS')
    }
    if (prefix(a, 0, [26, 69, 223, 163])) {
        const head = new TextDecoder('windows-1252').decode(a.subarray(0, 256));
        return head.includes('webm') ? explicit('WebM', 'video/webm', 'webm', 'EBML · webm'): explicit('Matroska / EBML', 'video/x-matroska', 'mkv mka mks webm', '1A 45 DF A3')
    }
    if (str(a, 0, 'MZ')) {
        if (a.length >= 64) {
            const off = v.getUint32(60, true);
            if (off >= 64 && off + 4 <= a.length && str(a, off, 'PE\0\0')) return explicit('Windows PE', 'application/vnd.microsoft.portable-executable', 'exe dll sys scr ocx cpl efi', 'MZ · PE @ 0x' + hex(off))
        }
        return explicit('DOS MZ / mögliche PE-Datei', 'application/x-msdownload', 'exe dll sys scr ocx cpl', 'MZ', 'DOS-Kopf erkannt; PE-Kopf noch nicht bestätigt.')
    }
    if (prefix(a, 0, [202, 254, 186, 190]) && a.length >= 8) {
        const major = v.getUint16(6),
        fatCount = v.getUint32(4);
        if (major >= 45 && major <= 100) return explicit('Java Class', 'application/java-vm', 'class', 'CA FE BA BE · Version ' + major);
        if (fatCount > 0 && fatCount <= 128) return explicit('Mach-O Universal', 'application/x-mach-binary', 'dylib o bin', 'CA FE BA BE · ' + fatCount + ' Architekturen');
        return explicit('CAFEBABE-Container', 'application/octet-stream', [], 'CA FE BA BE', 'Signatur wird von Java-Class und Mach-O verwendet; Variante nicht eindeutig.')
    }
    if (str(a, 0, 'BM') && a.length >= 26 && [12, 16, 40, 52, 56, 64, 108, 124].includes(v.getUint32(14, true))) return explicit('BMP', 'image/bmp', 'bmp dib', '42 4D');
    if (prefix(a, 0, [0, 1, 0, 0]) && a.length >= 12 && v.getUint16(4) > 0 && v.getUint16(4) < 4096 && 12 + v.getUint16(4) * 16 <= (file.size ?? a.length)) return explicit('TrueType', 'font/ttf', 'ttf', '00 01 00 00');
    if (prefix(a, 0, [255, 10]) && hint.ext === 'jxl') return explicit('JPEG XL (Codestream)', 'image/jxl', 'jxl', 'FF 0A', 'Kurze Signatur mit passender Dateiendung.');
    if (a.length >= 377 && a[0] === 71 && a[188] === 71 && a[376] === 71) return explicit('MPEG Transport Stream', 'video/mp2t', 'ts mts m2ts', '47 · 47 · 47 (188-Byte-Pakete)');
    if (a.length >= 389 && a[4] === 71 && a[196] === 71 && a[388] === 71) return explicit('MPEG M2TS', 'video/mp2t', 'm2ts mts ts', '47-Sync (192-Byte-Pakete)');
    if (a.length >= 4 && a[0] === 255 && (a[1] & 224) === 224) {
        const frame = (o) => {
            if (o + 4 > a.length || a[o] !== 255 || (a[o + 1] & 224) !== 224) return 0;
            const ver = (a[o + 1] >> 3) & 3,
            layer = (a[o + 1] >> 1) & 3,
            idx = a[o + 2] >> 4,
            sr = (a[o + 2] >> 2) & 3;
            if (ver === 1 || layer === 0 || idx === 0 || idx === 15 || sr === 3) return 0;
            const rates = ver === 3 ? [44100, 48000, 32000]: ver === 2 ? [22050, 24000, 16000]: [11025, 12000, 8000];
            const bit = layer === 1 ? (ver === 3 ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160])[idx]: layer === 2 ? (ver === 3 ? [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384]: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160])[idx]:(ver === 3 ? [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448]: [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256])[idx];
            const pad = (a[o + 2] >> 1) & 1;
            return layer === 3 ? (Math.floor(12 * bit * 1000 / rates[sr]) + pad) * 4: Math.floor((layer === 1 && ver !== 3 ? 72: 144) * bit * 1000 / rates[sr]) + pad
        };
        const n = frame(0);
        if (n > 0 && n + 4 <= a.length && frame(n) > 0) return explicit('MPEG Audio', 'audio/mpeg', 'mp3 mp2 mp1', 'MPEG-Audio-Frames', 'Zwei aufeinanderfolgende gültig aussehende Frame-Header erkannt.');
        if (a.length >= 7 && (a[1] & 246) === 240) {
            const frameLen = ((a[3] & 3) << 11) | (a[4] << 3) | (a[5] >> 5);
            if (frameLen >= 7 && frameLen + 7 <= a.length && a[frameLen] === 255 && (a[frameLen + 1] & 246) === 240) return explicit('AAC (ADTS)', 'audio/aac', 'aac adts', 'ADTS-Frame-Sync', 'Zwei aufeinanderfolgende ADTS-Header erkannt.')
        }
    }
    if (a.length >= 128 && str(a, 0, 'MATLAB 5.0 MAT-file')) return explicit('MATLAB MAT', 'application/x-matlab-data', 'mat', 'MATLAB 5.0 MAT-file');
    if (a.length >= 4 && a[0] === 80 && a[1] >= 49 && a[1] <= 55 && [9, 10, 13, 32].includes(a[2]) && /[0-9#]/.test(String.fromCharCode(a[3]))) return explicit('Portable Anymap', 'image/x-portable-anymap', 'pbm pgm ppm pnm pam', 'P' + String.fromCharCode(a[1]));
    if (a.length >= 84 && hint.ext === 'stl' && 84 + v.getUint32(80, true) * 50 === (file.size ?? a.length)) return result('STL (binär)', 'model/stl', 'stl', 'Struktur', '–', 'Dreiecksanzahl und Dateigröße passen zur binären STL-Struktur.');
    for (const t of signatureTable) {
        const ok = typeof t.pattern === 'string' ? str(a, t.offset, t.pattern): prefix(a, t.offset, t.pattern);
        if (ok) {
            // Avoid confusing ordinary text or random data with especially short magic.
            if (t.name === 'ICO' || t.name === 'CUR') {
                if (a.length < 6 || v.getUint16(4, true) === 0) continue
            }
            if (t.name === 'ORC' && a.length < 8) continue;
            if (t.name === 'CPIO' && a.length < 26) continue;
            if (t.name === 'ELF' && (a.length < 16 || ![1, 2].includes(a[4]) || ![1, 2].includes(a[5]))) continue;
            const r = signatureResult(t);
            r.category = categoryOf(r.mime, r.name);
            return r
        }
    }
    const probe = textProbe(a, complete, hint);
    if (probe) {
        let r = contentText(probe, hint);
        if (r.kind === 'Text erkannt' && !hint.text && file.type && file.type !== 'text/plain') {
            const found = textTypes.find(t => t.mime === file.type);
            if (found) r = result(found.name, found.mime, found.ext, 'Text + Browser-MIME', '–', 'Textinhalt erkannt; genaue Zuordnung anhand des vom Browser übermittelten MIME-Typs.', probe.encoding, categoryOf(found.mime, found.name))
        }
        r.decoder = probe.decoder;
        if (probe.bom) r.magic = bytesHex(a.subarray(0, probe.bom)) + ' @ 0x00 (BOM)';
        return r
    }
    if (hint.binary) {
        const t = hint.binary;
        return result(t.name, t.mime, t.ext, 'Dateiendung (unbestätigt)', '–', 'Dateiendung deutet auf dieses Format hin; keine passende eindeutige Signatur gefunden.', '–', categoryOf(t.mime, t.name))
    }
    if (hint.text) {
        const t = hint.text;
        return result(t.name, t.mime, t.ext, 'Dateiendung (unbestätigt)', '–', 'Dateiname deutet auf dieses Textformat hin; der Dateiinhalt ließ sich nicht zuverlässig als Text dekodieren.', 'Unbekannt', categoryOf(t.mime, t.name))
    }
    const mime = file.type || '';
    if (mime && mime !== 'application/octet-stream' && mime !== 'text/plain') return result(mime, mime, hint.ext ? [hint.ext]: [], 'Browser-MIME (unbestätigt)', '–', 'Vom Browser gemeldeter MIME-Typ, nicht durch Dateiinhalte bestätigt.');
    return result('Unbekannt / Binär', '–', [], 'Keine Signatur', '–', 'Keine bekannte Signatur und kein zuverlässig lesbarer Text erkannt.');
}
