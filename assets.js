const ASSET_STORAGE_KEY = 'personal_asset_holdings_v1';
const ASSET_LOCK_HASH_KEY = 'personal_asset_lock_hash_v1';
const ASSET_FX_KEY = 'personal_asset_usd_jpy_v1';
const THEME_KEY = 'personal_budget_theme_v4';

const CLASS_COLORS = {
  '投資信託': '#10b981',
  '日本株': '#ef4444',
  '米国株': '#3b82f6',
  'ETF': '#8b5cf6',
  '現金・預金': '#f59e0b',
  'その他': '#64748b'
};

const ACCOUNT_COLORS = {
  '新NISA（つみたて）': '#10b981',
  '新NISA（成長投資枠）': '#3b82f6',
  '特定口座': '#8b5cf6',
  '銀行・現金': '#f59e0b'
};

const ASSET_SAMPLE_MODE_KEY = 'personal_asset_sample_mode_v1';

const SAMPLE_HOLDINGS = [
  { id: 's1', name: 'eMAXIS Slim 全世界株式(オルカン)', assetClass: '投資信託', account: '新NISA（つみたて）', currency: 'JPY', qty: 1, avgCost: 300000, currentPrice: 342000, divYield: 0 },
  { id: 's2', name: 'VYM（バンガード高配当ETF）', assetClass: 'ETF', account: '新NISA（成長投資枠）', currency: 'USD', qty: 12, avgCost: 118, currentPrice: 126.5, divYield: 2.9 },
  { id: 's3', name: 'トヨタ自動車 (7203)', assetClass: '日本株', account: '特定口座', currency: 'JPY', qty: 100, avgCost: 2650, currentPrice: 2890, divYield: 3.1 },
  { id: 's4', name: '生活防衛資金・普通預金', assetClass: '現金・預金', account: '銀行・現金', currency: 'JPY', qty: 1, avgCost: 250000, currentPrice: 250000, divYield: 0.1 }
];

let holdings = JSON.parse(localStorage.getItem(ASSET_STORAGE_KEY)) || [];
let isSampleMode = localStorage.getItem(ASSET_SAMPLE_MODE_KEY) === 'true';

function getDisplayHoldings() {
  if (!isSampleMode) return holdings.map((h, index) => ({ h, index, isSample: false }));
  const realItems = holdings.map((h, index) => ({ h, index, isSample: false }));
  const sampleItems = SAMPLE_HOLDINGS.map((h, sIdx) => ({ h, index: sIdx, isSample: true }));
  return realItems.concat(sampleItems);
}

function syncSampleToggleUI() {
  const cb = document.getElementById('sample-toggle');
  if (cb) cb.checked = isSampleMode;
}

function toggleSampleMode(enabled) {
  isSampleMode = Boolean(enabled);
  localStorage.setItem(ASSET_SAMPLE_MODE_KEY, String(isSampleMode));
  syncSampleToggleUI();
  renderAssets();
}
let usdJpyRate = parseFloat(localStorage.getItem(ASSET_FX_KEY)) || 150;
let currentTheme = localStorage.getItem(THEME_KEY) || 'dark';
let activeClassFilter = 'all';
let isPrivacyMode = false;
let isUnlocked = false;

function formatYen(num, forceMask = true) {
  if (isPrivacyMode && forceMask) return '¥•••••';
  return '¥' + Math.round(num).toLocaleString();
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const btn = document.getElementById('theme-btn');
  if (btn) btn.textContent = theme === 'dark' ? '☀️ ライト' : '🌙 ダーク';
  localStorage.setItem(THEME_KEY, theme);
}

