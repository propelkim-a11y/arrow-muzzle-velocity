const STORAGE_KEY = 'gukgung_analyzer_v6_songmu46';
const TEST_RECORDS_KEY = 'gukgung_test_records_v1';
let hystChart = null, latestReport = {}, savedBows = [], savedTests = [];
let chartMode = 'overlay', useHysteresis = true, saveTimer = null, deferredPrompt = null;

const SAVE_ICON_SVG = `<svg class="icon-sm" viewBox="0 0 24 24"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>`;

const DEFAULT_ROWS = [
  { dist: 0, draw: 0, ret: 0 }, { dist: 6.3, draw: 9.19, ret: 0 },
  { dist: 11, draw: 13.25, ret: 0 }, { dist: 17, draw: 16.8, ret: 0 },
  { dist: 24.5, draw: 19.98, ret: 0 }, { dist: 33.5, draw: 23.94, ret: 0 },
  { dist: 42.1, draw: 28.27, ret: 0 }, { dist: 51.2, draw: 34.77, ret: 0 },
  { dist: 60.4, draw: 45, ret: 0 }, { dist: 63.3, draw: 49.73, ret: 0 },
  { dist: 64.2, draw: 52.78, ret: 0 }
];

const PALETTE = [
  { border: '#2563eb', bg: 'rgba(37,99,235,0.12)' },
  { border: '#e11d48', bg: 'rgba(225,29,72,0.12)' },
  { border: '#0d9488', bg: 'rgba(13,148,136,0.12)' },
  { border: '#d97706', bg: 'rgba(217,119,6,0.12)' },
  { border: '#7c3aed', bg: 'rgba(124,58,237,0.12)' },
  { border: '#059669', bg: 'rgba(5,150,105,0.12)' }
];

// 1. PWA & 오프라인 설정
(function initPWA() {
  if (location.protocol.startsWith('http') && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(registration => {
      registration.update();
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (window.__pwaReloading) return;
        window.__pwaReloading = true;
        window.location.reload();
      });
    }).catch(() => {});
  }
  const updateNet = () => {
    document.getElementById('netStatus').innerHTML = navigator.onLine
      ? `<span class="dot-online"></span> <span>온라인</span>`
      : `<span class="dot-offline"></span> <span>오프라인 (활터 모드)</span>`;
  };
  window.addEventListener('online', updateNet); window.addEventListener('offline', updateNet); updateNet();
})();

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); deferredPrompt = e;
  const button = document.getElementById('btnInstallPWA');
  if (button) {
    button.style.display = 'inline-flex';
    const label = button.querySelector('span');
    if (label) label.textContent = '앱 설치'; else button.textContent = '앱 설치';
  }
});
function installPWA() {
  if (!deferredPrompt) {
    document.getElementById('guideModal').style.display = 'flex';
    return;
  }
  deferredPrompt.prompt();
  deferredPrompt.userChoice.then(() => { deferredPrompt = null; document.getElementById('btnInstallPWA').style.display = 'none'; });
}
window.addEventListener('appinstalled', () => { deferredPrompt = null; document.getElementById('btnInstallPWA').style.display = 'none'; });

// 2. LocalStorage 자동 저장/복원
function saveStateToLocal() {
  try {
    const state = {
      bowName: document.getElementById('bowName').value,
      testTemperature: document.getElementById('testTemperature').value,
      forceUnit: document.getElementById('forceUnit').value,
      arrowWeight: document.getElementById('arrowWeight').value,
      weightUnit: document.getElementById('weightUnit').value,
      bowWeight: document.getElementById('bowWeight').value,
      stringWeight: document.getElementById('stringWeight').value,
      braceHeight: document.getElementById('braceHeight').value,
      dynEfficiency: document.getElementById('dynEfficiency').value,
      chartMode, useHysteresis, savedBows,
      points: getCurrentTablePoints().map(p => ({ dist: p.distCm, retDist: p.retDistCm, draw: p.drawRaw, ret: p.retRaw }))
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const t = new Date().toTimeString().slice(0, 8);
      document.getElementById('saveIndicator').innerHTML = `${SAVE_ICON_SVG}<span>자동 저장됨 (${t})</span>`;
    }, 200);
  } catch (e) {}
}

function loadStateFromLocal() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return renderTable(DEFAULT_ROWS);
    const s = JSON.parse(raw);
    if (s.bowName !== undefined) document.getElementById('bowName').value = s.bowName;
    if (s.testTemperature !== undefined) document.getElementById('testTemperature').value = s.testTemperature;
    if (s.forceUnit) document.getElementById('forceUnit').value = s.forceUnit;
    if (s.arrowWeight !== undefined) document.getElementById('arrowWeight').value = s.arrowWeight;
    if (s.weightUnit) document.getElementById('weightUnit').value = s.weightUnit;
    if (s.bowWeight !== undefined) document.getElementById('bowWeight').value = s.bowWeight;
    if (s.stringWeight !== undefined) document.getElementById('stringWeight').value = s.stringWeight;
    if (s.braceHeight !== undefined) document.getElementById('braceHeight').value = s.braceHeight;
    if (s.dynEfficiency !== undefined) { document.getElementById('dynEfficiency').value = s.dynEfficiency; document.getElementById('dynEffVal').innerText = s.dynEfficiency; }
    if (s.chartMode) chartMode = s.chartMode;
    if (typeof s.useHysteresis === 'boolean') useHysteresis = s.useHysteresis;
    const hystToggle = document.getElementById('useHysteresisToggle');
    if (hystToggle) hystToggle.checked = useHysteresis;
    if (Array.isArray(s.savedBows)) savedBows = s.savedBows;
    renderTable(s.points?.length >= 2 ? s.points : DEFAULT_ROWS);
  } catch (e) { renderTable(DEFAULT_ROWS); }
}

