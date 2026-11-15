// Firebase Configuration
const firebaseConfig = {
  apiKey: "AIzaSyBYqQXQsW-zHFzoNQ5CqUvxUcKw0iXdJ20",
  authDomain: "anime-portal-tamil-3486b.firebaseapp.com",
  projectId: "anime-portal-tamil-3486b",
  storageBucket: "anime-portal-tamil-3486b.firebasestorage.app",
  messagingSenderId: "1048898637000",
  appId: "1:1048898637000:web:14fcc1776242f1401429fd"
};

// Initialize Firebase, Firestore & Auth
if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}
const db = firebase.firestore();
const auth = firebase.auth();

// Enable Firestore Offline Persistence for Instant Repeat Loads
db.enablePersistence({ synchronizeTabs: true }).catch(() => {});

// Owner Credentials
const OWNER_PASSWORD = "Kettavan77";
const OWNER_EMAIL = "m87496740@gmail.com";

const CACHE_KEY = "portal_anime_cache_v1";
const ANIME_HISTORY_KEY = "portal_anime_history_v1";

let currentAnimeId = null;
let currentEpIndex = 0;
let currentSeason = 1;
let animeDatabase = [];
let resumeTimestamp = 0;
let failedAttempts = 0;
let editingAnimeId = null;
let editingEpisodeRef = null;
let searchDebounceTimer = null;

// ================= SECRET 5-TAP OWNER TRIGGER =================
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

// Optional URL shortcut (?owner=1)
if (new URLSearchParams(window.location.search).get('owner') === '1') {
  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => openAuthModal(), 200);
  });
}

// ================= ANTI-SAVE / LONG-PRESS SECURITY =================
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('dragstart', (e) => e.preventDefault());
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && ['s', 'u', 'p'].includes(e.key.toLowerCase())) {
    e.preventDefault();
  }
});

// ================= PER-ANIME WATCH HISTORY HELPERS =================
function getAllAnimeHistory() {
  try {
    return JSON.parse(localStorage.getItem(ANIME_HISTORY_KEY)) || {};
  } catch (e) {
    return {};
  }
}

function getAnimeProgress(animeId) {
  return getAllAnimeHistory()[animeId] || null;
}

function saveAnimeProgress(animeId, season, epIdx, epNum, time, duration) {
  if (!animeId) return;
  const all = getAllAnimeHistory();
  all[animeId] = {
    season: season,
    epIdx: epIdx,
    epNum: epNum,
    currentTime: time,
    duration: duration,
    updatedAt: Date.now()
  };
  try {
    localStorage.setItem(ANIME_HISTORY_KEY, JSON.stringify(all));
  } catch (e) {}
}

function clearAnimeProgress(animeId) {
  if (!animeId) return;
  const all = getAllAnimeHistory();
  delete all[animeId];
  try {
    localStorage.setItem(ANIME_HISTORY_KEY, JSON.stringify(all));
  } catch (e) {}
}

// 1. Instant Zero-Bandwidth Home Page Boot (No Background Video Pre-Fetching)
function loadInstantCache() {
  try {
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached) {
      animeDatabase = JSON.parse(cached);
      renderAnimeGrid(animeDatabase);
      populateAnimeDropdown();
      filterOwnerAnimeList();
      renderManageList();
    }
  } catch (e) {}
}

// 2. Realtime Firestore Sync + Cache Update
function initRealtimeSync() {
  db.collection("animes").onSnapshot((snapshot) => {
    const freshList = [];
    snapshot.forEach((doc) => {
      freshList.push({ id: doc.id, ...doc.data() });
    });

    animeDatabase = freshList;
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(freshList));
    } catch (e) {}

    renderAnimeGrid(animeDatabase);
    populateAnimeDropdown();
    filterOwnerAnimeList();
    renderManageList();
  }, (error) => {
    console.error("Firestore sync error:", error);
  });
}

// Toast Notification System
function showToast(message, isDanger = false) {
  const toast = document.getElementById('toastNotification');
  if (!toast) return;

  toast.innerText = message;
  toast.className = 'toast-box show' + (isDanger ? ' toast-danger' : '');

  setTimeout(() => {
    toast.classList.remove('show');
  }, 2500);
}