function toggleTheme() {
  currentTheme = currentTheme === 'dark' ? 'light' : 'dark';
  
let stockDictionary = {};

async function loadStocksDictionary() {
  const statusEl = document.getElementById('stock-lookup-status');
  try {
    const res = await fetch('stocks.json', { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    if (data && typeof data === 'object') {
      stockDictionary = data;
      const count = Object.keys(stockDictionary).length;
      if (statusEl) {
        statusEl.textContent = `stocks.json 連携中（${count}銘柄）`;
        statusEl.style.color = 'var(--income)';
      }
      return;
    }
    throw new Error('Invalid JSON');
  } catch (err) {
    if (statusEl) {
      statusEl.textContent = 'stocks.json 未読込（手入力で登録可能）';
      statusEl.style.color = 'var(--muted)';
    }
  }
}

function handleStockCodeInput(rawValue) {
  const code = String(rawValue || '').trim();
  const statusEl = document.getElementById('stock-lookup-status');
  const match = stockDictionary[code];
  if (!match) {
    if (statusEl && Object.keys(stockDictionary).length > 0) {
      statusEl.textContent = /^\d{4}$/.test(code)
        ? `コード ${code} は未登録です（手入力で登録できます）`
        : `stocks.json 連携中（${Object.keys(stockDictionary).length}銘柄）`;
      statusEl.style.color = 'var(--muted)';
    }
    return;
  }

  const nameEl = document.getElementById('h-name');
  const classEl = document.getElementById('h-class');
  const currEl = document.getElementById('h-currency');
  const priceEl = document.getElementById('h-price');
  const yieldEl = document.getElementById('h-yield');

  if (nameEl) nameEl.value = match.name || code;
  if (classEl && match.assetClass) classEl.value = match.assetClass;
  if (currEl && match.currency) currEl.value = match.currency;
  if (priceEl && typeof match.price === 'number' && !priceEl.value) {
    priceEl.value = match.price;
  }
  if (yieldEl && typeof match.divYield === 'number') {
    yieldEl.value = match.divYield;
  }
  if (statusEl) {
    statusEl.textContent = `✓ ${match.name} を自動入力しました`;
    statusEl.style.color = 'var(--income)';
  }
}

loadStocksDictionary();
applyTheme(currentTheme);
}

function togglePrivacyMode() {
  isPrivacyMode = !isPrivacyMode;
  const btn = document.getElementById('privacy-btn');
  if (btn) btn.textContent = isPrivacyMode ? '🙈 伏字中' : '👁 金額表示';
  renderAssets();
}

function toggleAddForm() {
  const card = document.getElementById('add-holding-card');
  if (!card) return;
  const isHidden = card.classList.toggle('hidden');
  if (!isHidden) {
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => document.getElementById('h-name')?.focus(), 200);
  }
}

function switchAssetTab(tabName, btnEl) {
  document.querySelectorAll('.seg-tab').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.asset-view').forEach(v => v.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  document.getElementById('view-' + tabName)?.classList.add('active');
}

function setClassFilter(cls, btnEl) {
  activeClassFilter = cls;
  document.querySelectorAll('#class-filter-chips .chip-btn').forEach(b => b.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  renderAssets();
}

async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  const hashBuf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuf))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function initLockUI() {
  const savedHash = localStorage.getItem(ASSET_LOCK_HASH_KEY);
  const titleEl = document.getElementById('lock-title');
  const subEl = document.getElementById('lock-sub');
  const btnEl = document.getElementById('lock-submit-btn');

  if (!savedHash) {
    titleEl.textContent = '初回パスコード設定';
    subEl.innerHTML = '資産ページを開くための簡易パスコードを設定してください。<br>（※コード内には保存されません）';
    btnEl.textContent = '設定して開く';
  } else {
    titleEl.textContent = '資産ページはロックされています';
    subEl.innerHTML = '設定したパスコードを入力してロックを解除してください。<br>（※静的サイト用の簡易ロックです）';
    btnEl.textContent = 'ロック解除';
  }
}

async function handleUnlock(e) {
  e.preventDefault();
  const inputEl = document.getElementById('lock-input');
  const errEl = document.getElementById('lock-error');
  const raw = inputEl.value;
  if (!raw) return;

  const inputHash = await sha256Hex(raw);
  const savedHash = localStorage.getItem(ASSET_LOCK_HASH_KEY);

  if (!savedHash) {
    localStorage.setItem(ASSET_LOCK_HASH_KEY, inputHash);
    errEl.textContent = '';
    inputEl.value = '';
    showApp();
    return;
  }

  if (inputHash === savedHash) {
    errEl.textContent = '';
    inputEl.value = '';
    showApp();
  } else {
    errEl.textContent = 'パスコードが違います';
    inputEl.select();
  }
}

