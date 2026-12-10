const STORAGE_KEY = 'personal_budget_dashboard_v4';
const BUDGET_KEY = 'personal_budget_targets_v4';
const THEME_KEY = 'personal_budget_theme_v4';
const CAT_KEY = 'personal_budget_categories_v4';
const CARD_RULE_KEY = 'personal_budget_card_rule_v4';
const FIXED_KEY = 'personal_budget_fixed_costs_v4';
const SB_CONFIG_KEY = 'personal_budget_supabase_v4';

// ここに自分の Project URL と Publishable key を入れておくと、新端末での入力を省略できます
const DEFAULT_SB_CONFIG = {
  url: '',
  key: '',
  roomKey: ''
};

const DEFAULT_CATEGORIES = [
  { name: '食費', color: '#ef4444' },
  { name: '日用品', color: '#f59e0b' },
  { name: '交通費', color: '#10b981' },
  { name: '趣味・娯楽', color: '#8b5cf6' },
  { name: '固定費', color: '#3b82f6' },
  { name: '給与・副収入', color: '#14b8a6' },
  { name: 'その他', color: '#64748b' }
];

let transactions = JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
let monthlyBudgets = JSON.parse(localStorage.getItem(BUDGET_KEY)) || {};
let categories = JSON.parse(localStorage.getItem(CAT_KEY)) || DEFAULT_CATEGORIES;
let cardRule = JSON.parse(localStorage.getItem(CARD_RULE_KEY)) || {
  closingDay: 'end',
  payMonthOffset: 1,
  payDay: '27'
};
let fixedCosts = JSON.parse(localStorage.getItem(FIXED_KEY)) || [];
let currentTheme = localStorage.getItem(THEME_KEY) || 'light';

const savedSb = JSON.parse(localStorage.getItem(SB_CONFIG_KEY)) || {};
const urlParams = new URLSearchParams(window.location.search);
const roomFromUrl = (urlParams.get('room') || '').trim();

let sbConfig = {
  url: (savedSb.url || DEFAULT_SB_CONFIG.url || '').trim(),
  key: (savedSb.key || DEFAULT_SB_CONFIG.key || '').trim(),
  roomKey: (roomFromUrl || savedSb.roomKey || DEFAULT_SB_CONFIG.roomKey || '').trim()
};

if (roomFromUrl) {
  localStorage.setItem(SB_CONFIG_KEY, JSON.stringify(sbConfig));
}

let isApplyingRemoteState = false;
let syncDebounceTimer = null;

const todayObj = new Date();
let viewYear = todayObj.getFullYear();
let viewMonth = todayObj.getMonth() + 1;
let selectedDateStr = null;

function setSyncStatus(text) {
  const el = document.getElementById('sb-sync-status');
  if (el) el.textContent = text;
}

function initSupabaseUI() {
  const urlEl = document.getElementById('sb-url');
  const keyEl = document.getElementById('sb-key');
  const roomEl = document.getElementById('sb-room');
  if (urlEl) urlEl.value = sbConfig.url || '';
  if (keyEl) keyEl.value = sbConfig.key || '';
  if (roomEl) roomEl.value = sbConfig.roomKey || '';

  if (sbConfig.url && sbConfig.key && sbConfig.roomKey) {
    setSyncStatus(`オートセーブ有効（ルーム: ${sbConfig.roomKey}）`);
  } else if (!sbConfig.url || !sbConfig.key) {
    setSyncStatus('URL / Key 未設定（「接続URL / APIキーを上書きする」または app.js に設定してください）');
  } else {
    setSyncStatus('同期ルームIDを入力してください');
  }
}

function buildStatePayload() {
  return {
    transactions,
    monthlyBudgets,
    categories,
    cardRule,
    fixedCosts
  };
}