function loadTestRecords() {
  try {
    const raw = localStorage.getItem(TEST_RECORDS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    savedTests = Array.isArray(parsed) ? parsed.filter(record => Array.isArray(record.points) && record.points.length >= 2) : [];
  } catch (e) { savedTests = []; }
  renderTestRecords();
}

function persistTestRecords() {
  try { localStorage.setItem(TEST_RECORDS_KEY, JSON.stringify(savedTests)); }
  catch (e) { alert('저장 공간이 부족해 자료를 저장하지 못했습니다.'); }
  renderTestRecords();
}

function saveCurrentTest() {
  const nameInput = document.getElementById('testRecordName');
  const points = getCurrentTablePoints();
  if (points.length < 2) return alert('인장시험 자료가 2개 이상 필요합니다.');
  const fallback = `${document.getElementById('bowName').value.trim() || '이름 없는 활'} · ${new Date().toLocaleDateString('ko-KR')}`;
  const name = (nameInput.value.trim() || fallback).slice(0, 80);
  const record = {
    id: Date.now(), name, savedAt: new Date().toISOString(),
    bowName: document.getElementById('bowName').value.trim(),
    testTemperature: document.getElementById('testTemperature').value,
    forceUnit: document.getElementById('forceUnit').value,
    arrowWeight: document.getElementById('arrowWeight').value,
    weightUnit: document.getElementById('weightUnit').value,
    bowWeight: document.getElementById('bowWeight').value,
    stringWeight: document.getElementById('stringWeight').value,
    braceHeight: document.getElementById('braceHeight').value,
    dynEfficiency: document.getElementById('dynEfficiency').value,
    useHysteresis,
    points: points.map(p => ({ dist: p.distCm, retDist: p.retDistCm, draw: p.drawRaw, ret: p.retRaw })),
    summary: latestReport && latestReport.drawEnergyJ !== undefined ? {
      drawEnergyJ: latestReport.drawEnergyJ, returnEnergyJ: latestReport.returnEnergyJ,
      hystLossPct: latestReport.hystLossPct, velocityMs: latestReport.velocityMs
    } : null
  };
  savedTests = [record, ...savedTests.filter(item => item.name !== name)].slice(0, 30);
  persistTestRecords();
  nameInput.value = '';
  const indicator = document.getElementById('saveIndicator');
  if (indicator) indicator.innerHTML = `${SAVE_ICON_SVG}<span>시험 자료 저장됨</span>`;
}

function loadTestRecord(id) {
  const record = savedTests.find(item => String(item.id) === String(id));
  if (!record) return;
  document.getElementById('bowName').value = record.bowName || record.name;
  document.getElementById('testTemperature').value = record.testTemperature ?? '20';
  document.getElementById('forceUnit').value = record.forceUnit || 'lbs';
  document.getElementById('arrowWeight').value = record.arrowWeight ?? '6.5';
  document.getElementById('weightUnit').value = record.weightUnit || 'don';
  document.getElementById('bowWeight').value = record.bowWeight ?? '0';
  document.getElementById('stringWeight').value = record.stringWeight ?? '0';
  document.getElementById('braceHeight').value = record.braceHeight ?? '15';
  document.getElementById('dynEfficiency').value = record.dynEfficiency ?? '88';
  document.getElementById('dynEffVal').innerText = document.getElementById('dynEfficiency').value;
  useHysteresis = record.useHysteresis !== false;
  const hystToggle = document.getElementById('useHysteresisToggle');
  if (hystToggle) hystToggle.checked = useHysteresis;
  renderTable(record.points.map(p => ({ dist: p.dist, retDist: p.retDist ?? p.dist, draw: p.draw, ret: p.ret })));
  calculate();
  document.getElementById('measurementPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function deleteTestRecord(id) {
  const record = savedTests.find(item => String(item.id) === String(id));
  if (!record || !confirm(`“${record.name}” 기록을 삭제할까요?`)) return;
  savedTests = savedTests.filter(item => String(item.id) !== String(id));
  persistTestRecords();
}

function renderTestRecords() {
  const list = document.getElementById('testRecordsList');
  const count = document.getElementById('testRecordCount');
  if (!list || !count) return;
  count.textContent = `${savedTests.length}건`;
  list.innerHTML = '';
  if (!savedTests.length) {
    list.innerHTML = '<div class="test-record-empty">저장된 인장시험 자료가 없습니다.</div>';
    return;
  }
  savedTests.forEach(record => {
    const item = document.createElement('div'); item.className = 'test-record-item';
    const info = document.createElement('div'); info.className = 'test-record-info';
    const title = document.createElement('strong'); title.textContent = record.name;
    const date = document.createElement('span');
    const when = new Date(record.savedAt);
    const temperature = record.testTemperature === undefined || record.testTemperature === '' ? '온도 미입력' : `${record.testTemperature}°C`;
    date.textContent = `${Number.isNaN(when.getTime()) ? '' : when.toLocaleString('ko-KR')} · ${temperature} · ${record.points.length}개 측정점`;
    info.append(title, date);
    const actions = document.createElement('div'); actions.className = 'test-record-actions';
    const load = document.createElement('button'); load.className = 'btn btn-load'; load.textContent = '불러오기'; load.onclick = () => loadTestRecord(record.id);
    const remove = document.createElement('button'); remove.className = 'btn btn-del'; remove.textContent = '삭제'; remove.onclick = () => deleteTestRecord(record.id);
    actions.append(load, remove); item.append(info, actions); list.appendChild(item);
  });
}

function resetToDefault() {
  if (!confirm('현재 제원과 측정 표를 기본 샘플로 초기화할까요?')) return;
  document.getElementById('bowName').value = '송무궁 중궁 46호 (2011년 구매)';
  document.getElementById('testTemperature').value = '20';
  document.getElementById('forceUnit').value = 'lbs';
  document.getElementById('arrowWeight').value = '6.5';
  document.getElementById('weightUnit').value = 'don';
  document.getElementById('bowWeight').value = '0';
  document.getElementById('stringWeight').value = '0';
  document.getElementById('braceHeight').value = '15';
  document.getElementById('dynEfficiency').value = '88';
  document.getElementById('dynEffVal').innerText = '88';
  useHysteresis = true;
  const hystToggle = document.getElementById('useHysteresisToggle');
  if (hystToggle) hystToggle.checked = true;
  renderTable(DEFAULT_ROWS);
  calculate();
}

function setHysteresisUsage(enabled) {
  useHysteresis = Boolean(enabled);
  saveStateToLocal();
  calculate();
}

// 3. 테이블 및 단위 변환
const toNewtons = (v, u) => u === 'lbs' ? v * 4.4482216 : u === 'kgf' ? v * 9.80665 : v;
const toKgf = (v, u) => u === 'lbs' ? v * 0.45359237 : u === 'N' ? v / 9.80665 : v;

function createRowHTML(d, dr, rd, rt) {
  const returnDistance = rd ?? d;
  return `<td><input type="number" class="dist" value="${d}" step="0.1" inputmode="decimal" oninput="calculate()"></td>
          <td><input type="number" class="draw" value="${dr}" step="0.1" inputmode="decimal" oninput="calculate()"></td>
          <td><input type="number" class="retDist" value="${returnDistance}" step="0.1" inputmode="decimal" oninput="calculate()"></td>
          <td><input type="number" class="ret" value="${rt}" step="0.1" inputmode="decimal" oninput="calculate()"></td>
          <td><button class="btn btn-del" onclick="removeRow(this)">X</button></td>`;
}

function renderTable(list) {
  list.sort((a, b) => a.dist - b.dist);
  const tbody = document.getElementById('tableBody');
  tbody.innerHTML = '';
  list.forEach(item => {
    const tr = document.createElement('tr');
    tr.innerHTML = createRowHTML(item.dist, item.draw, item.retDist ?? item.dist, item.ret);
    tbody.appendChild(tr);
  });
}

function addRow() {
  const rows = document.querySelectorAll('#tableBody tr');
  const nextDist = rows.length ? +(parseFloat(rows[rows.length - 1].querySelector('.dist').value) + 5).toFixed(2) : 85;
  const tr = document.createElement('tr');
  tr.innerHTML = createRowHTML(nextDist, 0, nextDist, 0);
  document.getElementById('tableBody').appendChild(tr);
  calculate();
}

function removeRow(btn) {
  if (document.querySelectorAll('#tableBody tr').length <= 2) return alert('최소 2개 구간이 필요합니다.');
  btn.closest('tr').remove();
  calculate();
}

function getCurrentTablePoints() {
  const pts = [];
  document.querySelectorAll('#tableBody tr').forEach(r => {
    const d = parseFloat(r.querySelector('.dist').value), dr = parseFloat(r.querySelector('.draw').value), rd = parseFloat(r.querySelector('.retDist').value), rt = parseFloat(r.querySelector('.ret').value);
    if (!isNaN(d) && !isNaN(dr) && !isNaN(rd) && !isNaN(rt)) pts.push({ distCm: d, retDistCm: rd, drawRaw: dr, retRaw: rt });
  });
  return pts.sort((a, b) => a.distCm - b.distCm);
}

// 4. 현재 당긴 거리까지 에너지 & 초기 속도 계산
function pointsThroughDistance(points, limitCm, distanceKey = 'distCm'){
  if(points.length<2 || !Number.isFinite(limitCm)) return points.slice();
  const ordered=points.slice().sort((a,b)=>a[distanceKey]-b[distanceKey]);
  const target=Math.max(ordered[0][distanceKey],Math.min(ordered[ordered.length-1][distanceKey],limitCm));
  const out=ordered.filter(pt=>pt[distanceKey]<=target+1e-9).map(pt=>({...pt}));
  if(target<=out[out.length-1]?.[distanceKey]+1e-9 || target>=ordered[ordered.length-1][distanceKey]-1e-9) return out;
  const next=ordered.find(pt=>pt[distanceKey]>target), prev=out[out.length-1], t=(target-prev[distanceKey])/(next[distanceKey]-prev[distanceKey]);
  const interpolated={...prev,[distanceKey]:target,drawRaw:prev.drawRaw+(next.drawRaw-prev.drawRaw)*t,retRaw:prev.retRaw+(next.retRaw-prev.retRaw)*t};
  out.push(interpolated);
  return out;
}
function calculate() {
  const bowName = document.getElementById('bowName').value.trim() || '이름 없는 활';
  const testTemperatureRaw = parseFloat(document.getElementById('testTemperature').value);
  const testTemperature = Number.isFinite(testTemperatureRaw) ? testTemperatureRaw : null;
  const forceUnit = document.getElementById('forceUnit').value;
  const arrowWeightRaw = parseFloat(document.getElementById('arrowWeight').value) || 0;
  const weightUnit = document.getElementById('weightUnit').value;
  const dynEffPct = parseFloat(document.getElementById('dynEfficiency').value) || 88;
  const bowWeightRaw = parseFloat(document.getElementById('bowWeight').value) || 0;
  const stringWeightRaw = parseFloat(document.getElementById('stringWeight').value) || 0;
  const braceHeightRaw = parseFloat(document.getElementById('braceHeight').value) || 0;
  const arrowMassKg = weightUnit === 'don' ? arrowWeightRaw * 0.00375 : arrowWeightRaw * 0.001;
  const bowMassKg = bowWeightRaw * 0.001;
  const stringMassKg = stringWeightRaw * 0.001;
  const massFactor = arrowMassKg / Math.max(arrowMassKg + bowMassKg * 0.005 + stringMassKg * 0.20, 1e-9);
  const effectiveDynEffPct = Math.min(100, Math.max(0, dynEffPct * massFactor));
  const fullPoints = getCurrentTablePoints();
  const analysisLimit = Number.isFinite(window.currentDrawDistanceCm) ? window.currentDrawDistanceCm : fullPoints[fullPoints.length-1]?.distCm;
  const points = pointsThroughDistance(fullPoints, analysisLimit, 'distCm');
  const returnPoints = pointsThroughDistance(fullPoints, analysisLimit, 'retDistCm');
  document.getElementById('pointCount').innerText = fullPoints.length;
  const syncLabel=document.getElementById('analysisSyncLabel');
  const analysisEnd=points[points.length-1]?.distCm;
  if(syncLabel) syncLabel.textContent=`현재 당긴 거리 ${Number.isFinite(analysisEnd)?analysisEnd.toFixed(1):'-'}cm까지 실시간 분석 중`;

  let drawEnergyJ = 0, measuredReturnEnergyJ = 0, maxDrawRaw = 0;
  for (let i = 0; i < points.length; i++) {
    if (points[i].drawRaw > maxDrawRaw) maxDrawRaw = points[i].drawRaw;
    if (i < points.length - 1) {
      const dx = (points[i + 1].distCm - points[i].distCm) / 100;
      if (dx > 0) {
        drawEnergyJ += ((toNewtons(points[i].drawRaw, forceUnit) + toNewtons(points[i + 1].drawRaw, forceUnit)) / 2) * dx;
      }
    }
  }
  for (let i = 0; i < returnPoints.length - 1; i++) {
    const dx = (returnPoints[i + 1].retDistCm - returnPoints[i].retDistCm) / 100;
    if (dx > 0) measuredReturnEnergyJ += ((toNewtons(returnPoints[i].retRaw, forceUnit) + toNewtons(returnPoints[i + 1].retRaw, forceUnit)) / 2) * dx;
  }
  const returnEnergyJ = useHysteresis ? measuredReturnEnergyJ : drawEnergyJ;

  const hystLossJ = Math.max(0, drawEnergyJ - returnEnergyJ);
  const hystLossPct = drawEnergyJ > 0 ? (hystLossJ / drawEnergyJ) * 100 : 0;
  const hystEffPct = drawEnergyJ > 0 ? (returnEnergyJ / drawEnergyJ) * 100 : 0;
  const arrowEnergyJ = returnEnergyJ * (effectiveDynEffPct / 100);
  const totalEffPct = drawEnergyJ > 0 ? (arrowEnergyJ / drawEnergyJ) * 100 : 0;
  const velocityMs = (arrowMassKg > 0 && arrowEnergyJ > 0) ? Math.sqrt((2 * arrowEnergyJ) / arrowMassKg) : 0;

  latestReport = {
    bowName, testTemperature, forceUnit, maxDrawRaw, arrowWeightRaw, weightUnit, bowWeightRaw, stringWeightRaw, braceHeightRaw,
    baseDynEffPct: dynEffPct, dynEffPct: effectiveDynEffPct, massFactor,
    drawEnergyJ, returnEnergyJ, hystLossJ, hystLossPct, hystEffPct, arrowEnergyJ, totalEffPct,
    useHysteresis, measuredReturnEnergyJ, velocityMs, velocityKmh: velocityMs * 3.6, velocityFps: velocityMs * 3.28084, points, returnPoints,
    pointsKgf: points.map(p => ({ distCm: p.distCm, retDistCm: p.retDistCm, drawKgf: +toKgf(p.drawRaw, forceUnit).toFixed(2), retKgf: +toKgf(p.retRaw, forceUnit).toFixed(2) }))
  };

  document.getElementById('resDrawE').innerText = drawEnergyJ.toFixed(2) + ' J';
  document.getElementById('resReturnE').innerText = returnEnergyJ.toFixed(2) + ' J';
  document.getElementById('resLossPct').innerText = hystLossPct.toFixed(1) + ' %';
  document.getElementById('resLossJ').innerText = `손실량: ${hystLossJ.toFixed(2)} J`;
  document.getElementById('resHystEff').innerText = hystEffPct.toFixed(1) + ' %';
  const returnSub = document.querySelector('#resReturnE')?.parentElement?.querySelector('.sub');
  if (returnSub) returnSub.innerText = useHysteresis ? '되돌려주는 에너지' : '히스테리시스 미사용 · 이상 회수';
  const lossSub = document.getElementById('resLossJ');
  if (lossSub) lossSub.innerText = useHysteresis ? `손실량: ${hystLossJ.toFixed(2)} J` : '히스테리시스 미사용';
  document.querySelectorAll('.hysteresis-legend').forEach(el => { el.style.display = useHysteresis ? '' : 'none'; });
  const analysisSync = document.getElementById('analysisSyncLabel');
  if (analysisSync) analysisSync.textContent = useHysteresis ? '현재 당긴 거리까지 실시간 분석 중' : '히스테리시스 미사용 · 인장 에너지 기준 분석 중';
  document.getElementById('resArrowE').innerText = arrowEnergyJ.toFixed(2) + ' J';
  document.getElementById('resTotalEff').innerText = `총합 효율: ${totalEffPct.toFixed(1)}% · 전달 ${effectiveDynEffPct.toFixed(1)}%`;
  const massAdjustedEffVal = document.getElementById('massAdjustedEffVal');
  if (massAdjustedEffVal) massAdjustedEffVal.innerText = effectiveDynEffPct.toFixed(1);
  document.getElementById('resVelocity').innerText = velocityMs.toFixed(1) + ' m/s';
  document.getElementById('resVelocitySub').innerText = `${(velocityMs * 3.6).toFixed(1)} km/h (${(velocityMs * 3.28084).toFixed(0)} fps)`;

  saveStateToLocal();
  renderChart();
  if (typeof renderModernCurve === 'function') renderModernCurve();
  if (typeof renderModernLoad === 'function') { window._analysisCalculating=true; renderModernLoad(); window._analysisCalculating=false; }
}

// 5. 히스테리시스 차트 & 다중 비교
function setChartMode(mode) {
  chartMode = mode;
  document.getElementById('btnModeOverlay').classList.toggle('active', mode === 'overlay');
  document.getElementById('btnModeSingle').classList.toggle('active', mode === 'single');
  saveStateToLocal(); renderChart();
}

function renderChart() {
  if (typeof Chart === 'undefined') return;
  const ctx = document.getElementById('hystChart').getContext('2d');
  if (hystChart) hystChart.destroy();
  let datasets = [], yTitle = '';

  if (chartMode === 'single' || !savedBows.length) {
    const r = latestReport; yTitle = `장력 (${r.forceUnit})`;
    datasets = [{ label: `${r.bowName} (인장)`, data: r.points.map(p => ({ x: p.distCm, y: p.drawRaw })), borderColor: '#2563eb', backgroundColor: 'rgba(225,148,72,0.16)', borderWidth: 2.5, pointRadius: 3, fill: 1, tension: 0.2 }];
    if (useHysteresis) datasets.push({ label: `${r.bowName} (복원)`, data: (r.returnPoints || r.points).map(p => ({ x: p.retDistCm ?? p.distCm, y: p.retRaw })), borderColor: '#e11d48', backgroundColor: 'rgba(13,148,136,0.12)', borderDash: [5, 4], borderWidth: 2.5, pointRadius: 3, fill: 'origin', tension: 0.2 });
  } else {
    yTitle = '장력 (kgf 통일)';
    savedBows.forEach((b, i) => {
      const c = PALETTE[i % PALETTE.length];
      datasets.push({ label: `${b.bowName}(인장)`, data: b.pointsKgf.map(p => ({ x: p.distCm, y: p.drawKgf })), borderColor: c.border, borderWidth: 2.5, pointRadius: 2.5, tension: 0.2 });
      if (b.useHysteresis !== false) datasets.push({ label: `${b.bowName}(복원)`, data: b.pointsKgf.map(p => ({ x: p.retDistCm ?? p.distCm, y: p.retKgf })), borderColor: c.border, borderDash: [5, 4], borderWidth: 2.5, pointRadius: 2.5, tension: 0.2 });
    });
  }
  hystChart = new Chart(ctx, {
    type: 'line', data: { datasets },
    options: { responsive: true, maintainAspectRatio: false, animation: { duration: 120 }, scales: { x: { type: 'linear', title: { display: true, text: '당김 거리 (cm)' } }, y: { title: { display: true, text: yTitle }, beginAtZero: true } }, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 10 } } } } }
  });
}

