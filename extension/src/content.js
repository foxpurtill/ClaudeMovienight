// ClaudeMovienight - Content Script
// Detects video elements, captures frames, tracks timestamps

let activeVideo = null;
let captureInterval = null;
let sessionLog = [];
let lastCaptureTime = -1;
const CAPTURE_INTERVAL_MS = 5000; // capture frame every 5 seconds by default

// Find the most prominent video on the page
function findPrimaryVideo() {
  const videos = Array.from(document.querySelectorAll('video'));
  if (!videos.length) return null;
  // Prefer largest visible video
  return videos
    .filter(v => v.offsetWidth > 0 && v.offsetHeight > 0)
    .sort((a, b) => (b.offsetWidth * b.offsetHeight) - (a.offsetWidth * a.offsetHeight))[0] || null;
}

// Capture current video frame as base64 image
function captureFrame(video) {
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.7);
}

// Format seconds as HH:MM:SS
function formatTimestamp(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return [h, m, s].map(v => String(v).padStart(2, '0')).join(':');
}

// Start watching the active video
function startWatching(video) {
  activeVideo = video;
  console.log('[ClaudeMovienight] Watching video:', video.src || 'embedded');

  captureInterval = setInterval(() => {
    if (video.paused || video.ended) return;
    const currentTime = video.currentTime;
    // Avoid duplicate captures at same timestamp
    if (Math.abs(currentTime - lastCaptureTime) < 1) return;
    lastCaptureTime = currentTime;

    const frame = captureFrame(video);
    const entry = {
      timestamp: currentTime,
      timestampFormatted: formatTimestamp(currentTime),
      frame,
      videoSrc: video.src || document.title,
      url: window.location.href,
      capturedAt: Date.now()
    };

    sessionLog.push(entry);

    // Send frame to side panel via background
    chrome.runtime.sendMessage({
      type: 'NEW_FRAME',
      data: entry
    });
  }, CAPTURE_INTERVAL_MS);
}

function stopWatching() {
  if (captureInterval) {
    clearInterval(captureInterval);
    captureInterval = null;
  }
  activeVideo = null;
}

// Listen for messages from panel
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.type) {
    case 'GET_VIDEO_STATUS': {
      const video = findPrimaryVideo();
      sendResponse({
        found: !!video,
        currentTime: video?.currentTime || 0,
        duration: video?.duration || 0,
        paused: video?.paused ?? true,
        title: document.title,
        url: window.location.href
      });
      break;
    }
    case 'START_WATCHING': {
      const video = findPrimaryVideo();
      if (video) {
        startWatching(video);
        sendResponse({ success: true });
      } else {
        sendResponse({ success: false, error: 'No video found on page' });
      }
      break;
    }
    case 'STOP_WATCHING': {
      stopWatching();
      sendResponse({ success: true });
      break;
    }
    case 'GET_CURRENT_FRAME': {
      const video = activeVideo || findPrimaryVideo();
      if (video) {
        sendResponse({
          success: true,
          frame: captureFrame(video),
          timestamp: video.currentTime,
          timestampFormatted: formatTimestamp(video.currentTime)
        });
      } else {
        sendResponse({ success: false, error: 'No video available' });
      }
      break;
    }
    case 'GET_SESSION_LOG': {
      sendResponse({ log: sessionLog });
      break;
    }
    case 'SEEK_TO': {
      if (activeVideo) {
        activeVideo.currentTime = message.time;
        sendResponse({ success: true });
      }
      break;
    }
    case 'SET_INTERVAL': {
      // Allow panel to adjust capture frequency
      clearInterval(captureInterval);
      CAPTURE_INTERVAL_MS = message.interval;
      if (activeVideo) startWatching(activeVideo);
      sendResponse({ success: true });
      break;
    }
  }
  return true; // keep channel open for async
});

// Auto-detect video when page loads
window.addEventListener('load', () => {
  setTimeout(() => {
    const video = findPrimaryVideo();
    if (video) {
      chrome.runtime.sendMessage({
        type: 'VIDEO_DETECTED',
        data: {
          title: document.title,
          url: window.location.href,
          duration: video.duration
        }
      });
    }
  }, 2000);
});
