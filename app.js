(() => {
  'use strict';

  const APP_VERSION = 'v1.4.0';

  // DOM elements
  const video = document.getElementById('cameraVideo');
  const uploadedPreview = document.getElementById('uploadedImagePreview');
  const canvas = document.getElementById('captureCanvas');
  const gridOverlay = document.getElementById('gridOverlay');
  const shutterFlash = document.getElementById('shutterFlash');

  const watermarkPreview = document.getElementById('watermarkPreview');
  const wmClock = document.getElementById('wmClock');
  const wmDate = document.getElementById('wmDate');
  const wmLocationRow = document.getElementById('wmLocationRow');
  const wmAddress = document.getElementById('wmAddress');
  const wmCoordsRow = document.getElementById('wmCoordsRow');
  const wmCoords = document.getElementById('wmCoords');
  const wmNoteRow = document.getElementById('wmNoteRow');
  const wmNote = document.getElementById('wmNote');

  const cameraFallback = document.getElementById('cameraFallback');
  const fallbackTitle = document.getElementById('fallbackTitle');
  const fallbackMessage = document.getElementById('fallbackMessage');

  const gpsIndicator = document.getElementById('gpsIndicator');
  const gpsStatusText = document.getElementById('gpsStatusText');

  const btnRefreshGps = document.getElementById('btnRefreshGps');
  const btnRetryCamera = document.getElementById('btnRetryCamera');
  const btnCapture = document.getElementById('btnCapture');
  const btnSwitchCamera = document.getElementById('btnSwitchCamera');
  const btnToggleGrid = document.getElementById('btnToggleGrid');
  const btnBackToCamera = document.getElementById('btnBackToCamera');
  const fileInputFallback = document.getElementById('fileInputFallback');
  const fileInputUpload = document.getElementById('fileInputUpload');

  const stampStyle = document.getElementById('stampStyle');
  const customAddress = document.getElementById('customAddress');
  const customNote = document.getElementById('customNote');
  const toggleDateTime = document.getElementById('toggleDateTime');
  const toggleAddress = document.getElementById('toggleAddress');
  const toggleCoords = document.getElementById('toggleCoords');
  const toggleSeconds = document.getElementById('toggleSeconds');

  const photoCount = document.getElementById('photoCount');
  const galleryCountLabel = document.getElementById('galleryCountLabel');
  const dockThumbImg = document.getElementById('dockThumbImg');
  const dockThumbPlaceholder = document.getElementById('dockThumbPlaceholder');
  const btnOpenSettings = document.getElementById('btnOpenSettings');
  const btnCloseSettings = document.getElementById('btnCloseSettings');
  const appVersionBadge = document.getElementById('appVersionBadge');
  const settingsSheet = document.getElementById('settingsSheet');
  const btnOpenGallery = document.getElementById('btnOpenGallery');
  const btnCloseGallery = document.getElementById('btnCloseGallery');
  const gallerySheet = document.getElementById('gallerySheet');
  const btnClearGallery = document.getElementById('btnClearGallery');
  const emptyGalleryHint = document.getElementById('emptyGalleryHint');
  const latestPhotoImg = document.getElementById('latestPhotoImg');
  const saveTip = document.getElementById('saveTip');
  const shareHint = document.getElementById('shareHint');
  const latestActions = document.getElementById('latestActions');
  const btnDownloadLatest = document.getElementById('btnDownloadLatest');
  const btnShareLatest = document.getElementById('btnShareLatest');
  const thumbStrip = document.getElementById('thumbStrip');

  // App state
  let currentStream = null;
  let facingMode = 'environment';
  let sourceMode = 'camera'; // 'camera' | 'upload'
  let uploadedImageObj = null;
  let addressEditedManually = false;

  const locationState = {
    lat: null,
    lng: null,
    accuracy: null,
    address: 'Đang lấy địa chỉ...',
  };

  const capturedPhotos = [];
  let selectedPhotoIndex = -1;

  // --- Date & Time ---
  function formatDateTime(date = new Date()) {
    const pad = (n) => String(n).padStart(2, '0');
    const hours = pad(date.getHours());
    const minutes = pad(date.getMinutes());
    const seconds = pad(date.getSeconds());

    const timeStr = toggleSeconds.checked
      ? `${hours}:${minutes}:${seconds}`
      : `${hours}:${minutes}`;

    const weekdays = ['CN', 'Th 2', 'Th 3', 'Th 4', 'Th 5', 'Th 6', 'Th 7'];
    const dayName = weekdays[date.getDay()];
    const dateStr = `${dayName}, ${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;

    return { timeStr, dateStr };
  }

  function refreshWatermarkPreview() {
    const { timeStr, dateStr } = formatDateTime(new Date());
    wmClock.textContent = timeStr;
    wmDate.textContent = dateStr;

    const showTime = toggleDateTime.checked;
    wmClock.parentElement.hidden = !showTime;

    const addrText = customAddress.value.trim() || locationState.address;
    wmAddress.textContent = addrText;
    wmLocationRow.hidden = !toggleAddress.checked;

    if (locationState.lat !== null && locationState.lng !== null) {
      wmCoords.textContent = `GPS: ${locationState.lat.toFixed(6)}, ${locationState.lng.toFixed(6)}`;
    } else {
      wmCoords.textContent = 'GPS: Chưa có tọa độ';
    }
    wmCoordsRow.hidden = !toggleCoords.checked;

    const noteText = customNote.value.trim();
    wmNote.textContent = noteText;
    wmNoteRow.hidden = !noteText;

    watermarkPreview.className = `watermark-preview style-${stampStyle.value}`;
  }

  // --- Geolocation & Reverse Geocoding ---
  function formatVietnameseAddress(data) {
    if (!data) return '';
    const addr = data.address;
    if (!addr) return data.display_name || '';

    const placeName =
      data.name ||
      addr.amenity ||
      addr.building ||
      addr.shop ||
      addr.office ||
      addr.tourism ||
      addr.leisure ||
      addr.industrial ||
      addr.neighbourhood ||
      addr.hamlet;

    const streetParts = [addr.house_number, addr.road || addr.pedestrian].filter(Boolean);
    const street = streetParts.join(' ');
    const ward = addr.suburb || addr.quarter || addr.village || addr.town;
    const district = addr.city_district || addr.county || addr.district || addr.city;
    const province = addr.state || addr.province;

    const parts = [placeName, street, ward, district, province].filter(Boolean);
    const uniqueParts = [];
    for (const item of parts) {
      const normalized = item.trim();
      if (!normalized) continue;
      if (!uniqueParts.some((existing) => existing.toLowerCase() === normalized.toLowerCase())) {
        uniqueParts.push(normalized);
      }
    }

    if (uniqueParts.length >= 2) {
      return uniqueParts.join(', ');
    }
    return data.display_name || uniqueParts[0] || '';
  }

  async function reverseGeocode(lat, lng) {
    // Primary: OpenStreetMap Nominatim (detailed landmarks & streets)
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&accept-language=vi`;
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
        },
      });
      if (res.ok) {
        const data = await res.json();
        const formatted = formatVietnameseAddress(data);
        if (formatted) return formatted;
      }
    } catch {
      // Try backup provider
    }

    // Backup: BigDataCloud client reverse geocoder (fast, no API key)
    try {
      const backupUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}&localityLanguage=vi`;
      const res = await fetch(backupUrl);
      if (res.ok) {
        const data = await res.json();
        const parts = [data.locality, data.city, data.principalSubdivision].filter(Boolean);
        const unique = parts.filter((item, idx) => idx === 0 || item !== parts[idx - 1]);
        if (unique.length) return unique.join(', ');
      }
    } catch {
      // Both failed
    }

    return 'Không xác định được địa danh (chạm ⚙ để nhập)';
  }

  let gpsWatchId = null;
  let lastGeocodedLat = null;
  let lastGeocodedLng = null;

  function distanceMeters(lat1, lng1, lat2, lng2) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const R = 6371000;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  async function handlePositionSuccess(pos) {
    locationState.lat = pos.coords.latitude;
    locationState.lng = pos.coords.longitude;
    locationState.accuracy = pos.coords.accuracy;

    gpsIndicator.className = 'pill-indicator ready';
    gpsStatusText.textContent = `GPS ±${Math.round(pos.coords.accuracy)}m`;

    const movedEnough =
      lastGeocodedLat === null ||
      distanceMeters(lastGeocodedLat, lastGeocodedLng, locationState.lat, locationState.lng) > 35;

    if (movedEnough) {
      lastGeocodedLat = locationState.lat;
      lastGeocodedLng = locationState.lng;
      const resolvedAddress = await reverseGeocode(locationState.lat, locationState.lng);
      locationState.address = resolvedAddress;

      if (!addressEditedManually) {
        customAddress.value = resolvedAddress;
      }
    }
    refreshWatermarkPreview();
  }

  function handlePositionError(err) {
    gpsIndicator.className = 'pill-indicator error';
    if (err.code === err.PERMISSION_DENIED) {
      gpsStatusText.textContent = 'Chưa cấp quyền GPS';
      locationState.address = 'Chưa cấp quyền vị trí (chạm ⚙ để nhập)';
    } else {
      gpsStatusText.textContent = 'Lỗi định vị';
      locationState.address = 'Chưa lấy được GPS (chạm ⚙ để nhập)';
    }
    refreshWatermarkPreview();
  }

  function requestLocation(forceRefresh = false) {
    if (!('geolocation' in navigator)) {
      gpsIndicator.className = 'pill-indicator error';
      gpsStatusText.textContent = 'Không hỗ trợ GPS';
      locationState.address = 'Thiết bị không hỗ trợ GPS';
      refreshWatermarkPreview();
      return;
    }

    if (forceRefresh) {
      addressEditedManually = false;
      lastGeocodedLat = null;
      lastGeocodedLng = null;
    }

    gpsIndicator.className = 'pill-indicator';
    gpsStatusText.textContent = 'Đang định vị...';

    const geoOpts = {
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 10000,
    };

    navigator.geolocation.getCurrentPosition(handlePositionSuccess, handlePositionError, geoOpts);

    if (gpsWatchId === null) {
      gpsWatchId = navigator.geolocation.watchPosition(handlePositionSuccess, handlePositionError, {
        enableHighAccuracy: true,
        maximumAge: 15000,
      });
    }
  }

  // --- Camera ---
  function stopCamera() {
    if (currentStream) {
      currentStream.getTracks().forEach((track) => track.stop());
      currentStream = null;
    }
  }

  async function startCamera() {
    stopCamera();
    sourceMode = 'camera';
    uploadedPreview.hidden = true;
    btnBackToCamera.hidden = true;
    video.hidden = false;
    cameraFallback.hidden = true;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showCameraFallback(
        'Trình duyệt chưa hỗ trợ Camera',
        'Hãy mở trang web qua HTTPS hoặc localhost, hoặc chọn ảnh có sẵn từ máy.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });

      currentStream = stream;
      video.srcObject = stream;
      video.classList.toggle('mirrored', facingMode === 'user');
    } catch (err) {
      const msg =
        err.name === 'NotAllowedError'
          ? 'Bạn đã từ chối quyền camera. Hãy cho phép quyền camera trong trình duyệt hoặc chọn ảnh có sẵn.'
          : 'Không tìm thấy camera trên thiết bị này. Bạn vẫn có thể tải ảnh lên để đóng dấu ngày giờ & vị trí.';
      showCameraFallback('Không thể mở camera', msg);
    }
  }

  function showCameraFallback(title, message) {
    fallbackTitle.textContent = title;
    fallbackMessage.textContent = message;
    cameraFallback.hidden = false;
  }

  function handleUploadedFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        uploadedImageObj = img;
        sourceMode = 'upload';
        stopCamera();
        video.hidden = true;
        cameraFallback.hidden = true;
        uploadedPreview.src = e.target.result;
        uploadedPreview.hidden = false;
        btnBackToCamera.hidden = false;
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  // --- Canvas Rendering & Watermark Burn-in ---
  function wrapTextLines(ctx, text, maxWidth) {
    const words = text.split(/\s+/).filter(Boolean);
    const lines = [];
    let current = '';

    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    return lines.length ? lines : [''];
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function drawStampOnCanvas(ctx, width, height) {
    const scale = Math.max(width, height) / 1000;
    const pad = Math.round(24 * scale);
    const style = stampStyle.value;
    const { timeStr, dateStr } = formatDateTime(new Date());

    const showTime = toggleDateTime.checked;
    const showAddr = toggleAddress.checked;
    const showCoords = toggleCoords.checked;
    const noteText = customNote.value.trim();

    const addrText = customAddress.value.trim() || locationState.address;
    const coordsText =
      locationState.lat !== null && locationState.lng !== null
        ? `GPS: ${locationState.lat.toFixed(6)}, ${locationState.lng.toFixed(6)}`
        : 'GPS: Chưa có tọa độ';

    const maxBoxWidth = style === 'banner' ? width - pad * 2 : Math.min(width - pad * 2, Math.round(width * 0.72));

    const clockSize = Math.round(34 * scale);
    const dateSize = Math.round(18 * scale);
    const bodySize = Math.round(17 * scale);
    const smallSize = Math.round(14 * scale);
    const lineGap = Math.round(7 * scale);

    const blocks = [];

    if (showTime) {
      blocks.push({ type: 'time', timeStr, dateStr });
    }
    if (showAddr && addrText) {
      ctx.font = `500 ${bodySize}px Inter, sans-serif`;
      const lines = wrapTextLines(ctx, addrText, maxBoxWidth - pad);
      lines.forEach((line, idx) => blocks.push({ type: 'addr', text: idx === 0 ? `📍 ${line}` : `    ${line}` }));
    }
    if (showCoords) {
      blocks.push({ type: 'coords', text: coordsText });
    }
    if (noteText) {
      ctx.font = `600 ${bodySize}px Inter, sans-serif`;
      const lines = wrapTextLines(ctx, noteText, maxBoxWidth - pad);
      lines.forEach((line) => blocks.push({ type: 'note', text: line }));
    }

    if (!blocks.length) return;

    // Measure total height
    let contentHeight = 0;
    let contentWidth = 0;

    for (const b of blocks) {
      if (b.type === 'time') {
        contentHeight += clockSize + lineGap;
        ctx.font = `700 ${clockSize}px "JetBrains Mono", monospace`;
        const w1 = ctx.measureText(b.timeStr).width;
        ctx.font = `500 ${dateSize}px Inter, sans-serif`;
        const w2 = ctx.measureText(b.dateStr).width;
        contentWidth = Math.max(contentWidth, w1 + 14 * scale + w2);
      } else if (b.type === 'coords') {
        contentHeight += smallSize + lineGap;
        ctx.font = `500 ${smallSize}px "JetBrains Mono", monospace`;
        contentWidth = Math.max(contentWidth, ctx.measureText(b.text).width);
      } else {
        contentHeight += bodySize + lineGap;
        ctx.font = `500 ${bodySize}px Inter, sans-serif`;
        contentWidth = Math.max(contentWidth, ctx.measureText(b.text).width);
      }
    }
    contentHeight -= lineGap;

    const boxInnerPadX = Math.round(18 * scale);
    const boxInnerPadY = Math.round(14 * scale);

    ctx.save();

    if (style === 'banner') {
      const bannerH = contentHeight + boxInnerPadY * 2;
      const bannerY = height - bannerH;
      const grad = ctx.createLinearGradient(0, bannerY, 0, height);
      grad.addColorStop(0, 'rgba(8, 12, 20, 0.58)');
      grad.addColorStop(1, 'rgba(8, 12, 20, 0.9)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, bannerY, width, bannerH);

      drawBlocks(ctx, blocks, pad, bannerY + boxInnerPadY, 'left');
    } else if (style === 'minimal') {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
      ctx.shadowBlur = Math.round(8 * scale);
      ctx.shadowOffsetY = Math.round(2 * scale);

      const startX = width - pad;
      const startY = height - pad - contentHeight;
      drawBlocks(ctx, blocks, startX, startY, 'right');
    } else {
      // Timemark card
      const boxW = Math.min(width - pad * 2, contentWidth + boxInnerPadX * 2);
      const boxH = contentHeight + boxInnerPadY * 2;
      const boxX = pad;
      const boxY = height - pad - boxH;

      drawRoundedRect(ctx, boxX, boxY, boxW, boxH, Math.round(12 * scale));
      ctx.fillStyle = 'rgba(10, 15, 25, 0.72)';
      ctx.fill();

      // Left accent bar
      ctx.fillStyle = '#3b82f6';
      ctx.fillRect(boxX, boxY + Math.round(6 * scale), Math.round(5 * scale), boxH - Math.round(12 * scale));

      drawBlocks(ctx, blocks, boxX + boxInnerPadX, boxY + boxInnerPadY, 'left');
    }

    ctx.restore();

    function drawBlocks(context, items, anchorX, startY, align) {
      let y = startY;
      context.textBaseline = 'top';

      for (const item of items) {
        if (item.type === 'time') {
          context.font = `700 ${clockSize}px "JetBrains Mono", monospace`;
          const clockW = context.measureText(item.timeStr).width;
          context.font = `500 ${dateSize}px Inter, sans-serif`;
          const dateW = context.measureText(item.dateStr).width;
          const gap = Math.round(14 * scale);

          if (align === 'right') {
            context.textAlign = 'right';
            context.fillStyle = '#dbeafe';
            context.fillText(item.dateStr, anchorX, y + (clockSize - dateSize) * 0.7);
            context.font = `700 ${clockSize}px "JetBrains Mono", monospace`;
            context.fillStyle = '#ffffff';
            context.fillText(item.timeStr, anchorX - dateW - gap, y);
          } else {
            context.textAlign = 'left';
            context.font = `700 ${clockSize}px "JetBrains Mono", monospace`;
            context.fillStyle = '#ffffff';
            context.fillText(item.timeStr, anchorX, y);
            context.font = `500 ${dateSize}px Inter, sans-serif`;
            context.fillStyle = '#dbeafe';
            context.fillText(item.dateStr, anchorX + clockW + gap, y + (clockSize - dateSize) * 0.7);
          }
          y += clockSize + lineGap;
        } else if (item.type === 'coords') {
          context.textAlign = align;
          context.font = `500 ${smallSize}px "JetBrains Mono", monospace`;
          context.fillStyle = '#cbd5e1';
          context.fillText(item.text, anchorX, y);
          y += smallSize + lineGap;
        } else if (item.type === 'note') {
          context.textAlign = align;
          context.font = `600 ${bodySize}px Inter, sans-serif`;
          context.fillStyle = '#fde68a';
          context.fillText(item.text, anchorX, y);
          y += bodySize + lineGap;
        } else {
          context.textAlign = align;
          context.font = `500 ${bodySize}px Inter, sans-serif`;
          context.fillStyle = '#f8fafc';
          context.fillText(item.text, anchorX, y);
          y += bodySize + lineGap;
        }
      }
    }
  }

  function capturePhoto() {
    let w = 0;
    let h = 0;

    if (sourceMode === 'upload' && uploadedImageObj) {
      w = uploadedImageObj.naturalWidth;
      h = uploadedImageObj.naturalHeight;
    } else if (video.videoWidth && video.videoHeight) {
      w = video.videoWidth;
      h = video.videoHeight;
    } else {
      return;
    }

    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    ctx.save();
    if (sourceMode === 'camera' && facingMode === 'user') {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }

    if (sourceMode === 'upload' && uploadedImageObj) {
      ctx.drawImage(uploadedImageObj, 0, 0, w, h);
    } else {
      ctx.drawImage(video, 0, 0, w, h);
    }
    ctx.restore();

    drawStampOnCanvas(ctx, w, h);

    // Trigger flash
    shutterFlash.classList.remove('active');
    void shutterFlash.offsetWidth;
    shutterFlash.classList.add('active');

    const now = new Date();
    const fileStamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
      now.getDate()
    ).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(
      2,
      '0'
    )}${String(now.getSeconds()).padStart(2, '0')}`;

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const objectUrl = URL.createObjectURL(blob);
        capturedPhotos.unshift({
          blob,
          objectUrl,
          filename: `SnapMark-${fileStamp}.jpg`,
        });

        selectPhoto(0);
        renderGallery();
        gallerySheet.hidden = false;
      },
      'image/jpeg',
      0.92
    );
  }

  function isIOSDevice() {
    return (
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    );
  }

  function createImageFile(item) {
    return new File([item.blob], item.filename, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });
  }

  async function shareImageOnly(item) {
    shareHint.hidden = true;

    if (!navigator.share) {
      shareHint.textContent = 'Thiết bị chưa hỗ trợ menu chia sẻ nhanh. Hãy nhấn giữ ảnh hoặc bấm "Lưu ảnh".';
      shareHint.hidden = false;
      return false;
    }

    try {
      const imageFile = createImageFile(item);
      if (navigator.canShare && !navigator.canShare({ files: [imageFile] })) {
        shareHint.textContent = 'Trình duyệt chưa hỗ trợ chia sẻ ảnh trực tiếp. Hãy nhấn giữ vào ảnh để lưu.';
        shareHint.hidden = false;
        return false;
      }

      // Pass only files so apps (Zalo, Messenger, Photos) treat it strictly as an image
      await navigator.share({
        files: [imageFile],
      });
      return true;
    } catch (err) {
      if (err && err.name === 'AbortError') return true;
      shareHint.textContent = 'Không thể mở menu chia sẻ. Hãy nhấn giữ vào ảnh để lưu hoặc gửi.';
      shareHint.hidden = false;
      return false;
    }
  }

  // --- Gallery ---
  function selectPhoto(index) {
    selectedPhotoIndex = index;
    const item = capturedPhotos[index];
    shareHint.hidden = true;
    shareHint.textContent = '';

    if (!item) {
      latestPhotoImg.hidden = true;
      saveTip.hidden = true;
      latestActions.hidden = true;
      emptyGalleryHint.hidden = false;
      return;
    }

    emptyGalleryHint.hidden = true;
    latestPhotoImg.src = item.objectUrl;
    latestPhotoImg.hidden = false;
    saveTip.hidden = false;
    latestActions.hidden = false;
    btnDownloadLatest.href = item.objectUrl;
    btnDownloadLatest.download = item.filename;
    btnShareLatest.hidden = false;
  }

  function renderGallery() {
    const count = capturedPhotos.length;
    photoCount.textContent = String(count);
    photoCount.hidden = count === 0;
    galleryCountLabel.textContent = String(count);
    btnClearGallery.hidden = count === 0;

    if (count > 0) {
      dockThumbImg.src = capturedPhotos[0].objectUrl;
      dockThumbImg.hidden = false;
      dockThumbPlaceholder.hidden = true;
    } else {
      dockThumbImg.hidden = true;
      dockThumbPlaceholder.hidden = false;
    }

    thumbStrip.innerHTML = '';

    capturedPhotos.forEach((photo, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `thumb-item${idx === selectedPhotoIndex ? ' active' : ''}`;
      btn.title = photo.filename;

      const img = document.createElement('img');
      img.src = photo.objectUrl;
      img.alt = photo.filename;
      btn.appendChild(img);

      btn.addEventListener('click', () => {
        selectPhoto(idx);
        renderGallery();
      });

      thumbStrip.appendChild(btn);
    });
  }

  // --- Event Listeners ---
  btnRefreshGps.addEventListener('click', () => requestLocation(true));
  btnRetryCamera.addEventListener('click', startCamera);
  btnCapture.addEventListener('click', capturePhoto);

  btnSwitchCamera.addEventListener('click', () => {
    facingMode = facingMode === 'environment' ? 'user' : 'environment';
    startCamera();
  });

  btnToggleGrid.addEventListener('click', () => {
    const isHidden = gridOverlay.hidden;
    gridOverlay.hidden = !isHidden;
    btnToggleGrid.classList.toggle('active', isHidden);
  });

  btnBackToCamera.addEventListener('click', startCamera);

  // Mobile bottom sheets
  btnOpenSettings.addEventListener('click', () => {
    settingsSheet.hidden = false;
  });
  btnCloseSettings.addEventListener('click', () => {
    settingsSheet.hidden = true;
  });
  settingsSheet.addEventListener('click', (e) => {
    if (e.target === settingsSheet) settingsSheet.hidden = true;
  });

  btnOpenGallery.addEventListener('click', () => {
    gallerySheet.hidden = false;
  });
  btnCloseGallery.addEventListener('click', () => {
    gallerySheet.hidden = true;
  });
  gallerySheet.addEventListener('click', (e) => {
    if (e.target === gallerySheet) gallerySheet.hidden = true;
  });

  fileInputFallback.addEventListener('change', (e) => handleUploadedFile(e.target.files[0]));
  fileInputUpload.addEventListener('change', (e) => handleUploadedFile(e.target.files[0]));

  customAddress.addEventListener('input', () => {
    addressEditedManually = true;
    refreshWatermarkPreview();
  });

  [stampStyle, customNote, toggleDateTime, toggleAddress, toggleCoords, toggleSeconds].forEach((el) => {
    el.addEventListener('input', refreshWatermarkPreview);
    el.addEventListener('change', refreshWatermarkPreview);
  });

  btnClearGallery.addEventListener('click', () => {
    capturedPhotos.forEach((photo) => {
      if (photo.objectUrl) URL.revokeObjectURL(photo.objectUrl);
    });
    capturedPhotos.length = 0;
    selectPhoto(-1);
    renderGallery();
  });

  btnDownloadLatest.addEventListener('click', async (e) => {
    const item = capturedPhotos[selectedPhotoIndex];
    if (!item) return;

    // On iOS Safari, <a download> saves into Files app instead of Photos.
    // Opening the native Share Sheet with only the image lets the user tap "Save Image" to Photos.
    if (isIOSDevice() && navigator.share) {
      e.preventDefault();
      await shareImageOnly(item);
      shareHint.textContent = 'Trên iPhone: chọn "Lưu hình ảnh" (Save Image) trong menu vừa mở hoặc nhấn giữ vào ảnh để lưu vào Thư viện Ảnh.';
      shareHint.hidden = false;
    }
  });

  btnShareLatest.addEventListener('click', async () => {
    const item = capturedPhotos[selectedPhotoIndex];
    if (!item) return;
    await shareImageOnly(item);
  });

  // --- Init ---
  if (appVersionBadge) {
    appVersionBadge.textContent = APP_VERSION;
  }
  refreshWatermarkPreview();
  setInterval(refreshWatermarkPreview, 1000);
  requestLocation();
  startCamera();
})();
