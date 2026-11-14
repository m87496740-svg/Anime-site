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
const OWNER_UID = "Cnkz4KjTcPf9TPy4acVeAV2o0kg2";

const CACHE_KEY = "portal_anime_cache_v1";
let currentAnimeId = null;
let currentEpIndex = 0;
let currentSeason = 1;
let animeDatabase = [];
let resumeTimestamp = 0;
let failedAttempts = 0;
let editingAnimeId = null;
let searchDebounceTimer = null;
let nextEpPrewarmed = false;
const prewarmedUrls = new Set();

// Helper: Pre-warm stream URL connection once
function prewarmStreamUrl(url) {
  if (!url) return;
  const cleanUrl = url.trim().replace('/watch/', '/');
  if (prewarmedUrls.has(cleanUrl)) return;
  prewarmedUrls.add(cleanUrl);

  fetch(cleanUrl, {
    method: 'GET',
    headers: { 'Range': 'bytes=0-2048' },
    mode: 'no-cors'
  }).catch(() => {});
}

// 1. Instant Boot from LocalStorage Cache (0ms UI Load!)
function loadInstantCache() {
  try {
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached) {
      animeDatabase = JSON.parse(cached);
      renderAnimeGrid(animeDatabase);
      populateAnimeDropdown();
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
    renderManageList();
    checkContinueWatching();
  }, (error) => {
    console.error("Firestore sync error:", error);
  });
}

// Toast System
function showToast(message, isDanger = false) {
  const toast = document.getElementById('toastNotification');
  if (!toast) return;

  toast.innerText = message;
  toast.className = 'toast-box show' + (isDanger ? ' toast-danger' : '');

  setTimeout(() => {
    toast.classList.remove('show');
  }, 2500);
}

// Render Public Anime Cards Grid (with Touch/Hover Stream Pre-Warm)
function renderAnimeGrid(list) {
  const grid = document.getElementById('animeGrid');
  if (!grid) return;
  grid.innerHTML = '';

  if (!list || list.length === 0) {
    grid.innerHTML = '<p style="color: var(--text-muted); font-size: 0.85rem; padding: 20px; text-align: center; grid-column: span 2;">No anime found. Add anime using the shield/logo icon!</p>';
    return;
  }

  const fragment = document.createDocumentFragment();

  list.forEach((item, index) => {
    const card = document.createElement('div');
    card.className = 'anime-card';
    // Top 4 visible posters load immediately (eager); rest lazy-load
    const loadPriority = index < 4 ? 'eager' : 'lazy';

    card.innerHTML = `
      <div class="poster-wrap">
        <span class="badge-tamil">TAMIL</span>
        <img src="${item.poster || 'https://via.placeholder.com/300x450/12151e/00f2fe?text=Poster'}" alt="${item.title}" loading="${loadPriority}" decoding="async">
      </div>
      <div class="card-meta">
        <h3>${item.title}</h3>
        <span class="genre-tag">${item.genre || 'Anime'}</span>
      </div>
    `;

    // Pre-warm Episode 1 stream the moment user touches or hovers over card
    const warmFirstEp = () => {
      if (item.episodes && item.episodes.length > 0) {
        prewarmStreamUrl(item.episodes[0].stream_url);
      }
    };
    card.addEventListener('touchstart', warmFirstEp, { passive: true, once: true });
    card.addEventListener('mouseenter', warmFirstEp, { passive: true, once: true });

    card.onclick = () => activatePlayer(item.id);
    fragment.appendChild(card);
  });

  grid.appendChild(fragment);
}

