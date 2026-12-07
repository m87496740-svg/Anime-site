// Firebase Configuration
const firebaseConfig = {
  apiKey: "AIzaSyBYqQXQsW-zHFzoNQ5CqUvxUcKw0iXdJ20",
  authDomain: "anime-portal-tamil-3486b.firebaseapp.com",
  projectId: "anime-portal-tamil-3486b",
  storageBucket: "anime-portal-tamil-3486b.firebasestorage.app",
  messagingSenderId: "1048898637000",
  appId: "1:1048898637000:web:14fcc1776242f1401429fd"
};

if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}
const db = firebase.firestore();
const auth = firebase.auth();

db.enablePersistence({ synchronizeTabs: true }).catch((err) => {
  if (err && err.code === "failed-precondition") {
    console.warn("Firestore persistence skipped: multiple tabs open.");
  } else if (err && err.code === "unimplemented") {
    console.warn("Firestore persistence not supported in this browser.");
  } else {
    console.error("Firestore persistence error:", err);
  }
});

const BOT_USERNAME = "pro_file01_bot";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isSafeUrl(url, allowRelative = false) {
  const raw = String(url ?? "").trim();
  if (!raw) return false;
  if (allowRelative && (raw.startsWith("./") || raw.startsWith("../") || (raw.startsWith("/") && !raw.startsWith("//")))) {
    return true;
  }
  try {
    const parsed = new URL(raw, window.location.origin);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch (e) {
    return false;
  }
}

function getSafePosterUrl(poster, fallbackText = "Poster") {
  if (isSafeUrl(poster, true)) {
    return String(poster).trim();
  }
  return `https://via.placeholder.com/300x450/12151e/00f2fe?text=${encodeURIComponent(fallbackText)}`;
}

function isAuthorizedOwnerDevice() {
  return Boolean(auth.currentUser);
}

const CACHE_KEY = "portal_anime_cache_v1";
const ANIME_HISTORY_KEY = "portal_anime_history_v1";
const PORTAL_KEYWORDS_KEY = "portal_bot_keywords_v1";
const PORTAL_ALERTS_KEY = "portal_owner_alerts_v1";
const MAX_BULK_PER_SESSION = 50;
const NEW_EP_TTL_MS = 72 * 60 * 60 * 1000;
const LINK_EXPIRY_WARN_DAYS = 60;
const LINK_EXPIRY_WARN_MS = LINK_EXPIRY_WARN_DAYS * 24 * 60 * 60 * 1000;

let currentAnimeId = null;
let currentEpIndex = 0;
let currentSeason = 1;
let currentRawStreamUrl = "";
let animeDatabase = [];
let botKeywordsMap = {};
let ownerAlertsList = [];
let isMessagesTabOpen = false;
let resumeTimestamp = 0;
let failedAttempts = 0;
let editingAnimeId = null;
let editingEpisodeRef = null;
let searchDebounceTimer = null;
let currentUploadMode = 'BULK';
let activeGenreFilter = 'ALL';

// Viewer Player States (Speed, Fit Mode, Screen Lock)
const PLAYBACK_SPEEDS = [1, 1.25, 1.5, 2, 0.75];
let currentSpeedIdx = 0;
let isFitScreen = false;
let isScreenLocked = false;

// Movie Tag & Custom Color State
let selectedContentType = 'SERIES';
let selectedMovieColor = '#f59e0b';

// Auto-Next Episode Countdown State
let autoNextInterval = null;
let pendingNextAction = null;

// Secret 5-Tap Logo Counter
let logoTapCount = 0;
let logoTapTimer = null;

function handleSecretLogoTap() {
  logoTapCount++;
  clearTimeout(logoTapTimer);

  if (logoTapCount >= 5) {
    logoTapCount = 0;
    openAuthModal();
    return;
  }

  logoTapTimer = setTimeout(() => {
    logoTapCount = 0;
  }, 1500);
}

// Anti-Save / Long-Press Security (Extra Lock Inside Owner Studio)
function isInsideStudio(target) {
  const studio = document.getElementById('masterStudioPage');
  return Boolean(studio && studio.style.display !== 'none' && target && studio.contains(target));
}

document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('dragstart', (e) => e.preventDefault());
document.addEventListener('selectstart', (e) => {
  if (isInsideStudio(e.target)) e.preventDefault();
});
document.addEventListener('copy', (e) => {
  if (isInsideStudio(e.target)) e.preventDefault();
});
document.addEventListener('cut', (e) => {
  if (isInsideStudio(e.target)) e.preventDefault();
});
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && ['s', 'u', 'p'].includes(e.key.toLowerCase())) {
    e.preventDefault();
  }
});

// Close Three-Dot Player Menu when touching/clicking anywhere outside (including video screen)
['pointerdown', 'touchstart', 'click'].forEach((evtName) => {
  document.addEventListener(evtName, (e) => {
    const menu = document.getElementById('playerOptionsMenu');
    const btn = document.getElementById('playerMoreBtn');
    if (menu && menu.classList.contains('open')) {
      if (!menu.contains(e.target) && e.target !== btn && (!btn || !btn.contains(e.target))) {
        menu.classList.remove('open');
      }
    }
  }, true);
});

function togglePlayerMenu(e) {
  if (e) e.stopPropagation();
  const menu = document.getElementById('playerOptionsMenu');
  if (menu) menu.classList.toggle('open');
}

function closePlayerMenu() {
  const menu = document.getElementById('playerOptionsMenu');
  if (menu) menu.classList.remove('open');
}

// Helper: Check if an Episode should show the Purple NEW Badge
function isEpisodeNew(ep) {
  if (!ep || !ep.isNew) return false;
  if (ep.addedAt && (Date.now() - ep.addedAt > NEW_EP_TTL_MS)) return false;
  return true;
}

// Helper: Check if a Keyword Link entry is old / needs expiry check
function isKeywordLinkStale(entry) {
  if (!entry) return false;
  if (entry.reportedBroken) return true;
  if (entry.updatedAt && (Date.now() - entry.updatedAt > LINK_EXPIRY_WARN_MS)) return true;
  return false;
}

// ================= OWNER MESSAGES / ALERTS TAB (PER-MESSAGE TICK) =================
function saveAlertsCache() {
  try {
    localStorage.setItem(PORTAL_ALERTS_KEY, JSON.stringify(ownerAlertsList));
  } catch (e) {}
}

function loadCachedAlerts() {
  try {
    const raw = localStorage.getItem(PORTAL_ALERTS_KEY);
    if (raw) {
      ownerAlertsList = JSON.parse(raw) || [];
    }
  } catch (e) {
    ownerAlertsList = [];
  }
  renderOwnerMessagesUI();
}

function syncStaleLinkAlerts() {
  let changed = false;
  Object.entries(botKeywordsMap).forEach(([key, entry]) => {
    if (!entry || !entry.updatedAt) return;
    if (Date.now() - entry.updatedAt > LINK_EXPIRY_WARN_MS) {
      const alertId = `stale_${key}`;
      if (!ownerAlertsList.some(m => m.id === alertId)) {
        ownerAlertsList.unshift({
          id: alertId,
          type: 'EXPIRY_WARNING',
          title: `${entry.animeTitle || key} • S${entry.season || 1}`,
          detail: `Link saved over ${LINK_EXPIRY_WARN_DAYS} days ago — check if link is still active.`,
          keywordKey: key,
          read: false,
          createdAt: Date.now()
        });
        changed = true;
      }
    }
  });
  if (changed) {
    saveAlertsCache();
    renderOwnerMessagesUI();
  }
}

let ownerAlertsUnsubscribe = null;

function initAlertsRealtimeSync(user) {
   if (ownerAlertsUnsubscribe) {
       ownerAlertsUnsubscribe();
       ownerAlertsUnsubscribe = null;
   }

   if (!user) {
       ownerAlertsList = [];
       renderOwnerMessagesUI();
       return;
   }

   ownerAlertsUnsubscribe = db
       .collection("settings")
       .doc("owner_alerts")
       .onSnapshot((doc) => {
           if (!auth.currentUser) return;

           if (doc.exists) {
               const data = doc.data() || {};

               const cloudList =
                   Array.isArray(data.messages)
                       ? data.messages
                       : [];

               const mergedMap = new Map();

               cloudList.forEach(m => {
                   if (m && m.id) {
                       mergedMap.set(m.id, m);
                   }
               });

               ownerAlertsList.forEach(m => {
                   if (m && m.id && !mergedMap.has(m.id)) {
                       mergedMap.set(m.id, m);
                   }
               });

               ownerAlertsList = Array.from(
                   mergedMap.values()
               ).sort(
                   (a, b) =>
                       (b.createdAt || 0) -
                       (a.createdAt || 0)
               );

               saveAlertsCache();
               renderOwnerMessagesUI();
           }
       }, (err) => {
           console.error("Alerts sync error:", err);
       });
}

auth.onAuthStateChanged((user) => {
   initAlertsRealtimeSync(user);
});

async function persistAlertsToCloud() {
  try {
    await db.collection("settings").doc("owner_alerts").set(
      { messages: ownerAlertsList, updatedAt: Date.now() },
      { merge: true }
    );
    saveAlertsCache();
    return true;
  } catch (e) {
    console.error("Failed to save owner alert:", e);
    return false;
  }
}

