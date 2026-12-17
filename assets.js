// =========================================================================
// stocks.json 辞書連携（グローバルスコープ）
// =========================================================================
let stockDictionary = {};

// ページ読み込み時に自動で stocks.json を取得
async function loadStocksDictionary() {
  const statusEl = document.getElementById('stock-lookup-status');
  if (statusEl) {
    statusEl.textContent = 'stocks.json 読込中...';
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
      statusEl.textContent = 'stocks.json 未読込（ローカル直開きまたはパスを確認してください）';
      statusEl.style.color = '#ef4444';
    }
  }
}

// 証券コード・ティッカー入力時の自動補完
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
      statusEl.textContent = `「${code}」は辞書に未登録です（手動入力できます）`;
      statusEl.style.color = '#94a3b8';
    }
    return;
  }

  // フォームの各入力欄へ自動反映（IDが異なる場合はご自身の HTML に合わせて調整）
  const setVal = (ids, val) => {
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el && val !== undefined && val !== null) {
        el.value = val;
        return;
      }
    }
  };

  setVal(['asset-name', 'name'], item.name);
  setVal(['asset-class', 'assetClass'], item.assetClass);
  setVal(['asset-currency', 'currency'], item.currency);
  setVal(['asset-div-yield', 'divYield', 'yield'], item.divYield);
  setVal(['asset-price', 'price', 'currentPrice'], item.price);

  if (statusEl) {
    statusEl.textContent = `✓ ${item.name} を自動入力しました`;
    statusEl.style.color = '#10b981';
  }
}

// =========================================================================
// テーマ切り替え（独立した関数）
// =========================================================================
function toggleTheme() {
  const html = document.documentElement;
  const current = html.getAttribute('data-theme') || 'dark';
  const next = current === 'dark' ? 'light' : 'dark';
  html.setAttribute('data-theme', next);
  try {
    localStorage.setItem('theme', next);
  } catch (e) {
    // localStorage が使えない環境でもエラーにしない
  }
}

// =========================================================================
// 初期化処理
// =========================================================================
document.addEventListener('DOMContentLoaded', () => {
  // 保存済みテーマの復元
  try {
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme) {
      document.documentElement.setAttribute('data-theme', savedTheme);
    }
  } catch (e) {}

  // 辞書データの読み込み開始
  loadStocksDictionary();

  // 証券コード入力欄のイベント紐づけ（HTMLに oninput が無くても動くようにする）
  const codeInput =
    document.getElementById('stock-code') ||
    document.getElementById('asset-code') ||
    document.getElementById('ticker');

  if (codeInput) {
    codeInput.addEventListener('input', (e) => handleStockCodeInput(e.target.value));
  }
});