function showApp() {
  isUnlocked = true;
  document.getElementById('lock-screen').classList.add('hidden');
  document.getElementById('asset-app').classList.remove('hidden');
  document.getElementById('usd-jpy-rate').value = usdJpyRate;
  syncSampleToggleUI();
  renderAssets();
}

function lockNow() {
  isUnlocked = false;
  document.getElementById('asset-app').classList.add('hidden');
  document.getElementById('lock-screen').classList.remove('hidden');
  initLockUI();
}

async function updatePasscode() {
  const el = document.getElementById('new-passcode');
  const val = el.value.trim();
  if (!val) return alert('新しいパスコードを入力してください');
  const newHash = await sha256Hex(val);
  localStorage.setItem(ASSET_LOCK_HASH_KEY, newHash);
  el.value = '';
  alert('パスコードを変更しました');
}

function toggleAssetDrawer() {
  const box = document.getElementById('asset-tools-drawer');
  const btn = document.getElementById('asset-tools-btn');
  const isOpen = box.classList.toggle('active');
  btn.classList.toggle('active', isOpen);
}

function saveFxRate() {
  const val = parseFloat(document.getElementById('usd-jpy-rate').value);
  if (!isNaN(val) && val > 0) {
    usdJpyRate = val;
    localStorage.setItem(ASSET_FX_KEY, String(usdJpyRate));
    renderAssets();
  }
}

function saveHoldings() {
  localStorage.setItem(ASSET_STORAGE_KEY, JSON.stringify(holdings));
}

function loadSampleHoldings() {
  toggleSampleMode(!isSampleMode);
}

function addHolding(e) {
  e.preventDefault();
  const name = document.getElementById('h-name').value.trim();
  const assetClass = document.getElementById('h-class').value;
  const account = document.getElementById('h-account').value;
  const currency = document.getElementById('h-currency').value;
  const qty = parseFloat(document.getElementById('h-qty').value);
  const avgCost = parseFloat(document.getElementById('h-cost').value);
  const currentPrice = parseFloat(document.getElementById('h-price').value);
  const divYield = parseFloat(document.getElementById('h-yield').value) || 0;

  if (!name || isNaN(qty) || qty < 0 || isNaN(avgCost) || isNaN(currentPrice)) return;

  holdings.push({
    id: Date.now().toString(),
    name, assetClass, account, currency, qty, avgCost, currentPrice, divYield
  });
  saveHoldings();

  document.getElementById('h-name').value = '';
  document.getElementById('h-qty').value = '';
  document.getElementById('h-cost').value = '';
  document.getElementById('h-price').value = '';
  document.getElementById('h-yield').value = '0';
  document.getElementById('add-holding-card').classList.add('hidden');
  renderAssets();
}

function editHolding(index) {
  const h = holdings[index];
  if (!h) return;

  const newQty = prompt(`${h.name} の保有数`, h.qty);
  if (newQty === null) return;
  const newCost = prompt(`${h.name} の取得単価 (${h.currency})`, h.avgCost);
  if (newCost === null) return;
  const newPrice = prompt(`${h.name} の現在単価 (${h.currency})`, h.currentPrice);
  if (newPrice === null) return;
  const newYield = prompt(`${h.name} の配当利回り (%)`, h.divYield || 0);
  if (newYield === null) return;

  h.qty = parseFloat(newQty) || 0;
  h.avgCost = parseFloat(newCost) || 0;
  h.currentPrice = parseFloat(newPrice) || 0;
  h.divYield = parseFloat(newYield) || 0;
  saveHoldings();
  renderAssets();
}

function removeHolding(index) {
  if (!confirm('この銘柄を削除しますか？')) return;
  holdings.splice(index, 1);
  saveHoldings();
  renderAssets();
}