async function reportBrokenBotLink() {
  const item = animeDatabase.find(a => a.id === currentAnimeId);
  const animeTitle = item ? item.title : 'Unknown Anime';
  const slug = normalizeAnimeKey(animeTitle);
  const keywordKey = `${slug}_s${currentSeason || 1}`;
  const entry = botKeywordsMap[keywordKey];
  const sampleLink = (entry && (entry.batch || entry.newEp)) || 'Bot Link';

  const newMsg = {
    id: `report_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    type: 'USER_REPORT',
    title: `${animeTitle} • S${currentSeason || 1}`,
    detail: `Reported link issue on "${sampleLink}".`,
    keywordKey,
    read: false,
    createdAt: Date.now()
  };

  try {
    const snap = await db.collection("settings").doc("owner_alerts").get();
    const existing = snap.exists && Array.isArray(snap.data()?.messages) ? snap.data().messages : [];
    await db.collection("settings").doc("owner_alerts").set(
      { messages: [newMsg, ...existing], updatedAt: Date.now() },
      { merge: true }
    );
    showToast("Link issue reported to Owner Studio");
  } catch (e) {
    console.error("Report send failed:", e);
    showToast("Failed to send report. Try again later.", true);
  }
}

function openOwnerMessagesTab() {
  if (!isAuthorizedOwnerDevice()) return;
  isMessagesTabOpen = true;
  const tabEl = document.getElementById('ownerMessagesTab');
  const mainSections = document.getElementById('studioMainSections');
  if (tabEl) tabEl.style.display = 'flex';
  if (mainSections) mainSections.style.display = 'none';
  renderOwnerMessagesUI();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function closeOwnerMessagesTab() {
  isMessagesTabOpen = false;
  const tabEl = document.getElementById('ownerMessagesTab');
  const mainSections = document.getElementById('studioMainSections');
  if (tabEl) tabEl.style.display = 'none';
  if (mainSections) mainSections.style.display = 'flex';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function markSingleMessageRead(msgId) {
  if (!isAuthorizedOwnerDevice()) return;
  let updated = false;
  ownerAlertsList = ownerAlertsList.map(m => {
    if (m.id === msgId && !m.read) {
      updated = true;
      return { ...m, read: true };
    }
    return m;
  });
  if (updated) {
    await persistAlertsToCloud();
    renderOwnerMessagesUI();
    showToast("Message marked as read");
  }
}

async function deleteSingleMessage(msgId) {
  if (!isAuthorizedOwnerDevice()) return;
  ownerAlertsList = ownerAlertsList.filter(m => m.id !== msgId);
  await persistAlertsToCloud();
  renderOwnerMessagesUI();
  showToast("Message removed");
}

function jumpToKeywordFromAlert(keywordKey) {
  closeOwnerMessagesTab();
  if (keywordKey && botKeywordsMap[keywordKey]) {
    editKeywordEntry(keywordKey);
  } else {
    const card = document.getElementById('keywordsManagerCard');
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function renderOwnerMessagesUI() {
  const badgeEl = document.getElementById('studioUnreadBadge');
  const listEl = document.getElementById('ownerMessagesList');
  const statusEl = document.getElementById('messagesTabStatus');

  const unreadCount = ownerAlertsList.filter(m => !m.read).length;

  if (badgeEl) {
    if (unreadCount > 0) {
      badgeEl.style.display = 'inline-flex';
      badgeEl.innerText = unreadCount > 99 ? '99+' : String(unreadCount);
    } else {
      badgeEl.style.display = 'none';
      badgeEl.innerText = '0';
    }
  }

  if (statusEl) {
    statusEl.innerText = unreadCount > 0 ? `${unreadCount} unread` : 'All messages read';
  }

  if (!listEl) return;
  listEl.innerHTML = '';

  if (ownerAlertsList.length === 0) {
    listEl.innerHTML = '<p style="font-size:0.78rem; color:var(--text-muted); text-align:center; padding:16px;">No link expiry or broken link messages yet.</p>';
    return;
  }

  ownerAlertsList.forEach(msg => {
    const isUnread = !msg.read;
    const card = document.createElement('div');
    card.className = `owner-msg-card ${isUnread ? 'unread' : ''}`;

    const timeStr = msg.createdAt ? new Date(msg.createdAt).toLocaleDateString() : '';
    const statusBadge = isUnread
      ? '<span class="owner-msg-badge-unread">UNREAD</span>'
      : '<span class="owner-msg-badge-read">READ</span>';

    const safeTitle = escapeHtml(msg.title || 'Link Alert');
    const safeTime = timeStr ? `<small style="color:var(--text-muted); font-weight:500;">• ${escapeHtml(timeStr)}</small>` : '';
    const safeDetail = escapeHtml(msg.detail || '');

    card.innerHTML = `
      <div class="owner-msg-top">
        <span class="owner-msg-title">${safeTitle} ${safeTime}</span>
        ${statusBadge}
      </div>
      <div class="owner-msg-body">${safeDetail}</div>
    `;

    const actions = document.createElement('div');
    actions.className = 'owner-msg-actions';

    if (msg.keywordKey) {
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn-kw-edit';
      editBtn.innerText = 'Edit Link';
      editBtn.onclick = () => jumpToKeywordFromAlert(msg.keywordKey);
      actions.appendChild(editBtn);
    }

    const tickBtn = document.createElement('button');
    tickBtn.type = 'button';
    tickBtn.className = `btn-msg-tick ${!isUnread ? 'is-read' : ''}`;
    tickBtn.innerText = !isUnread ? '✓ Read' : '✓ Tick Read';
    tickBtn.onclick = () => markSingleMessageRead(msg.id);
    actions.appendChild(tickBtn);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-delete';
    delBtn.innerText = '✕';
    delBtn.onclick = () => deleteSingleMessage(msg.id);
    actions.appendChild(delBtn);

    card.appendChild(actions);
    listEl.appendChild(card);
  });
}

// ================= KEYWORDS MANAGER, EPISODE RANGES & BOT LINKS =================
function normalizeAnimeKey(title) {
  return (title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'anime';
}

function getSeasonEpisodeRangeLabels(item, seasonNum) {
  const isMovie = Boolean(item && (item.contentType === 'MOVIE' || item.isMovie === true));
  if (isMovie) {
    return { batchRange: 'Movie', newRange: 'Full' };
  }

  const eps = (item && Array.isArray(item.episodes) ? item.episodes : [])
    .filter(e => (e.season || 1) === Number(seasonNum || 1))
    .map(e => Number(e.ep))
    .filter(n => !Number.isNaN(n))
    .sort((a, b) => a - b);

  if (eps.length === 0) {
    return { batchRange: 'Batch', newRange: 'Latest' };
  }

  const minEp = eps[0];
  const maxEp = eps[eps.length - 1];
  const batchRange = minEp === maxEp ? `EP ${minEp}` : `EP ${minEp}–${maxEp}`;

  const newEps = (item.episodes || [])
    .filter(e => (e.season || 1) === Number(seasonNum || 1) && isEpisodeNew(e))
    .map(e => Number(e.ep))
    .filter(n => !Number.isNaN(n))
    .sort((a, b) => a - b);

  let newRange = `EP ${maxEp}`;
  if (newEps.length > 0) {
    const nMin = newEps[0];
    const nMax = newEps[newEps.length - 1];
    newRange = nMin === nMax ? `EP ${nMin}` : `EP ${nMin}–${nMax}`;
  }

  return { batchRange, newRange };
}

function loadCachedKeywords() {
  try {
    const cached = localStorage.getItem(PORTAL_KEYWORDS_KEY);
    if (cached) {
      botKeywordsMap = JSON.parse(cached) || {};
    }
  } catch (e) {
    botKeywordsMap = {};
  }
  renderKeywordsList();
  populateAnimeTitleDatalist();
  syncStaleLinkAlerts();
}

function initKeywordsRealtimeSync() {
  db.collection("settings").doc("bot_keywords").onSnapshot((doc) => {
    if (doc.exists) {
      const data = doc.data() || {};
      botKeywordsMap = data.items || data || {};
      try {
        localStorage.setItem(PORTAL_KEYWORDS_KEY, JSON.stringify(botKeywordsMap));
      } catch (e) {}
      renderKeywordsList();
      populateAnimeTitleDatalist();
      syncStaleLinkAlerts();
      if (currentAnimeId) {
        updateBotDownloadButtons(currentAnimeId, currentSeason);
      }
    }
  }, (err) => console.error("Keywords sync error:", err));
}

function populateAnimeTitleDatalist() {
  const dl = document.getElementById('animeTitleDatalist');
  if (!dl) return;
  const names = new Set(animeDatabase.map(a => a.title).filter(Boolean));
  Object.values(botKeywordsMap).forEach(entry => {
    if (entry && entry.animeTitle) names.add(entry.animeTitle);
  });
  dl.innerHTML = '';
  names.forEach(name => {
    const opt = document.createElement('option');
    opt.value = name;
    dl.appendChild(opt);
  });
}

function resolveBotTargetUrl(rawVal, fallbackPayload) {
  const clean = (rawVal || '').trim();
  if (!clean) {
    return `https://t.me/${BOT_USERNAME}?start=${encodeURIComponent(fallbackPayload)}`;
  }
  if (/^https?:\/\//i.test(clean) && isSafeUrl(clean, false)) {
    return clean;
  }
  const payload = clean.replace(/^\?start=/i, '').replace(/^\/start\s+/i, '').trim();
  return `https://t.me/${BOT_USERNAME}?start=${encodeURIComponent(payload || fallbackPayload)}`;
}

function updateBotDownloadButtons(animeId, seasonNum = 1) {
  const batchBtn = document.getElementById('batchDownloadBtn');
  const newBtn = document.getElementById('newEpDownloadBtn');
  const batchRangeEl = document.getElementById('batchRangeBadge');
  const newRangeEl = document.getElementById('newRangeBadge');
  if (!batchBtn || !newBtn) return;

  const item = animeDatabase.find(a => a.id === animeId);
  const slug = normalizeAnimeKey(item ? item.title : 'anime');
  const sNum = seasonNum || 1;

  const lookupKey = `${slug}_s${sNum}`;
  const entry =
    botKeywordsMap[lookupKey] ||
    Object.values(botKeywordsMap).find(
      v => v && normalizeAnimeKey(v.animeTitle) === slug && Number(v.season || 1) === Number(sNum)
    ) ||
    {};

  const batchRaw = entry.batch || `${slug}_s${sNum}_batch`;
  const newRaw = entry.newEp || `${slug}_s${sNum}_new`;

  batchBtn.href = resolveBotTargetUrl(batchRaw, `${slug}_s${sNum}_batch`);
  newBtn.href = resolveBotTargetUrl(newRaw, `${slug}_s${sNum}_new`);

  const ranges = getSeasonEpisodeRangeLabels(item, sNum);
  if (batchRangeEl) batchRangeEl.innerText = ranges.batchRange;
  if (newRangeEl) newRangeEl.innerText = ranges.newRange;
}

async function saveAnimeKeywordEntry() {
  if (!isAuthorizedOwnerDevice()) {
    showToast("Owner login required", true);
    return;
  }
  const titleInput = document.getElementById('kwAnimeName');
  const seasonInput = document.getElementById('kwSeasonNum');
  const batchInput = document.getElementById('kwBatchValue');
  const newInput = document.getElementById('kwNewValue');

  const animeTitle = (titleInput?.value || '').trim();
  const season = parseInt(seasonInput?.value, 10) || 1;
  const batchVal = (batchInput?.value || '').trim();
  const newVal = (newInput?.value || '').trim();

  if (!animeTitle) {
    showToast("Enter Anime Name first", true);
    return;
  }
  if (!batchVal && !newVal) {
    showToast("Enter Batch or New Episode keyword/link", true);
    return;
  }

  const slug = normalizeAnimeKey(animeTitle);
  const entryKey = `${slug}_s${season}`;

  botKeywordsMap[entryKey] = {
    animeTitle,
    season,
    batch: batchVal || `${slug}_s${season}_batch`,
    newEp: newVal || `${slug}_s${season}_new`,
    updatedAt: Date.now()
  };

  try {
    localStorage.setItem(PORTAL_KEYWORDS_KEY, JSON.stringify(botKeywordsMap));
  } catch (e) {}

  renderKeywordsList();
  populateAnimeTitleDatalist();
  if (currentAnimeId) {
    updateBotDownloadButtons(currentAnimeId, currentSeason);
  }

  try {
    await db.collection("settings").doc("bot_keywords").set(
      { items: botKeywordsMap, updatedAt: Date.now() },
      { merge: true }
    );
    showToast(`Saved keywords for ${animeTitle} (S${season})`);
  } catch (err) {
    showToast("Saved locally (Cloud sync check: " + err.message + ")");
  }
}

