const STORAGE_KEY = 'personal_budget_dashboard_v4';
const BUDGET_KEY = 'personal_budget_targets_v4';
const THEME_KEY = 'personal_budget_theme_v4';
const CAT_KEY = 'personal_budget_categories_v4';
const CARD_RULE_KEY = 'personal_budget_card_rule_v4';
const FIXED_KEY = 'personal_budget_fixed_costs_v4';
const SB_CONFIG_KEY = 'personal_budget_supabase_v4';

// ここに自分の Project URL と Publishable key を入れておくと、新端末での入力を省略できます
const DEFAULT_SB_CONFIG = {
  url: 'https://mulmpmwitcfpcxgtfgxa.supabase.co',
  key: 'sb_publishable_DENogSYt4f0jivlLR601gw_zjjggLk9',
  roomKey: 'budget1'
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
let manualCalendarExpand = null;
let latestMonthViewData = null;

const todayObj = new Date();
let viewYear = todayObj.getFullYear();
let viewMonth = todayObj.getMonth() + 1;
let selectedDateStr = null;

function isMobileViewport() {
  return window.innerWidth <= 768;
}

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
  updateMobileTodayPill();
  render();
}

function jumpToToday() {
  viewYear = todayObj.getFullYear();
  viewMonth = todayObj.getMonth() + 1;
  selectedDateStr = null;
  updateMobileTodayPill();
  render();
  const calEl = document.getElementById('sec-calendar');
  if (calEl) calEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function updateMobileTodayPill() {
  const btn = document.getElementById('mobile-today-btn');
  if (!btn) return;
  const isCurrentMonth = (viewYear === todayObj.getFullYear() && viewMonth === (todayObj.getMonth() + 1));
  btn.classList.toggle('visible', !isCurrentMonth || Boolean(selectedDateStr));
}

function selectDay(dateStr) {
  if (!dateStr) {
    selectedDateStr = null;
    closeDaySheet();
    updateMobileTodayPill();
    render();
    return;
  }
  selectedDateStr = dateStr;
  syncFormDates(selectedDateStr, true);
  updateMobileTodayPill();
  render();

  if (isMobileViewport()) {
    openDaySheet(dateStr);
  }
}

/* Mobile Bottom Sheet for selected date */
function openDaySheet(dateStr) {
  const sheet = document.getElementById('day-detail-sheet');
  const backdrop = document.getElementById('day-sheet-backdrop');
  const titleEl = document.getElementById('sheet-date-title');
  const subEl = document.getElementById('sheet-date-summary');
  const bodyEl = document.getElementById('sheet-tx-list');
  if (!sheet || !latestMonthViewData) return;

  const entries = latestMonthViewData.calDayEntries[dateStr] || [];
  let expSum = 0;
  let incSum = 0;
  entries.forEach(it => {
    if (it.type === 'income') incSum += it.amount;
    else expSum += it.amount;
  });

  titleEl.textContent = dateStr;
  subEl.textContent = `支出 ${formatYen(expSum)} / 収入 ${formatYen(incSum)} (${entries.length}件)`;

  if (entries.length === 0) {
    bodyEl.innerHTML = '<div class="empty" style="padding:24px 0">この日の明細はありません</div>';
  } else {
    bodyEl.innerHTML = entries.map(it => {
      const sign = it.type === 'income' ? '+' : '-';
      const cls = it.type === 'income' ? 'income-text' : 'expense-text';
      return `
        <div class="sheet-tx-row">
          <div style="display:flex;align-items:center;gap:8px;min-width:0">
            <span class="legend-dot" style="background:${it.color}"></span>
            <div style="min-width:0">
              <div style="font-weight:700;font-size:0.86rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(it.label)}</div>
              <div style="font-size:0.72rem;color:var(--muted)">${escapeHtml(it.category)}</div>
            </div>
          </div>
          <div class="${cls}" style="font-weight:800;font-size:0.92rem;flex-shrink:0">${sign}${formatYen(it.amount)}</div>
        </div>
      `;
    }).join('');
  }

  backdrop.classList.add('active');
  sheet.classList.add('active');
}

function closeDaySheet() {
  const sheet = document.getElementById('day-detail-sheet');
  const backdrop = document.getElementById('day-sheet-backdrop');
  if (sheet) sheet.classList.remove('active');
  if (backdrop) backdrop.classList.remove('active');
}

function addFromDaySheet() {
  closeDaySheet();
  openMobileQuickSheet();
}

function openMobileQuickSheet() {
  const entryEl = document.getElementById('sec-entry');
  if (entryEl) {
    entryEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => {
      const amtInput = document.getElementById('amount');
      if (amtInput) amtInput.focus();
    }, 320);
  }
}

