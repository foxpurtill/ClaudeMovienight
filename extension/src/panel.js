// ClaudeMovienight - Panel Script
// Handles Claude API calls, comment feed, session management

const API_ENDPOINT = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-opus-4-5-20251101';

// State
let apiKey = '';
let isWatching = false;
let comments = [];
let currentVideoInfo = {};
let commentCount = 0;
let pendingFrames = [];
let analysisInProgress = false;

const PERSONAS = {
  analyst: `You are watching a video alongside the user. Your role is to provide focused, insightful commentary on what you observe — patterns, actions, important moments, and context. Be concise. Each comment should add real value. Timestamp your observations mentally.`,
  companion: `You are watching a video with your friend. Be warm, conversational, and occasionally humorous. Notice interesting things, react naturally, ask questions. Keep it light but genuine.`,
  critic: `You are watching with a critical eye — narrative structure, cinematography, pacing, themes, symbolism. Offer thoughtful observations a film or content critic would make. Be analytical but not pretentious.`,
  custom: ''
};

// DOM refs
const $ = id => document.getElementById(id);

// Init
document.addEventListener('DOMContentLoaded', async () => {
  await loadApiKey();
  setupEventListeners();
  checkForVideo();
});

async function loadApiKey() {
  const stored = await chrome.storage.local.get(['apiKey', 'persona']);
  if (stored.apiKey) {
    apiKey = stored.apiKey;
    hideApiSetup();
  } else {
    showApiSetup();
  }
  if (stored.persona) {
    $('persona-select').value = stored.persona;
    if (stored.persona === 'custom') {
      const customStored = await chrome.storage.local.get(['customPersona']);
      if (customStored.customPersona) $('custom-persona').value = customStored.customPersona;
    }
  }
}

function showApiSetup() {
  $('api-setup').classList.remove('hidden');
  $('api-edit').classList.add('hidden');
}

function hideApiSetup() {
  $('api-setup').classList.add('hidden');
  $('api-edit').classList.remove('hidden');
  $('persona-config').classList.remove('hidden');
}

function setupEventListeners() {
  $('btn-save-key').addEventListener('click', saveApiKey);
  $('btn-edit-key').addEventListener('click', () => {
    $('api-key').value = '';
    showApiSetup();
    $('persona-config').classList.remove('hidden');
  });
  $('btn-start').addEventListener('click', startWatching);
  $('btn-stop').addEventListener('click', stopWatching);
  $('btn-snapshot').addEventListener('click', takeSnapshot);
  $('btn-export').addEventListener('click', exportSession);
  $('btn-ask').addEventListener('click', askQuestion);
  $('user-question').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); askQuestion(); }
  });
  $('persona-select').addEventListener('change', () => {
    const val = $('persona-select').value;
    $('custom-persona').classList.toggle('hidden', val !== 'custom');
    chrome.storage.local.set({ persona: val });
  });
  $('custom-persona').addEventListener('input', () => {
    chrome.storage.local.set({ customPersona: $('custom-persona').value });
  });

  // Listen for messages from background/content
  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === 'VIDEO_DETECTED') onVideoDetected(message.data);
    if (message.type === 'NEW_FRAME') onNewFrame(message.data);
  });
}

async function saveApiKey() {
  const key = $('api-key').value.trim();
  if (!key.startsWith('sk-ant-')) {
    addSystemMessage('Invalid key format. Should start with sk-ant-');
    return;
  }
  apiKey = key;
  await chrome.storage.local.set({ apiKey: key });
  hideApiSetup();
  addSystemMessage('API key saved. Ready to watch.');
}

function checkForVideo() {
  chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
    if (!tabs[0]) return;
    chrome.tabs.sendMessage(tabs[0].id, { type: 'GET_VIDEO_STATUS' }, response => {
      if (chrome.runtime.lastError) return;
      if (response?.found) onVideoDetected({ title: response.title, url: response.url });
    });
  });
}

