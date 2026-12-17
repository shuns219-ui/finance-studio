// =========================================================================
// ASSET STUDIO — 資産状況・保有銘柄ダッシュボード (assets.js)
// =========================================================================

const STORAGE_KEYS = {
  HOLDINGS: 'asset_studio_holdings_v1',
  PASS_HASH: 'asset_studio_pass_hash_v1',
  UNLOCKED: 'asset_studio_unlocked_v1',
  FX_RATE: 'asset_studio_fx_rate_v1',
  PRIVACY: 'asset_studio_privacy_v1',
  SAMPLE: 'asset_studio_sample_v1',
  THEME: 'theme'
};

const SAMPLE_HOLDINGS = [
  {
    id: 'sample-1',
    name: '積水ハウス (1928)',
    assetClass: '日本株',
    account: '新NISA（成長投資枠）',
    currency: 'JPY',
    qty: 100,
    cost: 3100,
    price: 3550,
    divYield: 3.8
  },
  {
    id: 'sample-2',
    name: 'JT [日本たばこ産業] (2914)',
    assetClass: '日本株',
    account: '特定口座',
    currency: 'JPY',
    qty: 200,
    cost: 3850,
    price: 4200,
    divYield: 4.6
  },
  {
    id: 'sample-3',
    name: 'バンガード・米国高配当株式 ETF (VYM)',
    assetClass: 'ETF',
    account: '新NISA（成長投資枠）',
    currency: 'USD',
    qty: 15,
    cost: 118,
    price: 127,
    divYield: 2.9
  },
  {
    id: 'sample-4',
    name: 'MAXIS 全世界株式(オルカン) ETF (2559)',
    assetClass: 'ETF',
    account: '新NISA（つみたて）',
    currency: 'JPY',
    qty: 10,
    cost: 18500,
    price: 21000,
    divYield: 1.6
  },
  {
    id: 'sample-5',
    name: '普通預金・待機資金',
    assetClass: '現金・預金',
    account: '銀行・現金',
    currency: 'JPY',
    qty: 1,
    cost: 350000,
    price: 350000,
    divYield: 0.2
  }
];

const CLASS_COLORS = {
  '投資信託': '#6366f1',
  '日本株': '#10b981',
  '米国株': '#0ea5e9',
  'ETF': '#f59e0b',
  '現金・預金': '#8b5cf6',
  'その他': '#64748b'
};

// アプリ状態
let stockDictionary = {};
let holdings = [];
let usdJpyRate = 150.0;
let isPrivacyMode = false;
let isSampleMode = false;
let currentClassFilter = 'all';
let editingId = null;

// =========================================================================
// ユーティリティ
// =========================================================================
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatMoney(jpyValue, withSign = false) {
  if (isPrivacyMode) return '••••••';
  const num = Number(jpyValue) || 0;
  const rounded = Math.round(num);
  const absFormatted = Math.abs(rounded).toLocaleString('ja-JP');
  if (withSign) {
    if (rounded > 0) return `+¥${absFormatted}`;
    if (rounded < 0) return `-¥${absFormatted}`;
  }
  return rounded < 0 ? `-¥${absFormatted}` : `¥${absFormatted}`;
}