function applyStatePayload(parsed) {
  if (!parsed || !Array.isArray(parsed.transactions)) return false;
  isApplyingRemoteState = true;
  try {
    transactions = parsed.transactions;
    monthlyBudgets = parsed.monthlyBudgets || {};
    if (Array.isArray(parsed.categories) && parsed.categories.length > 0) {
      categories = parsed.categories;
      localStorage.setItem(CAT_KEY, JSON.stringify(categories));
    }
    if (parsed.cardRule) {
      cardRule = parsed.cardRule;
      localStorage.setItem(CARD_RULE_KEY, JSON.stringify(cardRule));
      initCardRuleUI();
    }
    if (Array.isArray(parsed.fixedCosts)) {
      fixedCosts = parsed.fixedCosts;
      localStorage.setItem(FIXED_KEY, JSON.stringify(fixedCosts));
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
    localStorage.setItem(BUDGET_KEY, JSON.stringify(monthlyBudgets));
    renderCategoryOptions();
    render();
    return true;
  } finally {
    isApplyingRemoteState = false;
  }
}

function scheduleAutoSave() {
  if (isApplyingRemoteState) return;
  if (!sbConfig.url || !sbConfig.key || !sbConfig.roomKey) return;
  setSyncStatus('オートセーブ予約中...');
  clearTimeout(syncDebounceTimer);
  syncDebounceTimer = setTimeout(() => {
    pushToSupabase(false);
  }, 500);
}

async function pushToSupabase(showAlert = false) {
  if (isApplyingRemoteState) return;
  if (!sbConfig.url || !sbConfig.key || !sbConfig.roomKey) {
    if (showAlert) alert('URL・APIキー・同期ルームIDを設定してください');
    return;
  }

  const endpoint = `${sbConfig.url.replace(/\/+$/, '')}/rest/v1/finance_states?on_conflict=room_key`;
  setSyncStatus('クラウドへ自動保存中...');

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': sbConfig.key,
        'Authorization': `Bearer ${sbConfig.key}`,
        'Prefer': 'resolution=merge-duplicates,return=minimal'
      },
      body: JSON.stringify([{
        room_key: sbConfig.roomKey,
        payload: buildStatePayload(),
        updated_at: new Date().toISOString()
      }])
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const nowTime = new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
    setSyncStatus(`オートセーブ完了（${nowTime} / ルーム: ${sbConfig.roomKey}）`);
    if (showAlert) alert('クラウドへ保存しました');
  } catch (err) {
    console.error(err);
    setSyncStatus('クラウド送信エラー（ローカル保存済み）');
    if (showAlert) alert('クラウド送信に失敗しました');
  }
}

async function pullFromSupabase(showAlert = false) {
  if (!sbConfig.url || !sbConfig.key || !sbConfig.roomKey) {
    if (showAlert) alert('URL・APIキー・同期ルームIDを設定してください');
    return;
  }

  const encodedRoom = encodeURIComponent(sbConfig.roomKey);
  const endpoint = `${sbConfig.url.replace(/\/+$/, '')}/rest/v1/finance_states?room_key=eq.${encodedRoom}&select=payload,updated_at`;
  setSyncStatus('クラウドから同期中...');

  try {
    const res = await fetch(endpoint, {
      headers: {
        'apikey': sbConfig.key,
        'Authorization': `Bearer ${sbConfig.key}`
      }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows = await res.json();

    if (Array.isArray(rows) && rows.length > 0 && rows[0].payload) {
      applyStatePayload(rows[0].payload);
      const t = rows[0].updated_at ? new Date(rows[0].updated_at).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }) : '最新';
      setSyncStatus(`同期済み（更新 ${t} / ルーム: ${sbConfig.roomKey}）`);
      if (showAlert) alert('クラウドの最新データを反映しました');
    } else {
      setSyncStatus(`ルーム未作成（データ追加で自動作成: ${sbConfig.roomKey}）`);
      if (showAlert) alert('クラウドにまだデータがありません。明細を追加すると自動保存されます。');
    }
  } catch (err) {
    console.error(err);
    setSyncStatus('クラウド取得エラー');
    if (showAlert) alert('クラウドからの取得に失敗しました');
  }
}