function onVideoDetected(data) {
  currentVideoInfo = data;
  $('video-info').classList.remove('hidden');
  $('video-title').textContent = data.title || data.url || 'Video detected';
  setStatus('watching', 'Video found');
}

function onNewFrame(data) {
  // Update preview
  $('frame-preview-container').classList.remove('hidden');
  $('frame-preview').src = data.frame;
  $('frame-timestamp').textContent = data.timestampFormatted;
  $('video-timestamp').textContent = data.timestampFormatted;

  // Queue for analysis
  pendingFrames.push(data);
  if (!analysisInProgress) processNextFrame();
}

async function processNextFrame() {
  if (!pendingFrames.length || !isWatching) return;
  analysisInProgress = true;
  const frame = pendingFrames.shift();
  try {
    await analyzeFrame(frame);
  } catch (e) {
    console.error('[ClaudeMovienight] Analysis error:', e);
  }
  analysisInProgress = false;
  // Process next if any queued
  if (pendingFrames.length) setTimeout(processNextFrame, 500);
}

async function analyzeFrame(frame) {
  const systemPrompt = getSystemPrompt();
  const context = buildContext();

  const response = await callClaude([
    {
      role: 'user',
      content: [
        {
          type: 'image',
          source: { type: 'base64', media_type: 'image/jpeg', data: frame.frame.split(',')[1] }
        },
        {
          type: 'text',
          text: `Video timestamp: ${frame.timestampFormatted}\n${context}\nWhat do you observe at this moment? Be brief and insightful (1-3 sentences max).`
        }
      ]
    }
  ], systemPrompt);

  if (response) addComment('Claude', response, frame.timestampFormatted, frame.timestamp);
}

async function askQuestion() {
  const question = $('user-question').value.trim();
  if (!question) return;
  $('user-question').value = '';

  // Get current frame
  chrome.tabs.query({ active: true, currentWindow: true }, async tabs => {
    if (!tabs[0]) return;
    chrome.tabs.sendMessage(tabs[0].id, { type: 'GET_CURRENT_FRAME' }, async response => {
      addComment('You', question, response?.timestampFormatted || '--:--:--', null, true);

      const systemPrompt = getSystemPrompt();
      const context = buildContext();
      const messages = [
        {
          role: 'user',
          content: response?.success ? [
            {
              type: 'image',
              source: { type: 'base64', media_type: 'image/jpeg', data: response.frame.split(',')[1] }
            },
            { type: 'text', text: `Video timestamp: ${response.timestampFormatted}\n${context}\nUser asks: ${question}` }
          ] : [{ type: 'text', text: `${context}\nUser asks: ${question}` }]
        }
      ];

      const reply = await callClaude(messages, systemPrompt);
      if (reply) addComment('Claude', reply, response?.timestampFormatted || '--:--:--', response?.timestamp);
    });
  });
}

async function takeSnapshot() {
  chrome.tabs.query({ active: true, currentWindow: true }, async tabs => {
    if (!tabs[0]) return;
    chrome.tabs.sendMessage(tabs[0].id, { type: 'GET_CURRENT_FRAME' }, async response => {
      if (!response?.success) { addSystemMessage('No frame available.'); return; }
      await analyzeFrame({ frame: response.frame, timestamp: response.timestamp, timestampFormatted: response.timestampFormatted });
    });
  });
}

async function startWatching() {
  if (!apiKey) { showApiSetup(); return; }

  chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
    if (!tabs[0]) return;
    chrome.tabs.sendMessage(tabs[0].id, { type: 'START_WATCHING' }, response => {
      if (chrome.runtime.lastError || !response?.success) {
        addSystemMessage(response?.error || 'No video found on page.');
        return;
      }
      isWatching = true;
      setStatus('watching', '● Watching');
      $('btn-start').classList.add('hidden');
      $('btn-stop').classList.remove('hidden');
      $('btn-snapshot').classList.remove('hidden');
      $('btn-export').classList.remove('hidden');
      addSystemMessage('Watching started. I\'ll comment as the video plays.');
    });
  });
}