function editKeywordEntry(entryKey) {
  const entry = botKeywordsMap[entryKey];
  if (!entry) return;

  const titleInput = document.getElementById('kwAnimeName');
  const seasonInput = document.getElementById('kwSeasonNum');
  const batchInput = document.getElementById('kwBatchValue');
  const newInput = document.getElementById('kwNewValue');
  const editorBox = document.querySelector('.keyword-editor-box');

  if (titleInput) titleInput.value = entry.animeTitle || '';
  if (seasonInput) seasonInput.value = entry.season || 1;
  if (batchInput) batchInput.value = entry.batch || '';
  if (newInput) newInput.value = entry.newEp || '';

  if (editorBox) {
    editorBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  if (titleInput) {
    setTimeout(() => titleInput.focus(), 120);
  }
  showToast(`Editing ${entry.animeTitle || entryKey} (S${entry.season || 1})`);
}

async function deleteKeywordEntry(entryKey) {
  if (!isAuthorizedOwnerDevice()) return;
  if (!botKeywordsMap[entryKey]) return;
  if (!confirm("Delete this keyword entry?")) return;

  delete botKeywordsMap[entryKey];
  try {
    localStorage.setItem(PORTAL_KEYWORDS_KEY, JSON.stringify(botKeywordsMap));
  } catch (e) {}

  renderKeywordsList();
  populateAnimeTitleDatalist();
  if (currentAnimeId) {
    updateBotDownloadButtons(currentAnimeId, currentSeason);
  }

  try {
    await db.collection("settings").doc("bot_keywords").set(
      { items: botKeywordsMap, updatedAt: Date.now() },
      { merge: true }
    );
    showToast("Keyword entry deleted", true);
  } catch (err) {
    showToast("Deleted locally", true);
  }
}

function clearKeywordEditor() {
  const titleInput = document.getElementById('kwAnimeName');
  const seasonInput = document.getElementById('kwSeasonNum');
  const batchInput = document.getElementById('kwBatchValue');
  const newInput = document.getElementById('kwNewValue');
  if (titleInput) titleInput.value = '';
  if (seasonInput) seasonInput.value = '1';
  if (batchInput) batchInput.value = '';
  if (newInput) newInput.value = '';
}

function renderKeywordsList() {
  const container = document.getElementById('keywordsList');
  if (!container) return;

  const query = (document.getElementById('keywordSearchInput')?.value || '').trim().toLowerCase();
  const entries = Object.entries(botKeywordsMap).filter(([k, v]) => {
    if (!v) return false;
    if (!query) return true;
    const label = `${v.animeTitle || ''} ${k} ${v.batch || ''} ${v.newEp || ''}`.toLowerCase();
    return label.includes(query);
  });

  container.innerHTML = '';
  if (entries.length === 0) {
    container.innerHTML = '<p style="font-size:0.75rem; color:var(--text-muted); text-align:center; padding:10px;">No matching keywords yet. Add one above.</p>';
    return;
  }

  entries.forEach(([key, entry]) => {
    const card = document.createElement('div');
    card.className = 'keyword-row-card';

    const showYellowTag = isKeywordLinkStale(entry);
    const yellowTagHtml = showYellowTag ? '<span class="keyword-expiry-tag">EXPIRY CHECK</span>' : '';

    const metaDiv = document.createElement('div');
    metaDiv.className = 'keyword-row-meta';
    metaDiv.innerHTML = `
      <div class="keyword-row-title">${escapeHtml(entry.animeTitle || key)} • S${escapeHtml(entry.season || 1)}${yellowTagHtml}</div>
      <div class="keyword-row-keys">Batch: ${escapeHtml(entry.batch || '-')} | New: ${escapeHtml(entry.newEp || '-')}</div>
    `;

    const actionsDiv = document.createElement('div');
    actionsDiv.className = 'keyword-row-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn-kw-edit';
    editBtn.innerText = 'Edit';
    editBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      editKeywordEntry(key);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-delete';
    delBtn.innerText = '✕';
    delBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      deleteKeywordEntry(key);
    });

    actionsDiv.appendChild(editBtn);
    actionsDiv.appendChild(delBtn);
    card.appendChild(metaDiv);
    card.appendChild(actionsDiv);
    container.appendChild(card);
  });
}

// ================= VIEWER CONTROLS (INSIDE THREE-DOT MENU) =================
function setBufferingVisible(visible) {
  const loader = document.getElementById('videoLoader');
  const mediaHost = document.getElementById('mediaHost');
  if (loader) loader.style.display = visible ? 'flex' : 'none';
  if (mediaHost) mediaHost.classList.toggle('is-loading', visible);
}

function cyclePlaybackSpeed() {
  currentSpeedIdx = (currentSpeedIdx + 1) % PLAYBACK_SPEEDS.length;
  const speed = PLAYBACK_SPEEDS[currentSpeedIdx];
  const vid = document.getElementById('directVideo');
  if (vid) vid.playbackRate = speed;

  const speedVal = document.getElementById('speedValText');
  if (speedVal) speedVal.innerText = `${speed}x`;
  showToast(`Playback Speed: ${speed}x`);
}

function toggleVideoFit() {
  isFitScreen = !isFitScreen;
  const vid = document.getElementById('directVideo');
  const fitVal = document.getElementById('fitValText');

  if (vid) {
    if (isFitScreen) vid.classList.add('fit-cover');
    else vid.classList.remove('fit-cover');
  }
  if (fitVal) fitVal.innerText = isFitScreen ? 'Fit Full' : 'Original';
  showToast(isFitScreen ? 'Screen: Fit Full Screen' : 'Screen: Original Ratio');
}

function toggleScreenLock() {
  closePlayerMenu();
  isScreenLocked = !isScreenLocked;
  const shield = document.getElementById('screenLockShield');
  const overlayBar = document.getElementById('videoOverlayBar');
  const lockVal = document.getElementById('lockValText');
  const vid = document.getElementById('directVideo');

  if (shield) shield.style.display = isScreenLocked ? 'flex' : 'none';
  if (overlayBar) overlayBar.style.display = isScreenLocked ? 'none' : 'flex';
  if (lockVal) lockVal.innerText = isScreenLocked ? 'On' : 'Off';
  if (vid) vid.controls = !isScreenLocked;

  showToast(isScreenLocked ? 'Screen Locked' : 'Screen Unlocked');
}

function openExternalAudioFallback() {
  closePlayerMenu();
  if (!currentRawStreamUrl || !isSafeUrl(currentRawStreamUrl, true)) {
    showToast("No valid stream URL active", true);
    return;
  }
  const directUrl = currentRawStreamUrl.includes('/watch/')
    ? currentRawStreamUrl.replace('/watch/', '/')
    : currentRawStreamUrl;

  if (/Android/i.test(navigator.userAgent)) {
    const noProto = directUrl.replace(/^https?:\/\//, '');
    window.location.href = `intent://${noProto}#Intent;type=video/*;end`;
  } else {
    window.open(directUrl, '_blank', 'noopener,noreferrer');
  }
  showToast("Opening external audio stream...");
}

// ================= PER-ANIME WATCH HISTORY & CONTINUE WATCHING =================
function getAllAnimeHistory() {
  try { return JSON.parse(localStorage.getItem(ANIME_HISTORY_KEY)) || {}; } catch (e) { return {}; }
}

function getAnimeProgress(animeId) {
  return getAllAnimeHistory()[animeId] || null;
}

function saveAnimeProgress(animeId, season, epIdx, epNum, time, duration) {
  if (!animeId) return;
  const all = getAllAnimeHistory();
  all[animeId] = { season, epIdx, epNum, currentTime: time, duration, updatedAt: Date.now() };
  try { localStorage.setItem(ANIME_HISTORY_KEY, JSON.stringify(all)); } catch (e) {}
}

function clearAnimeProgress(animeId) {
  if (!animeId) return;
  const all = getAllAnimeHistory();
  delete all[animeId];
  try { localStorage.setItem(ANIME_HISTORY_KEY, JSON.stringify(all)); } catch (e) {}
  renderContinueWatching();
}

function renderContinueWatching() {
  const section = document.getElementById('continueWatchingSection');
  const row = document.getElementById('continueWatchingRow');
  if (!section || !row) return;

  const historyMap = getAllAnimeHistory();
  const entries = Object.entries(historyMap)
    .map(([id, data]) => ({ id, ...data, anime: animeDatabase.find(a => a.id === id) }))
    .filter(item => item.anime && item.currentTime > 5)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

  if (entries.length === 0) {
    section.style.display = 'none';
    row.innerHTML = '';
    return;
  }

  section.style.display = 'block';
  row.innerHTML = '';

  entries.forEach(entry => {
    const mins = Math.floor(entry.currentTime / 60);
    const secs = Math.floor(entry.currentTime % 60).toString().padStart(2, '0');
    const isMovie = (entry.anime.contentType === 'MOVIE' || entry.anime.isMovie === true);
    const subLabel = isMovie ? `Movie • ${mins}:${secs}` : `S${entry.season || 1} EP ${entry.epNum} • ${mins}:${secs}`;
    const posterSrc = getSafePosterUrl(entry.anime.poster, entry.anime.title || "Anime");

    const card = document.createElement('div');
    card.className = 'continue-card';
    card.innerHTML = `
      <img src="${escapeHtml(posterSrc)}" alt="${escapeHtml(entry.anime.title)}" class="continue-thumb" loading="lazy" draggable="false">
      <div class="continue-info">
        <h4>${escapeHtml(entry.anime.title)}</h4>
        <p>${escapeHtml(subLabel)}</p>
      </div>
      <button type="button" class="continue-dismiss" title="Remove">✕</button>
    `;

    card.querySelector('.continue-dismiss').onclick = (e) => {
      e.stopPropagation();
      clearAnimeProgress(entry.id);
    };

    card.onclick = () => activatePlayer(entry.id);
    row.appendChild(card);
  });
}

function loadInstantCache() {
  try {
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached) {
      animeDatabase = JSON.parse(cached);
      applyCatalogFilters();
      renderContinueWatching();
      populateAnimeDropdown();
      filterOwnerAnimeList();
      renderManageList();
      populateAnimeTitleDatalist();
      if (currentAnimeId) {
        updateBotDownloadButtons(currentAnimeId, currentSeason);
      }
    }
  } catch (e) {}
}

function initRealtimeSync() {
  db.collection("animes").onSnapshot((snapshot) => {
    const freshList = [];
    snapshot.forEach((doc) => freshList.push({ id: doc.id, ...doc.data() }));

    animeDatabase = freshList;
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(freshList)); } catch (e) {}

    applyCatalogFilters();
    renderContinueWatching();
    populateAnimeDropdown();
    filterOwnerAnimeList();
    renderManageList();
    populateAnimeTitleDatalist();
    if (currentAnimeId) {
      updateBotDownloadButtons(currentAnimeId, currentSeason);
    }
  }, (error) => console.error("Firestore sync error:", error));
}

function showToast(message, isDanger = false) {
  const toast = document.getElementById('toastNotification');
  if (!toast) return;
  toast.innerText = message;
  toast.className = 'toast-box show' + (isDanger ? ' toast-danger' : '');
  setTimeout(() => toast.classList.remove('show'), 2600);
}