function formatUnitPrice(val, currency) {
  if (isPrivacyMode) return '••••';
  const num = Number(val) || 0;
  if (currency === 'USD') {
    return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `¥${num.toLocaleString('ja-JP')}`;
}

function toJpy(amount, currency) {
  const num = Number(amount) || 0;
  return currency === 'USD' ? num * usdJpyRate : num;
}

async function sha256Hex(text) {
  if (window.crypto && window.crypto.subtle) {
    const buf = new TextEncoder().encode(String(text));
    const hashBuf = await window.crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // フォールバック（非HTTPS環境など）
  let hash = 0;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    hash = (hash << 5) - hash + s.charCodeAt(i);
    hash |= 0;
  }
  return `fb_${Math.abs(hash)}`;
}

// =========================================================================
// パスコードロック制御
// =========================================================================
function getStoredPassHash() {
  try {
    return localStorage.getItem(STORAGE_KEYS.PASS_HASH) || '';
  } catch (e) {
    return '';
  }
}

function setStoredPassHash(hash) {
  try {
    if (hash) {
      localStorage.setItem(STORAGE_KEYS.PASS_HASH, hash);
    } else {
      localStorage.removeItem(STORAGE_KEYS.PASS_HASH);
    }
  } catch (e) {}
}

function setSessionUnlocked(flag) {
  try {
    if (flag) {
      sessionStorage.setItem(STORAGE_KEYS.UNLOCKED, '1');
    } else {
      sessionStorage.removeItem(STORAGE_KEYS.UNLOCKED);
    }
  } catch (e) {}
}

function isSessionUnlocked() {
  try {
    return sessionStorage.getItem(STORAGE_KEYS.UNLOCKED) === '1';
  } catch (e) {
    return false;
  }
}

function showAppScreen() {
  const lockEl = document.getElementById('lock-screen');
  const appEl = document.getElementById('asset-app');
  if (lockEl) lockEl.classList.add('hidden');
  if (appEl) appEl.classList.remove('hidden');
  renderAssets();
}

function showLockScreen(message = '') {
  const lockEl = document.getElementById('lock-screen');
  const appEl = document.getElementById('asset-app');
  const titleEl = document.getElementById('lock-title');
  const subEl = document.getElementById('lock-sub');
  const btnEl = document.getElementById('lock-submit-btn');
  const inputEl = document.getElementById('lock-input');
  const errEl = document.getElementById('lock-error');

  if (appEl) appEl.classList.add('hidden');
  if (lockEl) lockEl.classList.remove('hidden');

  const hasPass = Boolean(getStoredPassHash());
  if (!hasPass) {
    if (titleEl) titleEl.textContent = '初回パスコードを設定';
    if (subEl) {
      subEl.innerHTML = 'まだパスコードが未設定です。<br>これから使うパスコードを入力してロックを解除してください。';
    }
    if (btnEl) btnEl.textContent = '設定して解除';
  } else {
    if (titleEl) titleEl.textContent = '資産ページはロックされています';
    if (subEl) {
      subEl.innerHTML = '設定したパスコードを入力してロックを解除してください。<br>（※静的サイト用の簡易ロックです）';
    }
    if (btnEl) btnEl.textContent = 'ロック解除';
  }

  if (errEl) errEl.textContent = message;
  if (inputEl) {
    inputEl.value = '';
    setTimeout(() => inputEl.focus(), 50);
  }
}

async function handleUnlock(event) {
  if (event) event.preventDefault();
  const inputEl = document.getElementById('lock-input');
  const errEl = document.getElementById('lock-error');
  const rawPass = inputEl ? inputEl.value : '';

  if (!rawPass) {
    if (errEl) errEl.textContent = 'パスコードを入力してください。';
    return;
  }

  const inputHash = await sha256Hex(rawPass);
  const storedHash = getStoredPassHash();

  // 初回未設定時は入力された値をパスコードとして登録して解除
  if (!storedHash) {
    setStoredPassHash(inputHash);
    setSessionUnlocked(true);
    if (errEl) errEl.textContent = '';
    showAppScreen();
    return;
  }

  if (inputHash === storedHash) {
    setSessionUnlocked(true);
    if (errEl) errEl.textContent = '';
    showAppScreen();
  } else {
    if (errEl) errEl.textContent = 'パスコードが一致しません。';
    if (inputEl) {
      inputEl.select();
    }
  }
}

function lockNow() {
  setSessionUnlocked(false);
  showLockScreen('');
}

async function updatePasscode() {
  const inputEl = document.getElementById('new-passcode');
  const nextPass = inputEl ? inputEl.value.trim() : '';
  if (!nextPass) {
    alert('新しいパスコードを入力してください。');
    return;
  }
  const hash = await sha256Hex(nextPass);
  setStoredPassHash(hash);
  setSessionUnlocked(true);
  if (inputEl) inputEl.value = '';
  alert('パスコードを更新しました。');
}

// =========================================================================
// stocks.json 辞書連携（グローバルスコープ）
// =========================================================================
async function loadStocksDictionary() {
  const statusEl = document.getElementById('stock-lookup-status');
  if (statusEl) {
    statusEl.textContent = 'stocks.json 読込中...';
    statusEl.style.color = '';
  }

  try {
    const res = await fetch('./stocks.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    stockDictionary = await res.json();

    const count = Object.keys(stockDictionary).length;
    if (statusEl) {
      statusEl.textContent = `stocks.json 連携中（${count}銘柄）`;
      statusEl.style.color = '#10b981';
    }
  } catch (err) {
    console.error('stocks.json の読み込みに失敗しました:', err);
    if (statusEl) {
      statusEl.textContent = 'stocks.json 未読込（ローカルサーバーまたはGitHub Pagesから開いてください）';
      statusEl.style.color = '#ef4444';
    }
  }
}

function handleStockCodeInput(rawValue) {
  const code = String(rawValue || '').trim().toUpperCase();
  const statusEl = document.getElementById('stock-lookup-status');

  if (!code) {
    const count = Object.keys(stockDictionary).length;
    if (statusEl && count > 0) {
      statusEl.textContent = `stocks.json 連携中（${count}銘柄）`;
      statusEl.style.color = '#10b981';
    }
    return;
  }

  const item = stockDictionary[code];
  if (!item) {
    if (statusEl) {
      statusEl.textContent = `「${code}」は辞書に未登録です（そのまま銘柄名として使えます）`;
      statusEl.style.color = '#94a3b8';
    }
    return;
  }

  const nameEl = document.getElementById('h-name');
  const classEl = document.getElementById('h-class');
  const currEl = document.getElementById('h-currency');
  const priceEl = document.getElementById('h-price');
  const yieldEl = document.getElementById('h-yield');

  if (nameEl && item.name) nameEl.value = item.name;
  if (classEl && item.assetClass) classEl.value = item.assetClass;
  if (currEl && item.currency) currEl.value = item.currency;
  if (priceEl && item.price !== undefined && item.price !== null) priceEl.value = item.price;
  if (yieldEl && item.divYield !== undefined && item.divYield !== null) yieldEl.value = item.divYield;

  if (statusEl) {
    statusEl.textContent = `✓ ${item.name} を自動入力しました`;
    statusEl.style.color = '#10b981';
  }
}

// =========================================================================
// データ永続化・設定・UI操作
// =========================================================================
function loadHoldingsFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.HOLDINGS);
    holdings = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(holdings)) holdings = [];
  } catch (e) {
    holdings = [];
  }
}

