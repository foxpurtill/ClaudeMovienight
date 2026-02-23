// ClaudeMovienight - Background Service Worker
// Routes messages between content script and side panel

const API_ENDPOINT = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-opus-4-5-20251101';

// Open side panel when extension icon clicked
chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ tabId: tab.id });
});

// Forward messages from content script to panel and vice versa
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'VIDEO_DETECTED') {
    chrome.runtime.sendMessage({ type: 'VIDEO_DETECTED', data: message.data })
      .catch(() => {});
  }

  if (message.type === 'NEW_FRAME') {
    chrome.runtime.sendMessage({ type: 'NEW_FRAME', data: message.data })
      .catch(() => {});
  }

  if (message.type === 'CLAUDE_API_CALL') {
    fetch(API_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': message.apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 300,
        system: message.systemPrompt,
        messages: message.messages
      })
    })
    .then(res => res.json())
    .then(data => {
      if (data.error) {
        sendResponse({ error: data.error.message || 'API error' });
      } else {
        sendResponse({ text: data.content?.[0]?.text || null });
      }
    })
    .catch(err => sendResponse({ error: err.message }));
    return true; // keep channel open for async
  }

  sendResponse({ received: true });
  return true;
});
