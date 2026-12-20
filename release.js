const reel = document.querySelector('#reel');
const playButton = document.querySelector('#play');
if (reel && playButton) {
  const reveal = () => reel.parentElement.classList.add('on');
  playButton.addEventListener('click', () => {
    reveal();
    reel.play().catch(reveal);
  });
  reel.addEventListener('play', reveal);
}

const repo = 'HakkanShah/MBC-WEB';
const version = document.querySelector('#version');
async function loadRelease() {
  const response = await fetch('https://api.github.com/repos/' + repo + '/releases/latest', {
    signal: AbortSignal.timeout?.(7000)
  });
  if (response.status === 404) {
    version.textContent = 'Android 8+ · Public APK coming soon';
    return;
  }
  if (!response.ok) return;
  const release = await response.json();
  if (!/^v\d+\.\d+\.\d+$/.test(release.tag_name) || release.prerelease || release.draft) return;
  const file = release.assets.find(a => a.name === 'MaroBC.apk' && a.state === 'uploaded');
  if (!file || !release.assets.some(a => a.name === 'update.json' && a.state === 'uploaded')) return;
  const button = document.querySelector('#download');
  button.href = 'https://github.com/' + repo + '/releases/download/' + release.tag_name + '/MaroBC.apk';
  button.querySelector('span').textContent = 'Download APK';
  version.textContent = 'Android 8+ · ' + release.tag_name + ' · ' + Math.ceil(file.size / 1048576) + ' MB';
}
loadRelease().catch(() => { version.textContent = 'Android 8+ · Check releases for downloads'; });