function saveHoldingsToStorage() {
  if (isSampleMode) return;
  try {
    localStorage.setItem(STORAGE_KEYS.HOLDINGS, JSON.stringify(holdings));
  } catch (e) {}
}

function getActiveHoldings() {
  return isSampleMode ? SAMPLE_HOLDINGS : holdings;
}

function saveFxRate() {
  const input = document.getElementById('usd-jpy-rate');
  const val = parseFloat(input ? input.value : '150');
  if (!Number.isFinite(val) || val <= 0) return;
  usdJpyRate = val;
  try {
    localStorage.setItem(STORAGE_KEYS.FX_RATE, String(usdJpyRate));
  } catch (e) {}
  renderAssets();
}

function togglePrivacyMode() {
  isPrivacyMode = !isPrivacyMode;
  try {
    localStorage.setItem(STORAGE_KEYS.PRIVACY, isPrivacyMode ? '1' : '0');
  } catch (e) {}
  updatePrivacyButton();
  renderAssets();
}

function updatePrivacyButton() {
  const btn = document.getElementById('privacy-btn');
  if (!btn) return;
  btn.textContent = isPrivacyMode ? '🙈 金額非表示中' : '👁 金額表示';
}

function toggleAssetDrawer() {
  const drawer = document.getElementById('asset-tools-drawer');
  if (drawer) drawer.classList.toggle('open');
}

