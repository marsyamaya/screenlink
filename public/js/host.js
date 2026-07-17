const socket = io();
  function buatElemenBoneka() {
    return { textContent: '', value: '', disabled: false, classList: { add(){}, remove(){}, toggle(){} }, offsetWidth: 0 };
  }
  const startBtn = document.getElementById('startBtn');
  const stopBtn = document.getElementById('stopBtn');
  const switchSourceBtn = document.getElementById('switchSourceBtn');
  const toggleTabAudioBtn = document.getElementById('toggleTabAudioBtn');
  const tabAudioIconOn = document.getElementById('tabAudioIconOn');
  const tabAudioIconOff = document.getElementById('tabAudioIconOff');
  const tabAudioBtnLabel = document.getElementById('tabAudioBtnLabel');
  const switchSourceRow = document.getElementById('switchSourceRow');
  const livePill = document.getElementById('livePill');
  const statusText = document.getElementById('statusText');
  const statusValue = buatElemenBoneka();
  const linkEmpty = document.getElementById('linkEmpty');
  const linkBody = document.getElementById('linkBody');
  const linkText = document.getElementById('linkText');
  const copyBtn = document.getElementById('copyBtn');
  const roomCodeText = document.getElementById('roomCodeText');
  const copyCodeBtn = document.getElementById('copyCodeBtn');
  const viewerCountEl = buatElemenBoneka();
  const viewerCountTag = document.getElementById('viewerCountTag');
  const stage = document.getElementById('stage');
  const localPreview = document.getElementById('localPreview');
  const ipInput = document.getElementById('ipInput');
  const ipDetectStatus = document.getElementById('ipDetectStatus');
  const detectIpBtn = document.getElementById('detectIpBtn');
  const qrCodeEl = document.getElementById('qrCode');
  const viewerListEl = document.getElementById('viewerList');
  const viewerListEmptyEl = document.getElementById('viewerListEmpty');
  const presentationTimerEl = buatElemenBoneka();
  const sessionTitleInput = buatElemenBoneka();

  // ===== DETEKSI: apakah aplikasi ini dibuka lewat alamat LOKAL (localhost/LAN) =====
  // Field IP manual & auto-detect IP HANYA relevan kalau server dijalankan lokal
  // (misalnya `node server.js` di laptop, diakses lewat WiFi kampus/rumah).
  // Kalau sudah di-deploy ke domain publik (contoh: *.onrender.com), device manapun
  // yang buka linknya TIDAK BISA mengakses IP LAN si host — jadi di kondisi ini
  // kita WAJIB pakai window.location.origin (domain publiknya), bukan IP lokal.
  function isLocalHost() {
    const h = window.location.hostname;
    return (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      /^10\./.test(h) ||
      /^192\.168\./.test(h) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
    );
  }
  const runningLocally = isLocalHost();

  if (!runningLocally) {
    // Di deployment publik: sembunyikan HANYA input IP & tombol deteksinya,
    // JANGAN sembunyikan seluruh baris (itu juga berisi tombol Mulai/Hentikan Berbagi!).
    if (ipInput) ipInput.style.display = 'none';
    if (detectIpBtn) detectIpBtn.style.display = 'none';
    if (ipDetectStatus) ipDetectStatus.style.display = 'none';
  } else {
    const savedIp = localStorage.getItem('screenlink_ip') || '';
    ipInput.value = savedIp;
    ipInput.addEventListener('change', () => localStorage.setItem('screenlink_ip', ipInput.value.trim()));
  }

  async function autoDetectIp(force) {
    if (!runningLocally) return; // jangan pernah auto-detect IP di deployment publik
    detectIpBtn.classList.add('spinning');
    ipDetectStatus.textContent = 'mendeteksi otomatis…';
    try {
      const res = await fetch('/network-info');
      const data = await res.json();
      if (data && data.ip) {

        if (force || !localStorage.getItem('screenlink_ip')) {
          ipInput.value = data.ip;
        }
        ipDetectStatus.textContent = '✓ IP terdeteksi otomatis';
      } else {
        ipDetectStatus.textContent = 'tidak terdeteksi otomatis, isi manual di kolom di atas';
      }
    } catch (err) {
      ipDetectStatus.textContent = 'gagal mendeteksi otomatis, isi manual di kolom di atas';
    } finally {
      setTimeout(() => detectIpBtn.classList.remove('spinning'), 350);
    }
  }

  autoDetectIp(false);
  if (detectIpBtn) detectIpBtn.addEventListener('click', () => autoDetectIp(true));

  let localStream = null;
  let currentSystemAudioTrack = null; 
  let roomId = null;
  let viewerCount = 0;
  let qrInstance = null;
  let viewerNameCounter = 0;
  const viewerNames = {}; 
  const peerConnections = {}; 
  const pendingCandidates = {}; 
  
  let timerIntervalId = null;
  let timerStartedAt = null;

  function formatDuration(ms) {
    const totalSeconds = Math.floor(ms / 1000);
    const hh = String(Math.floor(totalSeconds / 3600)).padStart(2, '0');
    const mm = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
    const ss = String(totalSeconds % 60).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }

  function startPresentationTimer() {
    timerStartedAt = Date.now();
    presentationTimerEl.textContent = '00:00:00';
    if (timerIntervalId) clearInterval(timerIntervalId);
    timerIntervalId = setInterval(() => {
      presentationTimerEl.textContent = formatDuration(Date.now() - timerStartedAt);
    }, 1000);
  }

  function stopPresentationTimer() {
    if (timerIntervalId) { clearInterval(timerIntervalId); timerIntervalId = null; }
    timerStartedAt = null;
    presentationTimerEl.textContent = '00:00:00';
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function jamSekarang() {
    return new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  }

  
  function addViewerToList(viewerId, name) {
    if (viewerNames[viewerId]) return;
    viewerNameCounter++;
    const displayName = (name && String(name).trim()) || `Penonton ${viewerNameCounter}`;
    viewerNames[viewerId] = displayName;
    const safeName = escapeHtml(displayName);

    const li = document.createElement('li');
    li.className = 'viewer-item';
    li.id = `viewer-${viewerId}`;
    li.innerHTML = `
      <div class="viewer-avatar">${escapeHtml(displayName.charAt(0).toUpperCase())}</div>
      <div class="viewer-info">
        <div class="viewer-name">${safeName}</div>
        <div class="viewer-time">Bergabung ${jamSekarang()}</div>
      </div>
      <div class="viewer-live-dot"></div>
      <button type="button" class="viewer-kick-btn" id="kick-${viewerId}" title="Keluarkan ${safeName} dari rapat">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M18 6 6 18M6 6l12 12" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>
      </button>
    `;
    viewerListEl.appendChild(li);
    viewerListEmptyEl.classList.add('hide');

    li.querySelector('.viewer-kick-btn').addEventListener('click', () => {
      const btn = li.querySelector('.viewer-kick-btn');
      btn.disabled = true;
      btn.classList.add('kicking');
      socket.emit('host:kick-viewer', { viewerId });
    });
  }

  function markViewerLeft(viewerId, reason) {
    delete viewerNames[viewerId];
    const li = document.getElementById(`viewer-${viewerId}`);
    if (!li || li.classList.contains('left')) return;
    li.classList.add('left');
    const timeEl = li.querySelector('.viewer-time');
    if (timeEl) {
      const joinedText = timeEl.textContent;
      timeEl.textContent = `${joinedText} • ${reason === 'kicked' ? 'Dikeluarkan' : 'Keluar'} ${jamSekarang()}`;
    }
    const dot = li.querySelector('.viewer-live-dot');
    if (dot) dot.remove();
    const kickBtn = li.querySelector('.viewer-kick-btn');
    if (kickBtn) kickBtn.remove();
  }

  function removeViewerFromList(viewerId) {
    delete viewerNames[viewerId];
    const li = document.getElementById(`viewer-${viewerId}`);
    if (li) li.remove();
    if (viewerListEl.children.length === 0) {
      viewerListEmptyEl.classList.remove('hide');
    }
  }

  const isScreenShareSupported = !!(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function');
  let currentFacingMode = 'environment'; 
  if (!isScreenShareSupported) {
    console.warn('[ScreenLink] getDisplayMedia tidak tersedia di browser ini (kemungkinan browser HP). ' +
      'Beralih ke mode "Kamera HP": tombol akan membagikan kamera, bukan layar.');
  }

  function replaceButtonText(btn, newText) {
    for (const node of btn.childNodes) {
      if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) {
        node.textContent = ` ${newText} `;
        return;
      }
    }
  }

  if (!isScreenShareSupported) {
    replaceButtonText(startBtn, 'Mulai Berbagi Kamera HP');
    replaceButtonText(switchSourceBtn, 'Balik Kamera (Depan/Belakang)');
    if (runningLocally) {
      ipDetectStatus.textContent = 'Perangkat ini tidak mendukung berbagi layar (khas browser HP) — kamera HP akan dipakai sebagai gantinya.';
    }
  }

  async function getShareStream(facingModeOverride) {
    if (isScreenShareSupported) {
      return navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: true });
    }
    const facingMode = facingModeOverride || currentFacingMode;
    return navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: facingMode }, frameRate: 30 },
      audio: true
    });
  }

  const ICE_SERVERS = {
    iceServers: [
      { urls: 'stun:stun.relay.metered.ca:80' },
      { urls: 'turn:global.relay.metered.ca:80', username: 'c0ff68e3d6794d8960fc4d52', credential: '8AlctiDphJMYEU/2' },
      { urls: 'turn:global.relay.metered.ca:80?transport=tcp', username: 'c0ff68e3d6794d8960fc4d52', credential: '8AlctiDphJMYEU/2' },
      { urls: 'turn:global.relay.metered.ca:443', username: 'c0ff68e3d6794d8960fc4d52', credential: '8AlctiDphJMYEU/2' },
      { urls: 'turns:global.relay.metered.ca:443?transport=tcp', username: 'c0ff68e3d6794d8960fc4d52', credential: '8AlctiDphJMYEU/2' }
    ]
  };

  startBtn.addEventListener('click', async () => {
    try {
      const screenStream = await getShareStream();

      const videoTrack = screenStream.getVideoTracks()[0];
      const systemAudioTrack = screenStream.getAudioTracks()[0] || null;
      currentSystemAudioTrack = systemAudioTrack;

      const audioLabel = isScreenShareSupported ? 'Suara Tab' : 'Suara Mic';
      toggleTabAudioBtn.style.display = 'inline-flex';
      if (!systemAudioTrack) {
        console.warn(isScreenShareSupported
          ? '[ScreenLink] Tidak ada audio sistem/tab yang didapat dari getDisplayMedia. ' +
            'Kemungkinan: (1) pilih "Jendela" bukan "Seluruh Layar"/"Tab Chrome", atau ' +
            '(2) checkbox "Share audio" tidak dicentang di jendela pilihan share.'
          : '[ScreenLink] Tidak ada audio mikrofon yang didapat dari kamera HP.');
        toggleTabAudioBtn.disabled = true;
        tabAudioBtnLabel.textContent = `${audioLabel}: Tidak Tersedia`;
      } else {
        console.log('[ScreenLink] Audio berhasil didapat:', systemAudioTrack.label);
        toggleTabAudioBtn.disabled = false;
        systemAudioTrack.enabled = true;
        updateTabAudioBtnUI();
      }

      const combinedTracks = [videoTrack];
      if (systemAudioTrack) combinedTracks.push(systemAudioTrack);
      localStream = new MediaStream(combinedTracks);

      localPreview.srcObject = localStream;
      stage.classList.add('has-preview');

      videoTrack.addEventListener('ended', stopSharing);

      socket.emit('host:create-room', {
        title: sessionTitleInput.value.trim()
      });

      startBtn.disabled = true;
      startBtn.textContent = 'Sedang Berbagi...';
      sessionTitleInput.disabled = true;
      livePill.classList.add('on');
      statusText.textContent = isScreenShareSupported ? 'Layar sedang dibagikan' : 'Kamera HP sedang dibagikan';
      statusValue.textContent = 'Live';
      stopBtn.classList.add('show');
      switchSourceRow.classList.add('show');
      startPresentationTimer();
    } catch (err) {
      alert('Tidak bisa memulai berbagi layar: ' + err.message);
    }
  });

  socket.on('host:room-created', ({ roomId: id }) => {
    roomId = id;
    if (roomCodeText) roomCodeText.textContent = id.toUpperCase();

    // Hanya pakai IP manual/terdeteksi kalau memang sedang jalan LOKAL.
    // Di domain publik (Render dkk), SELALU pakai window.location.origin,
    // supaya link yang dibagikan bisa dibuka dari device manapun.
    const typedIp = runningLocally ? ipInput.value.trim() : '';
    const port = window.location.port ? `:${window.location.port}` : '';
    const base = typedIp ? `https://${typedIp}${port}` : window.location.origin;
    const url = `${base}/watch.html?room=${id}`;
    linkText.textContent = url;
    linkEmpty.classList.add('hide');
    linkBody.classList.add('show');

    if (window.QRCode) {
      if (!qrInstance) {
        qrCodeEl.innerHTML = '';
        qrInstance = new QRCode(qrCodeEl, {
          text: url,
          width: 148,
          height: 148,
          colorDark: '#0A2540',
          colorLight: '#EAF3FF',
          correctLevel: QRCode.CorrectLevel.M
        });
      } else {
        qrInstance.makeCode(url);
      }
    }
  });

  copyCodeBtn.addEventListener('click', () => {
    navigator.clipboard.writeText(roomCodeText.textContent).then(() => {
      copyCodeBtn.classList.add('copied');
      const original = copyCodeBtn.innerHTML;
      copyCodeBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M20 6 9 17l-5-5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      setTimeout(() => { copyCodeBtn.innerHTML = original; copyCodeBtn.classList.remove('copied'); }, 1500);
    });
  });

  copyBtn.addEventListener('click', () => {
    navigator.clipboard.writeText(linkText.textContent).then(() => {
      copyBtn.classList.add('copied');
      const original = copyBtn.innerHTML;
      copyBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M20 6 9 17l-5-5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg> Tersalin!';
      setTimeout(() => { copyBtn.innerHTML = original; copyBtn.classList.remove('copied'); }, 1500);
    });
  });

  socket.on('host:viewer-joined', async ({ viewerId, name }) => {
    const pc = new RTCPeerConnection(ICE_SERVERS);
    peerConnections[viewerId] = pc;
    pendingCandidates[viewerId] = [];

    localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
    try {
      const videoTransceiver = pc.getTransceivers().find(
        t => t.sender && t.sender.track && t.sender.track.kind === 'video'
      );
      if (videoTransceiver && videoTransceiver.setCodecPreferences && RTCRtpSender.getCapabilities) {
        const caps = RTCRtpSender.getCapabilities('video');
        if (caps) {
          const vp8Codecs = caps.codecs.filter(c => c.mimeType.toLowerCase() === 'video/vp8');
          const otherCodecs = caps.codecs.filter(c => c.mimeType.toLowerCase() !== 'video/vp8');
          if (vp8Codecs.length) {
            videoTransceiver.setCodecPreferences([...vp8Codecs, ...otherCodecs]);
            console.log('[host] codec video diprioritaskan ke VP8 (software) untuk hindari bug GPU driver.');
          }
        }
      }
    } catch (err) {
      console.warn('[host] gagal set codec preference, lanjut pakai default:', err);
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        console.log(`[host] kandidat lokal (${viewerId}):`, e.candidate.type, e.candidate.candidate);
        socket.emit('signal:ice-candidate', { targetId: viewerId, candidate: e.candidate });
      }
    };

    pc.oniceconnectionstatechange = () => {
      console.log(`[host] ICE state (${viewerId}):`, pc.iceConnectionState);
      if (pc.iceConnectionState === 'failed') {
        pc.restartIce();
      }
    };

    pc.onconnectionstatechange = () => {
      console.log(`[host] connection state (${viewerId}):`, pc.connectionState);
      if (['disconnected','failed','closed'].includes(pc.connectionState)) {
        delete peerConnections[viewerId];
        delete pendingCandidates[viewerId];
        markViewerLeft(viewerId, 'left');
        updateViewerCount();
      }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socket.emit('signal:offer', { viewerId, offer });

    addViewerToList(viewerId, name);
    updateViewerCount();
  });

  socket.on('signal:answer', async ({ viewerId, answer }) => {
    const pc = peerConnections[viewerId];
    if (!pc) return;
    await pc.setRemoteDescription(new RTCSessionDescription(answer));

    const queued = pendingCandidates[viewerId] || [];
    pendingCandidates[viewerId] = [];
    for (const candidate of queued) {
      try { await pc.addIceCandidate(candidate); } catch (e) { console.warn('[host] gagal addIceCandidate (queued):', e); }
    }
  });

  socket.on('signal:ice-candidate', async ({ fromId, candidate }) => {
    const pc = peerConnections[fromId];
    if (!pc) return;

    if (!pc.remoteDescription || !pc.remoteDescription.type) {
      pendingCandidates[fromId] = pendingCandidates[fromId] || [];
      pendingCandidates[fromId].push(new RTCIceCandidate(candidate));
      return;
    }

    try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch (e) { console.warn('[host] gagal addIceCandidate:', e); }
  });

  socket.on('host:viewer-left', ({ viewerId, reason }) => {
    const pc = peerConnections[viewerId];
    if (pc) { pc.close(); delete peerConnections[viewerId]; }
    markViewerLeft(viewerId, reason || 'left');
    updateViewerCount();
  });

  function updateViewerCount() {
    viewerCount = Object.keys(peerConnections).length;
    viewerCountEl.textContent = viewerCount;
    viewerCountTag.textContent = viewerCount;
    viewerCountEl.classList.remove('pulse');
    void viewerCountEl.offsetWidth;
    viewerCountEl.classList.add('pulse');
  }

  function updateTabAudioBtnUI() {
    if (!currentSystemAudioTrack) return;
    const enabled = currentSystemAudioTrack.enabled;
    const audioLabel = isScreenShareSupported ? 'Suara Tab' : 'Suara Mic';
    toggleTabAudioBtn.classList.toggle('muted', !enabled);
    tabAudioIconOn.style.display = enabled ? 'inline' : 'none';
    tabAudioIconOff.style.display = enabled ? 'none' : 'inline';
    tabAudioBtnLabel.textContent = enabled ? `Matikan ${audioLabel}` : `Aktifkan ${audioLabel}`;
  }

  toggleTabAudioBtn.addEventListener('click', () => {
    if (!currentSystemAudioTrack) return;
    currentSystemAudioTrack.enabled = !currentSystemAudioTrack.enabled;
    updateTabAudioBtnUI();
  });

  switchSourceBtn.addEventListener('click', async () => {
    try {
      const nextFacingMode = !isScreenShareSupported
        ? (currentFacingMode === 'environment' ? 'user' : 'environment')
        : undefined;
      const newScreenStream = await getShareStream(nextFacingMode);
      if (!isScreenShareSupported) currentFacingMode = nextFacingMode;
      const newVideoTrack = newScreenStream.getVideoTracks()[0];
      const newSystemAudioTrack = newScreenStream.getAudioTracks()[0] || null;

      Object.values(peerConnections).forEach(pc => {
        const videoSender = pc.getSenders().find(s => s.track && s.track.kind === 'video');
        if (videoSender) videoSender.replaceTrack(newVideoTrack);
      });

      const oldVideoTrack = localStream.getVideoTracks()[0];
      localStream.removeTrack(oldVideoTrack);
      oldVideoTrack.stop();
      localStream.addTrack(newVideoTrack);
      localPreview.srcObject = localStream;

      newVideoTrack.addEventListener('ended', stopSharing);

      if (newSystemAudioTrack) newSystemAudioTrack.stop();
    } catch (err) {
      console.warn('[ScreenLink] Ganti layar dibatalkan/gagal:', err.message);
    }
  });

  stopBtn.addEventListener('click', stopSharing);

  function stopSharing() {
    if (localStream) localStream.getTracks().forEach(t => t.stop());
    Object.values(peerConnections).forEach(pc => pc.close());
    for (const k in peerConnections) delete peerConnections[k];
    socket.emit('host:stop-share');
    stopPresentationTimer();

    startBtn.disabled = false;
    startBtn.textContent = 'Mulai Berbagi Layar';
    sessionTitleInput.disabled = false;
    livePill.classList.remove('on');
    statusText.textContent = 'Berbagi dihentikan';
    statusValue.textContent = 'Idle';
    stopBtn.classList.remove('show');
    switchSourceRow.classList.remove('show');
    toggleTabAudioBtn.style.display = 'none';
    currentSystemAudioTrack = null;
    linkEmpty.classList.remove('hide');
    linkBody.classList.remove('show');
    stage.classList.remove('has-preview');
    viewerCount = 0;
    viewerCountEl.textContent = '0';
    viewerCountTag.textContent = '0';

    viewerListEl.innerHTML = '';
    viewerListEmptyEl.classList.remove('hide');
    for (const k in viewerNames) delete viewerNames[k];
    viewerNameCounter = 0;
  }