// ================= GENRE & MOVIE FILTER =================
function selectGenreFilter(genre, btnEl) {
  activeGenreFilter = genre;
  document.querySelectorAll('.genre-pill').forEach(btn => btn.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  applyCatalogFilters();
}

function handleSearch() {
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(() => {
    applyCatalogFilters();
  }, 150);
}

function applyCatalogFilters() {
  const query = (document.getElementById('searchInput')?.value || '').trim().toLowerCase();
  const heading = document.getElementById('catalogHeading');

  const filtered = animeDatabase.filter(a => {
    const titleMatch = (a.title || '').toLowerCase().includes(query);
    const genreStr = (a.genre || '').toLowerCase();
    const queryGenreMatch = genreStr.includes(query);

    let pillMatch = true;
    if (activeGenreFilter === 'MOVIE') {
      pillMatch = (a.contentType === 'MOVIE' || a.isMovie === true);
    } else if (activeGenreFilter !== 'ALL') {
      pillMatch = genreStr.includes(activeGenreFilter.toLowerCase());
    }

    return (titleMatch || queryGenreMatch) && pillMatch;
  });

  if (heading) {
    if (activeGenreFilter === 'ALL') {
      heading.innerText = `TAMIL DUBBED COLLECTION (${filtered.length})`;
    } else if (activeGenreFilter === 'MOVIE') {
      heading.innerText = `TAMIL DUBBED MOVIES (${filtered.length})`;
    } else {
      heading.innerText = `${activeGenreFilter.toUpperCase()} ANIME (${filtered.length})`;
    }
  }

  renderAnimeGrid(filtered);
}

function getCardBadgeLabel(item) {
  const eps = item.episodes || [];
  if (eps.length === 0) return 'SOON';
  const seasons = [...new Set(eps.map(e => e.season || 1))].sort((a, b) => a - b);
  if (seasons.length > 1) {
    return `S${seasons[0]}–S${seasons[seasons.length - 1]} • ${eps.length} EPS`;
  }
  return `${eps.length} ${eps.length === 1 ? 'EP' : 'EPS'}`;
}

function renderAnimeGrid(list) {
  const grid = document.getElementById('animeGrid');
  if (!grid) return;
  grid.innerHTML = '';

  if (!list || list.length === 0) {
    grid.innerHTML = '<p style="color: var(--text-muted); font-size: 0.85rem; padding: 20px; text-align: center; grid-column: span 2;">No anime or movie found.</p>';
    return;
  }

  const fragment = document.createDocumentFragment();
  list.forEach((item, index) => {
    const card = document.createElement('div');
    card.className = 'anime-card';
    const loadPriority = index < 6 ? 'eager' : 'lazy';
    const isMovie = (item.contentType === 'MOVIE' || item.isMovie === true);
    const hasNewEp = !isMovie && (item.episodes || []).some(ep => isEpisodeNew(ep));

    let topRightBadge = '';
    if (isMovie) {
      const mColor = /^#[0-9a-fA-F]{3,8}$/.test(item.movieTagColor || '') ? item.movieTagColor : '#f59e0b';
      topRightBadge = `<span class="badge-movie-custom" style="color: ${mColor}; border-color: ${mColor};">MOVIE</span>`;
    } else {
      topRightBadge = `<span class="badge-ep-count">${escapeHtml(getCardBadgeLabel(item))}</span>`;
    }

    const bottomNewBadge = hasNewEp ? `<span class="badge-card-new-ep">NEW EP</span>` : '';
    const posterSrc = getSafePosterUrl(item.poster, item.title || "Poster");

    card.innerHTML = `
      <div class="poster-wrap">
        <span class="badge-tamil">TAMIL</span>
        ${topRightBadge}
        ${bottomNewBadge}
        <img src="${escapeHtml(posterSrc)}" alt="${escapeHtml(item.title)}" loading="${loadPriority}" decoding="async" draggable="false">
      </div>
      <div class="card-meta">
        <h3>${escapeHtml(item.title)}</h3>
        <span class="genre-tag">${escapeHtml(item.genre || 'Anime')}</span>
      </div>
    `;

    card.onclick = () => activatePlayer(item.id);
    fragment.appendChild(card);
  });

  grid.appendChild(fragment);
}

function renderPlayerRecommendations(currentId, isMovieContext) {
  const section = document.getElementById('playerRecSection');
  const row = document.getElementById('playerRecRow');
  if (!section || !row) return;

  const others = animeDatabase.filter(a => a.id !== currentId);
  if (!isMovieContext || others.length === 0) {
    section.style.display = 'none';
    row.innerHTML = '';
    return;
  }

  const sorted = [...others].sort((a, b) => {
    const aM = (a.contentType === 'MOVIE' || a.isMovie) ? 1 : 0;
    const bM = (b.contentType === 'MOVIE' || b.isMovie) ? 1 : 0;
    return bM - aM;
  }).slice(0, 8);

  section.style.display = 'block';
  row.innerHTML = '';

  sorted.forEach(item => {
    const isM = (item.contentType === 'MOVIE' || item.isMovie === true);
    const mColor = /^#[0-9a-fA-F]{3,8}$/.test(item.movieTagColor || '') ? item.movieTagColor : '#f59e0b';
    const badgeHtml = isM
      ? `<span class="player-rec-badge" style="color: ${mColor}; border-color: ${mColor};">MOVIE</span>`
      : `<span class="player-rec-badge" style="color: var(--accent); border-color: var(--accent);">SERIES</span>`;
    const posterSrc = getSafePosterUrl(item.poster, item.title || "Poster");

    const card = document.createElement('div');
    card.className = 'player-rec-card';
    card.innerHTML = `
      <div class="player-rec-poster">
        ${badgeHtml}
        <img src="${escapeHtml(posterSrc)}" alt="${escapeHtml(item.title)}" loading="lazy" draggable="false">
      </div>
      <div class="player-rec-title">${escapeHtml(item.title)}</div>
    `;
    card.onclick = () => activatePlayer(item.id);
    row.appendChild(card);
  });
}

function pushViewState(viewName) {
  if (!history.state || history.state.view !== viewName) {
    history.pushState({ view: viewName }, '', `#${viewName}`);
  }
}

function handleUiBack() {
  closePlayerMenu();
  if (isScreenLocked) toggleScreenLock();
  if (history.state && ['player', 'modal', 'studio'].includes(history.state.view)) {
    history.back();
  } else {
    closePlayerViewUI();
    closeAllModalsUI();
    closeFullStudioUI();
  }
}

window.addEventListener('popstate', () => {
  const authModal = document.getElementById('authModal');
  const studioPage = document.getElementById('masterStudioPage');
  const playerBox = document.getElementById('playerBox');

  if (authModal && authModal.style.display === 'flex') { closeAllModalsUI(); return; }
  if (studioPage && studioPage.style.display === 'flex') { closeFullStudioUI(); return; }
  if (playerBox && playerBox.style.display === 'block') { closePlayerViewUI(); }
});

// ================= PLAYER, STREAMING & AUTO-NEXT BINGE MODE =================
function cancelAutoNext() {
  clearInterval(autoNextInterval);
  autoNextInterval = null;
  pendingNextAction = null;
  const overlay = document.getElementById('autoNextOverlay');
  if (overlay) overlay.style.display = 'none';
}

function playNextNow() {
  const action = pendingNextAction;
  cancelAutoNext();
  if (typeof action === 'function') action();
}

function triggerAutoNextCountdown() {
  const item = animeDatabase.find(a => a.id === currentAnimeId);
  if (!item || !item.episodes) return;
  const isMovie = (item.contentType === 'MOVIE' || item.isMovie === true);
  if (isMovie) return;

  const allEps = item.episodes;
  const seasonEps = allEps.filter(e => (e.season || 1) === currentSeason);
  const nextIdx = currentEpIndex + 1;

  let nextLabel = '';
  let nextFn = null;

  if (nextIdx < seasonEps.length) {
    const nextEp = seasonEps[nextIdx];
    nextLabel = `Season ${currentSeason} EP ${nextEp.ep}`;
    nextFn = () => {
      currentEpIndex = nextIdx;
      resumeTimestamp = 0;
      renderSeasonView(item, currentSeason, nextIdx);
    };
  } else {
    const availableSeasons = [...new Set(allEps.map(e => e.season || 1))].sort((a, b) => a - b);
    const nextSeasonNum = availableSeasons.find(s => s > currentSeason);
    if (nextSeasonNum) {
      nextLabel = `Season ${nextSeasonNum} EP 1`;
      nextFn = () => {
        resumeTimestamp = 0;
        renderSeasonView(item, nextSeasonNum, 0);
      };
    }
  }

  if (!nextFn) return;

  cancelAutoNext();
  pendingNextAction = nextFn;

  const overlay = document.getElementById('autoNextOverlay');
  const titleEl = document.getElementById('autoNextTitle');
  const countEl = document.getElementById('autoNextCountdown');
  if (!overlay || !titleEl || !countEl) return;

  let secondsLeft = 3;
  titleEl.innerText = nextLabel;
  countEl.innerText = `Playing in ${secondsLeft}s...`;
  overlay.style.display = 'flex';

  autoNextInterval = setInterval(() => {
    secondsLeft--;
    if (secondsLeft <= 0) {
      playNextNow();
    } else {
      countEl.innerText = `Playing in ${secondsLeft}s...`;
    }
  }, 1000);
}

function activatePlayer(animeId) {
  const item = animeDatabase.find(a => a.id === animeId);
  if (!item) return;

  cancelAutoNext();
  closePlayerMenu();
  if (isScreenLocked) toggleScreenLock();
  currentAnimeId = animeId;
  pushViewState('player');

  document.getElementById('mainBrowseView').style.display = 'none';
  document.getElementById('masterStudioPage').style.display = 'none';
  document.getElementById('playerBox').style.display = 'block';
  document.body.classList.add('player-active');
  document.getElementById('currentAnimeTitle').innerText = item.title;

  const isMovie = (item.contentType === 'MOVIE' || item.isMovie === true);
  const saved = getAnimeProgress(animeId);

  if (saved) {
    const targetSeason = saved.season || 1;
    const seasonEps = (item.episodes || []).filter(e => (e.season || 1) === targetSeason);
    let idx = seasonEps.findIndex(e => e.ep === saved.epNum);
    if (idx === -1) idx = (saved.epIdx < seasonEps.length) ? saved.epIdx : 0;

    resumeTimestamp = saved.currentTime || 0;
    currentSeason = targetSeason;
    renderSeasonView(item, currentSeason, idx);

    if (resumeTimestamp > 5) {
      const mins = Math.floor(resumeTimestamp / 60);
      const secs = Math.floor(resumeTimestamp % 60).toString().padStart(2, '0');
      showToast(isMovie ? `Resuming Movie at ${mins}:${secs}` : `Resuming S${targetSeason} EP ${saved.epNum} at ${mins}:${secs}`);
    }
  } else {
    resumeTimestamp = 0;
    currentSeason = 1;
    renderSeasonView(item, 1, 0);
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderSeasonView(item, season, targetIdx = 0) {
  cancelAutoNext();
  closePlayerMenu();
  currentSeason = season;
  updateBotDownloadButtons(item.id, currentSeason);

  const allEps = item.episodes || [];
  const isMovie = (item.contentType === 'MOVIE' || item.isMovie === true);

  const sectionHead = document.getElementById('episodesSectionHead');
  const epCountEl = document.getElementById('totalEpCount');
  const listContainer = document.getElementById('epVerticalList');
  if (!listContainer) return;
  listContainer.innerHTML = '';

  if (isMovie) {
    if (sectionHead) sectionHead.style.display = 'none';
    listContainer.classList.add('is-movie-mode');
    const movieEp = allEps[0];
    currentEpIndex = 0;

    listContainer.innerHTML = `
      <div class="movie-player-banner">
        <div class="movie-player-left">
          <span class="movie-pill-tag">FULL MOVIE</span>
          <span class="movie-banner-title">${escapeHtml(item.title)}</span>
        </div>
        <span class="ep-playing-tag">PLAYING</span>
      </div>
    `;

    const prevBtn = document.getElementById('prevEpBtn');
    const nextBtn = document.getElementById('nextEpBtn');
    if (prevBtn) prevBtn.style.display = 'none';
    if (nextBtn) nextBtn.style.display = 'none';

    renderPlayerRecommendations(item.id, true);
    if (movieEp) mountStream(movieEp, true);
    return;
  }

  listContainer.classList.remove('is-movie-mode');
  renderPlayerRecommendations(item.id, false);
  if (sectionHead) sectionHead.style.display = 'flex';
  const prevBtn = document.getElementById('prevEpBtn');
  const nextBtn = document.getElementById('nextEpBtn');
  if (prevBtn) prevBtn.style.display = 'flex';
  if (nextBtn) nextBtn.style.display = 'flex';

  const availableSeasons = [...new Set(allEps.map(e => e.season || 1))].sort((a, b) => a - b);
  if (availableSeasons.length === 0) availableSeasons.push(1);

  const seasonEps = allEps.filter(e => (e.season || 1) === currentSeason);
  currentEpIndex = (targetIdx !== null && targetIdx < seasonEps.length) ? targetIdx : 0;

  if (epCountEl) {
    epCountEl.innerText = `Season ${currentSeason} • ${seasonEps.length} Episodes`;
  }

  const saved = getAnimeProgress(item.id);

  const prevSeasonNum = availableSeasons.filter(s => s < currentSeason).pop();
  if (prevSeasonNum) {
    const prevWrap = document.createElement('div');
    prevWrap.className = 'season-nav-wrap';
    const prevBtnEl = document.createElement('button');
    prevBtnEl.type = 'button';
    prevBtnEl.className = 'season-nav-btn prev-season';
    prevBtnEl.innerHTML = `<span class="season-pill-arrow">←</span> <span>Back to <span class="season-pill-highlight">Season ${escapeHtml(prevSeasonNum)}</span></span>`;
    prevBtnEl.onclick = () => renderSeasonView(item, prevSeasonNum, 0);
    prevWrap.appendChild(prevBtnEl);
    listContainer.appendChild(prevWrap);
  }

  if (seasonEps.length === 0) {
    listContainer.innerHTML += '<p style="font-size:0.8rem; color:var(--text-muted); padding:10px;">No episodes uploaded for this season.</p>';
  } else {
    seasonEps.forEach((ep, idx) => {
      const row = document.createElement('div');
      const isPlaying = (idx === currentEpIndex);
      const isSavedEp = saved && (saved.season || 1) === currentSeason && saved.epNum === ep.ep;
      const showNewCorner = isEpisodeNew(ep);

      row.className = `ep-row-item ${isPlaying ? 'active' : ''}`;
      row.id = `ep-row-${idx}`;

      const newCornerHtml = showNewCorner ? '<span class="ep-new-corner-tag">NEW</span>' : '';

      let rightBadge = '';
      if (isPlaying) {
        rightBadge = '<span class="ep-playing-tag">PLAYING</span>';
      } else if (isSavedEp && saved.currentTime > 5) {
        const m = Math.floor(saved.currentTime / 60);
        const s = Math.floor(saved.currentTime % 60).toString().padStart(2, '0');
        rightBadge = `<span class="ep-resume-tag">RESUME ${m}:${s}</span>`;
      }

      row.innerHTML = `
        ${newCornerHtml}
        <div class="ep-row-left">
          <span class="ep-badge-num">EP ${escapeHtml(ep.ep)}</span>
          <span class="ep-row-title">${escapeHtml(ep.title || `Episode ${ep.ep}`)}</span>
        </div>
        ${rightBadge}
      `;

      row.onclick = () => {
        currentEpIndex = idx;
        resumeTimestamp = (isSavedEp && saved.currentTime > 5) ? saved.currentTime : 0;
        renderSeasonView(item, currentSeason, idx);
      };

      listContainer.appendChild(row);
    });
  }

  const nextSeasonNum = availableSeasons.find(s => s > currentSeason);
  if (nextSeasonNum) {
    const nextWrap = document.createElement('div');
    nextWrap.className = 'season-nav-wrap';
    const nextBtnEl = document.createElement('button');
    nextBtnEl.type = 'button';
    nextBtnEl.className = 'season-nav-btn next-season';
    nextBtnEl.innerHTML = `<span>Watch <span class="season-pill-highlight">Season ${escapeHtml(nextSeasonNum)}</span></span> <span class="season-pill-arrow">→</span>`;
    nextBtnEl.onclick = () => {
      renderSeasonView(item, nextSeasonNum, 0);
      window.scrollTo({ top: 260, behavior: 'smooth' });
    };
    nextWrap.appendChild(nextBtnEl);
    listContainer.appendChild(nextWrap);
  }

  if (seasonEps.length > 0) {
    updatePlayerUIForSeason(seasonEps);
    setTimeout(() => {
      const activeRow = document.getElementById(`ep-row-${currentEpIndex}`);
      if (activeRow) activeRow.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 80);
  }
}

function updatePlayerUIForSeason(episodes) {
  const prevBtn = document.getElementById('prevEpBtn');
  const nextBtn = document.getElementById('nextEpBtn');
  if (prevBtn) prevBtn.disabled = (currentEpIndex === 0);
  if (nextBtn) nextBtn.disabled = (currentEpIndex === episodes.length - 1);

  mountStream(episodes[currentEpIndex], false);
}

function closePlayerViewUI() {
  cancelAutoNext();
  closePlayerMenu();
  setBufferingVisible(false);
  if (isScreenLocked) toggleScreenLock();

  const playerBox = document.getElementById('playerBox');
  const mediaHost = document.getElementById('mediaHost');
  if (mediaHost) {
    const vid = mediaHost.querySelector('video');
    if (vid) { vid.pause(); vid.removeAttribute('src'); vid.load(); }
    mediaHost.innerHTML = '';
  }

  if (playerBox) playerBox.style.display = 'none';
  document.body.classList.remove('player-active');
  document.getElementById('mainBrowseView').style.display = 'block';
  renderContinueWatching();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function closePlayerView() {
  handleUiBack();
}

function changeEpisode(direction) {
  cancelAutoNext();
  closePlayerMenu();
  const item = animeDatabase.find(a => a.id === currentAnimeId);
  if (!item || !item.episodes) return;

  const seasonEps = item.episodes.filter(e => (e.season || 1) === currentSeason);
  const nextIdx = currentEpIndex + direction;

  if (nextIdx >= 0 && nextIdx < seasonEps.length) {
    currentEpIndex = nextIdx;
    resumeTimestamp = 0;
    renderSeasonView(item, currentSeason, nextIdx);
  }
}

function mountStream(ep, isMovieMode = false) {
  if (!ep) return;
  cancelAutoNext();
  setBufferingVisible(true);

  const labelPrefix = isMovieMode ? 'Full Movie' : (ep.title || 'Episode ' + ep.ep);
  const currentEpTitle = document.getElementById('currentEpTitle');
  if (currentEpTitle) {
    currentEpTitle.innerText = `${labelPrefix} • Loading Stream...`;
  }

  const mediaHost = document.getElementById('mediaHost');
  if (!mediaHost) return;

  const oldVid = mediaHost.querySelector('video');
  if (oldVid) { oldVid.pause(); oldVid.removeAttribute('src'); oldVid.load(); }
  mediaHost.innerHTML = '';

  let streamUrl = ep.stream_url ? ep.stream_url.trim() : '';
  currentRawStreamUrl = streamUrl;
  if (!streamUrl || !isSafeUrl(streamUrl, true)) {
    setBufferingVisible(false);
    mediaHost.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:var(--text-muted);font-size:0.85rem;padding:20px;">Stream link missing or invalid!</div>';
    return;
  }

  let directVideoUrl = streamUrl.includes('/watch/') ? streamUrl.replace('/watch/', '/') : streamUrl;

  const video = document.createElement('video');
  video.id = 'directVideo';
  video.controls = !isScreenLocked;
  video.controlsList = 'nodownload nofullscreen';
  video.disablePictureInPicture = true;
  video.autoplay = true;
  video.preload = 'metadata';
  video.playsInline = true;
  video.muted = false;
  video.defaultMuted = false;
  video.volume = 1.0;
  video.setAttribute('autoplay', '');
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', 'true');
  video.style.width = '100%';
  video.style.height = '100%';
  video.style.background = '#000';
  if (isFitScreen) video.classList.add('fit-cover');
  video.src = directVideoUrl;
  video.playbackRate = PLAYBACK_SPEEDS[currentSpeedIdx];

  const enforceAudioUnmute = () => {
    video.muted = false;
    video.defaultMuted = false;
    if (video.volume === 0) video.volume = 1.0;
  };

  const triggerInstantPlay = () => {
    enforceAudioUnmute();
    const p = video.play();
    if (p !== undefined) {
      p.then(() => {
        enforceAudioUnmute();
      }).catch(() => {
        video.muted = true;
        video.play().then(() => {
          enforceAudioUnmute();
        }).catch(() => {});
      });
    }
  };

  video.onwaiting = () => setBufferingVisible(true);
  video.onstalled = () => setBufferingVisible(true);
  video.oncanplay = () => {
    setBufferingVisible(false);
    enforceAudioUnmute();
  };

  video.onloadedmetadata = () => {
    enforceAudioUnmute();
    video.playbackRate = PLAYBACK_SPEEDS[currentSpeedIdx];
    if (resumeTimestamp > 0) {
      video.currentTime = resumeTimestamp;
      resumeTimestamp = 0;
    }
    triggerInstantPlay();
  };

  video.onplaying = () => {
    setBufferingVisible(false);
    enforceAudioUnmute();
    video.playbackRate = PLAYBACK_SPEEDS[currentSpeedIdx];
    if (currentEpTitle) {
      currentEpTitle.innerText = `${labelPrefix} • Now Streaming`;
    }
    setTimeout(() => {
      const noTracks = video.audioTracks && video.audioTracks.length === 0;
      const noMozAudio = typeof video.mozHasAudio !== 'undefined' && !video.mozHasAudio;
      const noWebkitBytes =
        typeof video.webkitAudioDecodedByteCount !== 'undefined' &&
        video.currentTime > 1.5 &&
        video.webkitAudioDecodedByteCount === 0;
      if (noTracks || noMozAudio || noWebkitBytes) {
        showToast("Unsupported audio codec — tap ⋮ → Fix Audio / External");
      }
    }, 2000);
  };

  video.ontimeupdate = () => {
    if (video.currentTime > 5 && (video.duration - video.currentTime > 5)) {
      saveAnimeProgress(currentAnimeId, currentSeason, currentEpIndex, ep.ep, video.currentTime, video.duration);
    }
  };

  video.onended = () => {
    setBufferingVisible(false);
    clearAnimeProgress(currentAnimeId);
    if (!isMovieMode) triggerAutoNextCountdown();
  };

  video.onerror = () => {
    setBufferingVisible(false);
    mediaHost.innerHTML = '';
    const frame = document.createElement('iframe');
    frame.src = streamUrl;
    frame.allow = "autoplay; fullscreen; encrypted-media; picture-in-picture";
    frame.allowFullscreen = true;
    frame.style.width = '100%';
    frame.style.height = '100%';
    frame.style.border = 'none';
    mediaHost.appendChild(frame);
  };

  mediaHost.appendChild(video);
  triggerInstantPlay();
}

function toggleFullScreen() {
  closePlayerMenu();
  const viewport = document.getElementById('viewport');
  const playerBox = document.getElementById('playerBox');

  if (!document.fullscreenElement && !document.webkitFullscreenElement && !playerBox.classList.contains('cinema-mode')) {
    if (viewport && viewport.requestFullscreen) {
      viewport.requestFullscreen().then(() => {
        if (screen.orientation && screen.orientation.lock) {
          screen.orientation.lock('landscape').catch(() => {});
        }
      }).catch(() => enableCinemaMode(playerBox));
    } else if (viewport && viewport.webkitRequestFullscreen) {
      viewport.webkitRequestFullscreen();
    } else {
      enableCinemaMode(playerBox);
    }
  } else {
    if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
    else if (document.webkitExitFullscreen) document.webkitExitFullscreen().catch(() => {});
    if (playerBox) playerBox.classList.remove('cinema-mode');
    if (screen.orientation && screen.orientation.unlock) {
      try { screen.orientation.unlock(); } catch (e) {}
    }
  }
}

function enableCinemaMode(box) {
  if (!box) return;
  box.classList.toggle('cinema-mode');
  if (screen.orientation && screen.orientation.lock) {
    screen.orientation.lock('landscape').catch(() => {});
  }
}

// ================= OWNER STUDIO: MOVIE MODE & OUTLINED BOX TAG =================
function setContentType(type) {
  selectedContentType = type;
  const seriesBtn = document.getElementById('typeSeriesBtn');
  const movieBtn = document.getElementById('typeMovieBtn');
  const colorBox = document.getElementById('movieColorConfig');
  const uploadTabs = document.getElementById('uploadModeTabs');
  const seasonEpRow = document.getElementById('seasonEpRow');
  const bulkGroup = document.getElementById('bulkUrlInputGroup');
  const singleGroup = document.getElementById('streamUrlInputGroup');
  const streamLabel = document.getElementById('streamUrlLabel');
  const submitBtn = document.getElementById('submitContentBtn');

  if (type === 'MOVIE') {
    if (seriesBtn) seriesBtn.classList.remove('active');
    if (movieBtn) movieBtn.classList.add('active');
    if (colorBox) colorBox.style.display = 'block';
    pickMovieColor(selectedMovieColor);

    if (!editingAnimeId) {
      if (uploadTabs) uploadTabs.style.display = 'none';
      if (seasonEpRow) seasonEpRow.style.display = 'none';
      if (bulkGroup) bulkGroup.style.display = 'none';
      if (singleGroup) singleGroup.style.display = 'block';
      if (streamLabel) streamLabel.innerText = 'Movie Stream / Direct Video URL';
      if (submitBtn) submitBtn.innerText = 'PUBLISH FULL MOVIE';
    }
  } else {
    if (seriesBtn) seriesBtn.classList.add('active');
    if (movieBtn) movieBtn.classList.remove('active');
    if (colorBox) colorBox.style.display = 'none';

    if (!editingAnimeId && !editingEpisodeRef) {
      if (uploadTabs) uploadTabs.style.display = 'grid';
      if (seasonEpRow) seasonEpRow.style.display = 'grid';
      if (streamLabel) streamLabel.innerText = 'Stream / Direct Video URL';
      setUploadMode(currentUploadMode);
    }
  }
}

function pickMovieColor(hex) {
  selectedMovieColor = /^#[0-9a-fA-F]{3,8}$/.test(hex || '') ? hex : '#f59e0b';
  const colorInput = document.getElementById('upMovieColor');
  const preview = document.getElementById('movieBadgePreview');
  if (colorInput) colorInput.value = selectedMovieColor;
  if (preview) {
    preview.style.color = selectedMovieColor;
    preview.style.borderColor = selectedMovieColor;
  }
}

function openAuthModal() {
  pushViewState('modal');
  const emailInput = document.getElementById('authEmail');
  const passInput = document.getElementById('authPassword');
  if (emailInput && auth.currentUser?.email) {
    emailInput.value = auth.currentUser.email;
  }
  if (passInput) passInput.value = '';
  document.getElementById('authError').style.display = 'none';
  document.getElementById('authModal').style.display = 'flex';
  setTimeout(() => {
    const target = emailInput && !emailInput.value.trim() ? emailInput : passInput;
    if (target) target.focus();
  }, 100);
}

async function verifyOwner() {
  const emailInput = document.getElementById('authEmail');
  const passInput = document.getElementById('authPassword');
  const authError = document.getElementById('authError');

  const emailVal = emailInput ? emailInput.value.trim() : '';
  const passVal = passInput ? passInput.value.trim() : '';

  if (!emailVal || !passVal) {
    authError.innerText = "Please enter both email and password.";
    authError.style.display = 'block';
    return;
  }

  try {
    const cred = await auth.signInWithEmailAndPassword(emailVal, passVal);
    if (!cred.user) {
      authError.innerText = "Access Denied: Unauthorized Account";
      authError.style.display = 'block';
      return;
    }

    const tokenResult = await cred.user.getIdTokenResult();

if (tokenResult.claims?.owner !== true) {
    await auth.signOut();

    authError.innerText =
        "Access Denied: Owner privilege required";

    authError.style.display = 'block';
    return;
}

    failedAttempts = 0;
    document.getElementById('authModal').style.display = 'none';
    authError.style.display = 'none';

    openFullStudioPage();
    showToast("Access Granted: Owner Studio Unlocked");
  } catch (err) {
    failedAttempts++;
    authError.innerText = `Authentication failed (${failedAttempts}/3): ${err.message}`;
    authError.style.display = 'block';
    if (passInput) passInput.value = '';

    if (failedAttempts >= 3) {
      alert("Security Alert: Too many failed sign-in attempts!");
      handleUiBack();
      failedAttempts = 0;
    }
  }
}

function openFullStudioPage() {
  if (!isAuthorizedOwnerDevice()) {
    openAuthModal();
    return;
  }
  pushViewState('studio');
  document.getElementById('mainBrowseView').style.display = 'none';
  document.getElementById('playerBox').style.display = 'none';
  document.body.classList.remove('player-active');

  const studioPage = document.getElementById('masterStudioPage');
  studioPage.style.display = 'flex';
  closeOwnerMessagesTab();

  setUploadMode('BULK');
  setContentType('SERIES');
  populateAnimeDropdown();
  filterOwnerAnimeList();
  renderKeywordsList();
  populateAnimeTitleDatalist();
  renderOwnerMessagesUI();
  renderManageList();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function closeFullStudioUI() {
  const studioPage = document.getElementById('masterStudioPage');
  if (studioPage) studioPage.style.display = 'none';
  closeOwnerMessagesTab();
  document.getElementById('mainBrowseView').style.display = 'block';
  resetFormState();
  try { await auth.signOut(); } catch (e) {}
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function closeAllModalsUI() {
  const authModal = document.getElementById('authModal');
  if (authModal) authModal.style.display = 'none';
}

function closeAllModals() {
  handleUiBack();
}

function setUploadMode(mode) {
  if (editingAnimeId || editingEpisodeRef || selectedContentType === 'MOVIE') return;
  currentUploadMode = mode;

  const bulkBtn = document.getElementById('modeBulkBtn');
  const singleBtn = document.getElementById('modeSingleBtn');
  const bulkGroup = document.getElementById('bulkUrlInputGroup');
  const singleGroup = document.getElementById('streamUrlInputGroup');
  const epLabel = document.getElementById('epNumLabel');
  const submitBtn = document.getElementById('submitContentBtn');

  if (mode === 'BULK') {
    if (bulkBtn) bulkBtn.classList.add('active');
    if (singleBtn) singleBtn.classList.remove('active');
    if (bulkGroup) bulkGroup.style.display = 'block';
    if (singleGroup) singleGroup.style.display = 'none';
    if (epLabel) epLabel.innerText = 'Start From Episode';
    if (submitBtn) submitBtn.innerText = 'BULK PUBLISH EPISODES';
    updateBulkPreview();
  } else {
    if (singleBtn) singleBtn.classList.add('active');
    if (bulkBtn) bulkBtn.classList.remove('active');
    if (bulkGroup) bulkGroup.style.display = 'none';
    if (singleGroup) singleGroup.style.display = 'block';
    if (epLabel) epLabel.innerText = 'Episode Number';
    if (submitBtn) submitBtn.innerText = 'PUBLISH EPISODE';
  }
}

function parseBulkLinks(rawText) {
  if (!rawText) return [];
  const lines = rawText.split(/\r?\n/);
  const urls = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
    if (match && isSafeUrl(match[0], false)) {
      urls.push(match[0]);
    }
  }
  return urls;
}

function updateBulkPreview() {
  const box = document.getElementById('bulkPreviewStatus');
  const raw = document.getElementById('upBulkUrls')?.value || '';
  if (!box) return;

  const urls = parseBulkLinks(raw);
  const seasonNum = parseInt(document.getElementById('upSeasonNum')?.value) || 1;
  const startEp = parseInt(document.getElementById('upEpNum')?.value) || 1;

  if (urls.length === 0) {
    box.className = 'bulk-preview-box';
    box.innerText = `0 valid links detected (Max ${MAX_BULK_PER_SESSION} per batch)`;
    return;
  }

  const endEp = startEp + urls.length - 1;
  if (urls.length > MAX_BULK_PER_SESSION) {
    box.className = 'bulk-preview-box limit-warn';
    box.innerHTML = `[!] <strong>${urls.length} links detected</strong> — Limit is <strong>${MAX_BULK_PER_SESSION} episodes per batch</strong>.`;
  } else {
    box.className = 'bulk-preview-box';
    box.innerHTML = `READY • <strong>${urls.length} Episode${urls.length > 1 ? 's' : ''}</strong> (Season ${seasonNum} • EP ${startEp} to EP ${endEp})`;
  }
}

function filterOwnerAnimeList() {
  const searchInput = document.getElementById('ownerAnimeSearch');
  const dropdown = document.getElementById('animeSelectDropdown');
  if (!dropdown) return;

  const query = searchInput ? searchInput.value.trim().toLowerCase() : '';
  if (!query) return;

  const match = animeDatabase.find(a =>
    (a.title || '').toLowerCase().includes(query) || (a.genre && a.genre.toLowerCase().includes(query))
  );

  if (match && dropdown.value !== match.id) {
    dropdown.value = match.id;
    handleAnimeDropdownChange();
  }
}

function populateAnimeDropdown() {
  const dropdown = document.getElementById('animeSelectDropdown');
  if (!dropdown) return;

  const currentVal = dropdown.value;
  dropdown.innerHTML = '<option value="NEW">+ Add New Anime / Movie</option>';
  animeDatabase.forEach(item => {
    const opt = document.createElement('option');
    opt.value = item.id;
    const isMovie = (item.contentType === 'MOVIE' || item.isMovie);
    opt.innerText = isMovie ? `[MOVIE] ${item.title}` : `${item.title} (${(item.episodes || []).length} Eps)`;
    dropdown.appendChild(opt);
  });

  if (currentVal && (currentVal === 'NEW' || animeDatabase.some(a => a.id === currentVal))) {
    dropdown.value = currentVal;
  } else {
    dropdown.value = 'NEW';
  }
  handleAnimeDropdownChange();
}

function handleAnimeDropdownChange() {
  const dropdown = document.getElementById('animeSelectDropdown');
  const selected = dropdown.value;

  if (editingAnimeId || editingEpisodeRef) {
    editingAnimeId = null;
    editingEpisodeRef = null;
    document.getElementById('upStreamUrl').value = '';
    const submitBtn = document.getElementById('submitContentBtn');
    submitBtn.style.background = '';
    document.getElementById('cancelEditBtn').style.display = 'none';
  }

  const titleGroup = document.getElementById('titleInputGroup');
  const posterGroup = document.getElementById('posterInputGroup');
  const genreGroup = document.getElementById('genreInputGroup');
  const typeGroup = document.getElementById('contentTypeGroup');
  const epNumInput = document.getElementById('upEpNum');
  const seasonInput = document.getElementById('upSeasonNum');

  if (selected === 'NEW') {
    titleGroup.style.display = 'block';
    posterGroup.style.display = 'block';
    genreGroup.style.display = 'block';
    typeGroup.style.display = 'block';
    document.getElementById('upTitle').value = '';
    document.getElementById('upPoster').value = '';
    document.getElementById('upGenre').value = '';
    setContentType('SERIES');
    seasonInput.value = '1';
    epNumInput.value = '1';
  } else {
    const item = animeDatabase.find(a => a.id === selected);
    if (item) {
      titleGroup.style.display = 'none';
      posterGroup.style.display = 'none';
      genreGroup.style.display = 'none';
      typeGroup.style.display = 'none';

      const isMovie = (item.contentType === 'MOVIE' || item.isMovie === true);
      if (isMovie) {
        selectedContentType = 'MOVIE';
        document.getElementById('uploadModeTabs').style.display = 'none';
        document.getElementById('seasonEpRow').style.display = 'none';
        document.getElementById('bulkUrlInputGroup').style.display = 'none';
        document.getElementById('streamUrlInputGroup').style.display = 'block';
        document.getElementById('streamUrlLabel').innerText = 'Replace Movie Stream URL';
        document.getElementById('submitContentBtn').innerText = 'UPDATE MOVIE LINK';
      } else {
        selectedContentType = 'SERIES';
        document.getElementById('uploadModeTabs').style.display = 'grid';
        document.getElementById('seasonEpRow').style.display = 'grid';
        setUploadMode(currentUploadMode);

        const allEps = item.episodes || [];
        const currentSeasonInputVal = parseInt(seasonInput.value) || 1;
        const seasonEps = allEps.filter(e => (e.season || 1) === currentSeasonInputVal);
        epNumInput.value = seasonEps.length + 1;
      }
    }
  }

  updateBulkPreview();
  renderManageList();
}

function startEditAnime(animeId) {
  const item = animeDatabase.find(a => a.id === animeId);
  if (!item) return;

  editingAnimeId = animeId;
  editingEpisodeRef = null;

  document.getElementById('uploadModeTabs').style.display = 'none';
  document.getElementById('titleInputGroup').style.display = 'block';
  document.getElementById('posterInputGroup').style.display = 'block';
  document.getElementById('genreInputGroup').style.display = 'block';
  document.getElementById('contentTypeGroup').style.display = 'block';

  document.getElementById('upTitle').value = item.title || '';
  document.getElementById('upPoster').value = item.poster || '';
  document.getElementById('upGenre').value = item.genre || '';

  const isMovie = (item.contentType === 'MOVIE' || item.isMovie === true);
  selectedMovieColor = item.movieTagColor || '#f59e0b';
  setContentType(isMovie ? 'MOVIE' : 'SERIES');

  document.getElementById('seasonEpRow').style.display = 'none';
  document.getElementById('streamUrlInputGroup').style.display = 'none';
  document.getElementById('bulkUrlInputGroup').style.display = 'none';

  const submitBtn = document.getElementById('submitContentBtn');
  submitBtn.innerText = 'SAVE INFO & TAG';
  submitBtn.style.background = '#10b981';

  document.getElementById('cancelEditBtn').style.display = 'block';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function startEditEpisode(animeId, seasonNumber, epNumber) {
  const item = animeDatabase.find(a => a.id === animeId);
  if (!item || !item.episodes) return;

  const targetEp = item.episodes.find(e => (e.season || 1) === seasonNumber && e.ep === epNumber);
  if (!targetEp) return;

  const isMovie = (item.contentType === 'MOVIE' || item.isMovie === true);

  editingAnimeId = null;
  editingEpisodeRef = { animeId, season: seasonNumber, ep: epNumber, isMovie };

  document.getElementById('uploadModeTabs').style.display = 'none';
  document.getElementById('titleInputGroup').style.display = 'none';
  document.getElementById('posterInputGroup').style.display = 'none';
  document.getElementById('genreInputGroup').style.display = 'none';
  document.getElementById('contentTypeGroup').style.display = 'none';
  document.getElementById('bulkUrlInputGroup').style.display = 'none';

  document.getElementById('seasonEpRow').style.display = isMovie ? 'none' : 'grid';
  document.getElementById('streamUrlInputGroup').style.display = 'block';
  document.getElementById('epNumLabel').innerText = 'Episode Number';
  document.getElementById('streamUrlLabel').innerText = isMovie ? 'Movie Stream URL' : 'Stream / Direct Video URL';

  document.getElementById('upSeasonNum').value = targetEp.season || 1;
  document.getElementById('upEpNum').value = targetEp.ep;
  document.getElementById('upStreamUrl').value = targetEp.stream_url || '';

  const submitBtn = document.getElementById('submitContentBtn');
  submitBtn.innerText = isMovie ? 'SAVE MOVIE LINK' : `SAVE S${seasonNumber} EP ${epNumber}`;
  submitBtn.style.background = '#10b981';

  document.getElementById('cancelEditBtn').style.display = 'block';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function resetFormState() {
  editingAnimeId = null;
  editingEpisodeRef = null;

  document.getElementById('upTitle').value = '';
  document.getElementById('upPoster').value = '';
  document.getElementById('upGenre').value = '';
  document.getElementById('upStreamUrl').value = '';
  document.getElementById('upBulkUrls').value = '';

  const submitBtn = document.getElementById('submitContentBtn');
  submitBtn.style.background = '';
  document.getElementById('cancelEditBtn').style.display = 'none';

  handleAnimeDropdownChange();
}

async function submitNewContent() {
  if (!isAuthorizedOwnerDevice()) {
    showToast("Owner login required", true);
    return;
  }

  if (editingAnimeId) {
    const updatedTitle = document.getElementById('upTitle').value.trim();
    const updatedPoster = document.getElementById('upPoster').value.trim();
    const updatedGenre = document.getElementById('upGenre').value.trim();

    if (!updatedTitle) { showToast("Title cannot be empty!", true); return; }

    try {
      await db.collection("animes").doc(editingAnimeId).update({
        title: updatedTitle,
        poster: updatedPoster,
        genre: updatedGenre,
        contentType: selectedContentType,
        isMovie: selectedContentType === 'MOVIE',
        movieTagColor: selectedMovieColor
      });
      showToast(`Updated "${updatedTitle}" successfully`);
      resetFormState();
    } catch (error) { showToast("Update failed: " + error.message, true); }
    return;
  }

  if (editingEpisodeRef) {
    const { animeId, season: oldSeason, ep: oldEp, isMovie } = editingEpisodeRef;
    const newSeason = isMovie ? 1 : (parseInt(document.getElementById('upSeasonNum').value) || 1);
    const newEp = isMovie ? 1 : (parseInt(document.getElementById('upEpNum').value) || 1);
    const newStreamUrl = document.getElementById('upStreamUrl').value.trim();

    if (!newStreamUrl) { showToast("Stream URL cannot be empty!", true); return; }
    const item = animeDatabase.find(a => a.id === animeId);
    if (!item) return;

    try {
      let updatedEpisodes = [...(item.episodes || [])];
      const targetIdx = updatedEpisodes.findIndex(e => (e.season || 1) === oldSeason && e.ep === oldEp);

      if (targetIdx > -1) {
        const existingEp = updatedEpisodes[targetIdx];
        updatedEpisodes[targetIdx] = {
          ...existingEp,
          season: newSeason,
          ep: newEp,
          title: isMovie ? 'Full Movie' : `Season ${newSeason} EP ${newEp}`,
          stream_url: newStreamUrl
        };
        updatedEpisodes.sort((a, b) => ((a.season || 1) - (b.season || 1)) || (a.ep - b.ep));

        await db.collection("animes").doc(animeId).update({ episodes: updatedEpisodes });
        showToast(isMovie ? 'Updated Movie Stream Link' : `Updated S${newSeason} EP ${newEp}`);
        resetFormState();
      }
    } catch (error) { showToast("Update failed: " + error.message, true); }
    return;
  }

  const dropdown = document.getElementById('animeSelectDropdown');
  const selectedAnimeId = dropdown.value;
  const nowTimestamp = Date.now();

  if (selectedContentType === 'MOVIE') {
    const streamUrl = document.getElementById('upStreamUrl').value.trim();
    if (!streamUrl) { showToast("Movie Stream URL is required!", true); return; }

    const movieEpObj = {
      season: 1,
      ep: 1,
      title: 'Full Movie',
      stream_url: streamUrl,
      isNew: false,
      addedAt: nowTimestamp
    };

    try {
      if (selectedAnimeId === 'NEW') {
        const title = document.getElementById('upTitle').value.trim();
        const poster = document.getElementById('upPoster').value.trim() || 'https://via.placeholder.com/300x450/12151e/00f2fe?text=' + encodeURIComponent(title);
        const genre = document.getElementById('upGenre').value.trim() || 'Tamil Dubbed Movie';

        if (!title) { showToast("Movie Title is required!", true); return; }

        const docRef = await db.collection("animes").add({
          title,
          poster,
          genre,
          contentType: 'MOVIE',
          isMovie: true,
          movieTagColor: selectedMovieColor,
          episodes: [movieEpObj]
        });

        showToast(`Movie "${title}" Published`);
        document.getElementById('upStreamUrl').value = '';
        dropdown.value = docRef.id;
        handleAnimeDropdownChange();
        filterOwnerAnimeList();
      } else {
        await db.collection("animes").doc(selectedAnimeId).update({
          contentType: 'MOVIE',
          isMovie: true,
          episodes: [movieEpObj]
        });
        showToast(`Movie Stream Updated`);
        document.getElementById('upStreamUrl').value = '';
      }
    } catch (error) { showToast("Movie save failed: " + error.message, true); }
    return;
  }

  const seasonNum = parseInt(document.getElementById('upSeasonNum').value) || 1;
  const startEpNum = parseInt(document.getElementById('upEpNum').value) || 1;

  if (currentUploadMode === 'BULK') {
    const rawBulk = document.getElementById('upBulkUrls').value;
    const urls = parseBulkLinks(rawBulk);

    if (urls.length === 0) {
      showToast("Paste at least 1 valid stream link!", true);
      return;
    }

    if (urls.length > MAX_BULK_PER_SESSION) {
      showToast(`Max ${MAX_BULK_PER_SESSION} episodes per batch!`, true);
      return;
    }

    const newBatchEpisodes = urls.map((url, index) => {
      const epNumber = startEpNum + index;
      return {
        season: seasonNum,
        ep: epNumber,
        title: `Season ${seasonNum} EP ${epNumber}`,
        stream_url: url,
        isNew: true,
        addedAt: nowTimestamp
      };
    });

    try {
      if (selectedAnimeId === 'NEW') {
        const title = document.getElementById('upTitle').value.trim();
        const poster = document.getElementById('upPoster').value.trim() || 'https://via.placeholder.com/300x450/12151e/00f2fe?text=' + encodeURIComponent(title);
        const genre = document.getElementById('upGenre').value.trim() || 'Tamil Dubbed';

        if (!title) { showToast("Title is required!", true); return; }

        const docRef = await db.collection("animes").add({
          title,
          poster,
          genre,
          contentType: 'SERIES',
          isMovie: false,
          movieTagColor: selectedMovieColor,
          episodes: newBatchEpisodes
        });

        showToast(`"${title}" Created (${newBatchEpisodes.length} Episodes)`);
        document.getElementById('upBulkUrls').value = '';
        dropdown.value = docRef.id;
        handleAnimeDropdownChange();
        filterOwnerAnimeList();
      } else {
        let item = animeDatabase.find(a => a.id === selectedAnimeId);
        if (!item) return;

        let updatedEpisodes = (item.episodes || []).map(ep => ({ ...ep, isNew: false }));

        newBatchEpisodes.forEach((newEp) => {
          const existingIdx = updatedEpisodes.findIndex(e => (e.season || 1) === newEp.season && e.ep === newEp.ep);
          if (existingIdx > -1) {
            updatedEpisodes[existingIdx] = newEp;
          } else {
            updatedEpisodes.push(newEp);
          }
        });

        updatedEpisodes.sort((a, b) => ((a.season || 1) - (b.season || 1)) || (a.ep - b.ep));

        await db.collection("animes").doc(selectedAnimeId).update({ episodes: updatedEpisodes });
        showToast(`Published ${newBatchEpisodes.length} NEW Episodes (EP ${startEpNum}–${startEpNum + newBatchEpisodes.length - 1})`);
        document.getElementById('upBulkUrls').value = '';
        document.getElementById('upEpNum').value = startEpNum + newBatchEpisodes.length;
        updateBulkPreview();
      }
    } catch (error) {
      showToast("Bulk save failed: " + error.message, true);
    }
    return;
  }

  const streamUrl = document.getElementById('upStreamUrl').value.trim();
  if (!streamUrl) { showToast("Stream URL is required!", true); return; }

  const singleNewEp = {
    season: seasonNum,
    ep: startEpNum,
    title: `Season ${seasonNum} EP ${startEpNum}`,
    stream_url: streamUrl,
    isNew: true,
    addedAt: nowTimestamp
  };

  try {
    if (selectedAnimeId === 'NEW') {
      const title = document.getElementById('upTitle').value.trim();
      const poster = document.getElementById('upPoster').value.trim() || 'https://via.placeholder.com/300x450/12151e/00f2fe?text=' + encodeURIComponent(title);
      const genre = document.getElementById('upGenre').value.trim() || 'Tamil Dubbed';

      if (!title) { showToast("Title is required!", true); return; }

      const docRef = await db.collection("animes").add({
        title,
        poster,
        genre,
        contentType: 'SERIES',
        isMovie: false,
        movieTagColor: selectedMovieColor,
        episodes: [singleNewEp]
      });

      showToast(`"${title}" Created`);
      dropdown.value = docRef.id;
      handleAnimeDropdownChange();
      filterOwnerAnimeList();
    } else {
      let item = animeDatabase.find(a => a.id === selectedAnimeId);
      if (!item) return;

      let updatedEpisodes = (item.episodes || []).map(ep => ({ ...ep, isNew: false }));
      const epIdx = updatedEpisodes.findIndex(e => (e.season || 1) === seasonNum && e.ep === startEpNum);

      if (epIdx > -1) {
        updatedEpisodes[epIdx] = singleNewEp;
      } else {
        updatedEpisodes.push(singleNewEp);
        updatedEpisodes.sort((a, b) => ((a.season || 1) - (b.season || 1)) || (a.ep - b.ep));
      }

      await db.collection("animes").doc(selectedAnimeId).update({ episodes: updatedEpisodes });
      showToast(`Added Season ${seasonNum} EP ${startEpNum} with NEW tag`);
    }

    document.getElementById('upStreamUrl').value = '';
    document.getElementById('upEpNum').value = startEpNum + 1;
  } catch (error) { showToast("Cloud save failed: " + error.message, true); }
}

async function clearNewBadgesForAnime(animeId) {
  if (!isAuthorizedOwnerDevice()) return;
  const item = animeDatabase.find(a => a.id === animeId);
  if (!item || !item.episodes) return;
  const cleaned = item.episodes.map(ep => ({ ...ep, isNew: false }));
  try {
    await db.collection("animes").doc(animeId).update({ episodes: cleaned });
    showToast("Cleared NEW badges");
  } catch (e) { showToast("Error: " + e.message, true); }
}

function renderManageList() {
  const listContainer = document.getElementById('manageList');
  const dropdown = document.getElementById('animeSelectDropdown');
  const heading = document.getElementById('manageSectionHeading');
  if (!listContainer || !dropdown) return;

  listContainer.innerHTML = '';
  const selectedId = dropdown.value;

  if (!selectedId || selectedId === 'NEW') {
    if (heading) heading.innerText = 'SELECTED TITLE DETAILS';
    listContainer.innerHTML = '<p style="font-size: 0.78rem; color: var(--text-muted); text-align: center; padding: 14px; background: #090a0f; border-radius: 8px; border: 1px dashed var(--surface-border);">Select an anime or movie above to manage its episodes, links, and tags.</p>';
    return;
  }

  const item = animeDatabase.find(a => a.id === selectedId);
  if (!item) return;

  const isMovie = (item.contentType === 'MOVIE' || item.isMovie === true);
  if (heading) heading.innerText = `MANAGE: ${(item.title || '').toUpperCase()}`;

  const card = document.createElement('div');
  card.className = 'manage-item';

  const hasNew = !isMovie && (item.episodes || []).some(ep => isEpisodeNew(ep));
  const clearNewBtnHtml = hasNew
    ? `<button type="button" onclick="clearNewBadgesForAnime('${escapeHtml(item.id)}')" style="background: #7e22ce; color: #fff; border: none; padding: 5px 8px; border-radius: 6px; font-size: 0.72rem; font-weight: 600; cursor: pointer;">Clear NEW</button>`
  const header = document.createElement('div');

header.style.display = 'flex';
header.style.justifyContent = 'space-between';
header.style.alignItems = 'center';
header.style.flexWrap = 'wrap';
header.style.gap = '6px';

const title = document.createElement('strong');
title.style.color = '#fff';
title.style.fontSize = '0.9rem';
title.textContent = `${isMovie ? '[MOVIE] ' : ''}${item.title || ''}`;

const actions = document.createElement('div');
actions.style.display = 'flex';
actions.style.gap = '6px';
actions.style.flexWrap = 'wrap';

function createActionButton(text, callback) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  button.addEventListener('click', callback);
  return button;
}

if (hasNew) {
  const clearButton = createActionButton(
    'Clear NEW',
    () => clearNewBadgesForAnime(item.id)
  );

  clearButton.style.cssText =
    'background:#7e22ce;color:#fff;border:none;padding:5px 8px;border-radius:6px;font-size:0.72rem;font-weight:600;cursor:pointer;';

  actions.appendChild(clearButton);
}

const editButton = createActionButton(
  '✎ Edit Info / Tag',
  () => startEditAnime(item.id)
);

editButton.style.cssText =
  'background:#2563eb;color:#fff;border:none;padding:5px 9px;border-radius:6px;font-size:0.72rem;font-weight:600;cursor:pointer;';

const deleteButton = createActionButton(
  isMovie ? 'Delete Movie' : 'Delete Series',
  () => removeAnime(item.id)
);

deleteButton.className = 'btn-delete';

actions.appendChild(editButton);
actions.appendChild(deleteButton);

header.appendChild(title);
header.appendChild(actions);
card.appendChild(header);

  const epWrap = document.createElement('div');
  epWrap.style.display = 'flex';
  epWrap.style.flexWrap = 'wrap';
  epWrap.style.gap = '6px';
  epWrap.style.marginTop = '8px';

  const eps = item.episodes || [];
  if (eps.length === 0) {
    epWrap.innerHTML = '<span style="font-size: 0.74rem; color: #7e8b9b;">No stream link uploaded yet</span>';
  } else if (isMovie) {
    const badge = document.createElement('span');
    badge.className = 'ep-chip';
    badge.innerHTML = `<span class="ep-edit-label">✎ Edit Full Movie Link</span>`;
    badge.onclick = (e) => { e.stopPropagation(); startEditEpisode(item.id, 1, 1); };
    epWrap.appendChild(badge);
  } else {
    eps.forEach((ep) => {
      const sNum = ep.season || 1;
      const isNew = isEpisodeNew(ep);
      const badge = document.createElement('span');
      badge.className = `ep-chip ${isNew ? 'is-new-chip' : ''}`;
      badge.innerHTML = `
        <span class="ep-edit-label">✎ S${escapeHtml(sNum)} EP${escapeHtml(ep.ep)}</span>
        ${isNew ? '<span class="chip-new-dot">NEW</span>' : ''}
        <span class="ep-del-x" style="color: #ff6b6b; font-weight: bold; padding-left: 4px;">✕</span>
      `;
      badge.querySelector('.ep-edit-label').onclick = (e) => { e.stopPropagation(); startEditEpisode(item.id, sNum, ep.ep); };
      badge.querySelector('.ep-del-x').onclick = (e) => { e.stopPropagation(); removeSingleEpisode(item.id, sNum, ep.ep); };
      epWrap.appendChild(badge);
    });
  }

  card.appendChild(epWrap);
  listContainer.appendChild(card);
}

async function removeSingleEpisode(animeId, seasonNumber, epNumber) {
  if (!isAuthorizedOwnerDevice()) return;
  if (!confirm(`Are you sure you want to delete Season ${seasonNumber} Episode ${epNumber}?`)) return;
  const item = animeDatabase.find(a => a.id === animeId);
  if (!item || !item.episodes) return;

  const filtered = item.episodes.filter(e => !((e.season || 1) === seasonNumber && e.ep === epNumber));
  try {
    await db.collection("animes").doc(animeId).update({ episodes: filtered });
    showToast(`Season ${seasonNumber} EP ${epNumber} deleted`, true);
  } catch (error) { showToast("Delete error: " + error.message, true); }
}

async function removeAnime(animeId) {
  if (!isAuthorizedOwnerDevice()) return;
  if (!confirm("Are you sure you want to delete this ENTIRE anime / movie?")) return;
  try {
    await db.collection("animes").doc(animeId).delete();
    clearAnimeProgress(animeId);
    document.getElementById('animeSelectDropdown').value = 'NEW';
    handleAnimeDropdownChange();
    filterOwnerAnimeList();
    if (currentAnimeId === animeId) closePlayerViewUI();
    showToast("Removed completely", true);
  } catch (error) { showToast("Delete error: " + error.message, true); }
}

loadCachedAlerts();
loadCachedKeywords();
loadInstantCache();
initRealtimeSync();
initKeywordsRealtimeSync();
