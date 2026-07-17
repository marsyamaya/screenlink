# ScreenLink — Berbagi Layar Real-Time via Link

ScreenLink adalah aplikasi web untuk **membagikan layar laptop secara real-time**
lewat sebuah **link**, tanpa perlu install aplikasi apa pun di sisi penonton (viewer).

## Konsep / Cara Kerja

```
Host (share screen) --> Server Node.js (signaling) --> Link unik
                                                              |
                                                              v
                                          Viewer buka link di browser --> lihat layar Host real-time
```

- **Host** membuka halaman utama → masuk ke `host.html` → isi judul sesi (opsional) →
  klik mulai berbagi layar.
- Server membuatkan **room** dengan ID unik dan Host mendapat **link** untuk dibagikan, contoh:
  `https://<ip-laptop>:3000/watch.html?room=a1b2c3`
- Host mengirim link itu ke orang lain (lewat WA/Telegram/dsb).
- Viewer membuka link → diminta memasukkan **nama** → langsung melihat layar Host
  secara real-time, karena video dikirim langsung antar browser memakai **WebRTC**
  (peer-to-peer, tidak lewat server).
- Server (`server.js`) hanya membantu proses **signaling** (Host & Viewer saling
  "berkenalan": tukar SDP offer/answer dan ICE candidate) — video itu sendiri tidak
  lewat server, sehingga tetap ringan dan cepat.

## Fitur

- **Judul sesi** — Host bisa memberi nama pada sesi berbagi layarnya.
- **Identitas viewer** — setiap viewer mengisi nama sebelum bergabung, ditampilkan
  ke Host beserta waktu bergabung.
- **Daftar viewer real-time** — Host melihat siapa saja yang sedang menonton.
- **Kick viewer** — Host bisa mengeluarkan viewer tertentu dari sesi kapan saja.
- **Berbagi audio** — selain video layar, Host bisa mengaktifkan/menonaktifkan audio
  tab/sistem (atau mic, tergantung dukungan browser).
- **Auto-detect IP LAN** — server otomatis mendeteksi IP lokal laptop supaya Host
  tidak perlu cek manual lewat `ipconfig`, dipakai untuk link yang bisa diakses
  device lain di jaringan yang sama.
- **HTTPS otomatis (self-signed)** — dibutuhkan browser agar akses mikrofon/kamera
  diizinkan saat diakses lewat IP LAN (bukan `localhost`). Sertifikat disimpan di
  folder `.cert/` supaya tidak perlu approve ulang di browser setiap restart server.
- **Deteksi mode cloud vs lokal** — kalau di-deploy ke Render/Railway/Fly.io, server
  otomatis jalan HTTP biasa (HTTPS diurus platform); kalau di laptop/LAN, tetap pakai
  HTTPS self-signed.

## Struktur File

```
screenlink/
├── server.js              # Server signaling (Node.js + Express + Socket.io)
├── package.json
├── .cert/                 # Sertifikat HTTPS self-signed (auto-generated, jangan di-commit)
└── public/
    ├── index.html          # Halaman pembuka (intro)
    ├── host.html           # Halaman utama Host (mulai berbagi layar, kelola viewer)
    ├── join.html           # Halaman viewer mengisi nama sebelum bergabung
    ├── watch.html          # Halaman viewer menonton layar Host
    ├── css/                # host.css, index.css, join.css, watch.css
    └── js/                 # host.js, index.js, join.js, watch.js
```

## Teknologi yang Dipakai

- **Backend**: Node.js + Express + Socket.IO (signaling server)
- **Real-time video/audio**: WebRTC (`getDisplayMedia` + `RTCPeerConnection`) — native browser API
- **Frontend**: HTML, CSS, JavaScript (vanilla, tanpa framework)

## Cara Menjalankan

1. Pastikan **Node.js** sudah terinstall (cek dengan `node -v`).
2. Buka terminal di folder `screenlink/`, lalu jalankan:
   ```bash
   npm install
   node server.js
   ```
3. Server otomatis membuka Chrome ke `https://localhost:3000`.
4. Browser akan menampilkan peringatan "Tidak Aman" (karena sertifikat self-signed) —
   klik **Advanced** → **Proceed anyway**, cukup sekali per device.
5. Isi judul sesi (opsional) → klik mulai berbagi layar → pilih layar/jendela yang mau dibagikan.
6. Salin link yang muncul, kirim ke orang lain.

## Agar Bisa Diakses Orang Lain di Jaringan yang Sama

Server otomatis mendeteksi IP lokal laptop dan menampilkannya di terminal, contoh:
```
Bisa diakses device lain di jaringan yang sama lewat: https://192.168.x.x:3000
```
Device lain di WiFi/jaringan yang sama tinggal buka alamat itu.

Untuk akses dari luar jaringan lokal (internet), gunakan salah satu:
- **Cara cepat untuk demo/tugas**: [ngrok](https://ngrok.com/) → `ngrok http 3000`
- **Cara permanen**: deploy `server.js` ke layanan seperti Render, Railway, atau VPS
  (server otomatis mendeteksi mode cloud dan menyesuaikan konfigurasi HTTPS).

## Untuk Laporan/Presentasi

Poin yang bisa dijelaskan ke dosen:
1. **Signaling server** (Socket.IO) menghubungkan Host & Viewer dan bertukar
   informasi teknis (SDP offer/answer, ICE candidate) — video tidak lewat sini.
2. **WebRTC** membangun koneksi **peer-to-peer** langsung antar browser untuk
   mengirim video layar (dan audio) tanpa lewat server → real-time & efisien.
3. Satu Host bisa dilihat banyak Viewer sekaligus, masing-masing punya koneksi
   sendiri ke Host, dan Host bisa mengelola (melihat daftar, mengeluarkan) viewer
   secara real-time.