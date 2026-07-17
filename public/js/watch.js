const socket = io();
  const params = new URLSearchParams(window.location.search);
  const roomId = params.get('room');

  const waitingState = document.getElementById('waitingState');
  const errorState = document.getElementById('errorState');
  const kickedState = document.getElementById('kickedState');
  const nameFormState = document.getElementById('nameFormState');
  const nameForm = document.getElementById('nameForm');
  const nameInput = document.getElementById('nameInput');
  const remoteVideo = document.getElementById('remoteVideo');
  const videoFrame = document.getElementById('videoFrame');
  const unmuteBtn = document.getElementById('unmuteBtn');
  const soundIconOn = document.getElementById('soundIconOn');
  const soundIconOff = document.getElementById('soundIconOff');
  const soundBtnLabel = document.getElementById('soundBtnLabel');
  const statusPill = document.getElementById('statusPill');
  const statusLabel = document.getElementById('statusLabel');
  const fsBtn = document.getElementById('fsBtn');

  let pc = null;
  
  let pendingCandidates = [];

  const ICE_SERVERS = {
    iceServers: [
      { urls: 'stun:stun.relay.metered.ca:80' },
      { urls: 'turn:global.relay.metered.ca:80', username: 'c0ff68e3d6794d8960fc4d52', credential: '8AlctiDphJMYEU/2' },
      { urls: 'turn:global.relay.metered.ca:80?transport=tcp', username: 'c0ff68e3d6794d8960fc4d52', credential: '8AlctiDphJMYEU/2' },
      { urls: 'turn:global.relay.metered.ca:443', username: 'c0ff68e3d6794d8960fc4d52', credential: '8AlctiDphJMYEU/2' },
      { urls: 'turns:global.relay.metered.ca:443?transport=tcp', username: 'c0ff68e3d6794d8960fc4d52', credential: '8AlctiDphJMYEU/2' }
    ]
  };

  if (!roomId) {
    showError();
  } else {
    waitingState.style.display = 'block';
    statusLabel.textContent = 'Menghubungkan...';
    socket.emit('viewer:check-room', { roomId });
  }

  // ===== NAMA VIEWER (fitur baru) =====
  const savedName = localStorage.getItem('screenlink_viewer_name') || '';
  nameInput.value = savedName;

  socket.on('viewer:room-info', ({ title }) => {
    // Tampilkan form nama, baru bergabung setelah viewer submit
    waitingState.style.display = 'none';
    nameFormState.style.display = 'block';
    statusLabel.textContent = 'Masukkan nama Anda';
    nameInput.focus();
  });

  nameForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = nameInput.value.trim() || 'Viewer';
    localStorage.setItem('screenlink_viewer_name', name);
    nameFormState.style.display = 'none';
    joinRoom(name);
  });

  function joinRoom(name) {
    waitingState.style.display = 'block';
    statusLabel.textContent = 'Menghubungkan...';
    socket.emit('viewer:join-room', { roomId, name });
  }

  socket.on('viewer:room-not-found', showError);

  // ===== HOST MENGELUARKAN VIEWER (fitur baru) =====
  socket.on('viewer:kicked', () => {
    if (pc) { pc.close(); pc = null; }
    waitingState.style.display = 'none';
    nameFormState.style.display = 'none';
    videoFrame.classList.remove('show');
    errorState.style.display = 'none';
    kickedState.style.display = 'block';
    statusPill.classList.remove('live');
    statusLabel.textContent = 'Dikeluarkan oleh host';
  });

  socket.on('signal:offer', async ({ hostId, offer }) => {
    pc = new RTCPeerConnection(ICE_SERVERS);

    pc.ontrack = (event) => {
      remoteVideo.srcObject = event.streams[0];
      videoFrame.classList.add('show');
      waitingState.style.display = 'none';
      statusPill.classList.add('live');
      statusLabel.textContent = 'Terhubung — Live';
      fsBtn.classList.add('show');

      const tryPlay = () => {
        remoteVideo.play().catch((err) => {
          console.warn('[viewer] play() gagal walau sudah muted, coba lagi setelah metadata siap:', err);
          remoteVideo.onloadedmetadata = () => remoteVideo.play().catch(() => {});
        });
        unmuteBtn.style.display = 'flex';
        updateSoundBtnUI();
      };
      tryPlay();
    };

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        socket.emit('signal:ice-candidate', { targetId: hostId, candidate: e.candidate });
      }
    };

    pc.oniceconnectionstatechange = () => {
      console.log('[viewer] ICE state:', pc.iceConnectionState);
      if (pc.iceConnectionState === 'failed') {
        pc.restartIce();
      }
    };
    pc.onconnectionstatechange = () => {
      console.log('[viewer] connection state:', pc.connectionState);
    };

    await pc.setRemoteDescription(new RTCSessionDescription(offer));

    const queued = pendingCandidates;
    pendingCandidates = [];
    for (const candidate of queued) {
      try { await pc.addIceCandidate(candidate); } catch (e) { console.warn('[viewer] gagal addIceCandidate (queued):', e); }
    }

    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socket.emit('signal:answer', { hostId, answer });
  });

  socket.on('signal:ice-candidate', async ({ fromId, candidate }) => {
    if (!pc) return; 

    if (!pc.remoteDescription || !pc.remoteDescription.type) {
      pendingCandidates.push(new RTCIceCandidate(candidate));
      return;
    }

    try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch (e) { console.warn('[viewer] gagal addIceCandidate:', e); }
  });

  socket.on('host:stopped', () => {
    videoFrame.classList.remove('show');
    waitingState.style.display = 'block';
    statusPill.classList.remove('live');
    statusLabel.textContent = 'Host mengakhiri berbagi layar';
    fsBtn.classList.remove('show');
    unmuteBtn.style.display = 'none';
    if (pc) { pc.close(); pc = null; }
  });

  fsBtn.addEventListener('click', () => {
    if (remoteVideo.requestFullscreen) remoteVideo.requestFullscreen();
  });

  function updateSoundBtnUI() {
    const muted = remoteVideo.muted;
    soundIconOn.style.display = muted ? 'none' : 'inline';
    soundIconOff.style.display = muted ? 'inline' : 'none';
    soundBtnLabel.textContent = muted ? 'Aktifkan Suara' : 'Matikan Suara';
  }

  unmuteBtn.addEventListener('click', () => {
    remoteVideo.muted = !remoteVideo.muted;
    if (!remoteVideo.muted) remoteVideo.play().catch(() => {});
    updateSoundBtnUI();
  });

  function showError() {
    waitingState.style.display = 'none';
    errorState.style.display = 'block';
    statusLabel.textContent = 'Tidak terhubung';
  }

  function goHome(e) {
    if (e) e.preventDefault();
    if (pc) { pc.close(); pc = null; }
    document.body.classList.add('fade-out');
    setTimeout(() => { window.location.href = 'index.html'; }, 350);
  }

  const kickedBackBtn = document.getElementById('kickedBackBtn');
  const notFoundBackBtn = document.getElementById('notFoundBackBtn');
  if (kickedBackBtn) kickedBackBtn.addEventListener('click', goHome);
  if (notFoundBackBtn) notFoundBackBtn.addEventListener('click', goHome);

  window.addEventListener('pageshow', (e) => {
    if (e.persisted) document.body.classList.remove('fade-out');
  });