'use strict';

const hint = document.getElementById('hint');
const list = document.getElementById('list');

chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
  const tab = tabs && tabs[0];
  if (!tab || !tab.id || !/^https:\/\/fuoverflow\.com\//.test(tab.url || '')) {
    hint.textContent = '';
    const text1 = document.createTextNode('Mở một bài viết hoặc ảnh đề thi tại ');
    const link = document.createElement('a');
    link.href = 'https://fuoverflow.com/';
    link.target = '_blank';
    link.rel = 'noreferrer';
    link.textContent = 'fuoverflow.com/threads/… hoặc /media/…';
    const text2 = document.createTextNode(' để dùng bảng luyện đề.');
    hint.append(text1, link, text2);
    return;
  }

  chrome.tabs.sendMessage(tab.id, { type: 'FUO_LIST_COMMANDS' }, response => {
    if (chrome.runtime.lastError || !response || !Array.isArray(response.commands)) {
      hint.textContent = 'Hãy tải lại trang FUOverflow để kích hoạt tiện ích.';
      return;
    }
    hint.textContent = 'Thao tác nhanh trên đề đang mở:';
    for (const name of response.commands) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = name;
      btn.onclick = () => {
        chrome.tabs.sendMessage(tab.id, { type: 'FUO_RUN_COMMAND', name }, () => window.close());
      };
      list.append(btn);
    }
  });
});
