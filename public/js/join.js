
const socket = io();

const joinForm = document.getElementById('joinForm');
const codeInput = document.getElementById('codeInput');
const joinError = document.getElementById('joinError');
const joinBtn = document.getElementById('joinBtn');
const joinBtnLabel = document.getElementById('joinBtnLabel');
const joinBtnIcon = document.getElementById('joinBtnIcon');

let checking = false;
let lastCheckedCode = '';

codeInput.addEventListener('input', () => {
  const cleaned = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  codeInput.value = cleaned;
  hideError();
});

joinForm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (checking) return;

  const code = codeInput.value.trim().toLowerCase();

  if (!code) {
    showError('Masukkan kode room terlebih dahulu.');
    return;
  }
  if (code.length < 6) {
    showError('Kode room terdiri dari 6 karakter. Cek kembali kode dari host.');
    return;
  }

  startChecking();
  lastCheckedCode = code;
  socket.emit('viewer:check-room', { roomId: code });
});

socket.on('viewer:room-info', () => {
  const code = lastCheckedCode || codeInput.value.trim().toLowerCase();
  const body = document.getElementById('pageBody');
  body.classList.add('fade-out');
  setTimeout(() => {
    window.location.href = `watch.html?room=${encodeURIComponent(code)}`;
  }, 350);
});

socket.on('viewer:room-not-found', () => {
  stopChecking();
  showError('Kode tidak ditemukan. Pastikan kode sudah benar dan host sedang aktif berbagi layar.');
});

function startChecking() {
  checking = true;
  joinBtn.disabled = true;
  joinBtnLabel.textContent = 'Memeriksa kode...';
  joinBtnIcon.classList.add('spin');
  hideError();
}

function stopChecking() {
  checking = false;
  joinBtn.disabled = false;
  joinBtnLabel.textContent = 'Gabung ke Room';
  joinBtnIcon.classList.remove('spin');
}

function showError(message) {
  joinError.textContent = message;
  joinError.style.display = 'flex';
  codeInput.classList.add('error');
}

function hideError() {
  joinError.style.display = 'none';
  codeInput.classList.remove('error');
}

window.addEventListener('pageshow', (e) => {
  if (e.persisted) {
    document.getElementById('pageBody').classList.remove('fade-out');
  }
});