function renderDonut(containerId, totalsMap, colorMap, centerLabel) {
  const area = document.getElementById(containerId);
  const entries = Object.entries(totalsMap).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((acc, [, v]) => acc + v, 0);

  if (entries.length === 0 || total <= 0) {
    area.innerHTML = '<div class="empty" style="padding:36px 0">データがありません</div>';
    return;
  }

  const size = 172;
  const cx = size / 2;
  const cy = size / 2;
  const r = 70;
  let cumulative = -Math.PI / 2;
  let paths = '';

  entries.forEach(([label, val]) => {
    const ratio = val / total;
    const color = colorMap[label] || '#64748b';
    if (ratio >= 0.9999) {
      paths += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" />`;
    } else {
      const angle = ratio * Math.PI * 2;
      const x1 = cx + r * Math.cos(cumulative);
      const y1 = cy + r * Math.sin(cumulative);
      cumulative += angle;
      const x2 = cx + r * Math.cos(cumulative);
      const y2 = cy + r * Math.sin(cumulative);
      const largeArc = angle > Math.PI ? 1 : 0;
      paths += `<path d="M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z" fill="${color}" />`;
    }
  });
  paths += `<circle cx="${cx}" cy="${cy}" r="42" fill="var(--card)" />`;

  const legend = entries.map(([label, val]) => {
    const pct = ((val / total) * 100).toFixed(1);
    const color = colorMap[label] || '#64748b';
    return `
      <div class="legend-item">
        <div class="legend-left">
          <span class="legend-dot" style="background:${color}"></span>
          <span>${escapeHtml(label)}</span>
        </div>
        <div><strong>${formatYen(val)}</strong> <span style="color:var(--muted);font-size:0.74rem">(${pct}%)</span></div>
      </div>
    `;
  }).join('');

  area.innerHTML = `
    <div class="donut-container" style="width:${size}px;height:${size}px">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${paths}</svg>
      <div class="donut-center">
        <div class="donut-center-label">${escapeHtml(centerLabel)}</div>
        <div class="donut-center-val">${formatYen(total)}</div>
      </div>
    </div>
    <div class="legend-list">${legend}</div>
  `;
}

