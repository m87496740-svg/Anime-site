// Firebase Configuration
const firebaseConfig = {
  apiKey: "AIzaSyBYqQXQsW-zHFzoNQ5CqUvxUcKw0iXdJ20",
  authDomain: "anime-portal-tamil-3486b.firebaseapp.com",
  projectId: "anime-portal-tamil-3486b",
  storageBucket: "anime-portal-tamil-3486b.firebasestorage.app",
  messagingSenderId: "1048898637000",
  appId: "1:1048898637000:web:14fcc1776242f1401429fd"
};

// Initialize Firebase, Cloud Firestore & Auth
if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}
const db = firebase.firestore();
const auth = firebase.auth();

// Master Owner Credentials & Verified UID
const OWNER_PASSWORD = "Kettavan77";
const OWNER_EMAIL = "m87496740@gmail.com";
const OWNER_UID = "Cnkz4KjTcPf9TPy4acVeAV2o0kg2";

let currentAnimeId = null;
let currentEpIndex = 0;
let animeDatabase = [];
let resumeTimestamp = 0;
let isOwnerSessionActive = false;

// Realtime Cloud Fetch from Firestore
function initRealtimeSync() {
  db.collection("animes").onSnapshot((snapshot) => {
    animeDatabase = [];
    snapshot.forEach((doc) => {
      animeDatabase.push({ id: doc.id, ...doc.data() });
    });

    renderAnimeGrid(animeDatabase);
    populateAnimeDropdown();
    renderManageList();
    checkContinueWatching();
  }, (error) => {
    console.error("Firestore sync error:", error);
  });
}

// Sleek Toast Trigger
function showToast(message, isDanger = false) {
  const toast = document.getElementById('toastNotification');
  if (!toast) return;

  toast.innerText = message;
  toast.className = 'toast-box show' + (isDanger ? ' toast-danger' : '');

  setTimeout(() => {
    toast.classList.remove('show');
  }, 2500);
}

// Render Anime Cards Grid
function renderAnimeGrid(list) {
  const grid = document.getElementById('animeGrid');
  if (!grid) return;
  grid.innerHTML = '';

  if (!list || list.length === 0) {
    grid.innerHTML = '<p style="color: var(--text-muted); font-size: 0.85rem; padding: 20px; text-align: center; grid-column: span 2;">No anime found. Add anime using the shield/logo icon!</p>';
    return;
  }

  list.forEach((item) => {
    const card = document.createElement('div');
    card.className = 'anime-card';
    card.innerHTML = `
      <div class="poster-wrap">
        <span class="badge-tamil">TAMIL</span>
        <img src="${item.poster || 'https://via.placeholder.com/300x450/12151e/00f2fe?text=Poster'}" alt="${item.title}" loading="lazy">
      </div>
      <div class="card-meta">
        <h3>${item.title}</h3>
        <span class="genre-tag">${item.genre || 'Anime'}</span>
      </div>
    `;
    card.onclick = () => activatePlayer(item.id);
    grid.appendChild(card);
  });
}