// Activate Player View & Default to Season 1
function activatePlayer(animeId, targetEpIndex = null) {
  const item = animeDatabase.find(a => a.id === animeId);
  if (!item) return;

  currentAnimeId = animeId;

  document.getElementById('mainBrowseView').style.display = 'none';
  const playerBox = document.getElementById('playerBox');
  playerBox.style.display = 'block';

  document.getElementById('currentAnimeTitle').innerText = item.title;

  currentSeason = 1;
  renderSeasonView(item, currentSeason, targetEpIndex);

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Smart Season Filter & Vertical Episode List
function renderSeasonView(item, season, targetIdx = 0) {
  currentSeason = season;
  const allEps = item.episodes || [];

  const availableSeasons = [...new Set(allEps.map(e => e.season || 1))].sort((a, b) => a - b);
  if (availableSeasons.length === 0) availableSeasons.push(1);

  const seasonEps = allEps.filter(e => (e.season || 1) === currentSeason);

  const epCountEl = document.getElementById('totalEpCount');
  if (epCountEl) {
    epCountEl.innerText = `Season ${currentSeason} • ${seasonEps.length} Episodes`;
  }

  const listContainer = document.getElementById('epVerticalList');
  if (!listContainer) return;
  listContainer.innerHTML = '';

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
      row.className = `ep-row-item ${idx === currentEpIndex ? 'active' : ''}`;
      row.id = `ep-row-${idx}`;

      row.innerHTML = `
        <div class="ep-row-left">
          <span class="ep-badge-num">EP ${ep.ep}</span>
          <span class="ep-row-title">${ep.title || `Episode ${ep.ep}`}</span>
        </div>
        ${idx === currentEpIndex ? '<span class="ep-playing-tag">PLAYING</span>' : ''}
      `;

      row.onclick = () => {
        currentEpIndex = idx;
        resumeTimestamp = 0;
        updatePlayerUIForSeason(seasonEps);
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
      window.scrollTo({ top: 320, behavior: 'smooth' });
    };
    listContainer.appendChild(nextBtn);
  }

  if (seasonEps.length > 0) {
    currentEpIndex = (targetIdx !== null && targetIdx < seasonEps.length) ? targetIdx : 0;
    updatePlayerUIForSeason(seasonEps);
  }
}

// Update Active Stream & Navigation buttons
function updatePlayerUIForSeason(episodes) {
  const prevBtn = document.getElementById('prevEpBtn');
  const nextBtn = document.getElementById('nextEpBtn');
  if (prevBtn) prevBtn.disabled = (currentEpIndex === 0);
  if (nextBtn) nextBtn.disabled = (currentEpIndex === episodes.length - 1);

  nextEpPrewarmed = false;
  mountStream(episodes[currentEpIndex], episodes[currentEpIndex + 1]);
}