function renderAssets() {
  if (!isUnlocked) return;

  document.getElementById('fx-badge').textContent = `1 USD = ¥${usdJpyRate.toFixed(1)}`;

  let totalValue = 0;
  let totalCost = 0;
  let totalAnnualDiv = 0;
  let cashValue = 0;

  const classTotals = {};
  const accountTotals = {};

  const displayEntries = getDisplayHoldings();
  const enriched = displayEntries.map(({ h, index, isSample }) => {
    const fx = h.currency === 'USD' ? usdJpyRate : 1;
    const costJpy = h.qty * h.avgCost * fx;
    const valJpy = h.qty * h.currentPrice * fx;
    const plJpy = valJpy - costJpy;
    const plPct = costJpy > 0 ? (plJpy / costJpy) * 100 : 0;
    const annualDivJpy = valJpy * ((h.divYield || 0) / 100);

    totalValue += valJpy;
    totalCost += costJpy;
    totalAnnualDiv += annualDivJpy;
    if (h.assetClass === '現金・預金') cashValue += valJpy;

    classTotals[h.assetClass] = (classTotals[h.assetClass] || 0) + valJpy;
    accountTotals[h.account] = (accountTotals[h.account] || 0) + valJpy;

    return { h, index, isSample, costJpy, valJpy, plJpy, plPct, annualDivJpy };
  });

  // Heroサマリー更新
  const totalPl = totalValue - totalCost;
  const totalPlPct = totalCost > 0 ? (totalPl / totalCost) * 100 : 0;
  const weightedYield = totalValue > 0 ? (totalAnnualDiv / totalValue) * 100 : 0;
  const cashRatio = totalValue > 0 ? (cashValue / totalValue) * 100 : 0;

  document.getElementById('kpi-total-value').textContent = formatYen(totalValue);
  document.getElementById('kpi-total-cost').textContent = formatYen(totalCost);

  const plEl = document.getElementById('kpi-total-pl');
  const plSign = totalPl >= 0 ? '+' : '-';
  plEl.textContent = isPrivacyMode ? '¥•••••' : `${plSign}${formatYen(Math.abs(totalPl), false)}`;
  plEl.className = totalPl >= 0 ? 'income-text' : 'expense-text';

  const pctEl = document.getElementById('kpi-total-pl-pct');
  pctEl.textContent = `${plSign}${Math.abs(totalPlPct).toFixed(2)}%`;
  pctEl.className = 'pl-pill ' + (totalPl >= 0 ? 'up' : 'down');

  document.getElementById('kpi-annual-div').textContent = formatYen(totalAnnualDiv);
  document.getElementById('kpi-div-yield').textContent = `利回り ${weightedYield.toFixed(2)}%`;
  document.getElementById('kpi-monthly-div').textContent = formatYen(totalAnnualDiv / 12);
  document.getElementById('kpi-cash-ratio').textContent = `${cashRatio.toFixed(1)}%`;
  document.getElementById('kpi-holdings-count').textContent = `保有 ${enriched.length}件${isSampleMode ? ' (サンプル込)' : ''}`;

  // 構成比バー
  const barEl = document.getElementById('hero-ratio-bar');
  const legEl = document.getElementById('hero-ratio-legend');
  const classEntries = Object.entries(classTotals).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  if (totalValue > 0 && classEntries.length > 0) {
    barEl.innerHTML = classEntries.map(([cls, v]) => {
      const pct = (v / totalValue) * 100;
      const color = CLASS_COLORS[cls] || '#64748b';
      return `<div class="ratio-bar-seg" style="width:${pct}%;background:${color}" title="${escapeHtml(cls)}: ${pct.toFixed(1)}%"></div>`;
    }).join('');
    legEl.innerHTML = classEntries.map(([cls, v]) => {
      const pct = (v / totalValue) * 100;
      const color = CLASS_COLORS[cls] || '#64748b';
      return `<span class="ratio-legend-item"><span class="legend-dot" style="background:${color}"></span>${escapeHtml(cls)} ${pct.toFixed(1)}%</span>`;
    }).join('');
  } else {
    barEl.innerHTML = '';
    legEl.innerHTML = '<span style="font-size:0.72rem;color:var(--muted)">銘柄を登録すると資産構成バーが表示されます</span>';
  }

  // フィルタ＆ソート
  const sortKey = document.getElementById('sort-holdings')?.value || 'value_desc';
  let filtered = enriched.filter(it => activeClassFilter === 'all' || it.h.assetClass === activeClassFilter);
  filtered.sort((a, b) => {
    if (sortKey === 'value_desc') return b.valJpy - a.valJpy;
    if (sortKey === 'pl_desc') return b.plJpy - a.plJpy;
    if (sortKey === 'yield_desc') return (b.h.divYield || 0) - (a.h.divYield || 0);
    return a.h.name.localeCompare(b.h.name, 'ja');
  });

  // 保有銘柄カード描画
  const listEl = document.getElementById('holdings-card-list');
  const emptyEl = document.getElementById('holdings-empty');
  listEl.innerHTML = '';
  emptyEl.style.display = filtered.length === 0 ? 'block' : 'none';

  filtered.forEach(({ h, index, isSample, valJpy, plJpy, plPct }) => {
    const dotColor = CLASS_COLORS[h.assetClass] || '#64748b';
    const unitPrefix = h.currency === 'USD' ? '$' : '¥';
    const isUp = plJpy >= 0;
    const sign = isUp ? '+' : '-';
    const plCls = isUp ? 'income-text' : 'expense-text';

    const card = document.createElement('div');
    card.className = 'holding-row-card';
    card.innerHTML = `
      <div class="holding-main">
        <div class="holding-name-line">
          <span class="cat-dot-inline" style="background:${dotColor};margin-right:0"></span>
          <span class="holding-ticker">${escapeHtml(h.name)}</span>
          ${isSample ? '<span class="holding-tag" style="background:var(--primary-soft);color:var(--primary);border-color:var(--primary)">サンプル</span>' : ''}
          <span class="holding-tag">${escapeHtml(h.assetClass)}</span>
          <span class="holding-tag">${escapeHtml(h.account)}</span>
        </div>
        <div class="holding-meta">
          保有 ${h.qty.toLocaleString()} ${h.currency === 'USD' ? '株/口' : '口/株'}
          ・ 取得 ${unitPrefix}${h.avgCost.toLocaleString()}
          ${h.divYield > 0 ? ` ・ 配当 ${h.divYield.toFixed(2)}%` : ''}
        </div>
      </div>

      <div class="holding-col-right holding-price-col">
        <div style="font-size:0.86rem;font-weight:700">${unitPrefix}${h.currentPrice.toLocaleString()}</div>
        <div class="holding-sub">現在単価 (${h.currency})</div>
      </div>

      <div class="holding-col-right">
        <div class="holding-val">${formatYen(valJpy)}</div>
        <div class="holding-sub ${plCls}" style="font-weight:700">
          ${isPrivacyMode ? '••••' : `${sign}${formatYen(Math.abs(plJpy), false)} (${sign}${Math.abs(plPct).toFixed(1)}%)`}
        </div>
      </div>

      <div class="holding-actions">
        ${isSample
          ? '<span style="font-size:0.7rem;color:var(--muted)">サンプル表示中</span>'
          : `<button type="button" class="action-btn" onclick="editHolding(${index})">編集</button>
             <button type="button" class="action-btn del-btn" onclick="removeHolding(${index})">削除</button>`
        }
      </div>
    `;
    listEl.appendChild(card);
  });

  // ドーナツチャート
  renderDonut('class-chart-area', classTotals, CLASS_COLORS, '総資産');
  renderDonut('account-chart-area', accountTotals, ACCOUNT_COLORS, '口座合計');

  // 配当ランキング
  document.getElementById('div-total-badge').textContent = `合計 ${formatYen(totalAnnualDiv)} / 年`;
  const divListEl = document.getElementById('dividend-list');
  const divItems = enriched.filter(it => it.annualDivJpy > 0).sort((a, b) => b.annualDivJpy - a.annualDivJpy);
  if (divItems.length === 0) {
    divListEl.innerHTML = '<div class="empty" style="padding:28px 0">配当利回りが設定された銘柄がありません</div>';
  } else {
    const maxDiv = divItems[0].annualDivJpy;
    divListEl.innerHTML = divItems.map(it => {
      const barPct = maxDiv > 0 ? (it.annualDivJpy / maxDiv) * 100 : 0;
      const dotColor = CLASS_COLORS[it.h.assetClass] || '#64748b';
      return `
        <div style="padding:10px 0;border-bottom:1px solid var(--border)">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;font-size:0.86rem">
            <div><span class="cat-dot-inline" style="background:${dotColor}"></span><strong>${escapeHtml(it.h.name)}</strong> <span style="color:var(--muted);font-size:0.74rem">(${it.h.divYield.toFixed(2)}%)</span></div>
            <div style="font-weight:800;font-variant-numeric:tabular-nums">${formatYen(it.annualDivJpy)}<span style="color:var(--muted);font-size:0.72rem;font-weight:600"> / 年</span></div>
          </div>
          <div style="height:6px;background:var(--card-subtle);border-radius:999px;overflow:hidden">
            <div style="height:100%;width:${barPct}%;background:${dotColor};border-radius:999px"></div>
          </div>
        </div>
      `;
    }).join('');
  }
}

