(() => {
  'use strict';

  const HANDOFF_TTL_MS = 30000;
  const COMPOSER_WAIT_MS = 6000;

  const params = new URLSearchParams(location.search);
  if (params.get('udm') !== '50' || params.get('fuo_ai') !== '1') return;

  params.delete('fuo_ai');
  const cleanSearch = params.toString();
  try {
    history.replaceState(null, '', location.pathname + (cleanSearch ? '?' + cleanSearch : '') + location.hash);
  } catch {}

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

  function dataUrlToFile(dataUrl, mimeType) {
    const blob = dataUrlToBlob(dataUrl);
    const type = (blob.type || mimeType || 'image/png').toLowerCase();
    const ext = type === 'image/jpeg' ? 'jpg' : type.split('/')[1] || 'png';
    return new File([blob], 'question.' + ext, { type });
  }

  async function blobToPngBlob(blob) {
    if (blob.type === 'image/png') return blob;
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

  function findComposerInput() {
    const selectors = [
      'textarea[aria-label]:not([disabled])',
      'textarea:not([disabled]):not([readonly])',
      '[role="textbox"][contenteditable="true"]',
      '[contenteditable="true"][aria-label]'
    ];
    for (const sel of selectors) {
      for (const el of document.querySelectorAll(sel)) {
        if (el.getClientRects().length > 0) return el;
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

  function attachImageToComposer(inputEl, file) {
    let attached = false;
    const fileInput = document.querySelector('input[type="file"][accept*="image"], input[type="file"]');
    if (fileInput) {
      try {
        const dt = new DataTransfer();
        dt.items.add(file);
        fileInput.files = dt.files;
        fileInput.dispatchEvent(new Event('input', { bubbles: true }));
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
        attached = true;
      } catch {}
    }

    if (inputEl && !attached) {
      try {
        inputEl.focus();
        const dt = new DataTransfer();
        dt.items.add(file);
        const pasteEv = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt });
        inputEl.dispatchEvent(pasteEv);
        attached = true;
      } catch {}

      try {
        const dt = new DataTransfer();
        dt.items.add(file);
        const dropTarget = inputEl.closest('form') || inputEl.parentElement || inputEl;
        dropTarget.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
        attached = true;
      } catch {}
    }
    return attached;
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
    if (typeof chrome === 'undefined' || !chrome.storage?.local) return;
    const data = await new Promise(resolve => chrome.storage.local.get('fuoGoogleAIHandoff', resolve));
    const handoff = data?.fuoGoogleAIHandoff;
    chrome.storage.local.remove('fuoGoogleAIHandoff');
    if (!handoff || typeof handoff.imageDataUrl !== 'string') return;
    if (!Number.isFinite(handoff.createdAt) || Date.now() - handoff.createdAt > HANDOFF_TTL_MS) return;

    const { blocked, input } = await waitForComposer();
    if (blocked || !input) {
      showToast('FUO reUI · Chưa tìm thấy ô nhập Google AI Mode. Hãy dùng nút "Copy ảnh" rồi dán (Ctrl+V).', handoff.imageDataUrl);
      return;
    }

    const file = dataUrlToFile(handoff.imageDataUrl, handoff.mimeType);
    attachImageToComposer(input, file);
    fillPromptText(input, handoff.prompt || '');
    const titleLabel = handoff.questionTitle ? ' ' + handoff.questionTitle : '';
    showToast('FUO reUI · Đã nạp' + titleLabel + ' vào Google AI Mode — kiểm tra ảnh rồi nhấn Enter/Gửi (hoặc Ctrl+V nếu ảnh chưa hiện).', handoff.imageDataUrl);
  }

  run();
})();
