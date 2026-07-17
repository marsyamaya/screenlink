document.querySelectorAll('.cta-trigger').forEach((btn) => {
  btn.addEventListener('click', () => {
    const body = document.getElementById('pageBody');
    body.classList.add('fade-out');
    setTimeout(() => { window.location.href = 'host.html'; }, 420);
  });
});

document.querySelectorAll('.viewer-trigger').forEach((btn) => {
  btn.addEventListener('click', () => {
    const body = document.getElementById('pageBody');
    body.classList.add('fade-out');
    setTimeout(() => { window.location.href = 'join.html'; }, 420);
  });
});

window.addEventListener('pageshow', (e) => {
  if (e.persisted) {
    document.getElementById('pageBody').classList.remove('fade-out');
  }
});