function addToComparison() {
  if (savedBows.length >= 6) return alert('최대 6개까지 비교 등록이 가능합니다.');
  const clone = JSON.parse(JSON.stringify(latestReport));
  clone.id = Date.now();
  savedBows.push(clone);
  updateComparisonTable(); setChartMode('overlay');
}

function loadBowToEditor(id) {
  const t = savedBows.find(b => b.id === id);
  if (!t) return;
  document.getElementById('bowName').value = t.bowName;
  document.getElementById('forceUnit').value = t.forceUnit;
  document.getElementById('arrowWeight').value = t.arrowWeightRaw;
  document.getElementById('weightUnit').value = t.weightUnit;
  document.getElementById('dynEfficiency').value = t.dynEffPct;
  document.getElementById('dynEffVal').innerText = t.dynEffPct;
  useHysteresis = t.useHysteresis !== false;
  const hystToggle = document.getElementById('useHysteresisToggle');
  if (hystToggle) hystToggle.checked = useHysteresis;
  renderTable(t.points.map(p => ({ dist: p.distCm, retDist: p.retDistCm ?? p.distCm, draw: p.drawRaw, ret: p.retRaw })));
  calculate(); window.scrollTo({ top: 0, behavior: 'smooth' });
}

function removeComparisonItem(id) { savedBows = savedBows.filter(b => b.id !== id); saveStateToLocal(); updateComparisonTable(); renderChart(); }
function clearComparison() { if (savedBows.length && confirm('비교 목록을 비울까요?')) { savedBows = []; saveStateToLocal(); updateComparisonTable(); renderChart(); } }

