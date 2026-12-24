// localMonitor.js - Clean Loading UI, PS4 JB status indicator, and optional PC LAN logging (ES5-safe)
(function () {
    if (window.__wkLocalMonitorInstalled) return;
    window.__wkLocalMonitorInstalled = true;

    var logs = [];
    var maxLogs = 350;
    var lastProgress = 0;
    var isFailed = false;
    var isSuccess = false;
    var needsReboot = false;
    var detailsVisible = false;
    var lastConsoleLen = 0;
    var activePayloadLabel = '';
    var pageName = (window.location.pathname || '/').split('/').pop() || 'index.html';
    var isLocalHost = /^(127\.|192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)/.test(window.location.hostname) || window.location.hostname === 'localhost';
    var isHttpsPage = window.location.protocol === 'https:';

    function getActivePayloadLabel() {
        var path = '';
        var flavor = '';
        var ghVer = '';
        try { path = sessionStorage.getItem('payload_path') || ''; } catch (e) { }
        try {
            flavor = (typeof user !== 'undefined' && user.currentJbFlavor)
                ? String(user.currentJbFlavor)
                : (localStorage.getItem('jailbreakFlavor') || '');
        } catch (e) { }
        try { ghVer = localStorage.getItem('GHVer') || ''; } catch (e) { }

        if (path) {
            var low = path.toLowerCase();
            if (low.indexOf('stinjector') !== -1) return 'ST Injector';
            if (low.indexOf('ps4hen') !== -1) return 'PS4HEN';
            if (low.indexOf('nexhen') !== -1) return 'nexHEN';
            if (low.indexOf('goldhen') !== -1) {
                var m = path.match(/goldhen_([^/]+)\.bin/i);
                return m ? ('GoldHEN ' + m[1]) : 'GoldHEN';
            }
            var base = path.split('/').pop().split('?')[0];
            if (base) return base;
        }
        if (activePayloadLabel) return activePayloadLabel;
        if (flavor === 'STInjector') return 'ST Injector';
        if (flavor === 'PS4HEN') return 'PS4HEN';
        if (flavor === 'nexHEN') return 'nexHEN';
        if (flavor === 'GoldHEN' || !flavor) {
            var cleanVer = ghVer ? ghVer.replace(/^GH/i, '') : 'v2.4b19.3';
            return 'GoldHEN ' + cleanVer;
        }
        return flavor;
    }

    function isAr() {
        try { return (localStorage.getItem('language') || '') === 'ar'; } catch (e) { return false; }
    }

    function tr(en, ar) {
        return isAr() ? ar : en;
    }

    function pad2(n) { return n < 10 ? '0' + n : '' + n; }
    function nowTime() {
        var d = new Date();
        return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
    }

    function detectFw() {
        try {
            if (typeof getPs4FwVersion === 'function') return String(getPs4FwVersion());
        } catch (e) { }
        var m = navigator.userAgent.match(/PlayStation 4\/([0-9.]+)/i);
        return m ? m[1] : 'PC';
    }

    function sendToServer(level, source, message) {
        if (!isLocalHost) return;
        try {
            var xhr = new XMLHttpRequest();
            xhr.open('POST', '/api/log', true);
            xhr.setRequestHeader('Content-Type', 'application/json');
            xhr.timeout = 2000;
            xhr.send(JSON.stringify({
                level: level,
                source: source,
                message: message,
                page: pageName,
                fw: detectFw()
            }));
        } catch (e) { }
    }

    function isRebootRequiredText(t) {
        return /^reboot-required\b/m.test(t) ||
            t.indexOf('freed but not reclaimed') !== -1 ||
            t.indexOf('double free achieved -- reboot') !== -1 ||
            t.indexOf('kernelview live -- reboot') !== -1 ||
            t.indexOf('two aliased pairs are live') !== -1 ||
            t.indexOf('power the console off') !== -1;
    }

    function levelFromColor(color, text) {
        var c = (color || '').toLowerCase();
        var t = (text || '').toLowerCase();
        if (c.indexOf('red') !== -1 || c.indexOf('f87171') !== -1) {
            // Treat "please restart console" from legacy catch handlers as retryable warn unless kernel corruption happened
            if (t.indexOf('please restart console') !== -1 && !isRebootRequiredText(t)) {
                return 'warn';
            }
            return 'error';
        }
        // Only treat explicit fatal error lines as errors, never diagnostic counters like "fail=0" or "failed":[]
        if (/^(?:stage-threw|step4d-failed|kpatch-threw|payload-threw|threw)\b/m.test(t) ||
            t.indexOf('failed -- see log') !== -1 ||
            t.indexOf('no offsets for this firmware') !== -1 ||
            t.indexOf('no exploit for') !== -1 ||
            isRebootRequiredText(t)) {
            return 'error';
        }
        if (c.indexOf('orange') !== -1 || c.indexOf('yellow') !== -1 || t.indexOf('auto-retry') !== -1) {
            return 'warn';
        }
        if (c.indexOf('green') !== -1 || c.indexOf('4ade80') !== -1 || t.indexOf('jailbreak successful') !== -1 || t.indexOf('payload-running') !== -1 || t.indexOf('jb-done') !== -1) {
            return 'ok';
        }
        return 'info';
    }

    function recordLog(level, source, message) {
        var text = String(message == null ? '' : message).replace(/\s+$/, '');
        if (!text) return;
        var entry = { time: nowTime(), level: level || 'info', source: source || 'wk', message: text };
        logs.push(entry);
        if (logs.length > maxLogs) logs.shift();
        sendToServer(entry.level, entry.source, entry.message);
        updateStageFromText(text, level);
    }

    // ---- Styles (Obsidian Black x Gold ST Injector Theme) ----
    var style = document.createElement('style');
    style.textContent = [
        'body{background:radial-gradient(circle at 50% 14%,#1d1504 0%,#090b10 54%,#040508 100%) !important;color:#f8fafc !important;}',
        '#initial-screen{background:transparent !important;}',
        '#exploit-main-screen{background:transparent !important;}',
        '#ps-logo{fill:#ffd000 !important;}',
        '#ps-logo-container{background:rgba(255,208,0,0.08) !important;box-shadow:0 0 42px rgba(255,208,0,0.22),inset 0 0 22px rgba(245,158,11,0.12);border:1.5px solid rgba(255,208,0,0.42);}',
        '#ps-logo-container:hover{box-shadow:0 0 58px rgba(255,208,0,0.42),inset 0 0 26px rgba(245,158,11,0.22);border-color:#ffd000;}',
        '#choosejb-initial,#exploit-status-panel,#payloadsSection,#settings-popup > div,#about-popup > div{background:rgba(12,15,22,0.88) !important;border:1px solid rgba(255,208,0,0.28) !important;box-shadow:0 18px 44px rgba(0,0,0,0.58);border-radius:16px !important;}',
        '#exploitRun{background:#eab308 !important;color:#0a0c10 !important;font-weight:800 !important;border:1px solid #fde047 !important;box-shadow:0 6px 20px rgba(255,208,0,0.28);}',
        '#exploitRun:hover{background:#facc15 !important;}',
        '#wk-gh-badge{border-color:rgba(255,208,0,0.45) !important;background:linear-gradient(135deg,rgba(26,20,6,0.94),rgba(11,13,18,0.96)) !important;color:#ffd000 !important;box-shadow:0 8px 24px rgba(0,0,0,0.45) !important;}',
        'input[type="radio"]:checked{background:#ffd000 !important;border-color:#ffd000 !important;}',
        '::-webkit-scrollbar-thumb{background:#d97706 !important;}',
        '#wk-mon-bar{position:fixed;top:16px;right:16px;z-index:99990;display:flex;align-items:center;gap:8px;font-family:system-ui,-apple-system,Segoe UI,sans-serif;direction:ltr;}',
        '.wk-pill{display:inline-flex;align-items:center;gap:7px;padding:7px 14px;border-radius:999px;font-size:12px;font-weight:700;border:1px solid rgba(255,208,0,0.32);background:rgba(12,15,22,0.92);color:#fef3c7;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,0.45);transition:background .2s,border-color .2s;}',
        '.wk-pill:hover{background:#181d29;border-color:rgba(255,208,0,0.65);}',
        '.wk-dot{width:8px;height:8px;border-radius:50%;display:inline-block;background:#eab308;}',
        '.wk-pill.wk-ok{border-color:#166534;background:rgba(5,46,22,0.92);color:#86efac;}',
        '.wk-pill.wk-ok .wk-dot{background:#22c55e;box-shadow:0 0 8px #22c55e;}',
        '.wk-pill.wk-no{border-color:rgba(255,208,0,0.42);background:rgba(13,16,24,0.92);color:#fde68a;}',
        '.wk-pill.wk-no .wk-dot{background:#ffd000;box-shadow:0 0 8px rgba(255,208,0,0.6);}',
        '.wk-pill.wk-err{border-color:#7f1d1d;background:rgba(69,10,10,0.92);color:#fca5a5;}',
        '.wk-pill.wk-err .wk-dot{background:#ef4444;}',

        /* Clean Loading Card inside Exploit Panel */
        '#wk-loader-wrap{display:none;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:34px 22px;margin:8px auto;width:100%;max-width:520px;flex:1 1 auto;}',
        '#wk-loader-wrap.active{display:flex;}',
        '.wk-brand-tag{display:inline-flex;align-items:center;gap:6px;padding:4px 12px;border-radius:999px;background:rgba(255,208,0,0.12);border:1px solid rgba(255,208,0,0.35);color:#ffd000;font-size:11px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;margin-bottom:14px;}',
        '.wk-ring-box{position:relative;width:108px;height:108px;margin-bottom:20px;display:flex;align-items:center;justify-content:center;}',
        '.wk-ring-outer{position:absolute;inset:0;border-radius:50%;border:4px solid rgba(255,208,0,0.16);border-top-color:#ffd000;border-right-color:#fde047;-webkit-animation:wkSpin 1.05s linear infinite;animation:wkSpin 1.05s linear infinite;}',
        '.wk-ring-inner{position:absolute;inset:12px;border-radius:50%;border:3px solid rgba(245,158,11,0.14);border-bottom-color:#f59e0b;-webkit-animation:wkSpinRev 1.5s linear infinite;animation:wkSpinRev 1.5s linear infinite;}',
        '.wk-ring-box.ok .wk-ring-outer,.wk-ring-box.ok .wk-ring-inner{border-color:#22c55e;-webkit-animation:none;animation:none;box-shadow:0 0 28px rgba(34,197,94,0.35);}',
        '.wk-ring-box.fail .wk-ring-outer,.wk-ring-box.fail .wk-ring-inner{border-color:#ef4444;-webkit-animation:none;animation:none;box-shadow:0 0 28px rgba(239,68,68,0.35);}',
        '.wk-ring-center{width:48px;height:48px;display:flex;align-items:center;justify-content:center;color:#ffd000;}',
        '.wk-ring-box.ok .wk-ring-center{color:#4ade80;}',
        '.wk-ring-box.fail .wk-ring-center{color:#f87171;}',
        '@-webkit-keyframes wkSpin{from{-webkit-transform:rotate(0deg)}to{-webkit-transform:rotate(360deg)}}',
        '@keyframes wkSpin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}',
        '@-webkit-keyframes wkSpinRev{from{-webkit-transform:rotate(360deg)}to{-webkit-transform:rotate(0deg)}}',
        '@keyframes wkSpinRev{from{transform:rotate(360deg)}to{transform:rotate(0deg)}}',
        '#wk-load-title{font-size:22px;font-weight:800;color:#fefce8;margin-bottom:8px;letter-spacing:-0.01em;}',
        '#wk-load-sub{font-size:14px;color:#cbd5e1;margin-bottom:20px;min-height:22px;}',
        '.wk-prog-track{width:100%;height:8px;border-radius:999px;background:rgba(20,24,33,0.95);overflow:hidden;border:1px solid rgba(255,208,0,0.24);}',
        '#wk-prog-fill{height:100%;width:10%;border-radius:999px;background:linear-gradient(90deg,#d97706,#ffd000,#fde047);transition:width .35s ease,background .35s ease;}',
        '#wk-prog-fill.ok{background:linear-gradient(90deg,#16a34a,#4ade80);}',
        '#wk-prog-fill.fail{background:linear-gradient(90deg,#dc2626,#f87171);}',
        '#wk-prog-meta{width:100%;display:flex;justify-content:space-between;align-items:center;margin-top:8px;font-size:12px;color:#d6d3d1;font-weight:600;}',
        '#wk-loader-actions{display:none;gap:10px;margin-top:20px;flex-wrap:wrap;justify-content:center;}',
        '#wk-loader-actions.visible{display:flex;}',
        '.wk-act-btn{padding:10px 20px;border-radius:10px;border:1px solid rgba(255,208,0,0.28);background:#141821;color:#f8fafc;font-size:13px;font-weight:700;cursor:pointer;}',
        '.wk-act-btn.primary{background:linear-gradient(135deg,#ca8a04,#ffd000);border-color:#fde047;color:#0a0c10;}',
        '.wk-act-btn:hover{opacity:0.92;}',
        '#wk-toggle-log{margin-top:16px;background:transparent;border:none;color:#94a3b8;font-size:11.5px;cursor:pointer;text-decoration:underline;padding:4px 8px;}',
        '#wk-toggle-log:hover{color:#fde68a;}',
        'body.wk-hide-raw #DebugConsole{display:none !important;}',
        'body.wk-hide-raw #state{display:none !important;}',
        'body.wk-hide-raw #successRate{display:none !important;}'
    ].join('');
    document.head.appendChild(style);

    // Default to clean mode (hide raw technical console)
    if (document.body) {
        document.body.classList.add('wk-hide-raw');
    }

    var bar = document.createElement('div');
    bar.id = 'wk-mon-bar';
    bar.innerHTML =
        '<button id="wk-status-pill" class="wk-pill wk-no" type="button" title="Check PS4 Jailbreak Status">' +
        '  <span class="wk-dot"></span><span id="wk-status-label">JB: Checking...</span>' +
        '</button>';

    var svgPs =
        '<svg width="34" height="34" viewBox="0 0 32 32" fill="currentColor">' +
        '<path d="M12.03 3v24.24l5.59 1.76V8.62c0-.92 0-1.59.64-1.34.88.25.96 1.17.96 2.09v8.14c3.27 1.68 5.83 0 5.83-4.36 0-4.45-1.52-6.46-5.91-8.05C16.82 4.26 14.42 3.5 12.03 3zm-1.1 17.78L3.49 23.45c-.96.34-1.92.84-2.8 1.51-1.2.84-.98 2.28 1.75 3.18 2.73.9 5.91 1.09 8.7.59v-2.85l-2.71.92c-1.04.34-2.08.42-3.12.17-.8-.25-.64-.76.32-1.18l5.52-2.01v-3z"/>' +
        '</svg>';
    var svgCheck =
        '<svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">' +
        '<polyline points="20 6 9 17 4 12"></polyline></svg>';
    var svgFail =
        '<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">' +
        '<circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>';

    var loaderWrap = document.createElement('div');
    loaderWrap.id = 'wk-loader-wrap';
    loaderWrap.innerHTML =
        '<div class="wk-brand-tag">★ ST INJECTOR</div>' +
        '<div id="wk-ring-box" class="wk-ring-box">' +
        '  <div class="wk-ring-outer"></div>' +
        '  <div class="wk-ring-inner"></div>' +
        '  <div id="wk-ring-center" class="wk-ring-center">' + svgPs + '</div>' +
        '</div>' +
        '<div id="wk-load-title">' + tr('Activating ' + getActivePayloadLabel() + '...', 'جاري تفعيل ' + getActivePayloadLabel() + '...') + '</div>' +
        '<div id="wk-load-sub">' + tr('Please wait, preparing ' + getActivePayloadLabel() + '...', 'برجاء الانتظار، جاري التجهيز...') + '</div>' +
        '<div class="wk-prog-track"><div id="wk-prog-fill"></div></div>' +
        '<div id="wk-prog-meta"><span id="wk-prog-stage">' + tr('Initializing', 'البداية') + '</span><span id="wk-prog-pct">10%</span></div>' +
        '<div id="wk-loader-actions">' +
        '  <button id="wk-btn-retry" class="wk-act-btn primary" type="button">' + tr('Try Again', 'حاول مرة تانية') + '</button>' +
        '  <button id="wk-btn-home" class="wk-act-btn" type="button">' + tr('Back', 'رجوع') + '</button>' +
        '</div>' +
        '<button id="wk-toggle-log" type="button">' + tr('Show technical details', 'عرض التفاصيل التقنية') + '</button>';

    function setLoadingProgress(pct, stageText, subText, mode) {
        // Lock terminal state so subsequent log updates never flip X <-> spinner,
        // while still allowing an actual success ('ok') to clear an earlier false fail.
        if (isSuccess && mode !== 'ok') return;
        if (isFailed && mode !== 'fail' && mode !== 'ok') return;

        var fill = document.getElementById('wk-prog-fill');
        var pctEl = document.getElementById('wk-prog-pct');
        var stageEl = document.getElementById('wk-prog-stage');
        var subEl = document.getElementById('wk-load-sub');
        var titleEl = document.getElementById('wk-load-title');
        var ringBox = document.getElementById('wk-ring-box');
        var ringCenter = document.getElementById('wk-ring-center');
        var actions = document.getElementById('wk-loader-actions');
        var btnRetry = document.getElementById('wk-btn-retry');

        if (mode === 'ok') {
            lastProgress = 100;
            isSuccess = true;
            isFailed = false;
            needsReboot = false;
        } else if (mode === 'fail') {
            isFailed = true;
        } else if (pct > lastProgress) {
            lastProgress = pct;
        }

        var shownPct = (mode === 'ok') ? 100 : (mode === 'fail' ? lastProgress : Math.max(lastProgress, pct));
        if (fill) {
            fill.style.width = shownPct + '%';
            fill.className = mode === 'ok' ? 'ok' : (mode === 'fail' ? 'fail' : '');
        }
        if (pctEl) pctEl.textContent = shownPct + '%';
        if (stageEl && stageText) stageEl.textContent = stageText;
        if (subEl && subText) subEl.textContent = subText;

        if (mode === 'ok') {
            if (titleEl) titleEl.textContent = tr('Jailbreak Activated!', 'تم التفعيل بنجاح!');
            if (ringBox) ringBox.className = 'wk-ring-box ok';
            if (ringCenter) ringCenter.innerHTML = svgCheck;
            if (btnRetry) btnRetry.style.display = 'none';
            if (actions) actions.className = 'visible';
        } else if (mode === 'fail') {
            if (titleEl) titleEl.textContent = needsReboot
                ? tr('Restart PS4 Required', 'اعمل Restart للبلايستيشن')
                : tr('Activation Failed', 'تعذر التفعيل');
            if (ringBox) ringBox.className = 'wk-ring-box fail';
            if (ringCenter) ringCenter.innerHTML = svgFail;
            if (btnRetry) btnRetry.style.display = needsReboot ? 'none' : '';
            if (actions) actions.className = 'visible';
        } else {
            if (titleEl) titleEl.textContent = tr('Activating Jailbreak...', 'جاري تفعيل الجيلبريك...');
            if (ringBox) ringBox.className = 'wk-ring-box';
        }
    }

    function updateStageFromText(raw, level) {
        if (!raw || isSuccess) return;
        var t = String(raw).toLowerCase();

        if (t.indexOf('already jailbroken') !== -1 || t.indexOf('jailbreak successful') !== -1 || t.indexOf('triggered!') !== -1 || t.indexOf('jb-done') !== -1 || t.indexOf('payload-running') !== -1 || t.indexOf('all done') !== -1) {
            var doneLabel = getActivePayloadLabel();
            setLoadingProgress(100, tr('Done', 'تم'), tr(doneLabel + ' active! Press the PS button to go Home.', doneLabel + ' شغّال! اضغط زرار PS للرجوع للشاشة الرئيسية.'), 'ok');
            return;
        }
        if (isFailed) return;
        if (isRebootRequiredText(t)) {
            needsReboot = true;
            setLoadingProgress(lastProgress || 40, tr('Restart Required', 'محتاج ريستارت'), tr('Turn off/Restart your PS4 completely and try again.', 'اعمل Restart كامل للبلايستيشن وجرّب من الأول.'), 'fail');
            return;
        }
        if (level === 'error' ||
            t.indexOf('no offsets for') !== -1 ||
            t.indexOf('no exploit for') !== -1 ||
            t.indexOf('failed -- see log') !== -1 ||
            t.indexOf('stage threw') !== -1 ||
            t.indexOf('auto-retry-giveup') !== -1 ||
            t.indexOf('gadget bytes did not match') !== -1 ||
            t.indexOf('pivot failed') !== -1 ||
            t.indexOf('a base looks wrong') !== -1) {
            var errHint = String(raw || '').replace(/\s+/g, ' ').trim();
            if (errHint.length > 90) errHint = errHint.slice(0, 90) + '...';
            setLoadingProgress(lastProgress || 35, tr('Stopped', 'توقف'), (errHint ? errHint : tr('Please try again.', 'حاول مرة تانية.')), 'fail');
            return;
        }
        if (t.indexOf('step 2/') !== -1 || t.indexOf('h4.go') !== -1 || t.indexOf('launch') !== -1 || t.indexOf('map rwx') !== -1 || t.indexOf('byte read-back') !== -1 || t.indexOf('injecting') !== -1 || t.indexOf('stage 10:') !== -1) {
            var step4Label = getActivePayloadLabel();
            setLoadingProgress(90, tr('Step 4/4', 'الخطوة 4/4'), tr('Loading ' + step4Label + '...', 'جاري تشغيل ' + step4Label + '...'));
        } else if (t.indexOf('step 1/') !== -1 || t.indexOf('stage 4:') !== -1 || t.indexOf('stage 5:') !== -1 || t.indexOf('stage 6:') !== -1 || t.indexOf('stage 7:') !== -1 || t.indexOf('stage 8:') !== -1 || t.indexOf('stage 9:') !== -1 || t.indexOf('repairing') !== -1 || t.indexOf('kernel patches') !== -1 || t.indexOf('kernel chain') !== -1) {
            var shortStep = String(raw || '').replace(/\s+/g, ' ').trim();
            if (shortStep.length > 48) shortStep = shortStep.slice(0, 48) + '...';
            setLoadingProgress(76, tr('Step 3/4', 'الخطوة 3/4') + (shortStep ? ' • ' + shortStep : ''), tr('Applying system patches...', 'جاري تجهيز النظام...'));
        } else if (t.indexOf('racing') !== -1 || t.indexOf('leaking kernel') !== -1 || t.indexOf('stage 3:') !== -1 || t.indexOf('setting up the aio') !== -1 || t.indexOf('wiring the worker') !== -1 || t.indexOf('running the afunix') !== -1) {
            setLoadingProgress(52, tr('Step 2/4', 'الخطوة 2/4'), tr('Preparing kernel stage...', 'جاري تهيئة المرحلة التانية...'));
        } else if (t.indexOf('running the primitive') !== -1 || t.indexOf('scanning libkernel') !== -1 || t.indexOf('loading slopkit') !== -1 || t.indexOf('loading raw-game') !== -1 || t.indexOf('loading psfree') !== -1) {
            setLoadingProgress(25, tr('Step 1/4', 'الخطوة 1/4'), tr('Starting exploit...', 'جاري تشغيل الثغرة...'));
        }
    }

    function activateLoaderUI() {
        isFailed = false;
        isSuccess = false;
        needsReboot = false;
        lastProgress = 10;
        lastConsoleLen = 0;
        activePayloadLabel = '';
        activePayloadLabel = getActivePayloadLabel();

        var henSel = document.getElementById('henSelection');
        if (henSel) henSel.style.display = 'none';

        var actions = document.getElementById('wk-loader-actions');
        if (actions) actions.className = '';
        var btnRetry = document.getElementById('wk-btn-retry');
        if (btnRetry) btnRetry.style.display = '';

        var wrap = document.getElementById('wk-loader-wrap');
        if (wrap) wrap.className = 'active';
        var btnR = document.getElementById('wk-btn-retry');
        var btnH = document.getElementById('wk-btn-home');
        var btnT = document.getElementById('wk-toggle-log');
        if (btnR) btnR.textContent = tr('Try Again', 'حاول مرة تانية');
        if (btnH) btnH.textContent = tr('Back', 'رجوع');
        if (btnT) btnT.textContent = detailsVisible ? tr('Hide technical details', 'إخفاء التفاصيل التقنية') : tr('Show technical details', 'عرض التفاصيل التقنية');
        setLoadingProgress(12, tr('Step 1/4', 'الخطوة 1/4'), tr('Starting exploit...', 'جاري تشغيل الثغرة...'));

        try {
            var panel = document.getElementById('exploit-status-panel');
            if (panel && typeof panel.scrollIntoView === 'function') {
                panel.scrollIntoView({ block: 'start' });
            }
        } catch (e) { }
    }

    function mountUI() {
        if (!document.body) return;
        document.body.classList.add('wk-hide-raw');

        if (!document.getElementById('wk-mon-bar')) {
            document.body.appendChild(bar);
        }

        // Mount Loading card inside exploit-status-panel (index.html) or body (exploit.html)
        var hostPanel = document.getElementById('exploit-status-panel');
        var debugBox = document.getElementById('DebugConsole');
        if (hostPanel && !document.getElementById('wk-loader-wrap')) {
            if (debugBox && debugBox.parentNode === hostPanel) {
                hostPanel.insertBefore(loaderWrap, debugBox);
            } else {
                hostPanel.appendChild(loaderWrap);
            }
            // Show loader immediately if this is exploit.html or if cleanUp already hid initialScreen
            var initScr = document.getElementById('initial-screen');
            if (!initScr || initScr.classList.contains('hidden')) {
                loaderWrap.className = 'active';
            }
        } else if (!hostPanel && !document.getElementById('wk-loader-wrap')) {
            // barebone exploit.html
            var con = document.getElementById('console');
            if (con) con.style.display = 'none';
            document.body.insertBefore(loaderWrap, document.body.firstChild);
            loaderWrap.className = 'active';
        }

        var statusPill = document.getElementById('wk-status-pill');
        if (statusPill) {
            statusPill.onclick = function () { checkJailbreakStatus(true); };
        }

        var btnRetry = document.getElementById('wk-btn-retry');
        if (btnRetry) btnRetry.onclick = function () {
            try {
                sessionStorage.setItem('jailbreakNow', '1');
                sessionStorage.setItem('autoJbRetry', '1');
            } catch (e) { }
            window.location.reload();
        };

        var btnHome = document.getElementById('wk-btn-home');
        if (btnHome) btnHome.onclick = function () { window.location.href = (typeof mainPage !== 'undefined') ? mainPage : './'; };

        var btnToggle = document.getElementById('wk-toggle-log');
        if (btnToggle) {
            btnToggle.onclick = function () {
                detailsVisible = !detailsVisible;
                if (detailsVisible) {
                    document.body.classList.remove('wk-hide-raw');
                    var con = document.getElementById('console');
                    if (con) con.style.display = '';
                    btnToggle.textContent = tr('Hide technical details', 'إخفاء التفاصيل التقنية');
                } else {
                    document.body.classList.add('wk-hide-raw');
                    if (!hostPanel) {
                        var con2 = document.getElementById('console');
                        if (con2) con2.style.display = 'none';
                    }
                    btnToggle.textContent = tr('Show technical details', 'عرض التفاصيل التقنية');
                }
            };
        }
    }

    function applyStatusUI(data) {
        var pill = document.getElementById('wk-status-pill');
        var lbl = document.getElementById('wk-status-label');
        if (!pill || !lbl) return;

        if (data.jailbroken) {
            pill.className = 'wk-pill wk-ok';
            lbl.textContent = data.goldhen ? tr('JB: Active (GoldHEN)', 'التفعيل: شغّال') : tr('JB: Active', 'التفعيل: شغّال');
        } else {
            pill.className = 'wk-pill wk-no';
            lbl.textContent = tr('JB: Not Active', 'التفعيل: غير مفعّل');
        }
    }

    function directPs4Check(manual) {
        // Avoid mixed-content block if user is on HTTPS non-PS4 desktop browser
        var onPs4 = navigator.userAgent.indexOf('PlayStation 4') !== -1;
        if (isHttpsPage && !onPs4) {
            var pill = document.getElementById('wk-status-pill');
            var lbl = document.getElementById('wk-status-label');
            if (pill && lbl) {
                pill.className = 'wk-pill wk-no';
                lbl.textContent = 'WebKitty • ' + getActivePayloadLabel();
            }
            return;
        }

        var xhr = new XMLHttpRequest();
        xhr.open('GET', 'http://127.0.0.1:9090/status', true);
        xhr.timeout = 1500;
        xhr.onload = function () {
            var ok = (xhr.responseText || '').toLowerCase().indexOf('ready') !== -1 || xhr.status === 200;
            applyStatusUI({ jailbroken: ok, goldhen: ok });
            if (manual) recordLog(ok ? 'ok' : 'info', 'status', 'PS4 BinLoader :9090 -> ' + (ok ? 'ACTIVE' : 'OFF'));
        };
        xhr.onerror = xhr.ontimeout = function () {
            applyStatusUI({ jailbroken: false, goldhen: false });
        };
        try { xhr.send(); } catch (e) { }
    }

    function checkJailbreakStatus(manual) {
        var lbl = document.getElementById('wk-status-label');
        if (lbl) lbl.textContent = tr('JB: Checking...', 'جاري الفحص...');

        if (!isLocalHost) {
            directPs4Check(manual);
            return;
        }

        var xhr = new XMLHttpRequest();
        xhr.open('GET', '/api/ps4-status?_=' + Date.now(), true);
        xhr.timeout = 3000;
        xhr.onload = function () {
            if (xhr.status === 200) {
                try {
                    var data = JSON.parse(xhr.responseText);
                    applyStatusUI(data);
                    return;
                } catch (e) { }
            }
            directPs4Check(manual);
        };
        xhr.onerror = xhr.ontimeout = function () { directPs4Check(manual); };
        try { xhr.send(); } catch (e) { directPs4Check(manual); }
    }

    function installHooks() {
        if (typeof window.cleanUp === 'function' && !window.cleanUp.__wkWrapped) {
            var origCleanUp = window.cleanUp;
            var wrappedCleanUp = function () {
                var res = origCleanUp.apply(this, arguments);
                activateLoaderUI();
                return res;
            };
            wrappedCleanUp.__wkWrapped = true;
            window.cleanUp = wrappedCleanUp;
        }

        if (typeof window.log === 'function' && !window.log.__wkWrapped) {
            var origLog = window.log;
            var wrappedLog = function (message, color, consoleEl) {
                recordLog(levelFromColor(color, String(message)), 'exploit', String(message));
                return origLog.apply(this, arguments);
            };
            wrappedLog.__wkWrapped = true;
            window.log = wrappedLog;
        }

        if (typeof window.reportGlobalError === 'function' && !window.reportGlobalError.__wkWrapped) {
            var origErr = window.reportGlobalError;
            var wrappedErr = function (title, details) {
                recordLog('error', 'global', String(title) + ' — ' + String(details));
                return origErr.apply(this, arguments);
            };
            wrappedErr.__wkWrapped = true;
            window.reportGlobalError = wrappedErr;
        }

        if (typeof window.jailbreakSuccess === 'function' && !window.jailbreakSuccess.__wkWrapped) {
            var origSucc = window.jailbreakSuccess;
            var wrappedSucc = function (msg) {
                var okLabel = getActivePayloadLabel();
                recordLog('ok', 'exploit', 'jailbreakSuccess() triggered! (' + okLabel + ') ' + (msg || ''));
                setLoadingProgress(100, tr('Done', 'تم'), tr(okLabel + ' activated!', 'تم تشغيل ' + okLabel + ' بنجاح!'), 'ok');
                setTimeout(function () { checkJailbreakStatus(true); }, 1800);
                return origSucc.apply(this, arguments);
            };
            wrappedSucc.__wkWrapped = true;
            window.jailbreakSuccess = wrappedSucc;
        }

        // Watch #state text changes (e.g. 14.04 chain_afunix updates #state directly without calling window.log)
        var stateEl = document.getElementById('state');
        if (stateEl && typeof MutationObserver !== 'undefined' && !stateEl.__wkObserved) {
            stateEl.__wkObserved = true;
            var obs = new MutationObserver(function () {
                var txt = stateEl.textContent || '';
                var cls = stateEl.className || '';
                var lvl = cls.indexOf('bad') !== -1 ? 'error' : (cls.indexOf('ok') !== -1 ? 'ok' : 'info');
                updateStageFromText(txt, lvl);
                sendToServer(lvl, 'state', txt);
            });
            obs.observe(stateEl, { childList: true, characterData: true, subtree: true, attributes: true });
        }

        var consoleEl = document.getElementById('console');
        if (consoleEl && typeof MutationObserver !== 'undefined' && !consoleEl.__wkObserved) {
            consoleEl.__wkObserved = true;
            var cObs = new MutationObserver(function () {
                var txt = consoleEl.textContent || '';
                if (txt.length < lastConsoleLen) {
                    lastConsoleLen = 0;
                }
                if (txt.length > lastConsoleLen) {
                    var delta = txt.slice(lastConsoleLen).trim();
                    lastConsoleLen = txt.length;
                    if (delta) {
                        var linesDelta = delta.split('\n');
                        for (var i = 0; i < linesDelta.length; i++) {
                            var line = linesDelta[i].trim();
                            if (!line) continue;
                            updateStageFromText(line, levelFromColor('', line));
                        }
                        if (isLocalHost) {
                            sendToServer(levelFromColor('', delta), 'console', linesDelta[linesDelta.length - 1]);
                        }
                    }
                }
            });
            cObs.observe(consoleEl, { childList: true, characterData: true, subtree: true });
        }
    }

    function boot() {
        mountUI();
        installHooks();
        checkJailbreakStatus(false);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
    window.addEventListener('load', function () {
        installHooks();
    });
})();
