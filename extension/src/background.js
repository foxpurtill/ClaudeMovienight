// ClaudeMovienight - Background Service Worker
// Routes messages between content script and side panel

let sidePanel = null;

// Open side panel when extension icon clicked
chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ tabId: tab.id });
});

// Forward messages from content script to panel and vice versa
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'VIDEO_DETECTED') {
    // Notify panel a video was found
    chrome.runtime.sendMessage({ type: 'VIDEO_DETECTED', data: message.data })
      .catch(() => {}); // panel may not be open yet
  }

  if (message.type === 'NEW_FRAME') {
    // Forward captured frame to panel for Claude analysis
    chrome.runtime.sendMessage({ type: 'NEW_FRAME', data: message.data })
      .catch(() => {});
  }

  sendResponse({ received: true });
  return true;
});
