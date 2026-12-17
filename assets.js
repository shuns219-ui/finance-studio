const ASSET_STORAGE_KEY = 'personal_asset_holdings_v1';
const ASSET_LOCK_HASH_KEY = 'personal_asset_lock_hash_v1';
const ASSET_FX_KEY = 'personal_asset_usd_jpy_v1';
const THEME_KEY = 'personal_budget_theme_v4';

const CLASS_COLORS = {
  '日本株': '#ef4444',
  '米国株': '#3b82f6',
  '投資信託': '#10b981',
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

let holdings = JSON.parse(localStorage.getItem(ASSET_STORAGE_KEY)) || [];
let usdJpyRate = parseFloat(localStorage.getItem(ASSET_FX_KEY)) || 150;
let currentTheme = localStorage.getItem(THEME_KEY) || 'dark';
let isUnlocked = false;

function formatYen(num) {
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
  applyTheme(currentTheme);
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
    name,
    assetClass,
    account,
    currency,
    qty,
    avgCost,
    currentPrice,
    divYield
  });
  saveHoldings();

  document.getElementById('h-name').value = '';
  document.getElementById('h-qty').value = '';
  document.getElementById('h-cost').value = '';
  document.getElementById('h-price').value = '';
  document.getElementById('h-yield').value = '0';
  renderAssets();
}

function editHolding(index) {
  const h = holdings[index];
  if (!h) return;

  const newQty = prompt(`${h.name} の保有数`, h.qty);
  if (newQty === null) return;
  const newCost = prompt(`${h.name} の平均取得単価 (${h.currency})`, h.avgCost);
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

  const size = 168;
  const cx = size / 2;
  const cy = size / 2;
  const r = 68;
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
  paths += `<circle cx="${cx}" cy="${cy}" r="40" fill="var(--card)" />`;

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

  const filterClass = document.getElementById('filter-class').value;
  let totalValue = 0;
  let totalCost = 0;
  let totalAnnualDiv = 0;
  let cashValue = 0;

  const classTotals = {};
  const accountTotals = {};
  const tbody = document.getElementById('holdings-list');
  tbody.innerHTML = '';

  let visibleCount = 0;

  holdings.forEach((h, idx) => {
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

    if (filterClass !== 'all' && h.assetClass !== filterClass) return;
    visibleCount++;

    const plCls = plJpy >= 0 ? 'income-text' : 'expense-text';
    const plSign = plJpy >= 0 ? '+' : '-';
    const dotColor = CLASS_COLORS[h.assetClass] || '#64748b';
    const unitPrefix = h.currency === 'USD' ? '$' : '¥';

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${escapeHtml(h.name)}</strong> <span style="color:var(--muted);font-size:0.72rem">${h.currency}</span></td>
      <td>
        <span class="cat-dot-inline" style="background:${dotColor}"></span>${escapeHtml(h.assetClass)}
        <div style="font-size:0.72rem;color:var(--muted)">${escapeHtml(h.account)}</div>
      </td>
      <td class="amount-col">${h.qty.toLocaleString()}</td>
      <td class="amount-col">${unitPrefix}${h.avgCost.toLocaleString()}</td>
      <td class="amount-col">${unitPrefix}${h.currentPrice.toLocaleString()}</td>
      <td class="amount-col"><strong>${formatYen(valJpy)}</strong></td>
      <td class="amount-col ${plCls}">
        ${plSign}${formatYen(Math.abs(plJpy))}
        <div style="font-size:0.72rem">${plSign}${Math.abs(plPct).toFixed(1)}%</div>
      </td>
      <td class="amount-col">${(h.divYield || 0).toFixed(2)}%</td>
      <td>
        <button type="button" class="action-btn" onclick="editHolding(${idx})">編集</button>
        <button type="button" class="action-btn del-btn" onclick="removeHolding(${idx})">削除</button>
      </td>
    `;
    tbody.appendChild(tr);
  });

  document.getElementById('holdings-empty').style.display = visibleCount === 0 ? 'block' : 'none';

  const totalPl = totalValue - totalCost;
  const totalPlPct = totalCost > 0 ? (totalPl / totalCost) * 100 : 0;
  const weightedYield = totalValue > 0 ? (totalAnnualDiv / totalValue) * 100 : 0;
  const cashRatio = totalValue > 0 ? (cashValue / totalValue) * 100 : 0;

  document.getElementById('kpi-total-value').textContent = formatYen(totalValue);
  document.getElementById('kpi-total-cost').textContent = `取得総額: ${formatYen(totalCost)}`;

  const plEl = document.getElementById('kpi-total-pl');
  plEl.textContent = `${totalPl >= 0 ? '+' : '-'}${formatYen(Math.abs(totalPl))}`;
  plEl.className = 'kpi-value ' + (totalPl >= 0 ? 'income-text' : 'expense-text');
  document.getElementById('kpi-total-pl-pct').textContent = `損益率: ${totalPl >= 0 ? '+' : '-'}${Math.abs(totalPlPct).toFixed(1)}%`;

  document.getElementById('kpi-annual-div').textContent = formatYen(totalAnnualDiv);
  document.getElementById('kpi-div-yield').textContent = `加重平均利回り: ${weightedYield.toFixed(2)}%`;

  document.getElementById('kpi-holdings-count').textContent = `${holdings.length}件`;
  document.getElementById('kpi-cash-ratio').textContent = `現金比率: ${cashRatio.toFixed(1)}%`;

  renderDonut('class-chart-area', classTotals, CLASS_COLORS, '総資産');
  renderDonut('account-chart-area', accountTotals, ACCOUNT_COLORS, '口座合計');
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
