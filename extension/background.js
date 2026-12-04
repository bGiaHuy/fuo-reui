'use strict';

const MAX_GOOGLE_AI_IMAGE_URL_LEN = 25 * 1024 * 1024;
let googleAiTabId = null;

if (typeof chrome !== 'undefined' && chrome.tabs?.onRemoved) {
  chrome.tabs.onRemoved.addListener(tabId => {
    if (tabId === googleAiTabId) googleAiTabId = null;
  });
}

function bufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function openOrReuseGoogleAiTab(payload, sender) {
  const imageDataUrl = payload?.imageDataUrl;
  if (typeof imageDataUrl !== 'string' || !imageDataUrl.startsWith('data:image/') || imageDataUrl.length > MAX_GOOGLE_AI_IMAGE_URL_LEN) {
    throw new Error('Ảnh câu hỏi không hợp lệ hoặc quá lớn.');
  }
  const handoff = {
    imageDataUrl,
    mimeType: typeof payload?.mimeType === 'string' ? payload.mimeType : 'image/png',
    prompt: String(payload?.prompt || '').slice(0, 1000),
    questionTitle: String(payload?.questionTitle || '').slice(0, 120),
    createdAt: Date.now()
  };
  await chrome.storage.local.set({ fuoGoogleAIHandoff: handoff });

  const url = 'https://www.google.com/search?udm=50&fuo_ai=1';
  if (googleAiTabId !== null) {
    try {
      const existing = await chrome.tabs.get(googleAiTabId);
      if (existing?.id !== undefined) {
        const updated = await chrome.tabs.update(existing.id, { url, active: true });
        if (updated?.windowId !== undefined && chrome.windows?.update) {
          chrome.windows.update(updated.windowId, { focused: true }).catch(() => {});
        }
        return existing.id;
      }
    } catch {
      googleAiTabId = null;
    }
  }
  const createOpts = { url, active: true };
  if (typeof sender?.tab?.index === 'number') {
    createOpts.index = sender.tab.index + 1;
  }
  const created = await chrome.tabs.create(createOpts);
  googleAiTabId = created?.id ?? null;
  return googleAiTabId;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message) return;

  if (message.type === 'FUO_OPEN_GOOGLE_AI') {
    openOrReuseGoogleAiTab(message.payload, sender)
      .then(tabId => sendResponse({ ok: true, tabId }))
      .catch(err => sendResponse({ ok: false, error: err?.message || 'Không mở được Google AI Mode.' }));
    return true;
  }

  if (message.type !== 'FUO_XHR') return;
  const { method = 'GET', url, headers = {}, data, timeout = 60000, responseType = '' } = message.payload || {};
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1000, Number(timeout) || 60000));

  fetch(url, {
    method,
    headers,
    body: method === 'GET' || method === 'HEAD' ? undefined : data,
    credentials: 'omit',
    signal: controller.signal
  })
    .then(async response => {
      if (responseType === 'blob') {
        const buffer = await response.arrayBuffer();
        sendResponse({
          ok: true,
          status: response.status,
          statusText: response.statusText,
          responseType: 'blob',
          contentType: response.headers.get('content-type') || 'application/octet-stream',
          base64: bufferToBase64(buffer)
        });
        return;
      }
      const responseText = await response.text();
      sendResponse({
        ok: true,
        status: response.status,
        statusText: response.statusText,
        responseText
      });
    })
    .catch(err => {
      const isTimeout = err && err.name === 'AbortError';
      sendResponse({
        ok: false,
        timeout: isTimeout,
        error: err && err.message ? err.message : 'Network error'
      });
    })
    .finally(() => clearTimeout(timer));

  return true;
});
