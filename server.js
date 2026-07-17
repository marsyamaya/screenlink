// server.js
// Server signaling untuk aplikasi ScreenLink (Host membagikan layar -> Viewer menonton via link)
// Video layar TIDAK melewati server ini — server hanya membantu Host & Viewer saling
// "berkenalan" (proses signaling WebRTC). Setelah terhubung, video mengalir langsung
// peer-to-peer antara Host dan Viewer (protokol WebRTC).
const { exec } = require('child_process');
const express = require('express');
const http = require('http');
const https = require('https');
const selfsigned = require('selfsigned');
const { Server } = require('socket.io');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// ===== Deteksi mode: LOKAL (laptop di jaringan rumah/kampus) vs CLOUD (Render/Railway/dll) =====
// Platform cloud seperti Render/Railway SUDAH menyediakan HTTPS valid otomatis di
// edge/load-balancer mereka (pakai sertifikat asli, bukan self-signed) dan meneruskan
// koneksi ke aplikasi kita lewat HTTP biasa di belakang layar. Kalau di sini kita paksa
// jalankan HTTPS self-signed lagi, itu jadi HTTPS di dalam HTTPS yang malah bentrok/gagal.
// Jadi: di cloud -> HTTP biasa (platform yang urus HTTPS-nya). Di lokal -> tetap HTTPS
// self-signed seperti sebelumnya (supaya mikrofon/kamera tetap bisa diakses di jaringan LAN).
const isCloudDeploy = !!(
  process.env.RENDER ||
  process.env.RAILWAY_ENVIRONMENT_NAME ||
  process.env.FLY_APP_NAME ||
  process.env.NODE_ENV === 'production'
);

app.use(express.static(path.join(__dirname, 'public')));

// ===== Deteksi otomatis IP lokal komputer (fitur baru, tidak menyentuh WebRTC) =====
// Supaya Host tidak perlu cek/ketik manual IP lewat ipconfig — dipakai untuk
// membuat tautan/QR yang bisa dibuka device lain di jaringan yang sama.
function getLocalIP() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      // Cari alamat IPv4 yang bukan alamat internal (127.0.0.1)
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return ''; // fallback kalau tidak ketemu (mis. tidak konek WiFi/LAN)
}

app.get('/network-info', (req, res) => {
  res.json({ ip: getLocalIP(), port: PORT });
});

// ===== HTTPS (WAJIB untuk akses mikrofon viewer) =====
// Browser cuma mengizinkan getUserMedia() (akses mikrofon) di origin yang dianggap "aman":
// HTTPS atau localhost. Karena viewer sering membuka aplikasi ini lewat alamat IP LAN
// (http://10.x.x.x), bukan localhost, mikrofonnya akan selalu gagal diakses kalau server
// tetap jalan di HTTP biasa. Solusinya: pakai sertifikat self-signed lewat HTTPS. Browser
// akan menampilkan peringatan "Tidak Aman" satu kali (karena sertifikatnya bukan dari
// otoritas resmi) — tinggal klik "Advanced" -> "Proceed anyway" sekali di tiap device,
// setelah itu mikrofon bisa diakses normal.
//
// Sertifikatnya DISIMPAN KE FILE (folder .cert/) supaya dipakai ULANG tiap restart server,
// bukan dibuat baru tiap kali `npm start`. Kalau sertifikat baru dibuat setiap restart,
// browser akan selalu menganggapnya "sertifikat asing yang belum pernah dilihat" dan
// menampilkan peringatan "Tidak Aman" berulang-ulang meskipun sudah pernah di-"Proceed"
// sebelumnya. Dengan disimpan ke file, klik "Proceed anyway" sekali saja cukup untuk
// seterusnya (selama IP laptop tidak berubah — kalau pindah jaringan/IP baru, sertifikat
// akan otomatis dibuat ulang supaya tetap mencakup IP yang baru).
const CERT_DIR = path.join(__dirname, '.cert');
const KEY_PATH = path.join(CERT_DIR, 'key.pem');
const CERT_PATH = path.join(CERT_DIR, 'cert.pem');

