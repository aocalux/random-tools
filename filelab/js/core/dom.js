'use strict';

// DOM helpers, notifications, clipboard and modal dialogs.

function setMeta(id, items) {
    const el = $(id);
    el.replaceChildren();
    for (const [k, v] of items) {
        const dt = document.createElement('dt'),
        dd = document.createElement('dd');
        dt.textContent = k;
        dd.textContent = v;
        el.append(dt, dd)
    }
}

let toastTimer;
let lastToast;

function notify(msg) {
    const host = activeUiDocument();
    const toast = host === document ? $('toast') : host.getElementById('hexPopupToast') || $('toast');
    if (lastToast) lastToast.hidden = true;
    lastToast = toast;
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.hidden = true, 2400);
}

async function copy(text) {
    const host = activeUiDocument();
    const nav = host.defaultView?.navigator || navigator;
    try {
        await nav.clipboard.writeText(text)
    } catch {
        const t = host.createElement('textarea');
        t.value = text;
        t.style.position = 'fixed';
        t.style.opacity = '0';
        host.body.append(t);
        t.select();
        const ok = host.execCommand('copy');
        t.remove();
        if (!ok) {
            notify(tr('Kopieren nicht verfügbar.'));
            return
        }
    }
    notify(tr('Kopiert'))
}

function editorDialog(title, fields, onOK, button = 'OK') {
    const dlg = $('editorDialog');
    const host = activeUiDocument();
    if (dlg.ownerDocument && dlg.ownerDocument !== host) host.body.append(dlg);
    const body = $('dialogFields');
    $('dialogTitle').textContent = title;
    $('dialogError').textContent = '';
    $('dialogConfirm').textContent = button;
    body.replaceChildren();
    const inputs = {};
    for (const f of fields) {
        const label = host.createElement('label');
        label.textContent = f.label;
        const input = host.createElement(f.type === 'textarea' ? 'textarea': f.type === 'select' ? 'select': 'input');
        if (f.type === 'select') {
            for (const [v, t] of f.options) {
                const opt = host.createElement('option');
                opt.value = v;
                opt.textContent = t;
                input.append(opt)
            }
        }
        input.value = f.value ?? '';
        if (f.placeholder) input.placeholder = f.placeholder;
        label.append(input);
        body.append(label);
        inputs[f.id] = input
    }
    dlg.hidden = false;
    const close = () => {
        dlg.hidden = true;
        $('dialogConfirm').disabled = false;
        if (isHexEditorVisible() && $('hexViewport').ownerDocument === host) $('hexViewport').focus({preventScroll: true})
    };
    $('dialogCancel').onclick = close;
    $('dialogConfirm').onclick = async() => {
        try {
            $('dialogConfirm').disabled = true;
            await onOK(Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, v.value])));
            close()
        } catch (e) {
            $('dialogError').textContent = e.message;
            $('dialogConfirm').disabled = false
        }
    };
    dlg.onkeydown = e => {
        if (e.key === 'Escape') {
            e.preventDefault();
            close()
        } else if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') {
            e.preventDefault();
            $('dialogConfirm').click()
        }
    };
    Object.values(inputs)[0]?.focus();
    if (!fields.length) $('dialogConfirm').focus()
}
