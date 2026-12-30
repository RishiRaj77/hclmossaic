const MAX_CAPTURE_DIM = 2048;

const el = {
  banner: document.getElementById('status-banner'),
  cameraPanel: document.getElementById('camera-panel'),
  previewPanel: document.getElementById('preview-panel'),
  successPanel: document.getElementById('success-panel'),
  video: document.getElementById('camera-video'),
  flash: document.getElementById('camera-flash'),
  cameraLabel: document.getElementById('camera-label'),
  cameraLoading: document.getElementById('camera-loading'),
  btnFlip: document.getElementById('btn-flip'),
  btnCapture: document.getElementById('btn-capture'),
  canvas: document.getElementById('capture-canvas'),
  previewImg: document.getElementById('preview-img'),
  previewSource: document.getElementById('preview-source'),
  progressWrap: document.getElementById('progress-wrap'),
  progressLabel: document.getElementById('progress-label'),
  progressPct: document.getElementById('progress-pct'),
  progressFill: document.getElementById('progress-fill'),
  progressBarRole: document.getElementById('progress-bar-role'),
  btnRetake: document.getElementById('btn-retake'),
  btnSend: document.getElementById('btn-send'),
  successDetails: document.getElementById('success-details'),
  successThumb: document.getElementById('success-thumb'),
  successLink: document.getElementById('success-link'),
  btnAnother: document.getElementById('btn-another'),
};

const state = {
  facing: 'user', // 'user' (front) | 'environment' (back)
  view: 'capture', // 'capture' | 'preview' | 'success'
  stream: null,
  cameraReqId: 0,
  selectedFile: null,
  previewUrl: null,
  uploading: false,
};

function showBanner(message, isError = false) {
  if (!message) {
    el.banner.classList.add('hidden');
    el.banner.classList.remove('error');
    el.banner.textContent = '';
    return;
  }
  el.banner.textContent = message;
  el.banner.classList.toggle('error', isError);
  el.banner.classList.remove('hidden');
}

function stopCamera() {
  state.cameraReqId += 1;
  if (state.stream) {
    for (const track of state.stream.getTracks()) track.stop();
    state.stream = null;
  }
  el.video.srcObject = null;
  el.btnCapture.disabled = true;
}

function revokePreview() {
  if (state.previewUrl) {
    URL.revokeObjectURL(state.previewUrl);
    state.previewUrl = null;
  }
  state.selectedFile = null;
  el.previewImg.removeAttribute('src');
}

function showView(view) {
  state.view = view;
  el.cameraPanel.classList.toggle('hidden', view !== 'capture');
  el.previewPanel.classList.toggle('hidden', view !== 'preview');
  el.successPanel.classList.toggle('hidden', view !== 'success');
}

async function startCamera(facing) {
  stopCamera();
  const reqId = state.cameraReqId;
  const isFront = facing === 'user';

  el.cameraLabel.textContent = isFront ? 'Front Camera' : 'Back Camera';
  el.video.classList.toggle('mirrored', isFront);
  el.cameraLoading.classList.remove('hidden');
  el.btnCapture.disabled = true;
  showBanner('');

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    el.cameraLoading.classList.add('hidden');
    showBanner(
      window.isSecureContext === false
        ? 'Camera requires HTTPS on phones and tablets.'
        : 'Camera is not supported in this browser.',
      true
    );
    return;
  }

  const attempts = [
    { video: { facingMode: { exact: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false },
    { video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false },
    { video: true, audio: false },
  ];

  let stream = null;
  let lastErr = null;

  for (const constraints of attempts) {
    try {
      stream = await navigator.mediaDevices.getUserMedia(constraints);
      break;
    } catch (err) {
      lastErr = err;
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') break;
    }
  }

  if (reqId !== state.cameraReqId) {
    if (stream) stream.getTracks().forEach((t) => t.stop());
    return;
  }

  if (!stream) {
    el.cameraLoading.classList.add('hidden');
    const denied = lastErr && (lastErr.name === 'NotAllowedError' || lastErr.name === 'PermissionDeniedError');
    showBanner(denied ? 'Please allow camera access to take a photo.' : 'No camera detected on this device.', true);
    return;
  }

  state.stream = stream;
  el.video.srcObject = stream;

  try {
    await el.video.play();
  } catch {
    // autoplay resolves on metadata
  }

  if (reqId !== state.cameraReqId) return;

  const actualFacing = stream.getVideoTracks()[0]?.getSettings?.()?.facingMode;
  if (actualFacing === 'environment') {
    el.video.classList.remove('mirrored');
    el.cameraLabel.textContent = 'Back Camera';
  } else if (actualFacing === 'user') {
    el.video.classList.add('mirrored');
    el.cameraLabel.textContent = 'Front Camera';
  }

  el.cameraLoading.classList.add('hidden');
  el.btnCapture.disabled = false;
}

function openCamera() {
  revokePreview();
  showBanner('');
  showView('capture');
  startCamera(state.facing);
}

function capturePhoto() {
  if (!state.stream || !el.video.videoWidth || !el.video.videoHeight) return;

  el.flash.classList.add('flash');
  requestAnimationFrame(() => {
    setTimeout(() => el.flash.classList.remove('flash'), 70);
  });

  const vw = el.video.videoWidth;
  const vh = el.video.videoHeight;
  const scale = Math.min(1, MAX_CAPTURE_DIM / Math.max(vw, vh));
  const w = Math.round(vw * scale);
  const h = Math.round(vh * scale);

  el.canvas.width = w;
  el.canvas.height = h;
  const ctx = el.canvas.getContext('2d');
  const mirrored = el.video.classList.contains('mirrored');

  ctx.save();
  if (mirrored) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(el.video, 0, 0, w, h);
  ctx.restore();

  el.canvas.toBlob(
    (blob) => {
      if (!blob) {
        showBanner('Failed to capture photo. Try again.', true);
        return;
      }
      const tag = state.facing === 'user' ? 'front' : 'back';
      const file = new File([blob], `photo-${tag}-${Date.now()}.jpg`, { type: 'image/jpeg' });
      const label = state.facing === 'user' ? 'Front Camera' : 'Back Camera';
      openPreview(file, label);
    },
    'image/jpeg',
    0.9
  );
}

function openPreview(file, sourceLabel) {
  stopCamera();
  revokePreview();

  state.selectedFile = file;
  state.previewUrl = URL.createObjectURL(file);
  el.previewImg.src = state.previewUrl;
  el.previewSource.textContent = sourceLabel;
  el.progressWrap.classList.add('hidden');
  setProgress(0, 'Preparing upload…');
  showView('preview');
}

function setProgress(pct, label) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  el.progressFill.style.width = `${clamped}%`;
  el.progressPct.textContent = `${clamped}%`;
  el.progressBarRole.setAttribute('aria-valuenow', String(clamped));
  if (label) el.progressLabel.textContent = label;
}