function certCoversIp(certPem, ip) {
  if (!ip) return true; // tidak ada IP LAN terdeteksi -> tidak perlu dicek, localhost tetap jalan
  try {
    const x509 = new crypto.X509Certificate(certPem);
    return (x509.subjectAltName || '').includes(`IP Address:${ip}`);
  } catch {
    return false; // gagal dibaca -> anggap tidak valid, bikin ulang saja
  }
}

async function loadOrCreateCertificate(localIp) {
  // Pakai sertifikat lama kalau masih ada file-nya DAN masih mencakup IP laptop saat ini
  if (fs.existsSync(KEY_PATH) && fs.existsSync(CERT_PATH)) {
    const existingCert = fs.readFileSync(CERT_PATH, 'utf8');
    if (certCoversIp(existingCert, localIp)) {
      return { private: fs.readFileSync(KEY_PATH, 'utf8'), cert: existingCert, reused: true };
    }
  }

  // Belum ada, atau IP-nya beda (misal pindah WiFi) -> generate sertifikat baru
  const altNames = [
    { type: 2, value: 'localhost' },
    { type: 7, ip: '127.0.0.1' }
  ];
  if (localIp) altNames.push({ type: 7, ip: localIp });

  const pems = await selfsigned.generate(
    [{ name: 'commonName', value: localIp || 'localhost' }],
    {
      days: 3650,
      keySize: 2048,
      algorithm: 'sha256',
      extensions: [
        { name: 'basicConstraints', cA: true },
        { name: 'subjectAltName', altNames }
      ]
    }
  );

  fs.mkdirSync(CERT_DIR, { recursive: true });
  fs.writeFileSync(KEY_PATH, pems.private);
  fs.writeFileSync(CERT_PATH, pems.cert);

  return { private: pems.private, cert: pems.cert, reused: false };
}