// Activate Dedicated Player & Hide Main Catalog
function activatePlayer(animeId, targetEpIndex = null) {
  const item = animeDatabase.find(a => a.id === animeId);
  if (!item) return;

  currentAnimeId = animeId;
  currentEpIndex = (targetEpIndex !== null) ? targetEpIndex : 0;

  // HIDE catalog & SHOW dedicated player view
  document.getElementById('mainBrowseView').style.display = 'none';
  const playerBox = document.getElementById('playerBox');
  playerBox.style.display = 'block';

  document.getElementById('currentAnimeTitle').innerText = item.title;
  const epCountEl = document.getElementById('totalEpCount');
  if (epCountEl) {
    epCountEl.innerText = `${(item.episodes || []).length} Episodes Available`;
  }

  renderVerticalEpisodeList(item);

  if (item.episodes && item.episodes.length > 0) {
    updatePlayerUI(item);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Render Vertical Line-by-Line Episode List
function renderVerticalEpisodeList(item) {
  const listContainer = document.getElementById('epVerticalList');
  if (!listContainer) return;
  listContainer.innerHTML = '';

  const episodes = item.episodes || [];
  if (episodes.length === 0) {
    listContainer.innerHTML = '<p style="font-size:0.8rem; color:var(--text-muted); padding:10px;">No episodes uploaded yet.</p>';
    return;
  }

  episodes.forEach((ep, idx) => {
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
      updatePlayerUI(item);
      renderVerticalEpisodeList(item);
    };

    listContainer.appendChild(row);
  });
}

// Back to Catalog (Closes Player, Shows Main Grid)
function closePlayerView() {
  const playerBox = document.getElementById('playerBox');
  const mediaHost = document.getElementById('mediaHost');
  if (mediaHost) mediaHost.innerHTML = ''; // Stop video playing

  playerBox.style.display = 'none';
  document.getElementById('mainBrowseView').style.display = 'block';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Update Active Episode UI
function updatePlayerUI(item) {
  const prevBtn = document.getElementById('prevEpBtn');
  const nextBtn = document.getElementById('nextEpBtn');
  if (prevBtn) prevBtn.disabled = (currentEpIndex === 0);
  if (nextBtn) nextBtn.disabled = (currentEpIndex === item.episodes.length - 1);

  mountStream(item.episodes[currentEpIndex]);
}

// Next / Previous Switch
function changeEpisode(direction) {
  const item = animeDatabase.find(a => a.id === currentAnimeId);
  if (!item || !item.episodes || item.episodes.length <= 1) return;

  const nextIdx = currentEpIndex + direction;
  if (nextIdx >= 0 && nextIdx < item.episodes.length) {
    currentEpIndex = nextIdx;
    resumeTimestamp = 0;
    updatePlayerUI(item);
    renderVerticalEpisodeList(item);
  }
}

// Native Video Controls Player
function mountStream(ep) {
  if (!ep) return;
  const currentEpTitle = document.getElementById('currentEpTitle');
  if (currentEpTitle) {
    currentEpTitle.innerText = `${ep.title || 'Episode ' + ep.ep} • Now Streaming`;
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

  video.ontimeupdate = () => {
    if (video.currentTime > 5 && (video.duration - video.currentTime > 5)) {
      saveProgress(currentAnimeId, currentEpIndex, video.currentTime, video.duration);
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

// True Fullscreen Toggle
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

// Live Search
function handleSearch() {
  const query = document.getElementById('searchInput').value.toLowerCase();
  const filtered = animeDatabase.filter(a => 
    a.title.toLowerCase().includes(query) || (a.genre && a.genre.toLowerCase().includes(query))
  );
  renderAnimeGrid(filtered);
}

// Continue Watching State Management
function saveProgress(animeId, epIdx, time, duration) {
  const item = animeDatabase.find(a => a.id === animeId);
  if (!item || !item.episodes || !item.episodes[epIdx]) return;

  const data = {
    animeId: animeId,
    title: item.title,
    poster: item.poster,
    epIdx: epIdx,
    epNum: item.episodes[epIdx].ep,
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
    <img src="${data.poster || 'https://via.placeholder.com/300x450/12151e/00f2fe?text=Poster'}" class="continue-thumb" alt="${data.title}">
    <div class="continue-info">
      <h4>${data.title}</h4>
      <span>Episode ${data.epNum} • ${data.percent}% Completed</span>
    </div>
    <div class="continue-progress-bar" style="width: ${data.percent}%;"></div>
  `;

  card.onclick = () => {
    resumeTimestamp = data.currentTime;
    activatePlayer(data.animeId, data.epIdx);
  };
}

function clearWatchHistory() {
  localStorage.removeItem('portal_continue_watching');
  checkContinueWatching();
  showToast("Watch history cleared");
}

// --- OWNER AUTH ---
function openAuthModal() {
  const currentUser = auth.currentUser;
  if ((currentUser && currentUser.uid === OWNER_UID) || isOwnerSessionActive) {
    isOwnerSessionActive = true;
    populateAnimeDropdown();
    renderManageList();
    document.getElementById('masterModal').style.display = 'flex';
    return;
  }

  document.getElementById('authPassword').value = '';
  document.getElementById('authError').style.display = 'none';
  document.getElementById('authModal').style.display = 'flex';
}

async function verifyOwner() {
  const val = document.getElementById('authPassword').value.trim();
  const authError = document.getElementById('authError');

  if (val === OWNER_PASSWORD) {
    try {
      const cred = await auth.signInWithEmailAndPassword(OWNER_EMAIL, OWNER_PASSWORD);
      localStorage.setItem('animePortal_owner_session', 'active');
      isOwnerSessionActive = true;

      document.getElementById('authModal').style.display = 'none';
      populateAnimeDropdown();
      renderManageList();
      document.getElementById('masterModal').style.display = 'flex';
      authError.style.display = 'none';
      showToast("Access Granted: Welcome Owner!");
    } catch (err) {
      authError.innerText = "Firebase Login Failed: " + err.message;
      authError.style.display = 'block';
    }
  } else {
    authError.innerText = "Access Denied: Wrong Password";
    authError.style.display = 'block';
  }
}

function closeAllModals() {
  document.getElementById('authModal').style.display = 'none';
  document.getElementById('masterModal').style.display = 'none';
}

// Populate Dropdown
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
  const dropdown = document.getElementById('animeSelectDropdown');
  const selected = dropdown.value;
  const titleGroup = document.getElementById('titleInputGroup');
  const posterGroup = document.getElementById('posterInputGroup');
  const genreGroup = document.getElementById('genreInputGroup');
  const epNumInput = document.getElementById('upEpNum');

  if (selected === 'NEW') {
    titleGroup.style.display = 'block';
    posterGroup.style.display = 'block';
    genreGroup.style.display = 'block';
    document.getElementById('upTitle').value = '';
    document.getElementById('upPoster').value = '';
    document.getElementById('upGenre').value = '';
    epNumInput.value = '1';
  } else {
    const item = animeDatabase.find(a => a.id === selected);
    if (item) {
      titleGroup.style.display = 'none';
      posterGroup.style.display = 'none';
      genreGroup.style.display = 'none';
      epNumInput.value = (item.episodes ? item.episodes.length : 0) + 1;
    }
  }
}

// Content Upload
async function submitNewContent() {
  const dropdown = document.getElementById('animeSelectDropdown');
  const selectedAnimeId = dropdown.value;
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
        episodes: [{ ep: epNum, title: `Episode ${epNum}`, stream_url: streamUrl }]
      });

      showToast(`"${title}" Created with EP ${epNum}!`);
      dropdown.value = docRef.id;
      handleAnimeDropdownChange();
    } else {
      let item = animeDatabase.find(a => a.id === selectedAnimeId);
      if (!item) return;

      let updatedEpisodes = [...(item.episodes || [])];
      const epIdx = updatedEpisodes.findIndex(e => e.ep === epNum);

      if (epIdx > -1) {
        updatedEpisodes[epIdx].stream_url = streamUrl;
      } else {
        updatedEpisodes.push({ ep: epNum, title: `Episode ${epNum}`, stream_url: streamUrl });
        updatedEpisodes.sort((a, b) => a.ep - b.ep);
      }

      await db.collection("animes").doc(selectedAnimeId).update({
        episodes: updatedEpisodes
      });

      showToast(`Episode ${epNum} added successfully!`);
    }

    document.getElementById('upStreamUrl').value = '';
    document.getElementById('upEpNum').value = epNum + 1;
  } catch (error) {
    showToast("Cloud save failed: " + error.message, true);
  }
}

// Manage List & Single Episode Delete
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
      <button class="btn-delete" onclick="removeAnime('${item.id}')">Delete Series</button>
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
          EP ${ep.ep}
          <span style="color: #ff6b6b; font-weight: bold; cursor: pointer;" title="Delete Episode ${ep.ep} only">✕</span>
        `;

        badge.querySelector('span').onclick = (e) => {
          e.stopPropagation();
          removeSingleEpisode(item.id, ep.ep);
        };

        epWrap.appendChild(badge);
      });
    }

    card.appendChild(epWrap);
    listContainer.appendChild(card);
  });
}

async function removeSingleEpisode(animeId, epNumber) {
  if (!confirm(`Are you sure you want to delete Episode ${epNumber} only?`)) return;

  const item = animeDatabase.find(a => a.id === animeId);
  if (!item || !item.episodes) return;

  const filteredEpisodes = item.episodes.filter(e => e.ep !== epNumber);

  try {
    await db.collection("animes").doc(animeId).update({
      episodes: filteredEpisodes
    });
    showToast(`Episode ${epNumber} deleted!`, true);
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

// Session Auto-restore
auth.onAuthStateChanged((user) => {
  if (user && user.uid === OWNER_UID) {
    isOwnerSessionActive = true;
  }
});

// Boot
initRealtimeSync();
checkContinueWatching();