function uploadToCloudinaryWithProgress(url, formData) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable) {
        const pct = (evt.loaded / evt.total) * 100;
        setProgress(pct, pct >= 99 ? 'Finishing upload…' : 'Uploading photo…');
      }
    };

    xhr.onload = () => {
      let parsed = null;
      try {
        parsed = JSON.parse(xhr.responseText);
      } catch {
        // non-JSON
      }
      if (xhr.status >= 200 && xhr.status < 300 && parsed?.secure_url) {
        resolve(parsed);
      } else {
        const msg = parsed?.error?.message || `Upload failed (HTTP ${xhr.status}).`;
        reject(new Error(msg));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading photo.'));
    xhr.send(formData);
  });
}

async function sendToCloudinary() {
  if (state.uploading || !state.selectedFile) return;

  state.uploading = true;
  el.btnSend.disabled = true;
  el.btnRetake.disabled = true;
  showBanner('');
  el.progressWrap.classList.remove('hidden');
  setProgress(5, 'Authorizing upload…');

  try {
    const signRes = await fetch('/api/sign', { method: 'POST' });
    const signData = await signRes.json().catch(() => ({}));
    if (!signRes.ok) {
      throw new Error(signData.error || 'Could not authorize upload.');
    }

    const formData = new FormData();
    formData.append('file', state.selectedFile);
    formData.append('api_key', signData.apiKey);
    formData.append('timestamp', String(signData.timestamp));
    formData.append('signature', signData.signature);
    if (signData.folder) {
      formData.append('folder', signData.folder);
    }

    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(signData.cloudName)}/image/upload`;
    const uploaded = await uploadToCloudinaryWithProgress(endpoint, formData);

    setProgress(100, 'Done!');
    el.successThumb.src = uploaded.secure_url;
    el.successLink.href = uploaded.secure_url;
    el.successDetails.textContent = 'Your photo has been uploaded successfully.';
    revokePreview();
    showView('success');
  } catch (err) {
    showBanner(err.message || 'Upload failed. Please try again.', true);
    el.progressWrap.classList.add('hidden');
  } finally {
    state.uploading = false;
    el.btnSend.disabled = false;
    el.btnRetake.disabled = false;
  }
}

el.btnFlip.addEventListener('click', () => {
  if (state.uploading) return;
  state.facing = state.facing === 'user' ? 'environment' : 'user';
  startCamera(state.facing);
});

el.btnCapture.addEventListener('click', capturePhoto);
el.btnRetake.addEventListener('click', openCamera);
el.btnSend.addEventListener('click', sendToCloudinary);
el.btnAnother.addEventListener('click', openCamera);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopCamera();
  } else if (state.view === 'capture') {
    startCamera(state.facing);
  }
});

openCamera();