async function saveSupabaseConfigAndSync() {
  const urlVal = (document.getElementById('sb-url')?.value || '').trim() || DEFAULT_SB_CONFIG.url;
  const keyVal = (document.getElementById('sb-key')?.value || '').trim() || DEFAULT_SB_CONFIG.key;
  const roomVal = (document.getElementById('sb-room')?.value || '').trim();

  sbConfig = {
    url: urlVal.trim(),
    key: keyVal.trim(),
    roomKey: roomVal
  };
  localStorage.setItem(SB_CONFIG_KEY, JSON.stringify(sbConfig));
  initSupabaseUI();
  await pullFromSupabase(true);
}

function toggleToolsDrawer() {
  const box = document.getElementById('tools-drawer');
  const btn = document.getElementById('tools-toggle-btn');
  const isOpen = box.classList.toggle('active');
  btn.classList.toggle('active', isOpen);
}

function switchToolTab(tabName, btnEl) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
  btnEl.classList.add('active');
  document.getElementById('tab-' + tabName).classList.add('active');
}

function getCategoryColor(catName) {
  const found = categories.find(c => c.name === catName);
  return found ? found.color : '#64748b';
}

function saveCategories() {
  localStorage.setItem(CAT_KEY, JSON.stringify(categories));
  scheduleAutoSave();
}

function renderCategoryOptions() {
  ['category', 'fixed-category'].forEach(id => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const prevVal = sel.value;
    sel.innerHTML = '';
    categories.forEach(cat => {
      const opt = document.createElement('option');
      opt.value = cat.name;
      opt.textContent = cat.name;
      sel.appendChild(opt);
    });
    if (categories.some(c => c.name === prevVal)) {
      sel.value = prevVal;
    } else if (id === 'fixed-category' && categories.some(c => c.name === '固定費')) {
      sel.value = '固定費';
    }
  });

  const chipsEl = document.getElementById('cat-chips');
  chipsEl.innerHTML = '';
  categories.forEach((cat, idx) => {
    const chip = document.createElement('div');
    chip.className = 'cat-chip';
    chip.innerHTML = `
      <input type="color" value="${cat.color}" title="${escapeHtml(cat.name)}の色を変更" onchange="updateCategoryColor(${idx}, this.value)">
      <span>${escapeHtml(cat.name)}</span>
    `;
    chipsEl.appendChild(chip);
  });
}

function addCategory() {
  const nameInput = document.getElementById('new-cat-name');
  const colorInput = document.getElementById('new-cat-color');
  const name = nameInput.value.trim();
  if (!name) return alert('カテゴリ名を入力してください');
  if (categories.some(c => c.name === name)) return alert('すでに同じカテゴリ名があります');

  categories.push({ name, color: colorInput.value });
  saveCategories();
  renderCategoryOptions();
  document.getElementById('category').value = name;
  nameInput.value = '';
  render();
}

function updateCategoryColor(idx, newColor) {
  if (!categories[idx]) return;
  categories[idx].color = newColor;
  saveCategories();
  render();
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  document.getElementById('theme-btn').textContent = theme === 'dark' ? '☀️ ライト' : '🌙 ダーク';
  localStorage.setItem(THEME_KEY, theme);
}

function toggleTheme() {
  currentTheme = currentTheme === 'dark' ? 'light' : 'dark';
  applyTheme(currentTheme);
}

function pad2(n) { return String(n).padStart(2, '0'); }
function toDateStr(y, m, d) { return `${y}-${pad2(m)}-${pad2(d)}`; }
function parseDateStr(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}
function getMonthKeyFromDateStr(str) {
  if (!str) return '';
  const [y, m] = str.split('-');
  return `${y}-${m}`;
}
function getMonthKey(y, m) { return `${y}-${pad2(m)}`; }
function formatYen(num) { return '¥' + Math.round(num).toLocaleString(); }