// Close Dedicated Player
function closePlayerView() {
  const playerBox = document.getElementById('playerBox');
  const mediaHost = document.getElementById('mediaHost');
  if (mediaHost) mediaHost.innerHTML = '';

  playerBox.style.display = 'none';
  document.getElementById('mainBrowseView').style.display = 'block';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Change Episode (Prev / Next Buttons)
function changeEpisode(direction) {
  const item = animeDatabase.find(a => a.id === currentAnimeId);
  if (!item || !item.episodes) return;

  const seasonEps = item.episodes.filter(e => (e.season || 1) === currentSeason);
  const nextIdx = currentEpIndex + direction;

  if (nextIdx >= 0 && nextIdx < seasonEps.length) {
    currentEpIndex = nextIdx;
    resumeTimestamp = 0;
    updatePlayerUIForSeason(seasonEps);
    renderSeasonView(item, currentSeason, nextIdx);
  }
}

// Mount Video Stream with Instant Loading Indicator & Fast Start
function mountStream(ep, nextEp = null) {
  if (!ep) return;
  const currentEpTitle = document.getElementById('currentEpTitle');
  if (currentEpTitle) {
    currentEpTitle.innerText = `${ep.title || 'Episode ' + ep.ep} • Loading Stream...`;
  }

  const mediaHost = document.getElementById('mediaHost');
  if (!mediaHost) return;
  mediaHost.innerHTML = '';

  let streamUrl = ep.stream_url ? ep.stream_url.trim() : '';

  if (!streamUrl) {
    mediaHost.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:var(--text-muted);font-size:0.85rem;padding:20px;">Stream link missing!</div>';
    return;
  }

  let directVideoUrl = streamUrl;
  if (directVideoUrl.includes('/watch/')) {
    directVideoUrl = directVideoUrl.replace('/watch/', '/');
  }

  const video = document.createElement('video');
  video.id = 'directVideo';
  video.controls = true;
  video.autoplay = true;
  video.preload = 'auto';
  video.playsInline = true;
  video.setAttribute('webkit-playsinline', 'true');
  video.setAttribute('x5-video-player-type', 'h5');
  video.style.width = '100%';
  video.style.height = '100%';
  video.style.background = '#000';
  video.src = directVideoUrl;

  video.onloadedmetadata = () => {
    if (resumeTimestamp > 0) {
      video.currentTime = resumeTimestamp;
      resumeTimestamp = 0;
    }
  };

  video.onplaying = () => {
    if (currentEpTitle) {
      currentEpTitle.innerText = `${ep.title || 'Episode ' + ep.ep} • Now Streaming`;
    }
  };

  video.ontimeupdate = () => {
    if (video.currentTime > 5 && (video.duration - video.currentTime > 5)) {
      saveProgress(currentAnimeId, currentEpIndex, video.currentTime, video.duration);
    }

    if (!nextEpPrewarmed && nextEp && nextEp.stream_url && video.duration > 0) {
      if ((video.currentTime / video.duration) >= 0.75) {
        nextEpPrewarmed = true;
        prewarmStreamUrl(nextEp.stream_url);
      }
    }
  };

  video.onended = () => {
    localStorage.removeItem('portal_continue_watching');
    checkContinueWatching();
  };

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
}

// Fullscreen
function toggleFullScreen() {
  const playerBox = document.getElementById('playerBox');
  const videoEl = document.querySelector('#mediaHost video');
  const iframeEl = document.querySelector('#mediaHost iframe');

  if (videoEl) {
    if (videoEl.webkitEnterFullscreen) {
      videoEl.webkitEnterFullscreen();
      return;
    } else if (videoEl.requestFullscreen) {
      videoEl.requestFullscreen();
      return;
    }
  }

  if (iframeEl && iframeEl.requestFullscreen) {
    iframeEl.requestFullscreen();
    return;
  }

  if (!document.fullscreenElement && !document.webkitFullscreenElement) {
    if (playerBox.requestFullscreen) {
      playerBox.requestFullscreen().catch(() => enableCinemaMode(playerBox));
    } else if (playerBox.webkitRequestFullscreen) {
      playerBox.webkitRequestFullscreen();
    } else {
      enableCinemaMode(playerBox);
    }
  } else {
    if (document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    } else if (document.webkitExitFullscreen) {
      document.webkitExitFullscreen().catch(() => {});
    }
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

// Debounced Search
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

// Continue Watching Feature
function saveProgress(animeId, epIdx, time, duration) {
  const item = animeDatabase.find(a => a.id === animeId);
  if (!item || !item.episodes) return;
  const seasonEps = item.episodes.filter(e => (e.season || 1) === currentSeason);
  if (!seasonEps[epIdx]) return;

  const data = {
    animeId: animeId,
    title: item.title,
    poster: item.poster,
    epIdx: epIdx,
    season: currentSeason,
    epNum: seasonEps[epIdx].ep,
    currentTime: time,
    duration: duration,
    percent: Math.min(100, Math.floor((time / duration) * 100))
  };

  localStorage.setItem('portal_continue_watching', JSON.stringify(data));
  checkContinueWatching();
}

function checkContinueWatching() {
  const box = document.getElementById('continueWatchingBox');
  const card = document.getElementById('continueCard');
  if (!box || !card) return;

  const saved = localStorage.getItem('portal_continue_watching');
  if (!saved) {
    box.style.display = 'none';
    return;
  }

  const data = JSON.parse(saved);
  box.style.display = 'block';

  card.innerHTML = `
    <img src="${data.poster || 'https://via.placeholder.com/300x450/12151e/00f2fe?text=Poster'}" class="continue-thumb" alt="${data.title}" decoding="async">
    <div class="continue-info">
      <h4>${data.title}</h4>
      <span>Season ${data.season || 1} EP ${data.epNum} • ${data.percent}% Completed</span>
    </div>
    <div class="continue-progress-bar" style="width: ${data.percent}%;"></div>
  `;

  card.onclick = () => {
    resumeTimestamp = data.currentTime;
    currentSeason = data.season || 1;
    activatePlayer(data.animeId, data.epIdx);
  };
}

function clearWatchHistory() {
  localStorage.removeItem('portal_continue_watching');
  checkContinueWatching();
  showToast("Watch history cleared");
}

// ================= OWNER AUTH SYSTEM =================

function openAuthModal() {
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
      populateAnimeDropdown();
      renderManageList();
      document.getElementById('masterModal').style.display = 'flex';
      authError.style.display = 'none';
      showToast("Access Granted: Welcome Owner!");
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
      closeAllModals();
      failedAttempts = 0;
    }
  }
}

async function closeAllModals() {
  document.getElementById('authModal').style.display = 'none';
  document.getElementById('masterModal').style.display = 'none';
  resetFormState();

  try {
    await auth.signOut();
  } catch (e) {
    console.error("Sign out error", e);
  }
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

  dropdown.value = currentVal || 'NEW';
  handleAnimeDropdownChange();
}

function handleAnimeDropdownChange() {
  if (editingAnimeId) return;

  const dropdown = document.getElementById('animeSelectDropdown');
  const selected = dropdown.value;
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
}

function startEditAnime(animeId) {
  const item = animeDatabase.find(a => a.id === animeId);
  if (!item) return;

  editingAnimeId = animeId;

  document.getElementById('animeSelectDropdown').value = 'NEW';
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
  document.querySelector('.master-box').scrollTo({ top: 0, behavior: 'smooth' });
}

function resetFormState() {
  editingAnimeId = null;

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

    if (!updatedTitle) {
      showToast("Anime Title cannot be empty!", true);
      return;
    }

    try {
      await db.collection("animes").doc(editingAnimeId).update({
        title: updatedTitle,
        poster: updatedPoster,
        genre: updatedGenre
      });

      showToast(`Updated "${updatedTitle}" successfully!`);
      resetFormState();
    } catch (error) {
      showToast("Update failed: " + error.message, true);
    }
    return;
  }

  const dropdown = document.getElementById('animeSelectDropdown');
  const selectedAnimeId = dropdown.value;
  const seasonNum = parseInt(document.getElementById('upSeasonNum').value) || 1;
  const epNum = parseInt(document.getElementById('upEpNum').value) || 1;
  const streamUrl = document.getElementById('upStreamUrl').value.trim();

  if (!streamUrl) {
    showToast("Stream URL is required!", true);
    return;
  }

  try {
    if (selectedAnimeId === 'NEW') {
      const title = document.getElementById('upTitle').value.trim();
      const poster = document.getElementById('upPoster').value.trim() || 'https://via.placeholder.com/300x450/12151e/00f2fe?text=' + encodeURIComponent(title);
      const genre = document.getElementById('upGenre').value.trim() || 'Tamil Dubbed';

      if (!title) {
        showToast("Anime Title is required!", true);
        return;
      }

      const docRef = await db.collection("animes").add({
        title: title,
        poster: poster,
        genre: genre,
        episodes: [{
          season: seasonNum,
          ep: epNum,
          title: `Season ${seasonNum} EP ${epNum}`,
          stream_url: streamUrl
        }]
      });

      showToast(`"${title}" Created with S${seasonNum} EP ${epNum}!`);
      dropdown.value = docRef.id;
      handleAnimeDropdownChange();
    } else {
      let item = animeDatabase.find(a => a.id === selectedAnimeId);
      if (!item) return;

      let updatedEpisodes = [...(item.episodes || [])];
      const epIdx = updatedEpisodes.findIndex(e => (e.season || 1) === seasonNum && e.ep === epNum);

      const newEp = {
        season: seasonNum,
        ep: epNum,
        title: `Season ${seasonNum} EP ${epNum}`,
        stream_url: streamUrl
      };

      if (epIdx > -1) {
        updatedEpisodes[epIdx].stream_url = streamUrl;
      } else {
        updatedEpisodes.push(newEp);
        updatedEpisodes.sort((a, b) => ((a.season || 1) - (b.season || 1)) || (a.ep - b.ep));
      }

      await db.collection("animes").doc(selectedAnimeId).update({
        episodes: updatedEpisodes
      });

      showToast(`Added Season ${seasonNum} EP ${epNum}!`);
    }

    document.getElementById('upStreamUrl').value = '';
    document.getElementById('upEpNum').value = epNum + 1;
  } catch (error) {
    showToast("Cloud save failed: " + error.message, true);
  }
}