function exportAssetsCSV() {
  if (holdings.length === 0) return alert('出力するデータがありません');
  const header = '銘柄名,資産クラス,口座区分,通貨,保有数,平均取得単価,現在単価,配当利回り(%)\n';
  const rows = holdings.map(h =>
    `"${h.name.replace(/"/g, '""')}",${h.assetClass},${h.account},${h.currency},${h.qty},${h.avgCost},${h.currentPrice},${h.divYield || 0}`
  ).join('\n');
  const blob = new Blob(['\uFEFF' + header + rows], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `assets_export.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function exportAssetsJSON() {
  const payload = { holdings, usdJpyRate };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `assets_backup.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importAssetsJSON(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      if (Array.isArray(parsed.holdings)) {
        holdings = parsed.holdings;
        if (parsed.usdJpyRate) {
          usdJpyRate = parseFloat(parsed.usdJpyRate) || 150;
          localStorage.setItem(ASSET_FX_KEY, String(usdJpyRate));
          document.getElementById('usd-jpy-rate').value = usdJpyRate;
        }
        saveHoldings();
        renderAssets();
        alert('資産データを復元しました');
      } else {
        alert('ファイル形式が正しくありません');
      }
    } catch {
      alert('読み込みに失敗しました');
    }
  };
  reader.readAsText(file);
  event.target.value = '';
}

applyTheme(currentTheme);
initLockUI();