function calcCardDueDateByRule(txDateStr) {
  const base = txDateStr ? parseDateStr(txDateStr) : new Date();
  const y = base.getFullYear();
  const m = base.getMonth() + 1;
  const d = base.getDate();

  let cycleShift = 0;
  if (cardRule.closingDay !== 'end') {
    const closeD = parseInt(cardRule.closingDay, 10);
    if (d > closeD) cycleShift = 1;
  }

  const totalMonthAdd = cycleShift + parseInt(cardRule.payMonthOffset || 1, 10);
  const targetFirst = new Date(y, (m - 1) + totalMonthAdd, 1);
  const ty = targetFirst.getFullYear();
  const tm = targetFirst.getMonth() + 1;
  const lastDayOfTarget = new Date(ty, tm, 0).getDate();

  const payDay = cardRule.payDay === 'end'
    ? lastDayOfTarget
    : Math.min(parseInt(cardRule.payDay, 10) || 27, lastDayOfTarget);

  return toDateStr(ty, tm, payDay);
}

function initCardRuleUI() {
  document.getElementById('card-closing-day').value = cardRule.closingDay || 'end';
  document.getElementById('card-pay-month-offset').value = String(cardRule.payMonthOffset || 1);
  document.getElementById('card-pay-day').value = String(cardRule.payDay || '27');
}

function saveCardRule() {
  cardRule = {
    closingDay: document.getElementById('card-closing-day').value,
    payMonthOffset: parseInt(document.getElementById('card-pay-month-offset').value, 10) || 1,
    payDay: document.getElementById('card-pay-day').value
  };
  localStorage.setItem(CARD_RULE_KEY, JSON.stringify(cardRule));
  const txDateVal = document.getElementById('tx-date').value;
  if (txDateVal) {
    document.getElementById('due-date').value = calcCardDueDateByRule(txDateVal);
  }
  scheduleAutoSave();
}

function syncFormDates(newTxDateStr, forceDueUpdate = false) {
  if (!newTxDateStr) return;
  document.getElementById('tx-date').value = newTxDateStr;
  if (document.getElementById('method').value === 'card') {
    const dueInput = document.getElementById('due-date');
    if (forceDueUpdate || !dueInput.value) {
      dueInput.value = calcCardDueDateByRule(newTxDateStr);
    }
  }
}

function onTxDateChange() {
  const val = document.getElementById('tx-date').value;
  if (document.getElementById('method').value === 'card' && val) {
    document.getElementById('due-date').value = calcCardDueDateByRule(val);
  }
}

function toggleDueDateField() {
  const method = document.getElementById('method').value;
  const row = document.getElementById('due-date-row');
  const dueInput = document.getElementById('due-date');
  const txDateVal = document.getElementById('tx-date').value;
  if (method === 'card') {
    row.classList.add('active');
    dueInput.value = calcCardDueDateByRule(txDateVal);
  } else {
    row.classList.remove('active');
  }
}

function saveFixedCosts() {
  localStorage.setItem(FIXED_KEY, JSON.stringify(fixedCosts));
  scheduleAutoSave();
}

function addFixedCost(e) {
  e.preventDefault();
  const name = document.getElementById('fixed-name').value.trim();
  const method = document.getElementById('fixed-method').value;
  const category = document.getElementById('fixed-category').value;
  const amount = parseInt(document.getElementById('fixed-amount').value, 10);
  const day = Math.min(31, Math.max(1, parseInt(document.getElementById('fixed-day').value || '25', 10)));

  if (!name || isNaN(amount) || amount <= 0) return;

  fixedCosts.push({ id: Date.now().toString(), name, method, category, amount, day });
  saveFixedCosts();
  document.getElementById('fixed-name').value = '';
  document.getElementById('fixed-amount').value = '';
  renderFixedList();
}

function removeFixedCost(idx) {
  fixedCosts.splice(idx, 1);
  saveFixedCosts();
  renderFixedList();
}

