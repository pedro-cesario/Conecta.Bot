const chat = document.getElementById('messages');
const input = document.getElementById('message-input');
const sendBtn = document.getElementById('send-btn');
const attachBtn = document.getElementById('attach-btn');
const fileInput = document.getElementById('file-input');
const filePreview = document.getElementById('file-preview');
const fileName = document.getElementById('file-name');
const fileSize = document.getElementById('file-size');
const filePreviewImg = document.getElementById('file-preview-img');
const fileCancel = document.getElementById('file-cancel');
const dropZone = document.getElementById('drop-zone');
const toastEl = document.getElementById('toast');

function generateId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}
let sessionId = generateId();
let intents = [];
let pendingFile = null;
let botEnabled = true;

async function checkBotStatus() {
  try {
    const res = await fetch('/api/bot-status', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    const enabled = data.botEnabled !== false;
    updateBotEnabledUI(enabled, data.message);
  } catch (_) {}
}

function updateBotEnabledUI(enabled, message) {
  botEnabled = enabled;
  const header = document.getElementById('header');
  const chatArea = document.getElementById('chat-area');
  const inputArea = document.getElementById('input-area');
  const disabledView = document.getElementById('disabled-view');
  const disabledTitle = document.getElementById('disabled-title');

  if (!enabled) {
    if (header) header.classList.add('hidden');
    if (chatArea) chatArea.classList.add('hidden');
    if (inputArea) inputArea.classList.add('hidden');
    if (disabledView) {
      disabledView.classList.remove('hidden');
      if (disabledTitle && message) {
        disabledTitle.textContent = message;
      }
    }
  } else {
    if (header) header.classList.remove('hidden');
    if (chatArea) chatArea.classList.remove('hidden');
    if (inputArea) inputArea.classList.remove('hidden');
    if (disabledView) {
      disabledView.classList.add('hidden');
    }
  }
}

function scrollToBottom() {
  requestAnimationFrame(() => { chat.scrollTop = chat.scrollHeight; });
}

function escapeHtml(text) {
  const d = document.createElement('div');
  d.textContent = text;
  return d.innerHTML;
}

function formatBubbleContent(text) {
  text = escapeHtml(text);
  text = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/\n/g, '<br>');
  text = text.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
  return text;
}

function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1048576).toFixed(1) + ' MB';
}

function svgIcon(name) {
  const icons = {
    bot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 8V4m0 4a4 4 0 0 1 4 4v2a4 4 0 0 1-8 0v-2a4 4 0 0 1 4-4z"/><circle cx="12" cy="12" r="10"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  };
  return icons[name] || '';
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastEl._timer);
  toastEl._timer = setTimeout(() => toastEl.classList.add('hidden'), 3000);
}