// Clean Fast Anime Grid (100% Bandwidth Dedicated to Posters & UI)
function renderAnimeGrid(list) {
  const grid = document.getElementById('animeGrid');
  if (!grid) return;
  grid.innerHTML = '';

  if (!list || list.length === 0) {
    grid.innerHTML = '<p style="color: var(--text-muted); font-size: 0.85rem; padding: 20px; text-align: center; grid-column: span 2;">No anime found.</p>';
    return;
  }

  const fragment = document.createDocumentFragment();

  list.forEach((item, index) => {
    const card = document.createElement('div');
    card.className = 'anime-card';
    const loadPriority = index < 6 ? 'eager' : 'lazy';

    card.innerHTML = `
      <div class="poster-wrap">
        <span class="badge-tamil">TAMIL</span>
        <img src="${item.poster || 'https://via.placeholder.com/300x450/12151e/00f2fe?text=Poster'}" alt="${item.title}" loading="${loadPriority}" decoding="async" draggable="false">
      </div>
      <div class="card-meta">
        <h3>${item.title}</h3>
        <span class="genre-tag">${item.genre || 'Anime'}</span>
      </div>
    `;

    card.onclick = () => activatePlayer(item.id);
    fragment.appendChild(card);
  });

  grid.appendChild(fragment);
}

// ================= MOBILE BACK BUTTON / GESTURE NAVIGATION =================
function pushViewState(viewName) {
  if (!history.state || history.state.view !== viewName) {
    history.pushState({ view: viewName }, '', `#${viewName}`);
  }
}

function handleUiBack() {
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

  if (authModal && authModal.style.display === 'flex') {
    closeAllModalsUI();
    return;
  }

  if (studioPage && studioPage.style.display === 'flex') {
    closeFullStudioUI();
    return;
  }

  if (playerBox && playerBox.style.display === 'block') {
    closePlayerViewUI();
  }
});