function mobileNavTo(sectionId, btnEl) {
  document.querySelectorAll('.mobile-bottom-nav .nav-item').forEach(b => b.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  const target = document.getElementById(sectionId);
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function mobileOpenSettings(btnEl) {
  document.querySelectorAll('.mobile-bottom-nav .nav-item').forEach(b => b.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  const box = document.getElementById('tools-drawer');
  const topBtn = document.getElementById('tools-toggle-btn');
  if (!box.classList.contains('active')) {
    box.classList.add('active');
    if (topBtn) topBtn.classList.add('active');
  }
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* Scroll-triggered & Manual Calendar Zoom Expansion */
function setCalendarExpandedState(expanded) {
  const panel = document.getElementById('calendar-panel');
  const btn = document.getElementById('cal-zoom-btn');
  if (!panel) return;
  panel.classList.toggle('cal-expanded', expanded);
  if (btn) {
    btn.textContent = expanded ? '⤡ 標準サイズ' : '⤢ 拡大表示';
    btn.classList.toggle('active', expanded);
  }
}

function toggleCalendarExpand() {
  const panel = document.getElementById('calendar-panel');
  if (!panel) return;
  const nextState = !panel.classList.contains('cal-expanded');
  manualCalendarExpand = nextState;
  setCalendarExpandedState(nextState);
}

function handleScrollCalendarZoom() {
  if (!isMobileViewport()) {
    setCalendarExpandedState(false);
    return;
  }
  if (manualCalendarExpand !== null) return;

  const panel = document.getElementById('calendar-panel');
  if (!panel) return;
  const rect = panel.getBoundingClientRect();
  // カレンダーが画面上部付近までスクロールされたら自動で大きく展開する
  const shouldExpand = rect.top <= 170 && rect.bottom >= 180;
  setCalendarExpandedState(shouldExpand);
}

window.addEventListener('scroll', handleScrollCalendarZoom, { passive: true });
window.addEventListener('resize', handleScrollCalendarZoom, { passive: true });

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

function buildMonthViewData(y, m) {
  const mKey = getMonthKey(y, m);
  const { ny, nm } = getNextMonth(y, m);
  const nextKey = getMonthKey(ny, nm);
  const { py, pm } = getPrevMonth(y, m);
  const prevKey = getMonthKey(py, pm);

  const daysInMonth = new Date(y, m, 0).getDate();
  const monthStart = new Date(y, m - 1, 1);
  const monthEnd = new Date(y, m - 1, daysInMonth);

  const calDayEntries = {};
  for (let d = 1; d <= daysInMonth; d++) {
    calDayEntries[toDateStr(y, m, d)] = [];
  }

  let paidMonthExpense = 0;
  let paidMonthIncome = 0;
  let paidCashVariableExpense = 0;
  let paidFixedExpense = 0;
  let paidFixedAndCardExpense = 0;
  let proratedMonthExpense = 0;
  let usedCardInMonth = 0;
  let nextMonthCardDue = 0;
  let nextMonthCardCount = 0;
  let prevMonthCardUsed = 0;
  let prevMonthCardCount = 0;

  const categoryPaidExpense = {};
  const relatedTxList = [];

  transactions.forEach((tx, index) => {
    const method = tx.method || 'cash';
    const days = Math.max(1, parseInt(tx.splitDays || 1, 10));
    const dailyAmount = tx.amount / days;
    const start = parseDateStr(tx.date);
    const txMonthKey = getMonthKeyFromDateStr(tx.date);
    const effectiveDueDate = method === 'card' ? (tx.dueDate || calcCardDueDateByRule(tx.date)) : tx.date;
    const dueMonthKey = getMonthKeyFromDateStr(effectiveDueDate);
    const catColor = getCategoryColor(tx.category);

    let hitProrationInMonth = false;
    for (let i = 0; i < days; i++) {
      const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      if (cur >= monthStart && cur <= monthEnd) {
        const dStr = toDateStr(cur.getFullYear(), cur.getMonth() + 1, cur.getDate());
        const shortLabel = tx.memo ? `${tx.memo}` : tx.category;
        const label = days > 1 ? `${shortLabel}(${i + 1}/${days}日)` : shortLabel;
        calDayEntries[dStr].push({
          label,
          shortLabel,
          amount: dailyAmount,
          type: tx.type,
          category: tx.category,
          color: catColor
        });
        if (tx.type === 'expense') {
          proratedMonthExpense += dailyAmount;
        }
        hitProrationInMonth = true;
      }
    }

    const paymentMonthKey = (method === 'card') ? dueMonthKey : txMonthKey;
    let hitPaymentInMonth = false;
    if (paymentMonthKey === mKey) {
      hitPaymentInMonth = true;
      if (tx.type === 'income') {
        paidMonthIncome += tx.amount;
      } else {
        paidMonthExpense += tx.amount;
        categoryPaidExpense[tx.category] = (categoryPaidExpense[tx.category] || 0) + tx.amount;

        const isFixed = Boolean(tx.fixedId) || tx.category === '固定費';
        if (method !== 'card' && isFixed) {
          paidFixedExpense += tx.amount;
        }

        if (method === 'card' || isFixed) {
          paidFixedAndCardExpense += tx.amount;
        } else {
          paidCashVariableExpense += tx.amount;
        }
      }
    }

    let hitUsedInMonth = false;
    if (method === 'card' && tx.type === 'expense') {
      if (txMonthKey === mKey) {
        usedCardInMonth += tx.amount;
        hitUsedInMonth = true;
      }
      if (dueMonthKey === nextKey) {
        nextMonthCardDue += tx.amount;
        nextMonthCardCount++;
      }
      if (txMonthKey === prevKey) {
        prevMonthCardUsed += tx.amount;
        prevMonthCardCount++;
      }
    }

    if (hitProrationInMonth || hitPaymentInMonth || hitUsedInMonth) {
      relatedTxList.push({
        tx,
        index,
        method,
        days,
        dailyAmount,
        effectiveDueDate,
        hitPaymentInMonth,
        hitUsedInMonth
      });
    }
  });

  return {
    mKey,
    ny,
    nm,
    py,
    pm,
    daysInMonth,
    calDayEntries,
    paidMonthExpense,
    paidMonthIncome,
    paidCashVariableExpense,
    paidFixedExpense,
    paidFixedAndCardExpense,
    proratedMonthExpense,
    usedCardInMonth,
    nextMonthCardDue,
    nextMonthCardCount,
    prevMonthCardUsed,
    prevMonthCardCount,
    categoryPaidExpense,
    relatedTxList
  };
}

function render() {
  const data = buildMonthViewData(viewYear, viewMonth);
  latestMonthViewData = data;
  const monthOffset = getMonthOffsetFromCurrent(viewYear, viewMonth);

  document.getElementById('current-month-label').textContent = `${viewYear}年${viewMonth}月`;
  document.getElementById('monthly-budget-input').value = monthlyBudgets[data.mKey] || '';
  document.getElementById('next-month-label').textContent = `${data.nm}月 クレカ支払予定`;

  document.getElementById('paid-month-expense').textContent = formatYen(data.paidMonthExpense);
  document.getElementById('paid-month-sub').textContent = `日割り消費: ${formatYen(data.proratedMonthExpense)} / 収入: ${formatYen(data.paidMonthIncome)}`;
  document.getElementById('used-card-month').textContent = formatYen(data.usedCardInMonth);
  document.getElementById('next-month-card-due').textContent = formatYen(data.nextMonthCardDue);
  document.getElementById('next-month-due-detail').textContent = `${data.ny}年${data.nm}月期日 (${data.nextMonthCardCount}件)`;

  const dynLabel = document.getElementById('dynamic-card-label');
  const dynBadge = document.getElementById('dynamic-card-badge');
  const dynValue = document.getElementById('dynamic-card-value');
  const dynSub = document.getElementById('dynamic-card-sub');

  if (monthOffset === 0) {
    const elapsedDays = Math.max(1, todayObj.getDate());
    const remainingDays = Math.max(0, data.daysInMonth - todayObj.getDate());
    const spentSoFar = data.paidCashVariableExpense;
    const projectedCashVariable = (spentSoFar / elapsedDays) * remainingDays + spentSoFar;

    // クレカ利用分も含めて経過日数で平均化し、月末まで日割り換算で伸ばす
    const paceBaseSoFar = spentSoFar + data.usedCardInMonth;
    const projectedPaceVariable = (paceBaseSoFar / elapsedDays) * data.daysInMonth;
    const projectedPaceTotal = projectedPaceVariable + data.paidFixedExpense;
    const projectedCashOut = projectedCashVariable + data.paidFixedAndCardExpense;

    dynLabel.textContent = '月末着地予測（利用ペース）';
    dynBadge.textContent = `経過${elapsedDays}日 / 残${remainingDays}日`;
    dynValue.textContent = formatYen(projectedPaceTotal);
    dynValue.className = 'kpi-value warning-text';
    dynSub.textContent = `日割りペース ${formatYen(projectedPaceVariable)} ＋ 固定費 ${formatYen(data.paidFixedExpense)} / 支払ベース ${formatYen(projectedCashOut)}`;
  } else if (monthOffset === 1) {
    dynLabel.textContent = `${data.pm}月 クレカ使用料`;
    dynBadge.textContent = '先月利用分';
    dynValue.textContent = formatYen(data.prevMonthCardUsed);
    dynValue.className = 'kpi-value card-accent';
    dynSub.textContent = `${data.py}年${data.pm}月利用分 (${data.prevMonthCardCount}件) / 当月予定 ${formatYen(data.paidMonthExpense)}`;
  } else if (monthOffset < 0) {
    dynLabel.textContent = '月間支出確定額';
    dynBadge.textContent = '確定実績';
    dynValue.textContent = formatYen(data.paidMonthExpense);
    dynValue.className = 'kpi-value';
    dynSub.textContent = `収支差額: ${formatYen(data.paidMonthIncome - data.paidMonthExpense)}`;
  } else {
    dynLabel.textContent = '登録済みの予定支出';
    dynBadge.textContent = '予定ベース';
    dynValue.textContent = formatYen(data.paidMonthExpense);
    dynValue.className = 'kpi-value';
    dynSub.textContent = `登録済みの引き落とし・固定費予定`;
  }

  const budget = monthlyBudgets[data.mKey] || 0;
  const barEl = document.getElementById('budget-bar');
  const progLabel = document.getElementById('budget-progress-label');
  const dailyBadge = document.getElementById('daily-allowance-badge');

  if (budget > 0) {
    const rem = budget - data.paidMonthExpense;
    const pct = (data.paidMonthExpense / budget) * 100;
    progLabel.textContent = `${pct.toFixed(1)}%（${formatYen(data.paidMonthExpense)} / ${formatYen(budget)}・残 ${formatYen(rem)}）`;
    barEl.style.width = `${Math.min(100, pct)}%`;
    barEl.className = 'progress-fill' + (pct > 100 ? ' over' : pct >= 80 ? ' warn' : '');

    if (monthOffset >= 0) {
      const remainingDays = monthOffset === 0
        ? Math.max(1, data.daysInMonth - todayObj.getDate() + 1)
        : data.daysInMonth;
      dailyBadge.style.display = 'inline-flex';
      if (rem >= 0) {
        const perDay = rem / remainingDays;
        dailyBadge.className = 'daily-allowance-pill';
        dailyBadge.textContent = `あと1日 ${formatYen(perDay)} 使える（残${remainingDays}日）`;
      } else {
        dailyBadge.className = 'daily-allowance-pill danger';
        dailyBadge.textContent = `予算超過 ${formatYen(Math.abs(rem))}`;
      }
    } else {
      dailyBadge.style.display = 'none';
    }
  } else {
    progLabel.textContent = `支払実績 ${formatYen(data.paidMonthExpense)}（目標予算 未設定）`;
    barEl.style.width = '0%';
    barEl.className = 'progress-fill';
    dailyBadge.style.display = 'none';
  }

  renderFixedList();
  renderCalendar(data.calDayEntries, data.daysInMonth);
  renderPieChart(data.categoryPaidExpense, data.paidMonthExpense);
  renderList(data.relatedTxList);
  updateMobileTodayPill();
}

function renderCalendar(calDayEntries, daysInMonth) {
  const grid = document.getElementById('calendar-grid');
  grid.innerHTML = '';

  const dows = ['日', '月', '火', '水', '木', '金', '土'];
  dows.forEach((d, idx) => {
    const el = document.createElement('div');
    el.className = 'cal-dow' + (idx === 0 ? ' sun' : idx === 6 ? ' sat' : '');
    el.textContent = d;
    grid.appendChild(el);
  });

  const firstDow = new Date(viewYear, viewMonth - 1, 1).getDay();
  for (let i = 0; i < firstDow; i++) {
    const empty = document.createElement('div');
    empty.className = 'cal-cell empty-cell';
    grid.appendChild(empty);
  }

  const todayStr = toDateStr(todayObj.getFullYear(), todayObj.getMonth() + 1, todayObj.getDate());
  const mobileMode = isMobileViewport();

  for (let d = 1; d <= daysInMonth; d++) {
    const dStr = toDateStr(viewYear, viewMonth, d);
    const dow = new Date(viewYear, viewMonth - 1, d).getDay();
    const items = calDayEntries[dStr] || [];
    const cell = document.createElement('div');
    cell.className = 'cal-cell' + (dow === 0 ? ' sun' : dow === 6 ? ' sat' : '');
    if (dStr === todayStr) cell.classList.add('today');
    if (dStr === selectedDateStr) cell.classList.add('selected');
    cell.onclick = () => selectDay(dStr);

    const itemsHtml = items.map(it => {
      const sign = it.type === 'income' ? '+' : '-';
      const cls = it.type === 'income' ? 'income-text' : 'expense-text';
      if (mobileMode) {
        // TimeTree-like colored pill badge on mobile
        const shortAmt = Math.round(it.amount).toLocaleString();
        return `
          <div class="cal-item-pill" style="background:${it.color}" title="[${escapeHtml(it.category)}] ${escapeHtml(it.label)}: ${sign}${formatYen(it.amount)}">
            ${escapeHtml(it.shortLabel)} ¥${shortAmt}
          </div>
        `;
      }
      return `
        <div class="cal-item-line" style="border-left-color:${it.color}" title="[${escapeHtml(it.category)}] ${escapeHtml(it.label)}: ${sign}${formatYen(it.amount)}">
          <span class="cal-item-label">${escapeHtml(it.label)}</span>
          <span class="cal-item-amt ${cls}">${sign}${Math.round(it.amount).toLocaleString()}</span>
        </div>
      `;
    }).join('');

    cell.innerHTML = `
      <div class="cal-day-head"><span class="cal-day-num">${d}</span></div>
      <div class="cal-items">${itemsHtml}</div>
    `;
    grid.appendChild(cell);
  }

  document.getElementById('clear-day-filter').style.display = selectedDateStr ? 'inline-flex' : 'none';
}

function renderPieChart(categoryTotals, totalExpense) {
  const area = document.getElementById('pie-chart-area');
  const entries = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1]);

  if (entries.length === 0 || totalExpense <= 0) {
    area.innerHTML = '<div class="empty" style="padding:44px 0">当月の支払支出データがありません</div>';
    return;
  }

  const size = 172;
  const cx = size / 2;
  const cy = size / 2;
  const r = 70;
  let cumulativeAngle = -Math.PI / 2;
  let paths = '';

  entries.forEach(([cat, val]) => {
    const ratio = val / totalExpense;
    const color = getCategoryColor(cat);
    if (ratio >= 0.9999) {
      paths += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" />`;
    } else {
      const angle = ratio * Math.PI * 2;
      const x1 = cx + r * Math.cos(cumulativeAngle);
      const y1 = cy + r * Math.sin(cumulativeAngle);
      cumulativeAngle += angle;
      const x2 = cx + r * Math.cos(cumulativeAngle);
      const y2 = cy + r * Math.sin(cumulativeAngle);
      const largeArc = angle > Math.PI ? 1 : 0;
      paths += `<path d="M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z" fill="${color}" />`;
    }
  });
  paths += `<circle cx="${cx}" cy="${cy}" r="42" fill="var(--card)" />`;

  const legendHtml = entries.map(([cat, val]) => {
    const pct = ((val / totalExpense) * 100).toFixed(1);
    const color = getCategoryColor(cat);
    return `
      <div class="legend-item">
        <div class="legend-left">
          <span class="legend-dot" style="background:${color}"></span>
          <span>${escapeHtml(cat)}</span>
        </div>
        <div><strong>${formatYen(val)}</strong> <span style="color:var(--muted);font-size:0.74rem">(${pct}%)</span></div>
      </div>
    `;
  }).join('');

  area.innerHTML = `
    <div class="donut-container">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${paths}</svg>
      <div class="donut-center">
        <div class="donut-center-label">支出合計</div>
        <div class="donut-center-val">${formatYen(totalExpense)}</div>
      </div>
    </div>
    <div class="legend-list">${legendHtml}</div>
  `;
}

function renderList(relatedTxList) {
  const listEl = document.getElementById('tx-list');
  const emptyEl = document.getElementById('empty-msg');
  const filterMethod = document.getElementById('filter-method').value;
  listEl.innerHTML = '';

  document.getElementById('list-title').textContent = selectedDateStr
    ? `${selectedDateStr} に該当する明細`
    : `${viewYear}年${viewMonth}月の関連明細`;

  const filtered = relatedTxList.filter(({ tx, method, days, effectiveDueDate }) => {
    if (filterMethod !== 'all' && method !== filterMethod) return false;
    if (selectedDateStr) {
      const start = parseDateStr(tx.date);
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + days - 1);
      const target = parseDateStr(selectedDateStr);
      const inSplitRange = (target >= start && target <= end);
      const isDueToday = (method === 'card' && effectiveDueDate === selectedDateStr);
      if (!inSplitRange && !isDueToday) return false;
    }
    return true;
  });

  filtered.sort((a, b) => b.tx.date.localeCompare(a.tx.date));

  // 日付ごとの小計（日割り選択時は日割り単価ベース）を計算
  const dailyTotalsMap = {};
  if (selectedDateStr) {
    let dayExp = 0;
    let dayInc = 0;
    filtered.forEach(({ tx, days, dailyAmount }) => {
      const targetAmt = days > 1 ? dailyAmount : tx.amount;
      if (tx.type === 'income') dayInc += targetAmt;
      else dayExp += targetAmt;
    });
    dailyTotalsMap[selectedDateStr] = { exp: dayExp, inc: dayInc };
  } else {
    filtered.forEach(({ tx }) => {
      if (!dailyTotalsMap[tx.date]) dailyTotalsMap[tx.date] = { exp: 0, inc: 0 };
      if (tx.type === 'income') dailyTotalsMap[tx.date].inc += tx.amount;
      else dailyTotalsMap[tx.date].exp += tx.amount;
    });
  }

  const appendDailySummaryRow = (dateStr) => {
    const sum = dailyTotalsMap[dateStr] || { exp: 0, inc: 0 };
    const net = sum.inc - sum.exp;
    const parts = [];
    if (sum.exp > 0) parts.push(`支出: <span class="expense-text">-${formatYen(sum.exp)}</span>`);
    if (sum.inc > 0) parts.push(`収入: <span class="income-text">+${formatYen(sum.inc)}</span>`);
    if (sum.exp === 0 && sum.inc === 0) parts.push(`¥0`);
    if (sum.exp > 0 && sum.inc > 0) {
      const netCls = net >= 0 ? 'income-text' : 'expense-text';
      const netSign = net >= 0 ? '+' : '-';
      parts.push(`差引: <span class="${netCls}">${netSign}${formatYen(Math.abs(net))}</span>`);
    }

    const sumTr = document.createElement('tr');
    sumTr.style.background = 'var(--card-subtle)';
    sumTr.innerHTML = `
      <td colspan="5" style="font-weight:700;font-size:0.78rem;color:var(--muted);padding:7px 14px">
        📅 ${dateStr} 合計
      </td>
      <td colspan="2" class="amount-col" style="font-size:0.8rem;padding:7px 14px;text-align:right">
        ${parts.join(' / ')}
      </td>
    `;
    listEl.appendChild(sumTr);
  };

  if (selectedDateStr && filtered.length > 0) {
    appendDailySummaryRow(selectedDateStr);
  }

  let currentGroupDate = null;

  filtered.forEach(({ tx, index, method, days, dailyAmount, effectiveDueDate, hitPaymentInMonth, hitUsedInMonth }) => {
    if (!selectedDateStr && tx.date !== currentGroupDate) {
      currentGroupDate = tx.date;
      appendDailySummaryRow(currentGroupDate);
    }

    const tr = document.createElement('tr');
    const sign = tx.type === 'income' ? '+' : '-';
    const colorClass = tx.type === 'income' ? 'income-text' : 'expense-text';
    const badgeClass = method === 'card' ? 'badge-card' : 'badge-cash';
    const badgeLabel = method === 'card' ? 'クレカ' : '現金・口座';
    const catColor = getCategoryColor(tx.category);

    const isDailySplitView = Boolean(selectedDateStr) && days > 1;
    const displayAmount = isDailySplitView ? dailyAmount : tx.amount;

    let tags = `<span class="badge ${badgeClass}">${badgeLabel}</span>`;
    if (tx.fixedId) tags += `<span class="badge badge-fixed">固定費</span>`;
    if (days > 1) {
      tags += isDailySplitView
        ? `<span class="badge badge-split">${days}日割（総額 ${formatYen(tx.amount)}）</span>`
        : `<span class="badge badge-split">${days}日割 (${formatYen(dailyAmount)}/日)</span>`;
    }
    if (method === 'card') {
      if (hitUsedInMonth && !hitPaymentInMonth) tags += `<span class="badge badge-due">買掛（未計上）</span>`;
      else if (hitPaymentInMonth) tags += `<span class="badge badge-due">当月支払計上</span>`;
    }

    const dueText = method === 'card' ? effectiveDueDate : '-';

    tr.innerHTML = `
      <td>${tx.date}</td>
      <td>${dueText}</td>
      <td>${tags}</td>
      <td><span class="cat-dot-inline" style="background:${catColor}"></span>${escapeHtml(tx.category)}</td>
      <td>${escapeHtml(tx.memo || '-')}</td>
      <td class="amount-col ${colorClass}">${sign}${formatYen(displayAmount)}</td>
      <td>
        <button type="button" class="action-btn" onclick="editTx(${index})">編集</button>
        <button type="button" class="action-btn del-btn" onclick="removeTx(${index})">削除</button>
      </td>
    `;
    listEl.appendChild(tr);
  });

  emptyEl.style.display = filtered.length === 0 ? 'block' : 'none';
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

document.getElementById('tx-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const date = document.getElementById('tx-date').value;
  const type = document.getElementById('type').value;
  const method = document.getElementById('method').value;
  const category = document.getElementById('category').value;
  const amount = parseInt(document.getElementById('amount').value, 10);
  const splitDays = Math.max(1, parseInt(document.getElementById('split-days').value || '1', 10));
  const memo = document.getElementById('memo').value.trim();
  const dueDate = method === 'card'
    ? (document.getElementById('due-date').value || calcCardDueDateByRule(date))
    : '';

  transactions.push({ date, dueDate, type, method, category, amount, splitDays, memo });
  saveData();

  const [y, m] = date.split('-').map(Number);
  viewYear = y;
  viewMonth = m;

  document.getElementById('amount').value = '';
  document.getElementById('split-days').value = '1';
  document.getElementById('memo').value = '';
  render();
});

function editTx(index) {
  const target = transactions[index];
  const newAmountStr = prompt('総額（円）を入力してください', target.amount);
  if (newAmountStr === null) return;
  const newAmount = parseInt(newAmountStr, 10);
  if (isNaN(newAmount) || newAmount <= 0) return alert('1以上の数字を入力してください');

  const newDaysStr = prompt('日割り日数を入力してください（通常は 1）', target.splitDays || 1);
  if (newDaysStr === null) return;
  const newDays = Math.max(1, parseInt(newDaysStr, 10) || 1);

  if ((target.method || 'cash') === 'card') {
    const curDue = target.dueDate || calcCardDueDateByRule(target.date);
    const newDue = prompt('クレカ支払期日（YYYY-MM-DD）を入力してください', curDue);
    if (newDue === null) return;
    if (/^\d{4}-\d{2}-\d{2}$/.test(newDue.trim())) {
      target.dueDate = newDue.trim();
    }
  }

  const newMemo = prompt('メモを入力してください（空欄可）', target.memo || '');
  if (newMemo === null) return;

  target.amount = newAmount;
  target.splitDays = newDays;
  target.memo = newMemo.trim();
  saveData();
  render();
}

function removeTx(index) {
  if (!confirm('この項目を削除しますか？')) return;
  transactions.splice(index, 1);
  saveData();
  render();
}

function exportCSV() {
  if (transactions.length === 0) return alert('出力するデータがありません');
  const now = new Date();
  const stamp = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  const header = '利用日,支払期日,収支,支払方法,カテゴリ,総額,日割り日数,メモ\n';
  const rows = transactions.map(t => {
    const m = t.method || 'cash';
    const mLabel = m === 'card' ? 'クレカ' : '現金・口座';
    const due = m === 'card' ? (t.dueDate || calcCardDueDateByRule(t.date)) : '';
    return `${t.date},${due},${t.type === 'income' ? '収入' : '支出'},${mLabel},${t.category},${t.amount},${t.splitDays || 1},"${(t.memo || '').replace(/"/g, '""')}"`;
  }).join('\n');
  const blob = new Blob(['\uFEFF' + header + rows], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `budget_export_${stamp}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function exportJSON() {
  const now = new Date();
  const stamp = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}_${pad2(now.getHours())}${pad2(now.getMinutes())}`;
  const payload = buildStatePayload();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `budget_backup_${stamp}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importJSON(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      if (applyStatePayload(parsed)) {
        scheduleAutoSave();
        alert('バックアップを復元しました');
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

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && sbConfig.url && sbConfig.key && sbConfig.roomKey) {
    pullFromSupabase(false);
  }
});

const initDate = toDateStr(todayObj.getFullYear(), todayObj.getMonth() + 1, todayObj.getDate());
initCardRuleUI();
initSupabaseUI();
document.getElementById('tx-date').value = initDate;
document.getElementById('due-date').value = calcCardDueDateByRule(initDate);
renderCategoryOptions();
applyTheme(currentTheme);
render();

if (sbConfig.url && sbConfig.key && sbConfig.roomKey) {
  pullFromSupabase(false);
}