function toggleAddForm(forceOpen = null) {
  const card = document.getElementById('add-holding-card');
  if (!card) return;
  const shouldOpen = forceOpen !== null ? forceOpen : card.classList.contains('hidden');
  card.classList.toggle('hidden', !shouldOpen);
  if (shouldOpen) {
    const nameInput = document.getElementById('h-name');
    if (nameInput) setTimeout(() => nameInput.focus(), 50);
  } else {
    editingId = null;
    const form = document.getElementById('holding-form');
    if (form) form.reset();
    const submitBtn = form ? form.querySelector('button[type="submit"]') : null;
    if (submitBtn) submitBtn.textContent = '＋ 追加';
  }
}

function addHolding(event) {
  event.preventDefault();
  const name = (document.getElementById('h-name')?.value || '').trim();
  const assetClass = document.getElementById('h-class')?.value || '日本株';
  const account = document.getElementById('h-account')?.value || '特定口座';
  const currency = document.getElementById('h-currency')?.value || 'JPY';
  const qty = parseFloat(document.getElementById('h-qty')?.value || '0');
  const cost = parseFloat(document.getElementById('h-cost')?.value || '0');
  const price = parseFloat(document.getElementById('h-price')?.value || '0');
  const divYield = parseFloat(document.getElementById('h-yield')?.value || '0');

  if (!name || !Number.isFinite(qty) || qty < 0) return;

  if (isSampleMode) {
    alert('サンプル表示中は編集できません。設定から「サンプル表示」をオフにしてください。');
    return;
  }

  if (editingId) {
    holdings = holdings.map((h) =>
      h.id === editingId
        ? { ...h, name, assetClass, account, currency, qty, cost, price, divYield }
        : h
    );
    editingId = null;
  } else {
    holdings.unshift({
      id: `h-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      assetClass,
      account,
      currency,
      qty,
      cost,
      price,
      divYield
    });
  }

  saveHoldingsToStorage();
  const form = document.getElementById('holding-form');
  if (form) form.reset();
  const submitBtn = form ? form.querySelector('button[type="submit"]') : null;
  if (submitBtn) submitBtn.textContent = '＋ 追加';
  toggleAddForm(false);
  renderAssets();
}

function editHolding(id) {
  if (isSampleMode) {
    alert('サンプル表示中は編集できません。');
    return;
  }
  const target = holdings.find((h) => h.id === id);
  if (!target) return;

  editingId = id;
  toggleAddForm(true);

  document.getElementById('h-name').value = target.name;
  document.getElementById('h-class').value = target.assetClass;
  document.getElementById('h-account').value = target.account;
  document.getElementById('h-currency').value = target.currency;
  document.getElementById('h-qty').value = target.qty;
  document.getElementById('h-cost').value = target.cost;
  document.getElementById('h-price').value = target.price;
  document.getElementById('h-yield').value = target.divYield;

  const submitBtn = document.querySelector('#holding-form button[type="submit"]');
  if (submitBtn) submitBtn.textContent = '✓ 更新';
}

function deleteHolding(id) {
  if (isSampleMode) {
    alert('サンプル表示中は削除できません。');
    return;
  }
  if (!confirm('この銘柄を削除しますか？')) return;
  holdings = holdings.filter((h) => h.id !== id);
  saveHoldingsToStorage();
  renderAssets();
}

function switchAssetTab(tabName, btnEl) {
  document.querySelectorAll('.seg-tab').forEach((t) => t.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');

  document.querySelectorAll('.asset-view').forEach((v) => v.classList.remove('active'));
  const targetView = document.getElementById(`view-${tabName}`);
  if (targetView) targetView.classList.add('active');
}

function setClassFilter(cls, btnEl) {
  currentClassFilter = cls;
  document.querySelectorAll('#class-filter-chips .chip-btn').forEach((b) => {
    b.classList.toggle('active', b === btnEl);
  });
  renderAssets();
}

function toggleSampleMode(checked) {
  isSampleMode = Boolean(checked);
  try {
    localStorage.setItem(STORAGE_KEYS.SAMPLE, isSampleMode ? '1' : '0');
  } catch (e) {}
  renderAssets();
}

// =========================================================================
// 集計・描画
// =========================================================================
function renderAssets() {
  const fxBadge = document.getElementById('fx-badge');
  if (fxBadge) fxBadge.textContent = `1 USD = ¥${usdJpyRate.toFixed(1)}`;

  const list = getActiveHoldings();
  const enriched = list.map((h) => {
    const qty = Number(h.qty) || 0;
    const costUnit = Number(h.cost) || 0;
    const priceUnit = Number(h.price) || 0;
    const divYield = Number(h.divYield) || 0;

    const costJpy = toJpy(qty * costUnit, h.currency);
    const valueJpy = toJpy(qty * priceUnit, h.currency);
    const plJpy = valueJpy - costJpy;
    const plPct = costJpy > 0 ? (plJpy / costJpy) * 100 : 0;
    const annualDivJpy = valueJpy * (divYield / 100);

    return {
      ...h,
      qty,
      costUnit,
      priceUnit,
      divYield,
      costJpy,
      valueJpy,
      plJpy,
      plPct,
      annualDivJpy
    };
  });

  const totalValue = enriched.reduce((sum, x) => sum + x.valueJpy, 0);
  const totalCost = enriched.reduce((sum, x) => sum + x.costJpy, 0);
  const totalPl = totalValue - totalCost;
  const totalPlPct = totalCost > 0 ? (totalPl / totalCost) * 100 : 0;
  const totalAnnualDiv = enriched.reduce((sum, x) => sum + x.annualDivJpy, 0);
  const avgYield = totalValue > 0 ? (totalAnnualDiv / totalValue) * 100 : 0;
  const cashValue = enriched
    .filter((x) => x.assetClass === '現金・預金')
    .reduce((sum, x) => sum + x.valueJpy, 0);
  const cashRatio = totalValue > 0 ? (cashValue / totalValue) * 100 : 0;

  // ヒーローサマリー更新
  const totalValEl = document.getElementById('kpi-total-value');
  const plEl = document.getElementById('kpi-total-pl');
  const plPctEl = document.getElementById('kpi-total-pl-pct');
  const costEl = document.getElementById('kpi-total-cost');
  const annDivEl = document.getElementById('kpi-annual-div');
  const divYieldEl = document.getElementById('kpi-div-yield');
  const monDivEl = document.getElementById('kpi-monthly-div');
  const cashRatioEl = document.getElementById('kpi-cash-ratio');
  const countEl = document.getElementById('kpi-holdings-count');

  if (totalValEl) totalValEl.textContent = formatMoney(totalValue);
  if (plEl) {
    plEl.textContent = formatMoney(totalPl, true);
    plEl.style.color = totalPl >= 0 ? 'var(--income)' : 'var(--expense)';
  }
  if (plPctEl) {
    if (isPrivacyMode) {
      plPctEl.textContent = '•••%';
    } else {
      const sign = totalPlPct >= 0 ? '+' : '';
      plPctEl.textContent = `${sign}${totalPlPct.toFixed(2)}%`;
    }
    plPctEl.className = `pl-pill ${totalPl >= 0 ? 'up' : 'down'}`;
  }
  if (costEl) costEl.textContent = formatMoney(totalCost);
  if (annDivEl) annDivEl.textContent = formatMoney(totalAnnualDiv);
  if (divYieldEl) divYieldEl.textContent = isPrivacyMode ? '利回り ••%' : `利回り ${avgYield.toFixed(2)}%`;
  if (monDivEl) monDivEl.textContent = formatMoney(totalAnnualDiv / 12);
  if (cashRatioEl) cashRatioEl.textContent = isPrivacyMode ? '••%' : `${cashRatio.toFixed(1)}%`;
  if (countEl) countEl.textContent = `保有 ${enriched.length}件`;

  renderRatioBar(enriched, totalValue);
  renderHoldingsList(enriched, totalValue);
  renderBreakdownCharts(enriched, totalValue);
  renderDividendTab(enriched, totalAnnualDiv);
}

function renderRatioBar(enriched, totalValue) {
  const barEl = document.getElementById('hero-ratio-bar');
  const legendEl = document.getElementById('hero-ratio-legend');
  if (!barEl || !legendEl) return;

  if (totalValue <= 0 || enriched.length === 0) {
    barEl.innerHTML = '';
    legendEl.innerHTML = '<span>データがありません</span>';
    return;
  }

  const byClass = {};
  for (const item of enriched) {
    byClass[item.assetClass] = (byClass[item.assetClass] || 0) + Math.max(0, item.valueJpy);
  }

  const entries = Object.entries(byClass).sort((a, b) => b[1] - a[1]);
  barEl.innerHTML = entries
    .map(([cls, val]) => {
      const pct = (val / totalValue) * 100;
      const color = CLASS_COLORS[cls] || '#64748b';
      return `<div class="ratio-bar-seg" style="width:${pct.toFixed(2)}%;background:${color}" title="${escapeHtml(cls)}: ${pct.toFixed(1)}%"></div>`;
    })
    .join('');

  legendEl.innerHTML = entries
    .map(([cls, val]) => {
      const pct = isPrivacyMode ? '••' : ((val / totalValue) * 100).toFixed(1);
      const color = CLASS_COLORS[cls] || '#64748b';
      return `<span class="ratio-legend-item"><span style="width:9px;height:9px;border-radius:50%;background:${color};display:inline-block"></span>${escapeHtml(cls)} ${pct}%</span>`;
    })
    .join('');
}

function renderHoldingsList(enriched, totalValue) {
  const listEl = document.getElementById('holdings-card-list');
  const emptyEl = document.getElementById('holdings-empty');
  const sortMode = document.getElementById('sort-holdings')?.value || 'value_desc';
  if (!listEl || !emptyEl) return;

  let filtered = enriched.filter((item) =>
    currentClassFilter === 'all' ? true : item.assetClass === currentClassFilter
  );

  filtered.sort((a, b) => {
    switch (sortMode) {
      case 'pl_desc':
        return b.plJpy - a.plJpy;
      case 'yield_desc':
        return b.divYield - a.divYield;
      case 'name_asc':
        return a.name.localeCompare(b.name, 'ja');
      case 'value_desc':
      default:
        return b.valueJpy - a.valueJpy;
    }
  });

  if (filtered.length === 0) {
    listEl.innerHTML = '';
    emptyEl.classList.remove('hidden');
    return;
  }

  emptyEl.classList.add('hidden');
  listEl.innerHTML = filtered
    .map((item) => {
      const weightPct = totalValue > 0 ? ((item.valueJpy / totalValue) * 100).toFixed(1) : '0.0';
      const plColor = item.plJpy >= 0 ? 'var(--income)' : 'var(--expense)';
      const plSign = item.plPct >= 0 ? '+' : '';
      const qtyText = isPrivacyMode ? '••株' : `${item.qty.toLocaleString('ja-JP')}`;
      const yieldText = `${item.divYield.toFixed(2)}%`;

      return `
        <div class="holding-row-card">
          <div class="holding-main">
            <div class="holding-name-line">
              <span class="holding-ticker">${escapeHtml(item.name)}</span>
              <span class="holding-tag">${escapeHtml(item.assetClass)}</span>
              <span class="holding-tag">${escapeHtml(item.account)}</span>
              <span class="holding-tag">${escapeHtml(item.currency)}</span>
            </div>
            <div class="holding-meta">
              保有 ${qtyText} ／ 取得 ${formatUnitPrice(item.costUnit, item.currency)} ／ 配当 ${yieldText}
            </div>
          </div>

          <div class="holding-col-right holding-price-col">
            <div class="holding-val">${formatUnitPrice(item.priceUnit, item.currency)}</div>
            <div class="holding-sub">現在単価（構成比 ${isPrivacyMode ? '••' : weightPct}%）</div>
          </div>

          <div class="holding-col-right">
            <div class="holding-val">${formatMoney(item.valueJpy)}</div>
            <div class="holding-sub" style="color:${plColor};font-weight:700">
              ${formatMoney(item.plJpy, true)} (${isPrivacyMode ? '••' : `${plSign}${item.plPct.toFixed(2)}` }%)
            </div>
          </div>

          <div class="holding-actions">
            <button type="button" class="btn-pill" style="padding:5px 9px;font-size:0.74rem" onclick="editHolding('${escapeHtml(item.id)}')">編集</button>
            <button type="button" class="btn-pill" style="padding:5px 9px;font-size:0.74rem;color:var(--expense)" onclick="deleteHolding('${escapeHtml(item.id)}')">削除</button>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderBreakdownCharts(enriched, totalValue) {
  const classArea = document.getElementById('class-chart-area');
  const accArea = document.getElementById('account-chart-area');

  const renderGroup = (container, selectorFn, palette) => {
    if (!container) return;
    if (totalValue <= 0 || enriched.length === 0) {
      container.innerHTML = '<div class="empty">表示するデータがありません</div>';
      return;
    }
    const map = {};
    for (const item of enriched) {
      const k = selectorFn(item);
      map[k] = (map[k] || 0) + Math.max(0, item.valueJpy);
    }
    const rows = Object.entries(map).sort((a, b) => b[1] - a[1]);
    container.innerHTML = rows
      .map(([label, val], idx) => {
        const pct = ((val / totalValue) * 100).toFixed(1);
        const color = palette[label] || ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899'][idx % 5];
        return `
          <div style="margin-bottom:12px">
            <div style="display:flex;justify-content:space-between;font-size:0.8rem;font-weight:700;margin-bottom:4px">
              <span>${escapeHtml(label)}</span>
              <span>${formatMoney(val)}（${isPrivacyMode ? '••' : pct}%）</span>
            </div>
            <div style="height:10px;background:var(--card-subtle);border-radius:999px;overflow:hidden">
              <div style="width:${pct}%;height:100%;background:${color};border-radius:999px"></div>
            </div>
          </div>
        `;
      })
      .join('');
  };

  renderGroup(classArea, (x) => x.assetClass, CLASS_COLORS);
  renderGroup(accArea, (x) => x.account, {});
}

function renderDividendTab(enriched, totalAnnualDiv) {
  const listEl = document.getElementById('dividend-list');
  const badgeEl = document.getElementById('div-total-badge');
  if (badgeEl) badgeEl.textContent = `合計 ${formatMoney(totalAnnualDiv)} / 年`;
  if (!listEl) return;

  const divItems = enriched
    .filter((x) => x.annualDivJpy > 0)
    .sort((a, b) => b.annualDivJpy - a.annualDivJpy);

  if (divItems.length === 0) {
    listEl.innerHTML = '<div class="empty">配当見込みのある銘柄がまだありません</div>';
    return;
  }

  listEl.innerHTML = divItems
    .map(
      (item) => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 4px;border-bottom:1px solid var(--border);font-size:0.84rem">
        <div>
          <div style="font-weight:700">${escapeHtml(item.name)}</div>
          <div style="font-size:0.74rem;color:var(--muted)">${escapeHtml(item.account)} ／ 利回り ${item.divYield.toFixed(2)}%</div>
        </div>
        <div style="text-align:right;font-weight:800;color:var(--income)">
          ${formatMoney(item.annualDivJpy)} / 年
          <div style="font-size:0.72rem;color:var(--muted);font-weight:600">月換算 ${formatMoney(item.annualDivJpy / 12)}</div>
        </div>
      </div>
    `
    )
    .join('');
}

// =========================================================================
// バックアップ（CSV / JSON）
// =========================================================================
function exportAssetsCSV() {
  const list = getActiveHoldings();
  const header = ['銘柄名', '資産クラス', '口座区分', '通貨', '保有数', '取得単価', '現在単価', '配当利回り(%)'];
  const rows = list.map((h) => [
    h.name,
    h.assetClass,
    h.account,
    h.currency,
    h.qty,
    h.cost,
    h.price,
    h.divYield
  ]);
  const csv = [header, ...rows]
    .map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');

  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `asset-studio-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function exportAssetsJSON() {
  const payload = {
    exportedAt: new Date().toISOString(),
    usdJpyRate,
    holdings
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `asset-studio-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importAssetsJSON(event) {
  const file = event?.target?.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      const importedHoldings = Array.isArray(parsed) ? parsed : parsed.holdings;
      if (!Array.isArray(importedHoldings)) throw new Error('Invalid format');

      holdings = importedHoldings;
      if (parsed && typeof parsed.usdJpyRate === 'number' && parsed.usdJpyRate > 0) {
        usdJpyRate = parsed.usdJpyRate;
        localStorage.setItem(STORAGE_KEYS.FX_RATE, String(usdJpyRate));
        const fxInput = document.getElementById('usd-jpy-rate');
        if (fxInput) fxInput.value = String(usdJpyRate);
      }

      isSampleMode = false;
      const sampleToggle = document.getElementById('sample-toggle');
      if (sampleToggle) sampleToggle.checked = false;

      saveHoldingsToStorage();
      renderAssets();
      alert('JSONデータを復元しました。');
    } catch (err) {
      alert('JSONファイルの読み込みに失敗しました。');
    } finally {
      event.target.value = '';
    }
  };
  reader.readAsText(file);
}

// =========================================================================
// テーマ切り替え（独立した関数）
// =========================================================================
function toggleTheme() {
  const html = document.documentElement;
  const current = html.getAttribute('data-theme') || 'dark';
  const next = current === 'dark' ? 'light' : 'dark';
  html.setAttribute('data-theme', next);
  updateThemeButton(next);
  try {
    localStorage.setItem(STORAGE_KEYS.THEME, next);
  } catch (e) {}
}

function updateThemeButton(theme) {
  const btn = document.getElementById('theme-btn');
  if (!btn) return;
  btn.textContent = theme === 'light' ? '☀️ ライト' : '🌙 ダーク';
}

// =========================================================================
// 初期化処理
// =========================================================================
document.addEventListener('DOMContentLoaded', () => {
  // テーマ復元
  let savedTheme = 'dark';
  try {
    savedTheme = localStorage.getItem(STORAGE_KEYS.THEME) || 'dark';
  } catch (e) {}
  document.documentElement.setAttribute('data-theme', savedTheme);
  updateThemeButton(savedTheme);

  // 為替レート・プライバシー・サンプル状態復元
  try {
    const savedFx = parseFloat(localStorage.getItem(STORAGE_KEYS.FX_RATE) || '');
    if (Number.isFinite(savedFx) && savedFx > 0) {
      usdJpyRate = savedFx;
    }
    isPrivacyMode = localStorage.getItem(STORAGE_KEYS.PRIVACY) === '1';
    isSampleMode = localStorage.getItem(STORAGE_KEYS.SAMPLE) === '1';
  } catch (e) {}

  const fxInput = document.getElementById('usd-jpy-rate');
  if (fxInput) fxInput.value = String(usdJpyRate);

  const sampleToggle = document.getElementById('sample-toggle');
  if (sampleToggle) sampleToggle.checked = isSampleMode;

  updatePrivacyButton();
  loadHoldingsFromStorage();
  loadStocksDictionary();

  // ロック状態チェック
  if (isSessionUnlocked()) {
    showAppScreen();
  } else {
    showLockScreen('');
  }
});