// ================= PLAYER & SEASON VIEW =================
function activatePlayer(animeId) {
  const item = animeDatabase.find(a => a.id === animeId);
  if (!item) return;

  currentAnimeId = animeId;
  pushViewState('player');

  document.getElementById('mainBrowseView').style.display = 'none';
  document.getElementById('masterStudioPage').style.display = 'none';
  document.getElementById('playerBox').style.display = 'block';
  document.body.classList.add('player-active');
  document.getElementById('currentAnimeTitle').innerText = item.title;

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
      showToast(`Resuming S${targetSeason} EP ${saved.epNum} at ${mins}:${secs}`);
    }
  } else {
    resumeTimestamp = 0;
    currentSeason = 1;
    renderSeasonView(item, 1, 0);
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderSeasonView(item, season, targetIdx = 0) {
  currentSeason = season;
  const allEps = item.episodes || [];
  const availableSeasons = [...new Set(allEps.map(e => e.season || 1))].sort((a, b) => a - b);
  if (availableSeasons.length === 0) availableSeasons.push(1);

  const seasonEps = allEps.filter(e => (e.season || 1) === currentSeason);
  currentEpIndex = (targetIdx !== null && targetIdx < seasonEps.length) ? targetIdx : 0;

  const epCountEl = document.getElementById('totalEpCount');
  if (epCountEl) {
    epCountEl.innerText = `Season ${currentSeason} • ${seasonEps.length} Episodes`;
  }

  const listContainer = document.getElementById('epVerticalList');
  if (!listContainer) return;
  listContainer.innerHTML = '';

  const saved = getAnimeProgress(item.id);

  const prevSeasonNum = availableSeasons.filter(s => s < currentSeason).pop();
  if (prevSeasonNum) {
    const prevBtn = document.createElement('button');
    prevBtn.className = 'season-nav-btn prev-season';
    prevBtn.innerHTML = `← Back to Season ${prevSeasonNum}`;
    prevBtn.onclick = () => renderSeasonView(item, prevSeasonNum, 0);
    listContainer.appendChild(prevBtn);
  }

  if (seasonEps.length === 0) {
    listContainer.innerHTML += '<p style="font-size:0.8rem; color:var(--text-muted); padding:10px;">No episodes uploaded for this season.</p>';
  } else {
    seasonEps.forEach((ep, idx) => {
      const row = document.createElement('div');
      const isPlaying = (idx === currentEpIndex);
      const isSavedEp = saved && (saved.season || 1) === currentSeason && saved.epNum === ep.ep;

      row.className = `ep-row-item ${isPlaying ? 'active' : ''}`;
      row.id = `ep-row-${idx}`;

      let rightBadge = '';
      if (isPlaying) {
        rightBadge = '<span class="ep-playing-tag">PLAYING</span>';
      } else if (isSavedEp && saved.currentTime > 5) {
        const m = Math.floor(saved.currentTime / 60);
        const s = Math.floor(saved.currentTime % 60).toString().padStart(2, '0');
        rightBadge = `<span class="ep-resume-tag">RESUME ${m}:${s}</span>`;
      }

      row.innerHTML = `
        <div class="ep-row-left">
          <span class="ep-badge-num">EP ${ep.ep}</span>
          <span class="ep-row-title">${ep.title || `Episode ${ep.ep}`}</span>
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
    const nextBtn = document.createElement('button');
    nextBtn.className = 'season-nav-btn next-season';
    nextBtn.innerHTML = `<span>Completed Season ${currentSeason}?</span> <strong>Watch Season ${nextSeasonNum} →</strong>`;
    nextBtn.onclick = () => {
      renderSeasonView(item, nextSeasonNum, 0);
      window.scrollTo({ top: 260, behavior: 'smooth' });
    };
    listContainer.appendChild(nextBtn);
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

  mountStream(episodes[currentEpIndex]);
}

function closePlayerViewUI() {
  const playerBox = document.getElementById('playerBox');
  const mediaHost = document.getElementById('mediaHost');
  if (mediaHost) {
    const vid = mediaHost.querySelector('video');
    if (vid) {
      vid.pause();
      vid.removeAttribute('src');
      vid.load();
    }
    mediaHost.innerHTML = '';
  }

  if (playerBox) playerBox.style.display = 'none';
  document.body.classList.remove('player-active');
  document.getElementById('mainBrowseView').style.display = 'block';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function closePlayerView() {
  handleUiBack();
}

function changeEpisode(direction) {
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

// Single-Connection Dedicated Stream Mount (Full Bandwidth to Active Video)
function mountStream(ep) {
  if (!ep) return;
  const currentEpTitle = document.getElementById('currentEpTitle');
  if (currentEpTitle) {
    currentEpTitle.innerText = `${ep.title || 'Episode ' + ep.ep} • Loading Stream...`;
  }

  const mediaHost = document.getElementById('mediaHost');
  if (!mediaHost) return;

  const oldVid = mediaHost.querySelector('video');
  if (oldVid) {
    oldVid.pause();
    oldVid.removeAttribute('src');
    oldVid.load();
  }
  mediaHost.innerHTML = '';

  let streamUrl = ep.stream_url ? ep.stream_url.trim() : '';
  if (!streamUrl) {
    mediaHost.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:var(--text-muted);font-size:0.85rem;padding:20px;">Stream link missing!</div>';
    return;
  }

  let directVideoUrl = streamUrl.includes('/watch/') ? streamUrl.replace('/watch/', '/') : streamUrl;

  const video = document.createElement('video');
  video.id = 'directVideo';
  video.controls = true;
  video.controlsList = 'nodownload';
  video.autoplay = true;
  video.preload = 'metadata';
  video.playsInline = true;
  video.setAttribute('autoplay', '');
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', 'true');
  video.style.width = '100%';
  video.style.height = '100%';
  video.style.background = '#000';
  video.src = directVideoUrl;

  const triggerInstantPlay = () => {
    const p = video.play();
    if (p !== undefined) {
      p.catch(() => {
        video.muted = true;
        video.play().then(() => {
          video.muted = false;
        }).catch(() => {});
      });
    }
  };

  video.onloadedmetadata = () => {
    if (resumeTimestamp > 0) {
      video.currentTime = resumeTimestamp;
      resumeTimestamp = 0;
    }
    triggerInstantPlay();
  };

  video.onplaying = () => {
    if (currentEpTitle) {
      currentEpTitle.innerText = `${ep.title || 'Episode ' + ep.ep} • Now Streaming`;
    }
  };

  video.ontimeupdate = () => {
    if (video.currentTime > 5 && (video.duration - video.currentTime > 5)) {
      saveAnimeProgress(currentAnimeId, currentSeason, currentEpIndex, ep.ep, video.currentTime, video.duration);
    }
  };

  video.onended = () => clearAnimeProgress(currentAnimeId);

  video.onerror = () => {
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
  const playerBox = document.getElementById('playerBox');
  const videoEl = document.querySelector('#mediaHost video');
  const iframeEl = document.querySelector('#mediaHost iframe');

  if (videoEl) {
    if (videoEl.webkitEnterFullscreen) { videoEl.webkitEnterFullscreen(); return; }
    if (videoEl.requestFullscreen) { videoEl.requestFullscreen(); return; }
  }
  if (iframeEl && iframeEl.requestFullscreen) { iframeEl.requestFullscreen(); return; }

  if (!document.fullscreenElement && !document.webkitFullscreenElement) {
    if (playerBox.requestFullscreen) playerBox.requestFullscreen().catch(() => enableCinemaMode(playerBox));
    else if (playerBox.webkitRequestFullscreen) playerBox.webkitRequestFullscreen();
    else enableCinemaMode(playerBox);
  } else {
    if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
    else if (document.webkitExitFullscreen) document.webkitExitFullscreen().catch(() => {});
    if (playerBox) playerBox.classList.remove('cinema-mode');
  }
}

function enableCinemaMode(box) {
  if (!box) return;
  box.classList.toggle('cinema-mode');
  if (screen.orientation && screen.orientation.lock) {
    screen.orientation.lock('landscape').catch(() => {});
  }
}

function handleSearch() {
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(() => {
    const query = document.getElementById('searchInput').value.toLowerCase();
    const filtered = animeDatabase.filter(a => 
      a.title.toLowerCase().includes(query) || (a.genre && a.genre.toLowerCase().includes(query))
    );
    renderAnimeGrid(filtered);
  }, 150);
}

// ================= OWNER AUTH & FULL-PAGE STUDIO SYSTEM =================

function openAuthModal() {
  pushViewState('modal');
  document.getElementById('authPassword').value = '';
  document.getElementById('authError').style.display = 'none';
  document.getElementById('authModal').style.display = 'flex';
  setTimeout(() => {
    const input = document.getElementById('authPassword');
    if (input) input.focus();
  }, 100);
}

async function verifyOwner() {
  const val = document.getElementById('authPassword').value.trim();
  const authError = document.getElementById('authError');

  if (val === OWNER_PASSWORD) {
    try {
      await auth.signInWithEmailAndPassword(OWNER_EMAIL, OWNER_PASSWORD);
      failedAttempts = 0;
      document.getElementById('authModal').style.display = 'none';
      authError.style.display = 'none';

      openFullStudioPage();
      showToast("Access Granted: Owner Studio Unlocked!");
    } catch (err) {
      authError.innerText = "Firebase Auth Error: " + err.message;
      authError.style.display = 'block';
    }
  } else {
    failedAttempts++;
    authError.innerText = `Access Denied: Wrong Password (${failedAttempts}/3)`;
    authError.style.display = 'block';
    document.getElementById('authPassword').value = '';

    if (failedAttempts >= 3) {
      alert("Security Alert: Too many unauthorized attempts!");
      handleUiBack();
      failedAttempts = 0;
    }
  }
}

function openFullStudioPage() {
  pushViewState('studio');
  document.getElementById('mainBrowseView').style.display = 'none';
  document.getElementById('playerBox').style.display = 'none';
  document.body.classList.remove('player-active');

  const studioPage = document.getElementById('masterStudioPage');
  studioPage.style.display = 'flex';

  populateAnimeDropdown();
  filterOwnerAnimeList();
  renderManageList();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function closeFullStudioUI() {
  const studioPage = document.getElementById('masterStudioPage');
  if (studioPage) studioPage.style.display = 'none';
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

function filterOwnerAnimeList() {
  const searchInput = document.getElementById('ownerAnimeSearch');
  const resultsBox = document.getElementById('ownerSearchResults');
  const dropdown = document.getElementById('animeSelectDropdown');
  if (!resultsBox || !dropdown) return;

  const query = searchInput ? searchInput.value.trim().toLowerCase() : '';
  resultsBox.innerHTML = '';

  const newPill = document.createElement('button');
  newPill.type = 'button';
  newPill.className = `owner-result-pill ${dropdown.value === 'NEW' ? 'selected' : ''}`;
  newPill.innerText = '+ New Anime';
  newPill.onclick = () => {
    dropdown.value = 'NEW';
    handleAnimeDropdownChange();
    filterOwnerAnimeList();
  };
  resultsBox.appendChild(newPill);

  const matches = animeDatabase.filter(a =>
    !query || a.title.toLowerCase().includes(query) || (a.genre && a.genre.toLowerCase().includes(query))
  );

  matches.forEach(item => {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = `owner-result-pill ${dropdown.value === item.id ? 'selected' : ''}`;
    pill.innerText = `${item.title} (${(item.episodes || []).length})`;
    pill.onclick = () => {
      dropdown.value = item.id;
      handleAnimeDropdownChange();
      filterOwnerAnimeList();
    };
    resultsBox.appendChild(pill);
  });
}

function populateAnimeDropdown() {
  const dropdown = document.getElementById('animeSelectDropdown');
  if (!dropdown) return;

  const currentVal = dropdown.value;
  dropdown.innerHTML = '<option value="NEW">+ Add New Anime</option>';
  animeDatabase.forEach(item => {
    const opt = document.createElement('option');
    opt.value = item.id;
    opt.innerText = `${item.title} (${(item.episodes || []).length} Eps)`;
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
    document.getElementById('seasonInputGroup').style.display = 'block';
    document.getElementById('epNumInputGroup').style.display = 'block';
    document.getElementById('streamUrlInputGroup').style.display = 'block';
    document.getElementById('upStreamUrl').value = '';
    const submitBtn = document.getElementById('submitContentBtn');
    submitBtn.innerText = 'Publish Episode';
    submitBtn.style.background = '';
    document.getElementById('cancelEditBtn').style.display = 'none';
  }

  const titleGroup = document.getElementById('titleInputGroup');
  const posterGroup = document.getElementById('posterInputGroup');
  const genreGroup = document.getElementById('genreInputGroup');
  const epNumInput = document.getElementById('upEpNum');
  const seasonInput = document.getElementById('upSeasonNum');

  if (selected === 'NEW') {
    titleGroup.style.display = 'block';
    posterGroup.style.display = 'block';
    genreGroup.style.display = 'block';
    document.getElementById('upTitle').value = '';
    document.getElementById('upPoster').value = '';
    document.getElementById('upGenre').value = '';
    seasonInput.value = '1';
    epNumInput.value = '1';
  } else {
    const item = animeDatabase.find(a => a.id === selected);
    if (item) {
      titleGroup.style.display = 'none';
      posterGroup.style.display = 'none';
      genreGroup.style.display = 'none';

      const allEps = item.episodes || [];
      const currentSeasonInputVal = parseInt(seasonInput.value) || 1;
      const seasonEps = allEps.filter(e => (e.season || 1) === currentSeasonInputVal);
      epNumInput.value = seasonEps.length + 1;
    }
  }

  renderManageList();
}

function startEditAnime(animeId) {
  const item = animeDatabase.find(a => a.id === animeId);
  if (!item) return;

  editingAnimeId = animeId;
  editingEpisodeRef = null;

  document.getElementById('titleInputGroup').style.display = 'block';
  document.getElementById('posterInputGroup').style.display = 'block';
  document.getElementById('genreInputGroup').style.display = 'block';

  document.getElementById('upTitle').value = item.title || '';
  document.getElementById('upPoster').value = item.poster || '';
  document.getElementById('upGenre').value = item.genre || '';

  document.getElementById('seasonInputGroup').style.display = 'none';
  document.getElementById('epNumInputGroup').style.display = 'none';
  document.getElementById('streamUrlInputGroup').style.display = 'none';

  const submitBtn = document.getElementById('submitContentBtn');
  submitBtn.innerText = '💾 Update Anime Info';
  submitBtn.style.background = '#10b981';

  document.getElementById('cancelEditBtn').style.display = 'block';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function startEditEpisode(animeId, seasonNumber, epNumber) {
  const item = animeDatabase.find(a => a.id === animeId);
  if (!item || !item.episodes) return;

  const targetEp = item.episodes.find(e => (e.season || 1) === seasonNumber && e.ep === epNumber);
  if (!targetEp) return;

  editingAnimeId = null;
  editingEpisodeRef = { animeId, season: seasonNumber, ep: epNumber };

  document.getElementById('titleInputGroup').style.display = 'none';
  document.getElementById('posterInputGroup').style.display = 'none';
  document.getElementById('genreInputGroup').style.display = 'none';

  document.getElementById('seasonInputGroup').style.display = 'block';
  document.getElementById('epNumInputGroup').style.display = 'block';
  document.getElementById('streamUrlInputGroup').style.display = 'block';

  document.getElementById('upSeasonNum').value = targetEp.season || 1;
  document.getElementById('upEpNum').value = targetEp.ep;
  document.getElementById('upStreamUrl').value = targetEp.stream_url || '';

  const submitBtn = document.getElementById('submitContentBtn');
  submitBtn.innerText = `💾 Update S${seasonNumber} EP ${epNumber}`;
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

  document.getElementById('seasonInputGroup').style.display = 'block';
  document.getElementById('epNumInputGroup').style.display = 'block';
  document.getElementById('streamUrlInputGroup').style.display = 'block';

  const submitBtn = document.getElementById('submitContentBtn');
  submitBtn.innerText = 'Publish Episode';
  submitBtn.style.background = '';

  document.getElementById('cancelEditBtn').style.display = 'none';
  handleAnimeDropdownChange();
}

async function submitNewContent() {
  if (editingAnimeId) {
    const updatedTitle = document.getElementById('upTitle').value.trim();
    const updatedPoster = document.getElementById('upPoster').value.trim();
    const updatedGenre = document.getElementById('upGenre').value.trim();

    if (!updatedTitle) { showToast("Anime Title cannot be empty!", true); return; }

    try {
      await db.collection("animes").doc(editingAnimeId).update({
        title: updatedTitle, poster: updatedPoster, genre: updatedGenre
      });
      showToast(`Updated "${updatedTitle}" successfully!`);
      resetFormState();
    } catch (error) { showToast("Update failed: " + error.message, true); }
    return;
  }

  if (editingEpisodeRef) {
    const { animeId, season: oldSeason, ep: oldEp } = editingEpisodeRef;
    const newSeason = parseInt(document.getElementById('upSeasonNum').value) || 1;
    const newEp = parseInt(document.getElementById('upEpNum').value) || 1;
    const newStreamUrl = document.getElementById('upStreamUrl').value.trim();

    if (!newStreamUrl) { showToast("Stream URL cannot be empty!", true); return; }
    const item = animeDatabase.find(a => a.id === animeId);
    if (!item) return;

    try {
      let updatedEpisodes = [...(item.episodes || [])];
      const targetIdx = updatedEpisodes.findIndex(e => (e.season || 1) === oldSeason && e.ep === oldEp);

      if (targetIdx > -1) {
        updatedEpisodes[targetIdx] = {
          season: newSeason, ep: newEp, title: `Season ${newSeason} EP ${newEp}`, stream_url: newStreamUrl
        };
        updatedEpisodes.sort((a, b) => ((a.season || 1) - (b.season || 1)) || (a.ep - b.ep));

        await db.collection("animes").doc(animeId).update({ episodes: updatedEpisodes });
        showToast(`Updated S${newSeason} EP ${newEp}!`);
        resetFormState();
      }
    } catch (error) { showToast("Episode update failed: " + error.message, true); }
    return;
  }

  const dropdown = document.getElementById('animeSelectDropdown');
  const selectedAnimeId = dropdown.value;
  const seasonNum = parseInt(document.getElementById('upSeasonNum').value) || 1;
  const epNum = parseInt(document.getElementById('upEpNum').value) || 1;
  const streamUrl = document.getElementById('upStreamUrl').value.trim();

  if (!streamUrl) { showToast("Stream URL is required!", true); return; }

  try {
    if (selectedAnimeId === 'NEW') {
      const title = document.getElementById('upTitle').value.trim();
      const poster = document.getElementById('upPoster').value.trim() || 'https://via.placeholder.com/300x450/12151e/00f2fe?text=' + encodeURIComponent(title);
      const genre = document.getElementById('upGenre').value.trim() || 'Tamil Dubbed';

      if (!title) { showToast("Anime Title is required!", true); return; }

      const docRef = await db.collection("animes").add({
        title, poster, genre,
        episodes: [{ season: seasonNum, ep: epNum, title: `Season ${seasonNum} EP ${epNum}`, stream_url: streamUrl }]
      });

      showToast(`"${title}" Created with S${seasonNum} EP ${epNum}!`);
      dropdown.value = docRef.id;
      handleAnimeDropdownChange();
      filterOwnerAnimeList();
    } else {
      let item = animeDatabase.find(a => a.id === selectedAnimeId);
      if (!item) return;

      let updatedEpisodes = [...(item.episodes || [])];
      const epIdx = updatedEpisodes.findIndex(e => (e.season || 1) === seasonNum && e.ep === epNum);

      if (epIdx > -1) {
        updatedEpisodes[epIdx].stream_url = streamUrl;
      } else {
        updatedEpisodes.push({ season: seasonNum, ep: epNum, title: `Season ${seasonNum} EP ${epNum}`, stream_url: streamUrl });
        updatedEpisodes.sort((a, b) => ((a.season || 1) - (b.season || 1)) || (a.ep - b.ep));
      }

      await db.collection("animes").doc(selectedAnimeId).update({ episodes: updatedEpisodes });
      showToast(`Added Season ${seasonNum} EP ${epNum}!`);
    }

    document.getElementById('upStreamUrl').value = '';
    document.getElementById('upEpNum').value = epNum + 1;
  } catch (error) { showToast("Cloud save failed: " + error.message, true); }
}

function renderManageList() {
  const listContainer = document.getElementById('manageList');
  const dropdown = document.getElementById('animeSelectDropdown');
  const heading = document.getElementById('manageSectionHeading');
  if (!listContainer || !dropdown) return;

  listContainer.innerHTML = '';
  const selectedId = dropdown.value;

  if (!selectedId || selectedId === 'NEW') {
    if (heading) heading.innerText = 'Manage Selected Anime';
    listContainer.innerHTML = '<p style="font-size: 0.78rem; color: var(--text-muted); text-align: center; padding: 14px; background: #090a0f; border-radius: 8px; border: 1px dashed var(--surface-border);">Mela search bar or dropdown-la oru anime-ai select pannunga — adhoda episodes list inge load aagum.</p>';
    return;
  }

  const item = animeDatabase.find(a => a.id === selectedId);
  if (!item) return;

  if (heading) heading.innerText = `Manage: ${item.title}`;

  const card = document.createElement('div');
  card.className = 'manage-item';

  const header = document.createElement('div');
  header.style.display = 'flex';
  header.style.justifyContent = 'space-between';
  header.style.alignItems = 'center';
  header.innerHTML = `
    <strong style="color: #fff; font-size: 0.9rem;">${item.title}</strong>
    <div style="display: flex; gap: 6px;">
      <button type="button" onclick="startEditAnime('${item.id}')" style="background: #2563eb; color: #fff; border: none; padding: 5px 9px; border-radius: 6px; font-size: 0.74rem; cursor: pointer;">✏️ Edit Info</button>
      <button type="button" class="btn-delete" onclick="removeAnime('${item.id}')">Delete Series</button>
    </div>
  `;
  card.appendChild(header);

  const epWrap = document.createElement('div');
  epWrap.style.display = 'flex';
  epWrap.style.flexWrap = 'wrap';
  epWrap.style.gap = '6px';
  epWrap.style.marginTop = '8px';

  const eps = item.episodes || [];
  if (eps.length === 0) {
    epWrap.innerHTML = '<span style="font-size: 0.74rem; color: #7e8b9b;">No episodes uploaded yet</span>';
  } else {
    eps.forEach((ep) => {
      const sNum = ep.season || 1;
      const badge = document.createElement('span');
      badge.className = 'ep-chip';
      badge.innerHTML = `
        <span class="ep-edit-label">✏️ S${sNum} EP${ep.ep}</span>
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
  if (!confirm(`Are you sure you want to delete Season ${seasonNumber} Episode ${epNumber}?`)) return;
  const item = animeDatabase.find(a => a.id === animeId);
  if (!item || !item.episodes) return;

  const filtered = item.episodes.filter(e => !((e.season || 1) === seasonNumber && e.ep === epNumber));
  try {
    await db.collection("animes").doc(animeId).update({ episodes: filtered });
    showToast(`Season ${seasonNumber} EP ${epNumber} deleted!`, true);
  } catch (error) { showToast("Delete error: " + error.message, true); }
}

async function removeAnime(animeId) {
  if (!confirm("Are you sure you want to delete this ENTIRE anime series?")) return;
  try {
    await db.collection("animes").doc(animeId).delete();
    clearAnimeProgress(animeId);
    document.getElementById('animeSelectDropdown').value = 'NEW';
    handleAnimeDropdownChange();
    filterOwnerAnimeList();
    if (currentAnimeId === animeId) closePlayerViewUI();
    showToast("Anime series removed completely.", true);
  } catch (error) { showToast("Delete error: " + error.message, true); }
}

// Initial Boot
loadInstantCache();
initRealtimeSync();