function renderManageList() {
  const listContainer = document.getElementById('manageList');
  if (!listContainer) return;
  listContainer.innerHTML = '';

  if (animeDatabase.length === 0) {
    listContainer.innerHTML = '<p style="font-size: 0.75rem; color: var(--text-muted);">No anime available in Cloud.</p>';
    return;
  }

  animeDatabase.forEach((item) => {
    const card = document.createElement('div');
    card.className = 'manage-item';

    const header = document.createElement('div');
    header.style.display = 'flex';
    header.style.justifyContent = 'space-between';
    header.style.alignItems = 'center';
    header.innerHTML = `
      <strong style="color: #fff; font-size: 0.85rem;">${item.title}</strong>
      <div style="display: flex; gap: 6px;">
        <button onclick="startEditAnime('${item.id}')" style="background: #2563eb; color: #fff; border: none; padding: 4px 8px; border-radius: 4px; font-size: 0.75rem; cursor: pointer;">✏️ Edit</button>
        <button class="btn-delete" onclick="removeAnime('${item.id}')">Delete</button>
      </div>
    `;
    card.appendChild(header);

    const epWrap = document.createElement('div');
    epWrap.style.display = 'flex';
    epWrap.style.flexWrap = 'wrap';
    epWrap.style.gap = '6px';
    epWrap.style.marginTop = '6px';

    const eps = item.episodes || [];
    if (eps.length === 0) {
      epWrap.innerHTML = '<span style="font-size: 0.7rem; color: #7e8b9b;">No episodes yet</span>';
    } else {
      eps.forEach((ep) => {
        const badge = document.createElement('span');
        badge.style.background = '#161b26';
        badge.style.border = '1px solid #1f2533';
        badge.style.borderRadius = '4px';
        badge.style.padding = '2px 6px';
        badge.style.fontSize = '0.75rem';
        badge.style.color = '#00f2fe';
        badge.style.display = 'inline-flex';
        badge.style.alignItems = 'center';
        badge.style.gap = '6px';

        badge.innerHTML = `
          S${ep.season || 1} EP${ep.ep}
          <span style="color: #ff6b6b; font-weight: bold; cursor: pointer;" title="Delete Episode">✕</span>
        `;

        badge.querySelector('span').onclick = (e) => {
          e.stopPropagation();
          removeSingleEpisode(item.id, ep.season || 1, ep.ep);
        };

        epWrap.appendChild(badge);
      });
    }

    card.appendChild(epWrap);
    listContainer.appendChild(card);
  });
}

async function removeSingleEpisode(animeId, seasonNumber, epNumber) {
  if (!confirm(`Are you sure you want to delete Season ${seasonNumber} Episode ${epNumber}?`)) return;

  const item = animeDatabase.find(a => a.id === animeId);
  if (!item || !item.episodes) return;

  const filtered = item.episodes.filter(e => !((e.season || 1) === seasonNumber && e.ep === epNumber));

  try {
    await db.collection("animes").doc(animeId).update({
      episodes: filtered
    });
    showToast(`Season ${seasonNumber} EP ${epNumber} deleted!`, true);
  } catch (error) {
    showToast("Delete error: " + error.message, true);
  }
}

async function removeAnime(animeId) {
  if (!confirm("Are you sure you want to delete this ENTIRE anime series?")) return;

  try {
    await db.collection("animes").doc(animeId).delete();
    if (currentAnimeId === animeId) {
      closePlayerView();
    }
    showToast("Anime series removed completely.", true);
  } catch (error) {
    showToast("Delete error: " + error.message, true);
  }
}

// Initial Boot: Instant Cache First, Then Realtime Cloud Sync
loadInstantCache();
initRealtimeSync();
checkContinueWatching();