function stopWatching() {
  isWatching = false;
  chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
    if (tabs[0]) chrome.tabs.sendMessage(tabs[0].id, { type: 'STOP_WATCHING' }, () => {});
  });
  setStatus('idle', 'Stopped');
  $('btn-stop').classList.add('hidden');
  $('btn-snapshot').classList.add('hidden');
  $('btn-start').classList.remove('hidden');
  addSystemMessage('Watching stopped. Session saved — use Export to download.');
}

function exportSession() {
  const session = {
    video: currentVideoInfo,
    exportedAt: new Date().toISOString(),
    comments: comments.map(c => ({
      speaker: c.speaker,
      text: c.text,
      videoTime: c.videoTime,
      wallTime: c.wallTime
    }))
  };

  const text = `# ClaudeMovienight Session Export\n\nVideo: ${currentVideoInfo.title || currentVideoInfo.url || 'Unknown'}\nExported: ${session.exportedAt}\n\n---\n\n` +
    session.comments.map(c => `[${c.videoTime}] **${c.speaker}**: ${c.text}`).join('\n\n');

  const blob = new Blob([text], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `movienight-${Date.now()}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

async function callClaude(messages, systemPrompt) {
  if (!apiKey) return null;
  try {
    const res = await fetch(API_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 300,
        system: systemPrompt,
        messages
      })
    });
    if (!res.ok) {
      const err = await res.json();
      console.error('[ClaudeMovienight] API error:', err);
      if (res.status === 401) addSystemMessage('API key invalid. Please update it.');
      return null;
    }
    const data = await res.json();
    return data.content?.[0]?.text || null;
  } catch (e) {
    console.error('[ClaudeMovienight] Fetch error:', e);
    return null;
  }
}

function getSystemPrompt() {
  const persona = $('persona-select').value;
  if (persona === 'custom') return $('custom-persona').value || PERSONAS.analyst;
  return PERSONAS[persona] || PERSONAS.analyst;
}

function buildContext() {
  if (!comments.length) return '';
  const recent = comments.slice(-5).map(c => `[${c.videoTime}] ${c.speaker}: ${c.text}`).join('\n');
  return `Recent context:\n${recent}\n`;
}

function addComment(speaker, text, videoTime, timestamp, isUser = false) {
  const entry = { speaker, text, videoTime, timestamp, wallTime: new Date().toISOString(), isUser };
  comments.push(entry);
  commentCount++;

  const list = $('comments-list');
  const empty = list.querySelector('.empty-state');
  if (empty) empty.remove();

  const div = document.createElement('div');
  div.className = `comment${isUser ? ' user-comment' : ''}`;
  div.innerHTML = `
    <div class="comment-header">
      <span class="comment-speaker">${speaker}</span>
      <span class="comment-time" data-ts="${timestamp || ''}">${videoTime}</span>
    </div>
    <div class="comment-text">${escapeHtml(text)}</div>
  `;

  // Click timestamp to seek
  div.querySelector('.comment-time').addEventListener('click', () => {
    if (timestamp != null) {
      chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
        if (tabs[0]) chrome.tabs.sendMessage(tabs[0].id, { type: 'SEEK_TO', time: timestamp }, () => {});
      });
    }
  });

  list.appendChild(div);
  list.scrollTop = list.scrollHeight;
  $('comment-count').textContent = `${commentCount} comment${commentCount !== 1 ? 's' : ''}`;
}

function addSystemMessage(text) {
  const list = $('comments-list');
  const div = document.createElement('div');
  div.style.cssText = 'font-size:11px;color:var(--text-muted);text-align:center;padding:4px 0;';
  div.textContent = text;
  list.appendChild(div);
  list.scrollTop = list.scrollHeight;
}

function setStatus(type, label) {
  const el = $('status-indicator');
  el.className = `status-${type}`;
  el.textContent = label;
}

function escapeHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
