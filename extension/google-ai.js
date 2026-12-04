// Auto-generated from src/google-ai.js by scripts/build.js — do not edit directly.
(() => {
  'use strict';
  function runGoogleAIHandoff(storage) {
    const HANDOFF_TTL_MS = 30000;
    const COMPOSER_WAIT_MS = 8000;
    const MAX_HANDOFF_DATA_URL_LEN = 25 * 1024 * 1024;
    const LOG_PREFIX = '[FUO_GOOGLE_AI]';

    const params = new URLSearchParams(location.search);
    if (params.get('udm') !== '50' || params.get('fuo_ai') !== '1') return;

    params.delete('fuo_ai');
    const cleanSearch = params.toString();
    try {
      history.replaceState(null, '', location.pathname + (cleanSearch ? '?' + cleanSearch : '') + location.hash);
    } catch {}

    function log(level, event, details) {
      const fn = level === 'error' ? console.error : level === 'warn' ? console.warn : console.info;
      try {
        if (details !== undefined) fn.call(console, LOG_PREFIX, event, details);
        else fn.call(console, LOG_PREFIX, event);
      } catch {}
    }

    function waitDomReady() {
      if (document.readyState !== 'loading' && document.body) return Promise.resolve();
      return new Promise(resolve => {
        const done = () => resolve();
        document.addEventListener('DOMContentLoaded', done, { once: true });
      });
    }

    function isBotCheckPage() {
      if (location.pathname.startsWith('/sorry')) return true;
      return Boolean(document.querySelector('#captcha-form, iframe[src*="recaptcha"], .g-recaptcha'));
    }

    function dataUrlToBlob(dataUrl) {
      const match = String(dataUrl || '').match(/^data:([^;,]+);base64,(.+)$/i);
      if (!match) throw new Error('Invalid image data URL');
      const mimeType = match[1].toLowerCase();
      const binary = atob(match[2]);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new Blob([bytes], { type: mimeType });
    }

    async function blobToPngBlob(blob) {
      if (!blob || blob.type === 'image/png') return blob;
      try {
        const url = URL.createObjectURL(blob);
        try {
          const img = new Image();
          await new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = reject;
            img.src = url;
          });
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth || 1;
          canvas.height = img.naturalHeight || 1;
          canvas.getContext('2d').drawImage(img, 0, 0);
          const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
          return png || blob;
        } finally {
          URL.revokeObjectURL(url);
        }
      } catch {
        return blob;
      }
    }

    async function dataUrlToPngFile(dataUrl) {
      const rawBlob = dataUrlToBlob(dataUrl);
      const pngBlob = await blobToPngBlob(rawBlob);
      const type = (pngBlob.type || rawBlob.type || 'image/png').toLowerCase();
      const ext = type === 'image/jpeg' ? 'jpg' : type.split('/')[1] || 'png';
      return new File([pngBlob], 'question.' + ext, { type });
    }

    async function copyDataUrlToClipboard(dataUrl) {
      if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') return false;
      try {
        const pngBlob = await blobToPngBlob(dataUrlToBlob(dataUrl));
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
        return true;
      } catch {
        return false;
      }
    }

    function queryAllDeep(root, selector, out = []) {
      if (!root || typeof root.querySelectorAll !== 'function') return out;
      for (const el of root.querySelectorAll(selector)) out.push(el);
      for (const el of root.querySelectorAll('*')) {
        if (el.shadowRoot) queryAllDeep(el.shadowRoot, selector, out);
      }
      return out;
    }

    function isVisibleElement(el) {
      if (!(el instanceof Element)) return false;
      if (el.getClientRects().length === 0) return false;
      try {
        const cs = getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden';
      } catch {
        return true;
      }
    }

    function findComposerInput() {
      const selectors = [
        'textarea[aria-label]:not([disabled]):not([readonly])',
        'textarea[name="q"]:not([disabled]):not([readonly])',
        'textarea:not([disabled]):not([readonly])',
        '[role="textbox"][contenteditable="true"]',
        '[contenteditable="true"][aria-label]'
      ];
      for (const sel of selectors) {
        for (const el of queryAllDeep(document, sel)) {
          if (isVisibleElement(el)) return el;
        }
      }
      return null;
    }

    async function waitForComposer() {
      const deadline = Date.now() + COMPOSER_WAIT_MS;
      while (Date.now() < deadline) {
        if (isBotCheckPage()) return { blocked: true, input: null };
        const input = findComposerInput();
        if (input) return { blocked: false, input };
        await new Promise(resolve => setTimeout(resolve, 120));
      }
      return { blocked: isBotCheckPage(), input: findComposerInput() };
    }

    function composerContainer(inputEl) {
      if (!inputEl) return document.body;
      const semantic = inputEl.closest('form, [role="search"], [role="region"]');
      if (semantic) return semantic;
      let cur = inputEl;
      for (let i = 0; i < 5 && cur.parentElement && cur.parentElement !== document.body; i++) {
        cur = cur.parentElement;
      }
      return cur || document.body;
    }

    function findFileInputs(root) {
      const all = queryAllDeep(root, 'input[type="file"]:not([disabled])');
      const imageOnly = all.filter(el => /image/i.test(el.getAttribute('accept') || ''));
      const rest = all.filter(el => !imageOnly.includes(el));
      return imageOnly.concat(rest);
    }

    function snapshotAttachmentBaseline() {
      const imgs = new Set(queryAllDeep(document, 'img[src^="blob:"], img[src^="data:image/"]'));
      const removeBtns = new Set(queryAllDeep(document, 'button[aria-label], [role="button"][aria-label]').filter(el => {
        const label = el.getAttribute('aria-label') || '';
        return /\b(?:remove|delete|clear|xóa|gỡ)\b/i.test(label);
      }));
      return { imgs, removeBtns };
    }

    function hasAttachedPreview(container, baseline) {
      const scopes = container && container !== document.body ? [container, document] : [document];
      for (const scope of scopes) {
        for (const img of queryAllDeep(scope, 'img[src^="blob:"], img[src^="data:image/"]')) {
          if (!baseline.imgs.has(img)) return true;
        }
        for (const btn of queryAllDeep(scope, 'button[aria-label], [role="button"][aria-label]')) {
          if (baseline.removeBtns.has(btn)) continue;
          const label = btn.getAttribute('aria-label') || '';
          if (/\b(?:remove|delete|clear|xóa|gỡ)\b/i.test(label)) return true;
        }
      }
      return false;
    }

    function tryAttachViaFileInput(fileInput, file) {
      if (!fileInput) return false;
      try {
        const dt = new DataTransfer();
        dt.items.add(file);
        fileInput.files = dt.files;
        fileInput.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        fileInput.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
        return Boolean(fileInput.files && fileInput.files.length > 0);
      } catch {
        return false;
      }
    }

    function tryPasteFile(inputEl, file) {
      if (!inputEl) return false;
      try {
        inputEl.focus();
        const dt = new DataTransfer();
        dt.items.add(file);
        const pasteEv = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt });
        if (!pasteEv.clipboardData || !pasteEv.clipboardData.files?.length) {
          try {
            Object.defineProperty(pasteEv, 'clipboardData', { value: dt, configurable: true });
          } catch {}
        }
        inputEl.dispatchEvent(pasteEv);
        return true;
      } catch {
        return false;
      }
    }

    function tryDropFile(targetEl, file) {
      if (!targetEl) return false;
      try {
        const dt = new DataTransfer();
        dt.items.add(file);
        for (const type of ['dragenter', 'dragover', 'drop']) {
          const ev = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt });
          if (!ev.dataTransfer || !ev.dataTransfer.files?.length) {
            try {
              Object.defineProperty(ev, 'dataTransfer', { value: dt, configurable: true });
            } catch {}
          }
          targetEl.dispatchEvent(ev);
        }
        return true;
      } catch {
        return false;
      }
    }

    async function waitBrief(ms) {
      await new Promise(resolve => setTimeout(resolve, ms));
    }

    async function attachImageToComposer(inputEl, file) {
      const baseline = snapshotAttachmentBaseline();
      const container = composerContainer(inputEl);
      const triedInputs = new Set();

      // Strategy 1: file input scoped to the composer container.
      for (const fileInput of findFileInputs(container)) {
        triedInputs.add(fileInput);
        if (tryAttachViaFileInput(fileInput, file)) {
          await waitBrief(120);
          log('info', 'attach-file-input-composer', { preview: hasAttachedPreview(container, baseline) });
          return { attached: true, verified: true, method: 'composer-file-input' };
        }
      }

      // Strategy 2: synthetic paste event on the active composer input.
      if (tryPasteFile(inputEl, file)) {
        await waitBrief(220);
        if (hasAttachedPreview(container, baseline)) {
          log('info', 'attach-paste-verified');
          return { attached: true, verified: true, method: 'paste' };
        }
      }

      // Strategy 3: synthetic dragenter/dragover/drop sequence on composer container/input.
      if (tryDropFile(container, file) || (inputEl && inputEl !== container && tryDropFile(inputEl, file))) {
        await waitBrief(220);
        if (hasAttachedPreview(container, baseline)) {
          log('info', 'attach-drop-verified');
          return { attached: true, verified: true, method: 'drop' };
        }
      }

      // Strategy 4: document-wide image file inputs not already tried in Strategy 1.
      for (const fileInput of findFileInputs(document)) {
        if (triedInputs.has(fileInput)) continue;
        if (!/image/i.test(fileInput.getAttribute('accept') || '')) continue;
        triedInputs.add(fileInput);
        if (tryAttachViaFileInput(fileInput, file)) {
          await waitBrief(220);
          log('info', 'attach-file-input-document', { preview: hasAttachedPreview(container, baseline) });
          return { attached: true, verified: hasAttachedPreview(container, baseline), method: 'document-file-input' };
        }
      }

      // Strategy 5: one delayed hydration retry in case Google's JS listeners mounted late.
      await waitBrief(600);
      const refreshedInput = findComposerInput() || inputEl;
      const refreshedContainer = composerContainer(refreshedInput);
      for (const fileInput of findFileInputs(refreshedContainer)) {
        if (tryAttachViaFileInput(fileInput, file)) {
          await waitBrief(120);
          log('info', 'attach-file-input-retry');
          return { attached: true, verified: true, method: 'retry-file-input' };
        }
      }
      if (tryPasteFile(refreshedInput, file)) {
        await waitBrief(220);
        if (hasAttachedPreview(refreshedContainer, baseline)) {
          log('info', 'attach-paste-retry-verified');
          return { attached: true, verified: true, method: 'retry-paste' };
        }
      }

      log('warn', 'attach-unverified');
      return { attached: false, verified: false, method: 'none' };
    }

    function fillPromptText(inputEl, text) {
      if (!inputEl || !text) return false;
      inputEl.focus();
      if (inputEl instanceof HTMLTextAreaElement || inputEl.tagName === 'TEXTAREA') {
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
        if (setter) setter.call(inputEl, text);
        else inputEl.value = text;
        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      }
      if (inputEl.isContentEditable || inputEl.getAttribute('contenteditable') === 'true') {
        inputEl.textContent = text;
        try {
          inputEl.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
        } catch {
          inputEl.dispatchEvent(new Event('input', { bubbles: true }));
        }
        return true;
      }
      return false;
    }

    function showToast(messageText, imageDataUrl) {
      document.querySelector('.fuo-google-ai-toast')?.remove();
      const toast = document.createElement('div');
      toast.className = 'fuo-google-ai-toast';
      toast.setAttribute('role', 'status');
      Object.assign(toast.style, {
        position: 'fixed',
        right: '16px',
        bottom: '16px',
        zIndex: '2147483647',
        maxWidth: '380px',
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '10px 12px',
        borderRadius: '10px',
        border: '1px solid #3f3f46',
        background: '#18181b',
        color: '#fafafa',
        font: '500 13px/1.45 system-ui, -apple-system, sans-serif',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)'
      });

      const msg = document.createElement('span');
      msg.textContent = messageText;
      msg.style.flex = '1';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.textContent = 'Copy ảnh';
      Object.assign(copyBtn.style, {
        padding: '5px 9px',
        borderRadius: '7px',
        border: '1px solid #3f3f46',
        background: '#27272a',
        color: '#fafafa',
        font: '600 12px/1.2 system-ui, sans-serif',
        cursor: 'pointer'
      });
      copyBtn.onclick = async () => {
        const ok = await copyDataUrlToClipboard(imageDataUrl);
        copyBtn.textContent = ok ? 'Đã copy!' : 'Lỗi copy';
      };

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.setAttribute('aria-label', 'Đóng');
      closeBtn.textContent = '×';
      Object.assign(closeBtn.style, {
        padding: '3px 8px',
        borderRadius: '7px',
        border: '1px solid #3f3f46',
        background: 'transparent',
        color: '#a1a1aa',
        font: '600 14px/1.2 system-ui, sans-serif',
        cursor: 'pointer'
      });
      closeBtn.onclick = () => toast.remove();

      toast.append(msg, copyBtn, closeBtn);
      document.body.append(toast);
      setTimeout(() => {
        if (toast.isConnected) toast.remove();
      }, 10000);
    }

    async function run() {
      if (!storage || typeof storage.get !== 'function' || typeof storage.remove !== 'function') return;
      const handoff = await storage.get();
      try { await storage.remove(); } catch {}
      if (!handoff || typeof handoff.imageDataUrl !== 'string') return;
      if (!handoff.imageDataUrl.startsWith('data:image/') || handoff.imageDataUrl.length > MAX_HANDOFF_DATA_URL_LEN) return;
      if (!Number.isFinite(handoff.createdAt) || Date.now() - handoff.createdAt > HANDOFF_TTL_MS) return;

      await waitDomReady();
      const { blocked, input } = await waitForComposer();
      if (blocked || !input) {
        log('warn', 'composer-unavailable', { blocked });
        showToast('FUO reUI · Chưa tìm thấy ô nhập Google AI Mode. Hãy dùng nút "Copy ảnh" rồi dán (Ctrl+V).', handoff.imageDataUrl);
        return;
      }

      const file = await dataUrlToPngFile(handoff.imageDataUrl);
      const attachResult = await attachImageToComposer(input, file);
      const activeInput = findComposerInput() || input;
      fillPromptText(activeInput, handoff.prompt || '');
      const titleLabel = handoff.questionTitle ? ' ' + handoff.questionTitle : '';
      const statusText = attachResult.attached
        ? 'FUO reUI · Đã nạp' + titleLabel + ' vào Google AI Mode — kiểm tra ảnh rồi nhấn Enter/Gửi (hoặc Ctrl+V nếu ảnh chưa hiện).'
        : 'FUO reUI · Đã điền câu hỏi' + titleLabel + ' — hãy nhấn Ctrl+V (hoặc nút Copy ảnh) để dán ảnh vào ô nhập.';
      showToast(statusText, handoff.imageDataUrl);
    }

    run().catch(err => log('error', 'handoff-failed', err?.message || String(err)));
  }
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return;
  runGoogleAIHandoff({
    get: () => new Promise(resolve => chrome.storage.local.get('fuoGoogleAIHandoff', data => resolve(data?.fuoGoogleAIHandoff || null))),
    remove: () => { chrome.storage.local.remove('fuoGoogleAIHandoff'); }
  });
})();