function updateComparisonTable() {
  document.getElementById('savedCount').innerText = savedBows.length;
  document.getElementById('compTableCount').innerText = savedBows.length;
  const tbody = document.getElementById('compTableBody');
  tbody.innerHTML = savedBows.length ? '' : `<tr><td colspan="9" style="color:#94a3b8; padding:16px;">[+ 비교 목록 담기]로 활을 추가해 보세요.</td></tr>`;
  savedBows.forEach((b, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td style="text-align:left; font-weight:600;"><span class="color-dot" style="background:${PALETTE[i % PALETTE.length].border};"></span>${b.bowName}</td>
      <td>${b.maxDrawRaw.toFixed(1)}${b.forceUnit}</td><td>${b.drawEnergyJ.toFixed(1)}J</td><td style="color:#0d9488;font-weight:600;">${b.returnEnergyJ.toFixed(1)}J</td>
      <td style="color:#be123c;font-weight:600;">${b.hystLossPct.toFixed(1)}%</td><td>${b.hystEffPct.toFixed(1)}%</td>
      <td style="color:#b45309;font-weight:700;">${b.velocityMs.toFixed(1)}m/s</td>
      <td><button class="btn btn-load" onclick="loadBowToEditor(${b.id})">불러오기</button></td>
      <td><button class="btn btn-del" onclick="removeComparisonItem(${b.id})">X</button></td>`;
    tbody.appendChild(tr);
  });
}

function loadSampleComparison() {
  savedBows = [];
  const dists = [15.5, 25, 35, 45, 55, 65, 75, 80];
  [
    { name: '1. 각궁_건조(45lbs)', draw: [0, 12, 21, 28.5, 34.5, 39.5, 43.5, 45.5], ret: [0, 10.5, 18.6, 25.5, 31.2, 36.4, 41.2, 45.5], eff: 88 },
    { name: '2. 각궁_장마철(43lbs)', draw: [0, 11, 19.5, 26.5, 32, 36.8, 41, 43], ret: [0, 8.2, 15, 21.2, 26.5, 31.5, 37, 43], eff: 85 },
    { name: '3. 개량궁_카본(45lbs)', draw: [0, 9.5, 17.5, 24.8, 31.2, 36.8, 41.5, 45], ret: [0, 9, 16.7, 23.8, 30.1, 35.6, 40.5, 45], eff: 89 }
  ].forEach((p, idx) => {
    const points = dists.map((d, i) => ({ distCm: d, retDistCm: d, drawRaw: p.draw[i], retRaw: p.ret[i] }));
    let dE = 0, rE = 0;
    for (let i = 0; i < points.length - 1; i++) {
      const dx = (points[i + 1].distCm - points[i].distCm) / 100;
      dE += ((toNewtons(points[i].drawRaw, 'lbs') + toNewtons(points[i + 1].drawRaw, 'lbs')) / 2) * dx;
      rE += ((toNewtons(points[i].retRaw, 'lbs') + toNewtons(points[i + 1].retRaw, 'lbs')) / 2) * dx;
    }
    const aE = rE * (p.eff / 100), mKg = 6.5 * 0.00375, vMs = Math.sqrt((2 * aE) / mKg);
    savedBows.push({
      id: Date.now() + idx, bowName: p.name, forceUnit: 'lbs', maxDrawRaw: Math.max(...p.draw), arrowWeightRaw: 6.5, weightUnit: 'don', dynEffPct: p.eff,
      drawEnergyJ: dE, returnEnergyJ: rE, hystLossJ: dE - rE, hystLossPct: ((dE - rE) / dE) * 100, hystEffPct: (rE / dE) * 100, arrowEnergyJ: aE, totalEffPct: (aE / dE) * 100,
      velocityMs: vMs, velocityKmh: vMs * 3.6, velocityFps: vMs * 3.28084, points,
      pointsKgf: points.map(pt => ({ distCm: pt.distCm, retDistCm: pt.retDistCm, drawKgf: +toKgf(pt.drawRaw, 'lbs').toFixed(2), retKgf: +toKgf(pt.retRaw, 'lbs').toFixed(2) }))
    });
  });
  updateComparisonTable(); setChartMode('overlay');
}

// 6. 엑셀/CSV 입출력
function handleUpload(e, mode) {
  if (typeof XLSX === 'undefined') return alert('엑셀 라이브러리가 로드되지 않았습니다.');
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    try {
      const wb = XLSX.read(new Uint8Array(ev.target.result), { type: 'array' });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 });
      if (mode === 'combined') {
        const parsed = rows.filter(r => r.length >= 3 && !isNaN(parseFloat(r[0])) && !isNaN(parseFloat(r[1])) && !isNaN(parseFloat(r[2]))).map(r => ({ dist: +r[0], draw: +r[1], retDist: Number.isFinite(parseFloat(r[2])) && Number.isFinite(parseFloat(r[3])) ? +r[2] : +r[0], ret: Number.isFinite(parseFloat(r[3])) ? +r[3] : +r[2] }));
        if (parsed.length < 2) return alert('거리·인장·복원 데이터가 2행 이상 필요합니다.');
        renderTable(parsed);
      } else {
        const single = rows.filter(r => r.length >= 2 && !isNaN(parseFloat(r[0])) && !isNaN(parseFloat(r[1]))).map(r => ({ dist: +r[0], force: +r[1] })).sort((a, b) => a.dist - b.dist);
        if (single.length < 2) return alert('2열(거리, 장력) 데이터가 2행 이상 필요합니다.');
        const cur = getCurrentTablePoints();
        renderTable(single.map(it => {
          const other = interp(cur, it.dist, mode === 'draw' ? 'retRaw' : 'drawRaw', mode === 'draw' ? 'retDistCm' : 'distCm');
          return { dist: it.dist, retDist: it.dist, draw: mode === 'draw' ? it.force : other, ret: mode === 'return' ? it.force : other };
        }));
      }
      document.getElementById('bowName').value = file.name.replace(/\.[^/.]+$/, '');
      calculate();
    } catch (err) { alert('파일 읽기 오류'); } finally { e.target.value = ''; }
  };
  reader.readAsArrayBuffer(file);
}

function interp(pts, d, key, distanceKey = 'distCm') {
  if (!pts.length) return 0;
  const ordered = pts.slice().sort((a,b)=>(a[distanceKey] ?? a.distCm)-(b[distanceKey] ?? b.distCm));
  if (d <= ordered[0][distanceKey]) return ordered[0][key];
  if (d >= ordered[ordered.length - 1][distanceKey]) return ordered[ordered.length - 1][key];
  for (let i = 0; i < ordered.length - 1; i++) {
    if (d >= ordered[i][distanceKey] && d <= ordered[i + 1][distanceKey]) return +(ordered[i][key] + ((d - ordered[i][distanceKey]) / (ordered[i + 1][distanceKey] - ordered[i][distanceKey] || 1)) * (ordered[i + 1][key] - ordered[i][key])).toFixed(2);
  }
  return 0;
}

function downloadTemplate() {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['인장거리(cm)', '인장(lbs)', '복원거리(cm)', '복원(lbs)'], [15.5, 0, 15.5, 0], [35, 21, 34, 18.1], [55, 34.5, 53, 30.5], [70, 45.5, 68, 45.5]]), '양식');
  XLSX.writeFile(wb, '국궁_측정샘플.xlsx');
}

function exportSingleExcel() {
  const r = latestReport, wb = XLSX.utils.book_new();
  const data = getCurrentTablePoints();
  const rows = [[`[${r.bowName} 분석리포트]`], ['시험 온도(°C)', r.testTemperature ?? '미입력'], ['히스테리시스 곡선 사용', r.useHysteresis ? '예' : '아니오'], ['현고(cm)', r.braceHeightRaw], ['활 무게(g)', r.bowWeightRaw], ['현 무게(g)', r.stringWeightRaw], ['기본 동적 전달효율(%)', +r.baseDynEffPct.toFixed(2)], ['질량 보정 전달효율(%)', +r.dynEffPct.toFixed(2)], ['투입(J)', +r.drawEnergyJ.toFixed(3)], ['회수(J)', +r.returnEnergyJ.toFixed(3)], ['손실률(%)', +r.hystLossPct.toFixed(2)], ['탄성효율(%)', +r.hystEffPct.toFixed(2)], ['발시속도(m/s)', +r.velocityMs.toFixed(2)], [], ['인장거리(cm)', '인장', '복원거리(cm)', '복원'], ...data.map(p => [p.distCm, p.drawRaw, p.retDistCm, p.retRaw])];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), '분석결과');
  XLSX.writeFile(wb, `${r.bowName}_리포트.xlsx`);
}

function exportComparisonExcel() {
  if (!savedBows.length) return alert('비교 목록이 비어 있습니다.');
  const wb = XLSX.utils.book_new();
  const sum = [['활 명칭', '만작장력', '투입(J)', '회수(J)', '손실률(%)', '탄성효율(%)', '발시속도(m/s)'], ...savedBows.map(b => [b.bowName, `${b.maxDrawRaw}${b.forceUnit}`, +b.drawEnergyJ.toFixed(2), +b.returnEnergyJ.toFixed(2), +b.hystLossPct.toFixed(1), +b.hystEffPct.toFixed(1), +b.velocityMs.toFixed(2)])];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sum), '종합비교');
  XLSX.writeFile(wb, `국궁_다중비교_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

window.onload = () => { loadStateFromLocal(); loadTestRecords(); calculate(); window.analysisReady=true; updateComparisonTable(); };

// 활 분석: 실시간 장력 계산기
(function initModernLoadCalculator(){
  const $ = id => document.getElementById(id);
  if (!$('distanceSlider')) return;
  let forceUnit='lbs', distanceUnit='cm';
  const state={distance:65, baseLoad:45, reference:80, mode:'draw', maxDistance:70};
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
  const cmToIn=cm=>cm/2.54;
  const format=n=>Number(n).toFixed(1);
  const force=()=>{
    const measured=typeof getCurrentTablePoints==='function'
      ? getCurrentTablePoints().filter(pt=>Number.isFinite(pt.distCm)&&pt.distCm<=70&&Number.isFinite(pt.drawRaw))
      : [];
    if(measured.length>=2){
      if(state.mode==='return'){
        const returnPoints=measured.filter(pt=>Number.isFinite(pt.retDistCm)&&Number.isFinite(pt.retRaw)).map(pt=>({distCm:pt.retDistCm,drawRaw:pt.retRaw}));
        if(returnPoints.length>=2) return fitPolynomial(returnPoints,5)(state.distance);
      }
      return fitPolynomial(measured,5)(state.distance);
    }
    return state.baseLoad * (state.distance / Math.max(1,state.reference));
  };
  const unitForce=()=>forceUnit==='lbs'?force():force()*0.453592;
  const setActive=(selector,value,attr)=>document.querySelectorAll(selector).forEach(b=>b.classList.toggle('active',b.dataset[attr]===value));
  // 실측 데이터를 기준으로 정규화된 거리축에서 5차 다항식 최소제곱 피팅.
  // 입력점이 부족한 경우에만 가능한 차수(n-1)로 낮춰 안정적으로 계산한다.
  function fitPolynomial(points, requestedDegree=5){
    const pts=points.slice().sort((a,b)=>a.distCm-b.distCm), n=pts.length;
    if(!n) return ()=>0;
    if(n===1) return ()=>pts[0].drawRaw||0;
    const degree=Math.min(requestedDegree,n-1), x=pts.map(pt=>pt.distCm), y=pts.map(pt=>pt.drawRaw);
    const center=(x[0]+x[x.length-1])/2, scale=Math.max((x[x.length-1]-x[0])/2,1), size=degree+1;
    const matrix=Array.from({length:size},()=>Array(size+1).fill(0));
    pts.forEach((pt)=>{
      const z=(pt.distCm-center)/scale, powers=Array(size*2).fill(1);
      for(let i=1;i<powers.length;i++) powers[i]=powers[i-1]*z;
      for(let row=0;row<size;row++){
        for(let col=0;col<size;col++) matrix[row][col]+=powers[row+col];
        matrix[row][size]+=pt.drawRaw*powers[row];
      }
    });
    for(let i=0;i<size;i++) matrix[i][i]+=1e-10;
    for(let col=0;col<size;col++){
      let pivot=col;
      for(let row=col+1;row<size;row++) if(Math.abs(matrix[row][col])>Math.abs(matrix[pivot][col])) pivot=row;
      [matrix[col],matrix[pivot]]=[matrix[pivot],matrix[col]];
      const divisor=matrix[col][col]||1e-12;
      for(let j=col;j<=size;j++) matrix[col][j]/=divisor;
      for(let row=0;row<size;row++) if(row!==col){
        const factor=matrix[row][col];
        for(let j=col;j<=size;j++) matrix[row][j]-=factor*matrix[col][j];
      }
    }
    const coefficients=matrix.map(row=>row[size]);
    return value=>{
      const z=(value-center)/scale;
      return coefficients.reduceRight((sum,coefficient)=>sum*z+coefficient,0);
    };
  }
  function renderCurve(){
    const svg=$('curveChart'), W=360,H=190,p={l:32,r:10,t:12,b:27}, iw=W-p.l-p.r, ih=H-p.t-p.b;
    const measured=typeof getCurrentTablePoints==='function'?getCurrentTablePoints().filter(pt=>Number.isFinite(pt.distCm)&&pt.distCm<=70&&Number.isFinite(pt.drawRaw)):[];
    const points=measured;
    const returnPoints=useHysteresis?measured.filter(pt=>Number.isFinite(pt.retDistCm)&&pt.retDistCm<=70&&Number.isFinite(pt.retRaw)):[];
    if(points.length<2){svg.innerHTML='<text x="180" y="96" text-anchor="middle" fill="#8e8e93" font-size="11">측정 데이터 2개 이상 필요</text>';const readout=$('curveCursorReadout');if(readout)readout.textContent='실측 데이터가 2개 이상 필요합니다.';return}
    const predict=fitPolynomial(points,5);
    const returnFitPoints=returnPoints.map(pt=>({distCm:pt.retDistCm,drawRaw:pt.retRaw})).sort((a,b)=>a.distCm-b.distCm);
    const predictReturn=returnFitPoints.length>=2?fitPolynomial(returnFitPoints,5):()=>0;
    const lastDist=Math.max(points[points.length-1].distCm,returnFitPoints[returnFitPoints.length-1]?.distCm??0), firstDist=Math.min(points[0].distCm,returnFitPoints[0]?.distCm??points[0].distCm), minDist=Math.max(0,firstDist), maxDist=Math.min(70,lastDist);
    state.maxDistance=maxDist;
    const curveAt=dist=>Math.max(0,predict(Math.min(maxDist,Math.max(points[0].distCm,dist))));
    const returnCurveAt=dist=>Math.max(0,predictReturn(Math.min(maxDist,Math.max(returnFitPoints[0]?.distCm??minDist,dist))));
    const maxObserved=Math.max(...points.map(pt=>pt.drawRaw),...returnPoints.map(pt=>pt.retRaw),1), maxLoad=Math.max(1,maxObserved*1.12);
    const currentDraw=Math.min(maxDist,Math.max(minDist,state.distance)), currentLoad=state.mode==='return'&&useHysteresis?returnCurveAt(currentDraw):curveAt(currentDraw);
    const activeLabel=state.mode==='return'&&useHysteresis?'복원':'인장';
    const readout=$('curveCursorReadout');
    if(readout) readout.textContent=`${activeLabel} 경로  X ${currentDraw.toFixed(1)} cm  ·  Y ${currentLoad.toFixed(1)} lbs`;
    const x=d=>p.l+((d-minDist)/Math.max(maxDist-minDist,1))*iw, y=f=>p.t+ih-(Math.max(0,f)/maxLoad)*ih;
    let out='<g fill="none" stroke="#e5e5ea" stroke-width="1">';
    [0,.5,1].forEach(v=>{out+=`<line x1="${p.l}" y1="${y(maxLoad*v)}" x2="${W-p.r}" y2="${y(maxLoad*v)}"/>`});
    [0,.5,1].forEach(v=>{out+=`<line x1="${x(minDist+(maxDist-minDist)*v)}" y1="${p.t}" x2="${x(minDist+(maxDist-minDist)*v)}" y2="${H-p.b}"/>`});
    out+='</g><g fill="#8e8e93" font-size="9" font-family="system-ui"><text x="2" y="16">장력</text><text x="'+p.l+'" y="'+(H-5)+'">0</text><text x="'+(W-p.r-24)+'" y="'+(H-5)+'">'+maxDist.toFixed(1)+'</text></g>';
    let d='',rd='';for(let i=0;i<=80;i++){const dist=minDist+(maxDist-minDist)*i/80;d+=(i?'L':'M')+`${x(dist).toFixed(1)} ${y(curveAt(dist)).toFixed(1)} `;rd+=(i?'L':'M')+`${x(dist).toFixed(1)} ${y(returnCurveAt(dist)).toFixed(1)} `}
    out+=`<path d="${d}" fill="none" stroke="#007aff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
    if(useHysteresis) out+=`<path d="${rd}" fill="none" stroke="#e11d48" stroke-width="2.5" stroke-dasharray="6 4" stroke-linecap="round" stroke-linejoin="round"/>`;
    points.forEach(pt=>{out+=`<circle cx="${x(pt.distCm)}" cy="${y(pt.drawRaw)}" r="4" fill="#ff9500" stroke="#fff" stroke-width="1.5"/>`});
    if(useHysteresis) returnPoints.forEach(pt=>{out+=`<circle cx="${x(pt.retDistCm)}" cy="${y(pt.retRaw)}" r="3.5" fill="#e11d48" stroke="#fff" stroke-width="1.5"/>`});
    const cx=x(currentDraw),cy=y(currentLoad),activeColor=state.mode==='return'&&useHysteresis?'#e11d48':'#007aff',labelX=Math.min(W-72,Math.max(p.l+4,cx+7)),labelY=Math.max(p.t+13,cy-9);out+=`<line x1="${cx}" y1="${p.t}" x2="${cx}" y2="${H-p.b}" stroke="${activeColor}" stroke-width="1" stroke-dasharray="3 4" opacity=".5"/><circle cx="${cx}" cy="${cy}" r="6" fill="#fff" stroke="${activeColor}" stroke-width="3"/><circle cx="${cx}" cy="${cy}" r="2.5" fill="${activeColor}"/><rect x="${labelX-4}" y="${labelY-11}" width="68" height="16" rx="5" fill="${activeColor}"/><text x="${labelX+30}" y="${labelY}" text-anchor="middle" fill="#fff" font-size="8" font-weight="700">${currentLoad.toFixed(1)} lbs</text>`;
    svg.innerHTML=out;
  }
  window.renderModernCurve=renderCurve;
  function render(){
    renderCurve();
    const bounded=clamp(state.distance,0,state.maxDistance||70);
    if(Math.abs(bounded-state.distance)>1e-9){state.distance=bounded;renderCurve();}
    window.currentDrawDistanceCm=state.distance;
    const slider=$('distanceSlider'); if(slider){slider.max=state.maxDistance||70;slider.value=state.distance;}
    const analysisSlider=$('analysisDistanceSlider'); if(analysisSlider){analysisSlider.max=state.maxDistance||70;analysisSlider.value=state.distance;}
    const distanceNumber=$('distanceNumberInput'); if(distanceNumber){distanceNumber.max=state.maxDistance||70;distanceNumber.value=state.distance.toFixed(1);}
    const analysisNumber=$('analysisDistanceNumberInput'); if(analysisNumber){analysisNumber.max=state.maxDistance||70;analysisNumber.value=state.distance.toFixed(1);}
    const xValue=$('curveXValue'); if(xValue) xValue.textContent=`${state.distance.toFixed(1)} cm`;
    const analysisValue=$('analysisDistanceValue'); if(analysisValue) analysisValue.textContent=`${state.mode==='return'?'복원':'인장'} ${state.distance.toFixed(1)} cm`;
    const maxLabel=$('maxRangeLabel'); if(maxLabel) maxLabel.textContent=`${(state.maxDistance||70).toFixed(1)} cm`;
    const analysisMaxLabel=$('analysisMaxDistanceLabel'); if(analysisMaxLabel) analysisMaxLabel.textContent=`${(state.maxDistance||70).toFixed(1)} cm`;
    const rangeLabel=document.querySelector('.range-labels span'); if(rangeLabel) rangeLabel.textContent='0 cm';
    localStorage.setItem('archery-load-state',JSON.stringify({...state,forceUnit,distanceUnit:'cm'}));
    if(window.analysisReady&&!window._analysisCalculating&&typeof calculate==='function') calculate();
  }
  function bind(){
    const saved=JSON.parse(localStorage.getItem('archery-load-state')||'null'); if(saved) Object.assign(state,saved),forceUnit=saved.forceUnit||forceUnit;
    distanceUnit='cm';
    state.distance=clamp(state.distance,0,70);
    const updateDistanceFromSlider=rawValue=>{const next=clamp(+rawValue,0,state.maxDistance||70),previous=state.distance;if(useHysteresis&&next>previous+1e-9) state.mode='draw';else if(useHysteresis&&next<previous-1e-9&&previous>=((state.maxDistance||70)-0.01)) state.mode='return';else if(!useHysteresis) state.mode='draw';state.distance=next;render()};
    $('distanceSlider').addEventListener('input',e=>updateDistanceFromSlider(e.target.value));
    $('analysisDistanceSlider').addEventListener('input',e=>updateDistanceFromSlider(e.target.value));
    $('distanceNumberInput').addEventListener('input',e=>updateDistanceFromSlider(e.target.value));
    $('analysisDistanceNumberInput').addEventListener('input',e=>updateDistanceFromSlider(e.target.value));
    $('resetBtn').addEventListener('click',()=>{Object.assign(state,{distance:0,baseLoad:45,reference:80,mode:'draw'});forceUnit='lbs';distanceUnit='cm';setActive('[data-force-unit]','lbs','forceUnit');setActive('[data-distance-unit]','cm','distanceUnit');render()}); render();
  }
  window.renderModernLoad=render;
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',bind); else bind();
})();

// 활 인장 특성 측정: 기존 1·2번 입력 기능을 독립 섹션으로 이동
(function moveMeasurementCards(){
  function move(){
    const source=document.querySelector('.legacy-app .grid > div:first-child');
    const target=document.getElementById('measurementCards');
    if(!source || !target || target.children.length) return;
    Array.from(source.children).slice(0,2).forEach(card=>target.appendChild(card));
    source.style.display='none';
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',move); else move();
})();

// 카드별 접기/펼치기: 헤더는 유지하고 내용만 접으며 상태를 기기에 저장한다.
(function initCollapsibleCards(){
  function init(){
    document.querySelectorAll('.app-shell .card').forEach((card,index)=>{
      if(card.dataset.collapsibleReady) return;
      const heading=card.querySelector(':scope > .card-heading, :scope > h2');
      if(!heading) return;
      const key=`hwal-analysis-card-${card.id||index}`;
      const toggle=document.createElement('button');
      toggle.type='button';
      toggle.className='collapse-toggle';
      toggle.setAttribute('aria-label','카드 접기');
      toggle.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
      heading.appendChild(toggle);
      card.dataset.collapsibleReady='true';
      const apply=(collapsed,save=true)=>{
        card.classList.toggle('is-collapsed',collapsed);
        toggle.setAttribute('aria-label',collapsed?'카드 펼치기':'카드 접기');
        toggle.setAttribute('aria-expanded',String(!collapsed));
        toggle.innerHTML=collapsed
          ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>'
          : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
        if(save) localStorage.setItem(key,collapsed?'1':'0');
      };
      toggle.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();apply(!card.classList.contains('is-collapsed'));});
      apply(localStorage.getItem(key)==='1',false);
    });
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init); else init();
})();

// 인장·복원 데이터 분석 영역도 하나의 카드처럼 접고 펼친다.
(function initAnalysisCollapsible(){
  function init(){
    const panel=document.getElementById('advancedPanel');
    const heading=panel?.querySelector('.legacy-heading > h2');
    if(!panel || !heading || panel.dataset.collapsibleReady) return;
    const key='hwal-analysis-advanced-panel';
    const toggle=document.createElement('button');
    toggle.type='button';
    toggle.className='collapse-toggle';
    toggle.setAttribute('aria-label','분석 카드 접기');
    heading.appendChild(toggle);
    panel.dataset.collapsibleReady='true';
    const apply=(collapsed,save=true)=>{
      panel.classList.toggle('is-collapsed',collapsed);
      toggle.setAttribute('aria-label',collapsed?'분석 카드 펼치기':'분석 카드 접기');
      toggle.setAttribute('aria-expanded',String(!collapsed));
      toggle.innerHTML=collapsed
        ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>'
        : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
      if(save) localStorage.setItem(key,collapsed?'1':'0');
    };
    toggle.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();apply(!panel.classList.contains('is-collapsed'));});
    apply(localStorage.getItem(key)==='1',false);
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init); else init();
})();