function addMessage(text, role, fileData = null) {
  const div = document.createElement('div');
  div.className = `message ${role}`;

  const avatar = document.createElement('div');
  avatar.className = `msg-avatar ${role}-avatar`;
  avatar.innerHTML = svgIcon(role);

  const content = document.createElement('div');
  content.className = 'msg-content';

  const bubble = document.createElement('div');
  bubble.className = `bubble ${role}-bubble`;

  const p = document.createElement('div');
  p.innerHTML = formatBubbleContent(text);
  bubble.appendChild(p);

  if (fileData) {
    const isImage = fileData.mimeType && fileData.mimeType.startsWith('image/');
    if (isImage && fileData.url) {
      const img = document.createElement('img');
      img.className = 'chat-img';
      img.src = fileData.url;
      img.alt = fileData.name || 'Imagem';
      img.addEventListener('click', () => window.open(fileData.url, '_blank'));
      bubble.appendChild(img);
    } else {
      const att = document.createElement('div');
      att.className = 'file-attachment';
      att.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg><span>${escapeHtml(fileData.name || 'Arquivo')}</span>`;
      bubble.appendChild(att);
    }
  }

  const time = document.createElement('div');
  time.className = 'timestamp';
  time.textContent = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  bubble.appendChild(time);

  content.appendChild(bubble);
  div.appendChild(avatar);
  div.appendChild(content);
  chat.appendChild(div);
  scrollToBottom();
}

function addTypingIndicator() {
  const div = document.createElement('div');
  div.className = 'message bot';
  div.id = 'typing-indicator';

  const avatar = document.createElement('div');
  avatar.className = 'msg-avatar bot-avatar';
  avatar.innerHTML = svgIcon('bot');

  const content = document.createElement('div');
  content.className = 'msg-content';

  const bubble = document.createElement('div');
  bubble.className = 'bubble bot-bubble';

  const indicator = document.createElement('div');
  indicator.className = 'typing-indicator';
  for (let i = 0; i < 3; i++) {
    const dot = document.createElement('span');
    indicator.appendChild(dot);
  }
  bubble.appendChild(indicator);
  content.appendChild(bubble);
  div.appendChild(avatar);
  div.appendChild(content);
  chat.appendChild(div);
  scrollToBottom();
}

function removeTypingIndicator() {
  const el = document.getElementById('typing-indicator');
  if (el) el.remove();
}

function setLoading(on) {
  sendBtn.disabled = on || (!input.value.trim() && !pendingFile);
}

function showFilePreview(file) {
  pendingFile = file;
  fileName.textContent = file.name;
  fileSize.textContent = formatFileSize(file.size);
  if (file.type.startsWith('image/')) {
    filePreviewImg.classList.remove('hidden');
    const reader = new FileReader();
    reader.onload = (e) => { filePreviewImg.src = e.target.result; };
    reader.readAsDataURL(file);
  } else {
    filePreviewImg.classList.add('hidden');
  }
  filePreview.classList.remove('hidden');
  input.focus();
}

function clearFilePreview() {
  pendingFile = null;
  filePreview.classList.add('hidden');
  filePreviewImg.src = '';
  fileInput.value = '';
}

async function uploadFile(file) {
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch('/api/upload', { method: 'POST', body: formData });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Upload failed');
  }
  return await res.json();
}

async function sendMessage(text) {
  if (!botEnabled) {
    showToast('Andrezinho está desabilitado nesse momento');
    return;
  }
  const message = (text || input.value).trim();
  const file = pendingFile;
  if (!message && !file) return;

  const hasFile = !!file;
  if (!text) input.value = '';
  if (file) clearFilePreview();

  addMessage(message || (file ? `📎 ${file.name}` : ''), 'user', hasFile ? { name: file.name, mimeType: file.type } : null);

  setLoading(true);
  addTypingIndicator();

  try {
    let body = { message, sessionId };

    if (hasFile) {
      const upload = await uploadFile(file);
      body.file = { name: file.name, mimeType: file.type, url: upload.url, path: upload.path };
    }

    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await res.json();

    if (res.status === 403 || data.disabled) {
      removeTypingIndicator();
      updateBotEnabledUI(false, data.response || data.error || 'Andrezinho está desabilitado nesse momento');
      return;
    }

    sessionId = data.sessionId;

    removeTypingIndicator();

    const resFile = hasFile ? { name: file.name, mimeType: file.type, url: body.file?.url } : null;
    addMessage(data.response, 'bot', resFile);
  } catch (err) {
    removeTypingIndicator();
    addMessage('Erro de conexão. Verifique sua internet e tente novamente.', 'bot');
    showToast('Erro ao enviar mensagem');
  } finally {
    setLoading(false);
    input.focus();
  }
}

async function loadIntents() {
  try {
    const res = await fetch('/api/intents');
    intents = await res.json();
  } catch (err) {
    console.error('Failed to load intents:', err);
  }
}

// Event listeners
sendBtn.addEventListener('click', () => sendMessage());

input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

input.addEventListener('input', () => {
  sendBtn.disabled = !input.value.trim() && !pendingFile;
});

attachBtn.addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', () => {
  if (fileInput.files.length > 0) {
    showFilePreview(fileInput.files[0]);
    fileInput.value = '';
  }
});

fileCancel.addEventListener('click', clearFilePreview);

document.querySelectorAll('.quick-chip').forEach(chip => {
  chip.addEventListener('click', () => {
    const intentId = chip.dataset.intent;
    const intent = intents.find(i => i.id === intentId);
    if (intent) {
      input.value = intent.placeholder;
      sendMessage();
    }
  });
});

// Drag and drop
let dragCounter = 0;

chat.addEventListener('dragenter', (e) => { e.preventDefault(); dragCounter++; dropZone.classList.remove('hidden'); });
chat.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('drag-over'); });
chat.addEventListener('dragleave', (e) => {
  e.preventDefault(); dragCounter--;
  if (dragCounter <= 0) { dragCounter = 0; dropZone.classList.remove('drag-over'); dropZone.classList.add('hidden'); }
});
chat.addEventListener('drop', (e) => {
  e.preventDefault(); dragCounter = 0;
  dropZone.classList.remove('drag-over', 'hidden');
  if (e.dataTransfer.files.length > 0) showFilePreview(e.dataTransfer.files[0]);
});
document.addEventListener('paste', (e) => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.kind === 'file') { showFilePreview(item.getAsFile()); break; }
  }
});

loadIntents();
checkBotStatus();
setInterval(checkBotStatus, 3000);