async function startServer() {
  const localIp = getLocalIP();

  let server;
  let certInfo = null;

  if (isCloudDeploy) {
    // Cloud: platform (Render/Railway/dll) sudah urus HTTPS di edge mereka.
    // App di sini cukup jalan HTTP biasa di PORT yang mereka kasih.
    server = http.createServer(app);
  } else {
    // Lokal (LAN rumah/kampus): tetap pakai HTTPS self-signed seperti sebelumnya,
    // supaya mikrofon/kamera bisa diakses dari device lain di jaringan yang sama.
    certInfo = await loadOrCreateCertificate(localIp);
    server = https.createServer({ key: certInfo.private, cert: certInfo.cert }, app);
  }

  const io = new Server(server);

  // Menyimpan daftar room aktif: roomId -> { hostId, title }
  const rooms = new Map();

  io.on('connection', (socket) => {
    console.log(`[connect] ${socket.id}`);

    // ===== HOST: membuat room baru saat mulai berbagi layar =====
    // title bersifat opsional (fitur: Judul Sesi)
    socket.on('host:create-room', ({ title } = {}) => {
      const roomId = crypto.randomBytes(3).toString('hex'); // contoh: "a1b2c3"
      rooms.set(roomId, {
        hostId: socket.id,
        title: (title && String(title).trim()) || 'Presentasi Tanpa Judul'
      });
      socket.join(roomId);
      socket.data.role = 'host';
      socket.data.roomId = roomId;
      socket.emit('host:room-created', { roomId });
      console.log(`[host] room dibuat: ${roomId} oleh ${socket.id}`);
    });

    // ===== VIEWER: cek info room (Judul Sesi) sebelum bergabung =====
    socket.on('viewer:check-room', ({ roomId }) => {
      const room = rooms.get(roomId);
      if (!room) {
        socket.emit('viewer:room-not-found');
        return;
      }
      socket.emit('viewer:room-info', { title: room.title });
    });

    // ===== VIEWER: bergabung memakai roomId dari link =====
    socket.on('viewer:join-room', ({ roomId, name }) => {
      const room = rooms.get(roomId);
      if (!room) {
        socket.emit('viewer:room-not-found');
        return;
      }
      socket.join(roomId);
      socket.data.role = 'viewer';
      socket.data.roomId = roomId;
      socket.data.name = (name && String(name).trim()) || 'Viewer';

      // Minta Host membuatkan "offer" WebRTC untuk viewer ini
      io.to(room.hostId).emit('host:viewer-joined', { viewerId: socket.id, name: socket.data.name });
      console.log(`[viewer] ${socket.id} (${socket.data.name}) bergabung ke room ${roomId}`);
    });

    // ===== Relay signaling WebRTC (offer / answer / ICE candidate) =====
    socket.on('signal:offer', ({ viewerId, offer }) => {
      io.to(viewerId).emit('signal:offer', { hostId: socket.id, offer });
    });

    socket.on('signal:answer', ({ hostId, answer }) => {
      io.to(hostId).emit('signal:answer', { viewerId: socket.id, answer });
    });

    socket.on('signal:ice-candidate', ({ targetId, candidate }) => {
      io.to(targetId).emit('signal:ice-candidate', { fromId: socket.id, candidate });
    });

    // ===== HOST menghentikan share =====
    socket.on('host:stop-share', () => {
      const roomId = socket.data.roomId;
      if (roomId) {
        socket.to(roomId).emit('host:stopped');
        rooms.delete(roomId);
      }
    });

    // ===== HOST: mengeluarkan (kick) seorang viewer dari room =====
    // Hanya socket yang berperan sebagai host di room tsb yang boleh melakukan ini.
    socket.on('host:kick-viewer', ({ viewerId }) => {
      const roomId = socket.data.roomId;
      if (socket.data.role !== 'host' || !roomId) return;
      const room = rooms.get(roomId);
      if (!room || room.hostId !== socket.id) return;

      const targetSocket = io.sockets.sockets.get(viewerId);
      if (targetSocket && targetSocket.data.roomId === roomId && targetSocket.data.role === 'viewer') {
        targetSocket.data.kicked = true; // dibaca di handler 'disconnect' supaya host tahu ini kick, bukan keluar sendiri
        targetSocket.emit('viewer:kicked');
        targetSocket.disconnect(true); // memicu handler 'disconnect' di bawah -> host otomatis diberi tahu
        console.log(`[host] viewer ${viewerId} dikeluarkan dari room ${roomId} oleh host`);
      }
    });

    socket.on('disconnect', () => {
      if (socket.data.role === 'host' && socket.data.roomId) {
        socket.to(socket.data.roomId).emit('host:stopped');
        rooms.delete(socket.data.roomId);
        console.log(`[host] room ${socket.data.roomId} ditutup (host disconnect)`);
      }
      if (socket.data.role === 'viewer' && socket.data.roomId) {
        const room = rooms.get(socket.data.roomId);
        const reason = socket.data.kicked ? 'kicked' : 'left';
        if (room) io.to(room.hostId).emit('host:viewer-left', { viewerId: socket.id, name: socket.data.name, reason });
      }
      console.log(`[disconnect] ${socket.id}`);
    });
  });

  server.listen(PORT, () => {
    if (isCloudDeploy) {
      console.log(`✅ ScreenLink server berjalan di port ${PORT} (mode CLOUD — HTTPS diurus platform).`);
      return; // tidak ada GUI/browser di server cloud, tidak perlu auto-open
    }

    const hostUrl = `https://localhost:${PORT}`;
    console.log(`✅ ScreenLink server berjalan di ${hostUrl} (HTTPS)`);
    console.log(certInfo.reused
      ? '   Sertifikat SSL: pakai yang sudah ada (folder .cert/) — tidak perlu approve ulang di browser.'
      : '   Sertifikat SSL: baru dibuat (folder .cert/) — akan dipakai terus di restart berikutnya.');
    if (localIp) console.log(`   Bisa diakses device lain di jaringan yang sama lewat: https://${localIp}:${PORT}`);
    console.log(`   Kalau browser menampilkan peringatan "Tidak Aman", klik "Advanced" -> "Proceed anyway" (cukup sekali per device selama sertifikat tidak berubah).`);

    // Otomatis buka Chrome ke halaman ini
    const openCommand =
      process.platform === "win32"
        ? `start chrome "${hostUrl}"`
        : process.platform === "darwin"
        ? `open -a "Google Chrome" "${hostUrl}"`
        : `xdg-open "${hostUrl}"`;

    exec(openCommand, (err) => {
      if (err) {
        console.log(`Gagal membuka browser otomatis. Buka manual di: ${hostUrl}`);
      }
    });
  });
}

startServer();