function renderFixedList() {
  const listEl = document.getElementById('fixed-list');
  const btnEl = document.getElementById('apply-fixed-btn');
  btnEl.textContent = `${viewYear}年${viewMonth}月に固定費を一括追加 (${fixedCosts.length}件)`;

  if (fixedCosts.length === 0) {
    listEl.innerHTML = '<div style="color:var(--muted);font-size:0.8rem">登録済みの固定費テンプレートはありません</div>';
    return;
  }

  listEl.innerHTML = fixedCosts.map((fc, idx) => {
    const mLabel = fc.method === 'card' ? 'クレカ' : '現金・口座';
    const color = getCategoryColor(fc.category);
    return `
      <div class="fixed-item">
        <div>
          <span class="cat-dot-inline" style="background:${color}"></span>
          <strong>${escapeHtml(fc.name)}</strong>
          <span class="badge ${fc.method === 'card' ? 'badge-card' : 'badge-cash'}" style="margin-left:6px">${mLabel}</span>
          <span style="color:var(--muted);font-size:0.75rem;margin-left:6px">${escapeHtml(fc.category)} / 毎月${fc.day}日</span>
        </div>
        <div>
          <strong>${formatYen(fc.amount)}</strong>
          <button type="button" class="action-btn del-btn" onclick="removeFixedCost(${idx})">削除</button>
        </div>
      </div>
    `;
  }).join('');
}

function applyFixedCostsToCurrentMonth() {
  if (fixedCosts.length === 0) return alert('登録されている固定費テンプレートがありません');
  const mKey = getMonthKey(viewYear, viewMonth);
  const lastDay = new Date(viewYear, viewMonth, 0).getDate();

  let addedCount = 0;
  let skippedCount = 0;

  fixedCosts.forEach(fc => {
    const alreadyExists = transactions.some(tx => tx.fixedId === fc.id && getMonthKeyFromDateStr(tx.date) === mKey);
    if (alreadyExists) {
      skippedCount++;
      return;
    }
    const day = Math.min(fc.day, lastDay);
    const date = toDateStr(viewYear, viewMonth, day);
    const dueDate = fc.method === 'card' ? calcCardDueDateByRule(date) : '';
    transactions.push({
      date,
      dueDate,
      type: 'expense',
      method: fc.method,
      category: fc.category,
      amount: fc.amount,
      splitDays: 1,
      memo: `[固定費] ${fc.name}`,
      fixedId: fc.id
    });
    addedCount++;
  });

  saveData();
  render();
  alert(`${viewYear}年${viewMonth}月に固定費を ${addedCount}件 追加しました` + (skippedCount > 0 ? `（登録済み ${skippedCount}件 はスキップ）` : ''));
}

function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
  scheduleAutoSave();
}

function saveBudget() {
  const val = parseInt(document.getElementById('monthly-budget-input').value, 10);
  const key = getMonthKey(viewYear, viewMonth);
  if (!isNaN(val) && val > 0) monthlyBudgets[key] = val;
  else delete monthlyBudgets[key];
  localStorage.setItem(BUDGET_KEY, JSON.stringify(monthlyBudgets));
  scheduleAutoSave();
  render();
}

function changeMonth(delta) {
  viewMonth += delta;
  if (viewMonth > 12) { viewMonth = 1; viewYear++; }
  if (viewMonth < 1) { viewMonth = 12; viewYear--; }
  selectedDateStr = null;
  render();
}

function selectDay(dateStr) {
  if (!dateStr) {
    selectedDateStr = null;
    render();
    return;
  }
  selectedDateStr = (selectedDateStr === dateStr) ? null : dateStr;
  if (selectedDateStr) {
    syncFormDates(selectedDateStr, true);
  }
  render();
}

function getNextMonth(y, m) {
  let ny = y, nm = m + 1;
  if (nm > 12) { nm = 1; ny++; }
  return { ny, nm };
}

function getPrevMonth(y, m) {
  let py = y, pm = m - 1;
  if (pm < 1) { pm = 12; py--; }
  return { py, pm };
}

function getMonthOffsetFromCurrent(y, m) {
  const curY = todayObj.getFullYear();
  const curM = todayObj.getMonth() + 1;
  return (y - curY) * 12 + (m - curM);
}

function buildMonthViewData(y