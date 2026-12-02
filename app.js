const DEFAULT_ACCOUNTS = [
  { id: 'u1', username: 'admin', password: '123', fullName: 'Administrator', role: 'USER' },
  { id: 'u2', username: 'sales', password: '123', fullName: 'Sales Lapangan', role: 'SALES' }
];

let storeProfile = JSON.parse(localStorage.getItem('sp_store_profile_v2')) || { name: 'WARUNGKU BOSS', address: '', phone: '' };
let userAccounts = JSON.parse(localStorage.getItem('sp_user_accounts')) || DEFAULT_ACCOUNTS;
let currentUser = JSON.parse(sessionStorage.getItem('sp_logged_in_user')) || null;
let products = JSON.parse(localStorage.getItem('sp_products_v4')) || [];
let customers = JSON.parse(localStorage.getItem('sp_customers_v1')) || [];
let orderInvoices = JSON.parse(localStorage.getItem('sp_order_invoices_v1')) || [];
let logs = JSON.parse(localStorage.getItem('sp_logs_v4')) || [];
let ownerExpenses = JSON.parse(localStorage.getItem('sp_owner_expenses')) || [];
let pricingConfig = JSON.parse(localStorage.getItem('sp_pricing_config')) || { estMonthlyKarton: 200, targetMarginPct: 15 };
let soundEnabled = JSON.parse(localStorage.getItem('sp_sound_enabled') ?? 'true');
let initialSetupDone = JSON.parse(localStorage.getItem('sp_initial_setup_done') ?? 'false');

let cart = [];
let scannerMode = 'ORDER';
let scannerStream = null;
let barcodeScanTimer = null;
let capturedImageDataUrl = '';
let productPhotoDataUrl = '';
let orderKtpDataUrl = '';
let modalKtpDataUrl = '';
let tutorialStepIndex = 0;
let onboardingStepIndex = 0;

// --- FUNGSI PENGAMAN XSS & ENKRIPSI PASSWORD ---
function escapeHTML(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function hashPassword(plainText) {
  const encoder = new TextEncoder();
  const data = encoder.encode('WBOSS_SALT_2026_' + plainText);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

const TUTORIAL_STEPS = [
  {
    title: '1. Login & Pengaturan Awal Toko',
    desc: `Setelah panduan ini selesai, masuk menggunakan akun bawaan <code>admin</code> / <code>123</code>.<br><br>
• Anda langsung masuk ke menu <b>🔐 Toko & Setting Login</b>.<br>
• Isi <b>Nama Toko, Alamat & No. WA</b> agar muncul di struk belanja, lalu ganti username/password sesuai keinginan.`
  },
  {
    title: '2. Input Data Stok, Foto Produk & Barcode',
    desc: `Buka menu <b>📦 Data Stok & Diskon</b> melalui tombol garis 3 (<b>☰</b>):<br><br>
• Klik <b>+ Tambah Produk</b> atau <b>📷 Scan Input Stok</b> untuk memindai <b>Barcode kemasan</b> / mengambil <b>Foto Produk</b>.<br>
• Atur satuan kemasan <b>CTN / BOX / PCS</b> secara otomatis.`
  },
  {
    title: '3. Hitung Biaya Owner & Saran Harga Jual',
    desc: `Buka menu <b>💰 Biaya & Saran Harga</b> agar harga jual menutup seluruh biaya operasional:<br><br>
• Catat biaya bulanan seperti <b>Gaji Karyawan, Listrik & Sewa Toko</b>.<br>
• Sistem otomatis menghitung <b>Saran Harga Jual</b> yang aman dan menguntungkan.`
  },
  {
    title: '4. Kasir: Scan Barcode & Foto Produk Otomatis',
    desc: `Di menu <b>🛒 ORDER</b>:<br><br>
• Klik <b>📷 Scan</b>: arahkan kamera ke <b>Barcode kemasan</b> (otomatis terbaca) atau klik <b>📸 Jepret Gambar</b> untuk mencocokkan <b>Foto Produk</b> di stok.<br>
• Mendukung pembayaran <b>CASH</b> maupun <b>KREDIT / TEMPO</b> dengan pengingat jatuh tempo.`
  },
  {
    title: '5. Dashboard Analisa & Pindah Data HP',
    desc: `• Buka <b>✨ Dashboard & Saran Bisnis</b> untuk melihat grafik omzet, saran belanja (CTN/BOX/PCS) & produk slow-moving.<br>
• Gunakan menu <b>🔐 Toko & Setting Login</b> untuk <b>Backup / Pindah Data</b> ke HP baru.`
  }
];

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// --- ALUR ONBOARDING STEP-BY-STEP SEBELUM LOGIN ---
function renderOnboardingStep() {
  const step = TUTORIAL_STEPS[onboardingStepIndex];
  const badgeEl = document.getElementById('onboard-step-badge');
  const contentEl = document.getElementById('onboard-step-content');
  const dotsEl = document.getElementById('onboard-dots');
  const prevBtn = document.getElementById('btn-onboard-prev');
  const nextBtn = document.getElementById('btn-onboard-next');
  if (!step || !contentEl) return;

  badgeEl.textContent = `Langkah ${onboardingStepIndex + 1} dari ${TUTORIAL_STEPS.length}`;
  contentEl.innerHTML = `<div style="font-size:15px;font-weight:800;color:var(--neon-accent);margin-bottom:6px;">${step.title}</div><div>${step.desc}</div>`;

  if (dotsEl) {
    dotsEl.innerHTML = TUTORIAL_STEPS.map((_, idx) => `
      <span style="width:${idx === onboardingStepIndex ? '22px' : '8px'};height:8px;border-radius:999px;background:${idx === onboardingStepIndex ? 'var(--neon-accent)' : 'rgba(148,163,184,0.45)'};transition:all 0.25s;"></span>
    `).join('');
  }

  prevBtn.style.visibility = onboardingStepIndex === 0 ? 'hidden' : 'visible';
  if (onboardingStepIndex === TUTORIAL_STEPS.length - 1) {
    nextBtn.textContent = 'Mulai Setting & Login →';
    nextBtn.classList.remove('btn-amber');
    nextBtn.classList.add('btn-emerald');
  } else {
    nextBtn.textContent = 'Selanjutnya →';
    nextBtn.classList.remove('btn-emerald');
    nextBtn.classList.add('btn-amber');
  }
}

function changeOnboardingStep(delta) {
  const next = onboardingStepIndex + delta;
  if (next < 0) return;
  if (next >= TUTORIAL_STEPS.length) {
    finishOnboardingToLogin();
    return;
  }
  onboardingStepIndex = next;
  renderOnboardingStep();
}

function finishOnboardingToLogin() {
  document.getElementById('onboarding-screen')?.classList.add('hidden');
  document.getElementById('login-screen')?.classList.remove('hidden');
}

function backToOnboardingGuide() {
  onboardingStepIndex = 0;
  renderOnboardingStep();
  document.getElementById('login-screen')?.classList.add('hidden');
  document.getElementById('onboarding-screen')?.classList.remove('hidden');
}

function toggleLoginPasswordVisibility() {
  const pwdInput = document.getElementById('login-password');
  const toggleBtn = document.getElementById('toggle-login-pwd-btn');
  if (!pwdInput || !toggleBtn) return;
  const isHidden = pwdInput.type === 'password';
  pwdInput.type = isHidden ? 'text' : 'password';
  toggleBtn.textContent = isHidden ? '🙈' : '👁️';
}

function toggleSidebarMenu(forceState) {
  const sidebar = document.getElementById('app-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  if (!sidebar) return;
  const isMobile = window.innerWidth <= 900;
  if (isMobile) {
    const shouldOpen = typeof forceState === 'boolean' ? forceState : !sidebar.classList.contains('mobile-open');
    sidebar.classList.toggle('mobile-open', shouldOpen);
    if (backdrop) backdrop.classList.toggle('show', shouldOpen);
  } else {
    const shouldCollapse = typeof forceState === 'boolean' ? !forceState : !sidebar.classList.contains('desktop-collapsed');
    sidebar.classList.toggle('desktop-collapsed', shouldCollapse);
  }
}

let audioCtx = null;
function playClickTone(freq = 680, duration = 0.045) {
  if (!soundEnabled) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.55, audioCtx.currentTime + duration);
    gain.gain.setValueAtTime(0.14, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  } catch (e) {}
}

document.addEventListener('click', e => {
  const clickable = e.target.closest('button, select, label.btn-action, input[type="submit"]');
  if (clickable) {
    const isAction = clickable.classList.contains('btn-emerald') || clickable.classList.contains('btn-amber') || clickable.classList.contains('hamburger-btn');
    playClickTone(isAction ? 820 : 620, 0.045);
  }
});

function toggleSoundClick() {
  soundEnabled = !soundEnabled;
  localStorage.setItem('sp_sound_enabled', JSON.stringify(soundEnabled));
  updateSoundButtonUI();
  if (soundEnabled) playClickTone(880, 0.06);
}

function updateSoundButtonUI() {
  const btn = document.getElementById('btn-sound-toggle');
  if (btn) btn.textContent = soundEnabled ? '🔊 Nada' : '🔇 Bisu';
}

function saveData() {
  localStorage.setItem('sp_store_profile_v2', JSON.stringify(storeProfile));
  localStorage.setItem('sp_user_accounts', JSON.stringify(userAccounts));
  localStorage.setItem('sp_products_v4', JSON.stringify(products));
  localStorage.setItem('sp_customers_v1', JSON.stringify(customers));
  localStorage.setItem('sp_order_invoices_v1', JSON.stringify(orderInvoices));
  localStorage.setItem('sp_logs_v4', JSON.stringify(logs));
  localStorage.setItem('sp_owner_expenses', JSON.stringify(ownerExpenses));
  localStorage.setItem('sp_pricing_config', JSON.stringify(pricingConfig));
}

function formatRupiah(n) {
  const v = Math.round(Number(n) || 0);
  return (v < 0 ? '-' : '') + 'Rp ' + Math.abs(v).toLocaleString('id-ID');
}

function formatCompactRp(n) {
  const val = Math.round(Number(n) || 0);
  if (val >= 1000000) return (val / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (val >= 1000) return Math.round(val / 1000) + 'K';
  return String(val);
}

function formatPcsToBreakdown(totalPcs, boxPerKarton = 4, pcsPerBox = 12) {
  const pcs = Math.max(0, Math.round(Number(totalPcs) || 0));
  const bpk = Math.max(1, Number(boxPerKarton) || 1);
  const ppb = Math.max(1, Number(pcsPerBox) || 1);
  const ppk = bpk * ppb;

  const ktn = Math.floor(pcs / ppk);
  const remAfterKtn = pcs % ppk;
  const box = Math.floor(remAfterKtn / ppb);
  const remPcs = remAfterKtn % ppb;

  const parts = [];
  if (ktn > 0) parts.push(`${ktn} CTN`);
  if (box > 0) parts.push(`${box} BOX`);
  if (remPcs > 0 || parts.length === 0) parts.push(`${remPcs} PCS`);
  return parts.join(' + ');
}

// --- HELPER TANGGAL & JATUH TEMPO KREDIT ---
function getTodayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getCurrentMonthISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function parseLogDateInfo(logEntry) {
  if (logEntry.isoDate && /^\d{4}-\d{2}-\d{2}$/.test(logEntry.isoDate)) {
    const [y, m, d] = logEntry.isoDate.split('-');
    return { isoDate: logEntry.isoDate, year: y, month: `${y}-${m}`, dayNum: parseInt(d, 10), monthNum: parseInt(m, 10), hour: logEntry.hour ?? 12 };
  }
  const match = String(logEntry.date || '').match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:[^\d]+(\d{1,2}))?/);
  if (match) {
    const day = String(match[1]).padStart(2, '0');
    const mon = String(match[2]).padStart(2, '0');
    const yr = match[3];
    const hr = match[4] ? parseInt(match[4], 10) : 12;
    return { isoDate: `${yr}-${mon}-${day}`, year: yr, month: `${yr}-${mon}`, dayNum: parseInt(day, 10), monthNum: parseInt(mon, 10), hour: hr };
  }
  const today = getTodayISO();
  const [y, m, d] = today.split('-');
  return { isoDate: today, year: y, month: `${y}-${m}`, dayNum: parseInt(d, 10), monthNum: parseInt(m, 10), hour: 12 };
}

function addDaysISO(days) {
  const d = new Date();
  d.setDate(d.getDate() + Number(days || 0));
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatIndoDate(isoStr) {
  if (!isoStr) return '-';
  const parts = isoStr.split('-');
  if (parts.length !== 3) return isoStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function getDiffDaysFromToday(isoDueDate) {
  if (!isoDueDate) return null;
  const today = new Date(getTodayISO() + 'T00:00:00');
  const due = new Date(isoDueDate + 'T00:00:00');
  return Math.round((due - today) / (1000 * 60 * 60 * 24));
}

// --- STATUS BARANG EXPIRED ---
function getProductExpiryStatus(p) {
  if (!p.expDate) {
    return { code: 'NO_DATE', label: 'Belum Diisi', badgeColor: '#57534e', badgeBg: 'rgba(148,163,184,0.2)', daysLeft: null };
  }
  const diff = getDiffDaysFromToday(p.expDate);
  if (diff < 0) {
    return { code: 'EXPIRED', label: `🚨 EXPIRED (${Math.abs(diff)} hr lalu)`, badgeColor: '#be123c', badgeBg: 'rgba(225,29,72,0.18)', daysLeft: diff };
  }
  if (diff === 0) {
    return { code: 'EXPIRED', label: '🚨 EXPIRED HARI INI', badgeColor: '#be123c', badgeBg: 'rgba(225,29,72,0.18)', daysLeft: 0 };
  }
  if (diff <= 30) {
    return { code: 'SOON', label: `⏳ Hampir Exp (${diff} hr lagi)`, badgeColor: '#b45309', badgeBg: 'rgba(245,158,11,0.22)', daysLeft: diff };
  }
  return { code: 'SAFE', label: `✅ Aman (${diff} hr lagi)`, badgeColor: '#059669', badgeBg: 'rgba(16,185,129,0.16)', daysLeft: diff };
}

function updateProductExpDate(pid, newDate) {
  if (currentUser?.role !== 'USER') return;
  const p = products.find(x => x.id === pid);
  if (!p) return;
  p.expDate = newDate || '';
  saveData();
  refreshAll();
}

function disposeExpiredStock(pid) {
  if (currentUser?.role !== 'USER') return alert('Akses ditolak!');
  const p = products.find(x => x.id === pid);
  if (!p || p.stockPcs <= 0) return alert('Stok produk ini sudah 0.');
  if (!confirm(`Tarik / musnahkan seluruh sisa stok "${p.name}" (${p.stockPcs} Pcs) karena expired?`)) return;
  const removedPcs = p.stockPcs;
  p.stockPcs = 0;
  logs.unshift({
    type: 'EXPIRED_OUT',
    productName: p.name,
    qtyLabel: `${removedPcs} Pcs [Tarik Expired]`,
    isoDate: getTodayISO(),
    date: new Date().toLocaleString('id-ID')
  });
  saveData();
  refreshAll();
}

function applyClearancePromo(pid) {
  if (currentUser?.role !== 'USER') return alert('Akses ditolak!');
  const p = products.find(x => x.id === pid);
  if (!p) return;
  p.discType = 'PERCENT';
  p.discValue = Math.max(Number(p.discValue) || 0, 25);
  saveData();
  refreshAll();
  alert(`Diskon cuci gudang 25% diterapkan pada "${p.name}" agar cepat habis sebelum expired!`);
}

function updateGlobalExpiredAlert() {
  const expiredItems = products.filter(p => p.stockPcs > 0 && getProductExpiryStatus(p).code === 'EXPIRED');
  const soonItems = products.filter(p => p.stockPcs > 0 && getProductExpiryStatus(p).code === 'SOON');
  const alertBox = document.getElementById('global-expired-alert');
  const alertTxt = document.getElementById('global-expired-text');
  if (!alertBox || !alertTxt) return;

  if (!expiredItems.length && !soonItems.length) {
    alertBox.classList.add('hidden');
    return;
  }

  const msgs = [];
  if (expiredItems.length) msgs.push(`${expiredItems.length} produk SUDAH EXPIRED (${expiredItems.map(x => x.name).join(', ')})`);
  if (soonItems.length) msgs.push(`${soonItems.length} produk hampir expired ≤ 30 hari (${soonItems.map(x => x.name).join(', ')})`);
  alertTxt.textContent = msgs.join(' | ');
  alertBox.classList.remove('hidden');
}

function renderExpiredSection() {
  const q = (document.getElementById('search-expired-list')?.value || '').toLowerCase();
  const filterSt = document.getElementById('filter-expired-status')?.value || 'ALL';

  const expiredWithStock = products.filter(p => p.stockPcs > 0 && getProductExpiryStatus(p).code === 'EXPIRED');
  const soonWithStock = products.filter(p => p.stockPcs > 0 && getProductExpiryStatus(p).code === 'SOON');
  const riskLoss = [...expiredWithStock, ...soonWithStock].reduce((sum, p) => {
    const pr = getProductPricing(p);
    return sum + (p.stockPcs * pr.buyPcs);
  }, 0);

  if (document.getElementById('exp-stat-expired')) document.getElementById('exp-stat-expired').textContent = `${expiredWithStock.length} Produk`;
  if (document.getElementById('exp-stat-soon')) document.getElementById('exp-stat-soon').textContent = `${soonWithStock.length} Produk`;
  if (document.getElementById('exp-stat-loss')) document.getElementById('exp-stat-loss').textContent = formatRupiah(riskLoss);

  const list = products
    .filter(p => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q))
    .filter(p => {
      if (filterSt === 'ALL') return true;
      return getProductExpiryStatus(p).code === filterSt;
    })
    .sort((a, b) => (a.expDate || '9999-12-31').localeCompare(b.expDate || '9999-12-31'));

  const tbody = document.getElementById('expired-table-body');
  if (!tbody) return;

  tbody.innerHTML = list.map(p => {
    const st = getProductExpiryStatus(p);
    const pr = getProductPricing(p);
    const modalVal = p.stockPcs * pr.buyPcs;
    const rowBg = st.code === 'EXPIRED' && p.stockPcs > 0 ? 'background:rgba(225,29,72,0.09);' : st.code === 'SOON' && p.stockPcs > 0 ? 'background:rgba(245,158,11,0.09);' : '';
    return `<tr style="border-bottom:1px solid var(--border-color);${rowBg}">
      <td style="padding:10px 12px;">
        <div style="font-weight:800;">${escapeHTML(p.name)}</div>
        <div style="font-size:11px;color:var(--text-muted);">${escapeHTML(p.sku)}</div>
      </td>
      <td style="padding:10px 12px;">
        <input type="date" value="${escapeHTML(p.expDate || '')}" onchange="updateProductExpDate('${p.id}', this.value)" class="form-input" style="width:auto;padding:4px 8px;font-size:11px;">
      </td>
      <td style="padding:10px 12px;">
        <span style="padding:3px 9px;border-radius:999px;font-size:10px;font-weight:800;background:${st.badgeBg};color:${st.badgeColor};">${st.label}</span>
      </td>
      <td style="padding:10px 12px;text-align:center;">
        <div style="font-weight:800;">${p.stockPcs} Pcs</div>
        <div style="font-size:10px;color:var(--text-muted);">${formatPcsToBreakdown(p.stockPcs, p.boxPerKarton, p.pcsPerBox)}</div>
      </td>
      <td style="padding:10px 12px;text-align:right;font-weight:700;">${formatRupiah(modalVal)}</td>
      <td style="padding:10px 12px;text-align:right;">
        <div style="display:flex;gap:5px;justify-content:flex-end;flex-wrap:wrap;">
          ${st.code === 'SOON' && p.stockPcs > 0 ? `<button type="button" onclick="applyClearancePromo('${p.id}')" class="btn-action btn-amber" style="padding:4px 8px;font-size:10px;">Promo 25%</button>` : ''}
          ${p.stockPcs > 0 ? `<button type="button" onclick="disposeExpiredStock('${p.id}')" class="btn-action btn-rose" style="padding:4px 8px;font-size:10px;">Tarik Stok</button>` : '<span style="font-size:11px;color:var(--text-muted);">Stok 0</span>'}
        </div>
      </td>
    </tr>`;
  }).join('') || '<tr><td colspan="6" style="padding:16px;text-align:center;color:var(--text-muted);">Belum ada produk yang sesuai filter.</td></tr>';
}

function getCustomerCreditDueStatus(c) {
  const bal = Number(c.creditBalance) || 0;
  if (bal <= 0 || !c.nextDueDate) return { isOverdue: false, overdueDays: 0, dueText: '' };
  const diff = getDiffDaysFromToday(c.nextDueDate);
  if (diff < 0) {
    return {
      isOverdue: true,
      overdueDays: Math.abs(diff),
      dueText: `🚨 LEWAT JATUH TEMPO ${Math.abs(diff)} HARI (${formatIndoDate(c.nextDueDate)})`
    };
  }
  if (diff === 0) {
    return { isOverdue: true, overdueDays: 0, dueText: `⚠️ JATUH TEMPO HARI INI (${formatIndoDate(c.nextDueDate)})` };
  }
  return {
    isOverdue: false,
    overdueDays: 0,
    dueText: `⏳ Tempo s/d ${formatIndoDate(c.nextDueDate)} (${diff} hari lagi)`
  };
}

function updateGlobalOverdueAlert() {
  const overdueCusts = customers.filter(c => getCustomerCreditDueStatus(c).isOverdue);
  const globalAlert = document.getElementById('global-overdue-alert');
  const globalText = document.getElementById('global-overdue-text');
  const tabBanner = document.getElementById('customer-tab-overdue-banner');
  const tabList = document.getElementById('customer-tab-overdue-list');

  if (!overdueCusts.length) {
    if (globalAlert) globalAlert.classList.add('hidden');
    if (tabBanner) tabBanner.classList.add('hidden');
    return;
  }

  const namesSummary = overdueCusts.map(c => {
    const st = getCustomerCreditDueStatus(c);
    return `${c.name} (${formatRupiah(c.creditBalance)} — ${st.overdueDays === 0 ? 'Hari Ini' : 'Telat ' + st.overdueDays + ' hr'})`;
  }).join(' | ');

  if (globalAlert && globalText) {
    globalText.textContent = `${overdueCusts.length} Pelanggan: ${namesSummary}`;
    globalAlert.classList.remove('hidden');
  }
  if (tabBanner && tabList) {
    tabList.innerHTML = overdueCusts.map(c => {
      const st = getCustomerCreditDueStatus(c);
      return `• ${escapeHTML(c.name)} (${escapeHTML(c.phone)}) — Sisa Kredit: <b>${formatRupiah(c.creditBalance)}</b> (${st.dueText})`;
    }).join('<br>');
    tabBanner.classList.remove('hidden');
  }
}

function jumpToOverdueCustomers() {
  switchTab('pelanggan');
  const filterSel = document.getElementById('filter-customer-type');
  if (filterSel) {
    filterSel.value = 'OVERDUE';
    renderCustomerSection();
  }
}

// --- KOMPRESI GAMBAR, FOTO PRODUK & PENCOCOKAN OTOMATIS SAAT SCAN ---
function compressImageFile(file, maxWidth = 480, quality = 0.75) {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function computeImageSignature16(dataUrl) {
  return new Promise(resolve => {
    if (!dataUrl) return resolve(null);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 16;
      canvas.height = 16;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, 16, 16);
      resolve(ctx.getImageData(0, 0, 16, 16).data);
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function compareImageSimilarity(sigA, sigB) {
  if (!sigA || !sigB) return 0;
  let totalDiff = 0;
  const pixelCount = sigA.length / 4;
  for (let i = 0; i < sigA.length; i += 4) {
    const dr = Math.abs(sigA[i] - sigB[i]);
    const dg = Math.abs(sigA[i + 1] - sigB[i + 1]);
    const db = Math.abs(sigA[i + 2] - sigB[i + 2]);
    totalDiff += (dr + dg + db) / 3;
  }
  return Math.max(0, Math.round((1 - (totalDiff / pixelCount) / 255) * 100));
}

async function autoMatchProductByScanPhoto(scanDataUrl) {
  const selectEl = document.getElementById('scanner-matched-product');
  if (!selectEl || !scanDataUrl) return;

  const productsWithPhoto = products.filter(p => p.photo);
  if (!productsWithPhoto.length) {
    updateScannerMatchedPreview('⚠️ Belum ada foto produk tersimpan di Data Stok');
    return;
  }

  const scanSig = await computeImageSignature16(scanDataUrl);
  let bestMatch = null;

  for (const prod of productsWithPhoto) {
    const prodSig = await computeImageSignature16(prod.photo);
    const score = compareImageSimilarity(scanSig, prodSig);
    if (!bestMatch || score > bestMatch.score) {
      bestMatch = { prod, score };
    }
  }

  if (bestMatch && bestMatch.prod) {
    selectEl.value = bestMatch.prod.id;
    updateScannerMatchedPreview(`✅ Scan Foto Cocok (${bestMatch.score}%) dengan Stok`);
  } else {
    updateScannerMatchedPreview();
  }
}

function updateScannerMatchedPreview(customLabel) {
  const pid = document.getElementById('scanner-matched-product')?.value;
  const card = document.getElementById('scanner-matched-stock-card');
  const imgEl = document.getElementById('scanner-matched-stock-img');
  const badgeEl = document.getElementById('scanner-match-badge');
  const nameEl = document.getElementById('scanner-match-name');
  const stockEl = document.getElementById('scanner-match-stock');
  if (!card) return;

  const prod = products.find(p => p.id === pid);
  if (!prod) {
    if (customLabel) {
      card.classList.remove('hidden');
      badgeEl.textContent = customLabel;
      nameEl.textContent = 'Pilih produk secara manual atau buat baru';
      stockEl.textContent = '-';
      imgEl.src = 'icon-512.png';
    } else {
      card.classList.add('hidden');
    }
    return;
  }

  card.classList.remove('hidden');
  badgeEl.textContent = customLabel || (prod.photo ? '📷 Foto Produk dari Stok' : '📦 Produk Terpilih (Belum ada foto stok)');
  nameEl.textContent = `${prod.name} (${prod.sku})`;
  stockEl.textContent = `Stok: ${formatPcsToBreakdown(prod.stockPcs, prod.boxPerKarton, prod.pcsPerBox)} (${prod.stockPcs} Pcs)`;

  imgEl.src = prod.photo || 'icon-512.png';
  imgEl.style.display = 'block';
}

async function handleProductPhotoUpload(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  productPhotoDataUrl = await compressImageFile(file, 360, 0.78);
  setProductPhotoPreviewUI(productPhotoDataUrl);
}

function setProductPhotoPreviewUI(src) {
  const wrap = document.getElementById('manual-product-photo-preview-wrap');
  const img = document.getElementById('manual-product-photo-preview');
  if (!wrap || !img) return;
  if (src) {
    img.src = src;
    wrap.classList.remove('hidden');
  } else {
    img.src = '';
    wrap.classList.add('hidden');
  }
}

function clearProductPhotoPreview() {
  productPhotoDataUrl = '';
  const inp = document.getElementById('manual-product-photo-input');
  if (inp) inp.value = '';
  setProductPhotoPreviewUI('');
}

function updateUnitConversionPreview() {
  const ctn = Math.max(0, parseInt(document.getElementById('manual-stock-karton')?.value) || 0);
  const box = Math.max(1, parseInt(document.getElementById('manual-box-per-karton')?.value) || 1);
  const pcs = Math.max(1, parseInt(document.getElementById('manual-pcs-per-box')?.value) || 1);
  const totalPcs = ctn * box * pcs;
  const el = document.getElementById('unit-conversion-summary');
  if (el) {
    el.textContent = `1 CTN = ${box} BOX • 1 BOX = ${pcs} PCS • Total Stok: ${totalPcs.toLocaleString('id-ID')} PCS`;
  }
}

// --- FOTO KTP & EKSTRAKSI ALAMAT OTOMATIS (OCR) ---
function parseIndonesianKtpText(rawText) {
  if (!rawText) return { address: '', name: '' };
  const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  let extractedName = '';
  let addressParts = [];
  let capturingAddress = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const upper = line.toUpperCase();

    if (!extractedName && /^NAMA\b/i.test(upper)) {
      extractedName = line.replace(/^NAMA\s*:?\s*/i, '').trim();
      continue;
    }

    if (/^ALAMAT\b/i.test(upper)) {
      capturingAddress = true;
      const afterLabel = line.replace(/^ALAMAT\s*:?\s*/i, '').trim();
      if (afterLabel) addressParts.push(afterLabel);
      continue;
    }

    if (capturingAddress) {
      if (/^(AGAMA|STATUS|PEKERJAAN|KEWARGANEGARAAN|BERLAKU|GOL)/i.test(upper)) {
        capturingAddress = false;
      } else {
        const cleaned = line
          .replace(/^RT\s*\/?\s*RW\s*:?\s*/i, 'RT/RW ')
          .replace(/^KEL\s*\/?\s*DESA\s*:?\s*/i, 'Kel. ')
          .replace(/^KECAMATAN\s*:?\s*/i, 'Kec. ')
          .trim();
        if (cleaned) addressParts.push(cleaned);
      }
    }
  }

  return {
    name: extractedName,
    address: addressParts.join(', ').replace(/\s+/g, ' ').trim()
  };
}

async function extractTextFromKtpDataUrl(dataUrl) {
  try {
    if ('TextDetector' in window) {
      const img = new Image();
      img.src = dataUrl;
      await img.decode();
      const detector = new window.TextDetector();
      const blocks = await detector.detect(img);
      const text = blocks.map(b => b.rawValue).join('\n');
      if (text.trim()) return text;
    }
  } catch (e) {}

  try {
    if (!window.Tesseract) {
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
        s.onload = resolve;
        s.onerror = reject;
        document.head.appendChild(s);
      });
    }
    if (window.Tesseract) {
      const res = await window.Tesseract.recognize(dataUrl, 'ind+eng');
      return res?.data?.text || '';
    }
  } catch (e) {}
  return '';
}

async function handleKtpUpload(event, targetContext) {
  const file = event.target.files?.[0];
  if (!file) return;

  const isOrder = targetContext === 'ORDER';
  const wrapEl = document.getElementById(isOrder ? 'order-ktp-preview-wrap' : 'modal-ktp-preview-wrap');
  const imgEl = document.getElementById(isOrder ? 'order-ktp-preview-img' : 'modal-ktp-preview-img');
  const statusEl = document.getElementById(isOrder ? 'order-ktp-ocr-status' : 'modal-ktp-ocr-status');
  const addrInput = document.getElementById(isOrder ? 'new-cust-address' : 'modal-cust-address');
  const nameInput = document.getElementById(isOrder ? 'new-cust-name' : 'modal-cust-name');

  const compressedUrl = await compressImageFile(file, 760, 0.72);
  if (isOrder) orderKtpDataUrl = compressedUrl;
  else modalKtpDataUrl = compressedUrl;

  imgEl.src = compressedUrl;
  wrapEl.classList.remove('hidden');
  statusEl.textContent = '⏳ Membaca alamat dari foto KTP...';

  const ocrText = await extractTextFromKtpDataUrl(compressedUrl);
  const parsed = parseIndonesianKtpText(ocrText);

  if (parsed.address) {
    addrInput.value = parsed.address;
    statusEl.textContent = '✅ Foto KTP tersimpan & Alamat otomatis terisi!';
  } else {
    statusEl.textContent = '✅ Foto KTP tersimpan (Silakan lengkapi alamat di bawah)';
  }

  if (parsed.name && !nameInput.value.trim()) {
    nameInput.value = parsed.name;
  }
}

function viewCustomerKtpModal(custId) {
  const c = customers.find(x => x.id === custId);
  if (!c || !c.ktpPhoto) return alert('Pelanggan ini belum memiliki foto KTP tersimpan.');
  document.getElementById('view-ktp-title').textContent = `🪪 KTP: ${c.name}`;
  document.getElementById('view-ktp-full-img').src = c.ktpPhoto;
  document.getElementById('view-ktp-address-info').innerHTML = `<b>No. HP:</b> ${escapeHTML(c.phone)}<br><b>Alamat:</b> ${escapeHTML(c.address || '-')}`;
  document.getElementById('modal-view-ktp').classList.remove('hidden');
}

// --- STATUS LOYALITAS PELANGGAN ---
function getCustomerLoyaltyStatus(c) {
  const count = Number(c.orderCount) || 0;
  const spent = Number(c.totalSpent) || 0;
  if (count >= 5 || spent >= 2000000) {
    return { label: '👑 VIP LOYAL', isLoyal: true, color: '#b45309', bg: 'rgba(245, 158, 11, 0.25)' };
  }
  if (count >= 3 || spent >= 500000) {
    return { label: '⭐ PELANGGAN LOYAL', isLoyal: true, color: '#059669', bg: 'rgba(16, 185, 129, 0.2)' };
  }
  return { label: '🌱 PELANGGAN BARU', isLoyal: false, color: '#57534e', bg: 'rgba(148, 163, 184, 0.2)' };
}

// --- PILIHAN PELANGGAN & TEMPO KREDIT SAAT ORDER ---
function handleOrderCustomerModeChange() {
  const mode = document.getElementById('order-customer-mode').value;
  document.getElementById('cust-box-guest').classList.toggle('hidden', mode !== 'GUEST');
  document.getElementById('cust-box-existing').classList.toggle('hidden', mode !== 'EXISTING');
  document.getElementById('cust-box-new').classList.toggle('hidden', mode !== 'NEW');
  if (mode === 'EXISTING') {
    populateExistingCustomerDropdown();
    showSelectedCustomerInfo();
  }
}

function populateExistingCustomerDropdown() {
  const sel = document.getElementById('order-existing-customer-select');
  if (!sel) return;
  if (!customers.length) {
    sel.innerHTML = '<option value="">-- Belum ada pelanggan terdaftar --</option>';
    return;
  }
  sel.innerHTML = customers.map(c => {
    const st = getCustomerLoyaltyStatus(c);
    return `<option value="${c.id}">${escapeHTML(c.name)} (${escapeHTML(c.phone)}) — ${st.label}</option>`;
  }).join('');
}

function showSelectedCustomerInfo() {
  const id = document.getElementById('order-existing-customer-select')?.value;
  const infoEl = document.getElementById('selected-customer-badge-info');
  const c = customers.find(x => x.id === id);
  if (!c || !infoEl) {
    if (infoEl) infoEl.innerHTML = '';
    return;
  }
  const st = getCustomerLoyaltyStatus(c);
  const dueSt = getCustomerCreditDueStatus(c);
  infoEl.innerHTML = `<span style="font-weight:800;color:${st.color};">${st.label}</span> • Alamat: ${escapeHTML(c.address || '-')} • Kredit: <b style="color:#e11d48;">${formatRupiah(c.creditBalance || 0)}</b> ${dueSt.dueText ? `<br><span style="color:#be123c;font-weight:700;">${dueSt.dueText}</span>` : ''}`;
}

function getSelectedCreditDueDateISO() {
  const tempoVal = document.getElementById('order-credit-tempo')?.value || '7';
  if (tempoVal === 'CUSTOM') {
    return document.getElementById('order-credit-custom-date')?.value || addDaysISO(7);
  }
  return addDaysISO(parseInt(tempoVal, 10) || 7);
}

function updateCreditDueDatePreview() {
  const tempoVal = document.getElementById('order-credit-tempo')?.value || '7';
  const customInput = document.getElementById('order-credit-custom-date');
  if (customInput) {
    customInput.classList.toggle('hidden', tempoVal !== 'CUSTOM');
    if (tempoVal === 'CUSTOM' && !customInput.value) customInput.value = addDaysISO(7);
  }
  const dueIso = getSelectedCreditDueDateISO();
  const txtEl = document.getElementById('credit-due-date-text');
  if (txtEl) txtEl.textContent = formatIndoDate(dueIso);
}

function handlePaymentMethodChange() {
  const method = document.getElementById('order-payment-method').value;
  const lbl = document.getElementById('paid-input-label');
  const exactBtn = document.getElementById('btn-exact-payment');
  const tempoBox = document.getElementById('credit-tempo-box');

  if (method === 'KREDIT') {
    lbl.textContent = 'Uang Muka / DP (Rp)';
    exactBtn.textContent = 'DP Rp 0';
    if (tempoBox) tempoBox.classList.remove('hidden');
    updateCreditDueDatePreview();
  } else {
    lbl.textContent = 'Uang Dibayar (Rp)';
    exactBtn.textContent = 'Uang Pas';
    if (tempoBox) tempoBox.classList.add('hidden');
  }
  updatePaymentChange();
}

function setExactPayment() {
  const method = document.getElementById('order-payment-method').value;
  document.getElementById('order-paid-input').value = method === 'KREDIT' ? 0 : calculateCartTotals().grandTotal;
  updatePaymentChange();
}

function updatePaymentChange() {
  const grand = calculateCartTotals().grandTotal;
  const method = document.getElementById('order-payment-method')?.value || 'CASH';
  const paid = parseFloat(document.getElementById('order-paid-input').value) || 0;
  const lbl = document.getElementById('cart-change-label');
  const amt = document.getElementById('cart-change-amount');

  if (method === 'KREDIT') {
    const sisaKredit = Math.max(0, grand - paid);
    lbl.textContent = 'Sisa Kredit (Hutang):';
    amt.textContent = formatRupiah(sisaKredit);
    amt.style.color = sisaKredit > 0 ? '#e11d48' : '#059669';
  } else {
    const diff = paid - grand;
    lbl.textContent = diff >= 0 ? 'Kembalian:' : 'Kurang Bayar:';
    amt.textContent = formatRupiah(Math.abs(diff));
    amt.style.color = diff >= 0 ? '#059669' : '#e11d48';
  }
}

// --- MODAL DAFTAR PELANGGAN & BAYAR KREDIT ---
function openAddCustomerModal() {
  modalKtpDataUrl = '';
  document.getElementById('modal-cust-name').value = '';
  document.getElementById('modal-cust-phone').value = '';
  document.getElementById('modal-cust-address').value = '';
  document.getElementById('modal-ktp-preview-wrap').classList.add('hidden');
  document.getElementById('modal-add-customer').classList.remove('hidden');
}
function closeAddCustomerModal() {
  document.getElementById('modal-add-customer').classList.add('hidden');
}

function saveManualCustomer(e) {
  e.preventDefault();
  const name = document.getElementById('modal-cust-name').value.trim();
  const phone = document.getElementById('modal-cust-phone').value.trim();
  const address = document.getElementById('modal-cust-address').value.trim();
  customers.unshift({
    id: 'c' + Date.now(),
    name, phone, address,
    ktpPhoto: modalKtpDataUrl || '',
    orderCount: 0,
    totalSpent: 0,
    cashSpent: 0,
    creditSpent: 0,
    creditBalance: 0,
    nextDueDate: '',
    createdAt: new Date().toLocaleDateString('id-ID')
  });
  modalKtpDataUrl = '';
  saveData();
  closeAddCustomerModal();
  refreshAll();
}

function openPayCreditModal(custId) {
  const c = customers.find(x => x.id === custId);
  if (!c) return;
  document.getElementById('pay-credit-cust-id').value = c.id;
  document.getElementById('pay-credit-cust-info').innerHTML = `<b>${escapeHTML(c.name)}</b> (${escapeHTML(c.phone)})<br>Sisa Kredit Saat Ini: <b style="color:#e11d48;">${formatRupiah(c.creditBalance)}</b>`;
  document.getElementById('pay-credit-amount').value = c.creditBalance;
  document.getElementById('pay-credit-amount').max = c.creditBalance;
  document.getElementById('modal-pay-credit').classList.remove('hidden');
}
function closePayCreditModal() {
  document.getElementById('modal-pay-credit').classList.add('hidden');
}

function submitCreditPayment(e) {
  e.preventDefault();
  const cid = document.getElementById('pay-credit-cust-id').value;
  const payAmt = Math.max(1, parseInt(document.getElementById('pay-credit-amount').value) || 0);
  const c = customers.find(x => x.id === cid);
  if (!c) return;
  const actualPaid = Math.min(c.creditBalance, payAmt);
  c.creditBalance = Math.max(0, c.creditBalance - actualPaid);
  if (c.creditBalance === 0) c.nextDueDate = '';
  c.cashSpent = (c.cashSpent || 0) + actualPaid;

  orderInvoices.unshift({
    id: 'inv' + Date.now(),
    customerId: c.id,
    customerName: c.name,
    customerPhone: c.phone,
    paymentMethod: 'PELUNASAN KREDIT',
    itemsSummary: 'Pembayaran / Cicilan Hutang Kredit',
    total: actualPaid,
    paid: actualPaid,
    creditRemaining: c.creditBalance,
    isoDate: getTodayISO(),
    date: new Date().toLocaleString('id-ID')
  });

  saveData();
  closePayCreditModal();
  refreshAll();
  alert(`Pembayaran kredit sebesar ${formatRupiah(actualPaid)} berhasil dicatat!`);
}

function renderCustomerSection() {
  const q = (document.getElementById('search-customer-list')?.value || '').toLowerCase();
  const filterType = document.getElementById('filter-customer-type')?.value || 'ALL';

  const totalCust = customers.length;
  const loyalCount = customers.filter(c => getCustomerLoyaltyStatus(c).isLoyal).length;
  const totalCashAll = orderInvoices.filter(i => i.paymentMethod === 'CASH' || i.paymentMethod === 'PELUNASAN KREDIT').reduce((s, i) => s + (i.paid || 0), 0);
  const totalCreditAll = customers.reduce((s, c) => s + (c.creditBalance || 0), 0);

  if (document.getElementById('cust-stat-total')) document.getElementById('cust-stat-total').textContent = `${totalCust} Orang`;
  if (document.getElementById('cust-stat-loyal')) document.getElementById('cust-stat-loyal').textContent = `${loyalCount} Orang`;
  if (document.getElementById('cust-stat-cash')) document.getElementById('cust-stat-cash').textContent = formatRupiah(totalCashAll);
  if (document.getElementById('cust-stat-credit')) document.getElementById('cust-stat-credit').textContent = formatRupiah(totalCreditAll);

  const filtered = customers.filter(c => {
    const matchText = c.name.toLowerCase().includes(q) || (c.phone || '').toLowerCase().includes(q) || (c.address || '').toLowerCase().includes(q);
    if (!matchText) return false;
    if (filterType === 'OVERDUE') return getCustomerCreditDueStatus(c).isOverdue;
    if (filterType === 'LOYAL') return getCustomerLoyaltyStatus(c).isLoyal;
    if (filterType === 'CREDIT') return (c.creditBalance || 0) > 0;
    return true;
  });

  const tbody = document.getElementById('customer-list-tbody');
  if (tbody) {
    tbody.innerHTML = filtered.map(c => {
      const st = getCustomerLoyaltyStatus(c);
      const dueSt = getCustomerCreditDueStatus(c);
      const hasCredit = (c.creditBalance || 0) > 0;
      const rowBg = dueSt.isOverdue ? 'background:rgba(225,29,72,0.1);' : '';
      return `<tr style="border-bottom:1px solid var(--border-color);${rowBg}">
        <td style="padding:10px 12px;">
          <div style="font-weight:800;font-size:13px;">${escapeHTML(c.name)}</div>
          <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px;align-items:center;">
            <span style="padding:2px 8px;border-radius:999px;font-size:10px;font-weight:800;background:${st.bg};color:${st.color};">${st.label}</span>
            ${c.ktpPhoto ? `<button type="button" onclick="viewCustomerKtpModal('${c.id}')" class="btn-action btn-slate" style="padding:2px 7px;font-size:10px;">🪪 KTP</button>` : ''}
          </div>
        </td>
        <td style="padding:10px 12px;">
          <div style="font-weight:700;">📞 ${escapeHTML(c.phone || '-')}</div>
          <div style="font-size:11px;color:var(--text-muted);">📍 ${escapeHTML(c.address || '-')}</div>
        </td>
        <td style="padding:10px 12px;text-align:center;font-weight:800;">${c.orderCount || 0}x</td>
        <td style="padding:10px 12px;text-align:right;font-weight:700;color:#059669;">${formatRupiah(c.cashSpent || 0)}</td>
        <td style="padding:10px 12px;text-align:right;">
          <div style="font-weight:800;color:${hasCredit ? '#e11d48' : 'var(--text-muted)'};">${formatRupiah(c.creditBalance || 0)}</div>
          ${dueSt.dueText ? `<div style="font-size:10px;font-weight:800;color:${dueSt.isOverdue ? '#be123c' : '#d97706'};margin-top:2px;">${dueSt.dueText}</div>` : ''}
        </td>
        <td style="padding:10px 12px;text-align:right;">
          ${hasCredit ? `<button onclick="openPayCreditModal('${c.id}')" class="btn-action btn-emerald" style="padding:4px 9px;font-size:11px;">Lunasi</button>` : '<span style="font-size:11px;color:#059669;font-weight:700;">✓ Lunas</span>'}
        </td>
      </tr>`;
    }).join('') || '<tr><td colspan="6" style="padding:16px;text-align:center;color:var(--text-muted);">Belum ada data pelanggan yang sesuai.</td></tr>';
  }
  renderCustomerPaymentHistory();
}

function renderCustomerPaymentHistory() {
  const filterPay = document.getElementById('filter-history-payment')?.value || 'ALL';
  const container = document.getElementById('customer-payment-history-list');
  if (!container) return;

  const list = orderInvoices.filter(inv => {
    if (filterPay === 'CASH') return inv.paymentMethod === 'CASH' || inv.paymentMethod === 'PELUNASAN KREDIT';
    if (filterPay === 'KREDIT') return inv.paymentMethod === 'KREDIT';
    return true;
  });

  container.innerHTML = list.map(inv => {
    const isCredit = inv.paymentMethod === 'KREDIT';
    const isVoided = inv.status === 'DIBATALKAN';
    const badgeColor = isVoided ? '#6b7280' : isCredit ? '#e11d48' : '#059669';
    const badgeBg = isVoided ? 'rgba(107, 114, 128, 0.16)' : isCredit ? 'rgba(225, 29, 72, 0.16)' : 'rgba(16, 185, 129, 0.16)';
    return `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;border-radius:11px;background:rgba(245,158,11,0.08);border:1px solid var(--border-color);font-size:12px;flex-wrap:wrap;${isVoided ? 'opacity:0.65;' : ''}">
      <div>
        <div style="font-weight:800;">
          ${escapeHTML(inv.customerName)} ${inv.customerPhone ? `<span style="font-weight:600;color:var(--text-muted);">(${escapeHTML(inv.customerPhone)})</span>` : ''}
          <span style="padding:2px 8px;border-radius:6px;font-size:10px;font-weight:800;background:${badgeBg};color:${badgeColor};margin-left:4px;">${escapeHTML(isVoided ? 'DIBATALKAN' : inv.paymentMethod)}</span>
        </div>
        <div style="font-size:11px;color:var(--text-muted);margin-top:2px;">${escapeHTML(inv.itemsSummary)} • ${escapeHTML(inv.date)}</div>
      </div>
      <div style="text-align:right;display:flex;align-items:center;gap:8px;">
        <div>
          <div style="font-weight:800;font-size:13px;">${formatRupiah(inv.total)}</div>
          ${isCredit && !isVoided ? `<div style="font-size:11px;color:#e11d48;font-weight:700;">Sisa Kredit: ${formatRupiah(inv.creditRemaining)} ${inv.dueDate ? `• Tempo: ${formatIndoDate(inv.dueDate)}` : ''}</div>` : `<div style="font-size:11px;color:#059669;">Dibayar: ${formatRupiah(inv.paid)}</div>`}
        </div>
        ${!isVoided && inv.paymentMethod !== 'PELUNASAN KREDIT' ? `<button type="button" onclick="cancelOrCorrectInvoice('${inv.id}')" class="btn-action btn-rose" style="padding:4px 8px;font-size:10px;">Koreksi / Batal</button>` : ''}
      </div>
    </div>`;
  }).join('') || '<p style="font-size:12px;color:var(--text-muted);text-align:center;">Belum ada riwayat transaksi Cash maupun Kredit.</p>';
}

// --- TUTORIAL MODAL DI DALAM APP ---
function openTutorialModal(startStep = 0) {
  if (window.innerWidth <= 900) toggleSidebarMenu(false);
  tutorialStepIndex = startStep;
  renderTutorialStep();
  document.getElementById('modal-tutorial-guide').classList.remove('hidden');
}
function closeTutorialModal() { document.getElementById('modal-tutorial-guide').classList.add('hidden'); }
function changeTutorialStep(delta) {
  const next = tutorialStepIndex + delta;
  if (next < 0) return;
  if (next >= TUTORIAL_STEPS.length) {
    closeTutorialModal();
    if (currentUser?.role === 'USER') goToInitialLoginSetting();
    return;
  }
  tutorialStepIndex = next;
  renderTutorialStep();
}
function renderTutorialStep() {
  const step = TUTORIAL_STEPS[tutorialStepIndex];
  document.getElementById('tutorial-step-badge').textContent = `Langkah ${tutorialStepIndex + 1} dari ${TUTORIAL_STEPS.length}`;
  document.getElementById('tutorial-step-body').innerHTML = `<div style="font-size:15px;font-weight:800;color:var(--neon-accent);">${step.title}</div><div style="color:var(--text-main);">${step.desc}</div>`;
  document.getElementById('btn-tut-prev').style.visibility = tutorialStepIndex === 0 ? 'hidden' : 'visible';
  document.getElementById('btn-tut-next').textContent = tutorialStepIndex === TUTORIAL_STEPS.length - 1 ? 'Masuk Setting Login →' : 'Selanjutnya →';
}

function goToInitialLoginSetting() {
  switchTab('toko');
  const targetAcc = userAccounts.find(a => a.id === currentUser?.id) || userAccounts[0];
  if (targetAcc) editUserAccount(targetAcc.id);
}

function markInitialSetupDone() {
  initialSetupDone = true;
  localStorage.setItem('sp_initial_setup_done', 'true');
  document.getElementById('setup-alert-banner').classList.add('hidden');
  switchTab('order');
}

async function handleLogin(e) {
  e.preventDefault();
  const u = document.getElementById('login-username').value.trim().toLowerCase();
  const p = document.getElementById('login-password').value;
  const hashedInput = await hashPassword(p);

  const found = userAccounts.find(a =>
    a.username === u && (a.passwordHash ? a.passwordHash === hashedInput : a.password === p)
  );

  if (!found) {
    playClickTone(240, 0.12);
    return document.getElementById('login-error-msg').classList.remove('hidden');
  }

  if (!found.passwordHash) {
    found.passwordHash = hashedInput;
    delete found.password;
    saveData();
  }

  currentUser = { id: found.id, username: found.username, fullName: found.fullName, role: found.role };
  sessionStorage.setItem('sp_logged_in_user', JSON.stringify(currentUser));
  playClickTone(920, 0.08);
  initApp();
}

function logoutUser() {
  currentUser = null;
  sessionStorage.removeItem('sp_logged_in_user');
  location.reload();
}

function initDashboardFilterInputs() {
  const dateInp = document.getElementById('dash-filter-date');
  const monthInp = document.getElementById('dash-filter-month');
  const yearSel = document.getElementById('dash-filter-year');
  const now = new Date();
  const currentYear = now.getFullYear();

  if (dateInp && !dateInp.value) dateInp.value = getTodayISO();
  if (monthInp && !monthInp.value) monthInp.value = getCurrentMonthISO();
  if (yearSel && !yearSel.options.length) {
    const years = new Set([currentYear - 2, currentYear - 1, currentYear, currentYear + 1]);
    logs.forEach(l => {
      const info = parseLogDateInfo(l);
      if (info.year) years.add(Number(info.year));
    });
    yearSel.innerHTML = Array.from(years).sort((a, b) => b - a).map(y => `<option value="${y}" ${y === currentYear ? 'selected' : ''}>Tahun ${y}</option>`).join('');
  }
}

function handleDashboardFilterModeChange() {
  const mode = document.getElementById('dash-filter-mode')?.value || 'MONTH';
  document.getElementById('dash-filter-date')?.classList.toggle('hidden', mode !== 'DATE');
  document.getElementById('dash-filter-month')?.classList.toggle('hidden', mode !== 'MONTH');
  document.getElementById('dash-filter-year')?.classList.toggle('hidden', mode !== 'YEAR');
  renderClosingDashboard();
}

function initApp() {
  const savedTheme = localStorage.getItem('sp_theme_mode_v3') || 'light';
  document.documentElement.classList.toggle('dark', savedTheme === 'dark');
  updateThemeButtonUI();
  updateSoundButtonUI();
  initDashboardFilterInputs();
  document.getElementById('modal-tutorial-guide')?.classList.add('hidden');

  if (initialSetupDone) {
    const hint = document.getElementById('first-time-login-hint');
    if (hint) hint.classList.add('hidden');
  }

  if (!currentUser) {
    if (!initialSetupDone) {
      onboardingStepIndex = 0;
      renderOnboardingStep();
      document.getElementById('onboarding-screen')?.classList.remove('hidden');
      document.getElementById('login-screen')?.classList.add('hidden');
    } else {
      document.getElementById('onboarding-screen')?.classList.add('hidden');
      document.getElementById('login-screen')?.classList.remove('hidden');
    }
    return;
  }

  document.getElementById('onboarding-screen')?.classList.add('hidden');
  document.getElementById('login-screen')?.classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');
  document.getElementById('sidebar-user-fullname').textContent = `${currentUser.fullName} (${currentUser.role})`;
  document.getElementById('order-sales-name').value = currentUser.fullName;

  const isSales = currentUser.role === 'SALES';
  document.querySelectorAll('.user-only-menu').forEach(el => el.classList.toggle('hidden', isSales));

  if (!isSales && !initialSetupDone) {
    document.getElementById('setup-alert-banner').classList.remove('hidden');
    goToInitialLoginSetting();
  } else {
    document.getElementById('setup-alert-banner').classList.add('hidden');
    switchTab('order');
  }
}

function switchTab(tab) {
  if (currentUser?.role === 'SALES' && !['order', 'pelanggan'].includes(tab)) tab = 'order';
  document.querySelectorAll('.tab-content').forEach(el => el.classList.add('hidden'));
  document.getElementById(`tab-${tab}`).classList.remove('hidden');
  document.querySelectorAll('.nav-btn-desk').forEach(b => b.classList.remove('active-tab'));
  const activeBtn = document.getElementById(`desk-nav-${tab}`);
  if (activeBtn) activeBtn.classList.add('active-tab');
  const titles = { toko: 'TOKO & SETTING LOGIN', pelanggan: 'LIST PELANGGAN & KREDIT', expired: 'BARANG EXPIRED & KADALUARSA', dashboard: 'DASHBOARD & SARAN BISNIS' };
  document.getElementById('page-title').textContent = titles[tab] || tab.toUpperCase();

  if (window.innerWidth <= 900) toggleSidebarMenu(false);
  refreshAll();
}

function toggleDarkMode() {
  const isDark = document.documentElement.classList.toggle('dark');
  localStorage.setItem('sp_theme_mode_v3', isDark ? 'dark' : 'light');
  updateThemeButtonUI();
}

function updateThemeButtonUI() {
  const btn = document.getElementById('btn-theme-toggle');
  const isDark = document.documentElement.classList.contains('dark');
  if (btn) btn.textContent = isDark ? '☀️ Kuning Glossy' : '🌙 Neon Dark';
}

// --- SETTING AKUN LOGIN ---
function renderUserAccounts() {
  const container = document.getElementById('user-accounts-list');
  if (!container) return;
  container.innerHTML = userAccounts.map(acc => `
    <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:12px;background:rgba(245,158,11,0.12);border:1px solid var(--border-color);font-size:12px;">
      <div>
        <div style="font-weight:800;">${escapeHTML(acc.fullName)} <span class="neon-badge" style="padding:2px 6px;border-radius:6px;font-size:10px;">${escapeHTML(acc.role)}</span></div>
        <div style="color:var(--text-muted);margin-top:2px;">User: <b>${escapeHTML(acc.username)}</b> • Pass: <b>•••••••• (Terenkripsi)</b></div>
      </div>
      <div style="display:flex;gap:6px;">
        <button type="button" onclick="editUserAccount('${acc.id}')" class="btn-action btn-amber" style="padding:5px 9px;font-size:11px;">Edit</button>
        ${userAccounts.length > 1 ? `<button type="button" onclick="deleteUserAccount('${acc.id}')" class="btn-action btn-rose" style="padding:5px 9px;font-size:11px;">Hapus</button>` : ''}
      </div>
    </div>
  `).join('');
}

function editUserAccount(id) {
  const acc = userAccounts.find(a => a.id === id);
  if (!acc) return;
  document.getElementById('acc-edit-id').value = acc.id;
  document.getElementById('acc-fullname').value = acc.fullName;
  document.getElementById('acc-role').value = acc.role;
  document.getElementById('acc-username').value = acc.username;
  document.getElementById('acc-password').value = '';
  document.getElementById('acc-password').placeholder = 'Masukkan Password Baru *';
  document.getElementById('btn-save-account').textContent = 'Update Akun Login';
}

function resetAccountForm() {
  document.getElementById('acc-edit-id').value = '';
  document.getElementById('acc-fullname').value = '';
  document.getElementById('acc-role').value = 'SALES';
  document.getElementById('acc-username').value = '';
  document.getElementById('acc-password').value = '';
  document.getElementById('acc-password').placeholder = 'Password Login';
  document.getElementById('btn-save-account').textContent = 'Simpan Akun Login';
}

async function saveUserAccount(e) {
  e.preventDefault();
  if (currentUser?.role !== 'USER') return alert('Akses ditolak! Hanya Admin (USER) yang dapat mengubah akun.');
  const editId = document.getElementById('acc-edit-id').value;
  const fullName = document.getElementById('acc-fullname').value.trim();
  const role = document.getElementById('acc-role').value;
  const username = document.getElementById('acc-username').value.trim().toLowerCase();
  const password = document.getElementById('acc-password').value.trim();
  if (userAccounts.some(a => a.username === username && a.id !== editId)) return alert('Username sudah digunakan akun lain!');

  const passwordHash = await hashPassword(password);

  if (editId) {
    const idx = userAccounts.findIndex(a => a.id === editId);
    if (idx !== -1) userAccounts[idx] = { id: editId, fullName, role, username, passwordHash };
  } else {
    userAccounts.push({ id: 'u' + Date.now(), fullName, role, username, passwordHash });
  }
  initialSetupDone = true;
  localStorage.setItem('sp_initial_setup_done', 'true');
  document.getElementById('setup-alert-banner').classList.add('hidden');
  saveData(); resetAccountForm(); renderUserAccounts();
  alert('Akun login berhasil disimpan dengan enkripsi keamanan!');
}

function deleteUserAccount(id) {
  if (currentUser?.role !== 'USER') return alert('Akses ditolak!');
  if (currentUser && currentUser.id === id) return alert('Tidak bisa menghapus akun yang sedang dipakai login!');
  if (!confirm('Hapus akun login ini?')) return;
  userAccounts = userAccounts.filter(a => a.id !== id);
  saveData(); renderUserAccounts();
}

// --- SCANNER 2-IN-1: AUTO BARCODE / QR CODE + PENCOCOKAN FOTO STOK ---
async function startLiveBarcodeDetection(videoEl) {
  if (barcodeScanTimer) {
    clearInterval(barcodeScanTimer);
    barcodeScanTimer = null;
  }
  if (!('BarcodeDetector' in window)) return;

  try {
    const detector = new window.BarcodeDetector({
      formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code']
    });
    barcodeScanTimer = setInterval(async () => {
      if (!scannerStream || videoEl.classList.contains('hidden') || videoEl.readyState < 2) return;
      try {
        const barcodes = await detector.detect(videoEl);
        if (barcodes && barcodes.length > 0) {
          const codeValue = String(barcodes[0].rawValue || '').trim();
          if (codeValue) handleDetectedBarcode(codeValue);
        }
      } catch (e) {}
    }, 450);
  } catch (e) {}
}

function handleDetectedBarcode(codeValue) {
  if (barcodeScanTimer) {
    clearInterval(barcodeScanTimer);
    barcodeScanTimer = null;
  }
  playClickTone(1050, 0.09);

  const selectEl = document.getElementById('scanner-matched-product');
  const matchedProd = products.find(
    p => String(p.sku || '').trim().toLowerCase() === codeValue.toLowerCase()
  );

  if (matchedProd) {
    selectEl.value = matchedProd.id;
    updateScannerMatchedPreview(`✅ Scan Barcode Cocok: ${codeValue}`);
  } else if (scannerMode === 'STOK') {
    closeScannerModal();
    openAddProductModal(capturedImageDataUrl || '');
    document.getElementById('manual-sku').value = codeValue;
    alert(`Barcode baru terbaca (${codeValue})! Silakan lengkapi nama, foto & harga produk.`);
  } else {
    updateScannerMatchedPreview(`⚠️ Barcode (${codeValue}) belum terdaftar di SKU Stok`);
  }
}

async function openScannerModal(mode) {
  scannerMode = mode;
  capturedImageDataUrl = '';
  const titles = {
    ORDER: '📷 Scan Barcode / Foto Produk (ORDER)',
    STOK: '📷 Scan Barcode / Foto Produk Baru ke Stok',
    MUTASI: '📷 Scan Barcode / Foto Barang Masuk-Keluar'
  };
  document.getElementById('scanner-modal-title').textContent = titles[mode] || '📷 Scan Kamera';
  const selectEl = document.getElementById('scanner-matched-product');
  const newOpt = mode === 'STOK' ? '<option value="__NEW__">+ Buat Produk Baru dari Scan Ini</option>' : '';
  selectEl.innerHTML = newOpt + products.map(p => `<option value="${p.id}">${escapeHTML(p.sku)} - ${escapeHTML(p.name)} (Stok: ${p.stockPcs} Pcs)</option>`).join('');

  const video = document.getElementById('scanner-video');
  const preview = document.getElementById('scanner-preview-img');
  video.classList.remove('hidden');
  preview.classList.add('hidden');
  updateScannerMatchedPreview();
  document.getElementById('modal-camera-scanner').classList.remove('hidden');

  try {
    scannerStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    video.srcObject = scannerStream;
    startLiveBarcodeDetection(video);
  } catch (err) {
    video.classList.add('hidden');
  }
}

function closeScannerModal() {
  if (barcodeScanTimer) {
    clearInterval(barcodeScanTimer);
    barcodeScanTimer = null;
  }
  if (scannerStream) {
    scannerStream.getTracks().forEach(t => t.stop());
    scannerStream = null;
  }
  document.getElementById('modal-camera-scanner').classList.add('hidden');
}

async function captureScannerFrame() {
  const video = document.getElementById('scanner-video');
  const preview = document.getElementById('scanner-preview-img');
  if (!video.videoWidth) return alert('Kamera belum aktif. Gunakan tombol "Pilih Foto" jika memakai PC tanpa kamera.');
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d').drawImage(video, 0, 0);
  capturedImageDataUrl = canvas.toDataURL('image/jpeg', 0.75);
  preview.src = capturedImageDataUrl;
  video.classList.add('hidden');
  preview.classList.remove('hidden');

  if ('BarcodeDetector' in window) {
    try {
      const detector = new window.BarcodeDetector();
      const codes = await detector.detect(canvas);
      if (codes && codes.length > 0 && codes[0].rawValue) {
        return handleDetectedBarcode(String(codes[0].rawValue).trim());
      }
    } catch (e) {}
  }

  if (scannerMode === 'ORDER' || scannerMode === 'MUTASI') {
    await autoMatchProductByScanPhoto(capturedImageDataUrl);
  }
}

async function handleScannerFileUpload(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  capturedImageDataUrl = await compressImageFile(file, 360, 0.78);
  const preview = document.getElementById('scanner-preview-img');
  preview.src = capturedImageDataUrl;
  document.getElementById('scanner-video').classList.add('hidden');
  preview.classList.remove('hidden');

  if ('BarcodeDetector' in window) {
    try {
      const img = new Image();
      img.src = capturedImageDataUrl;
      await img.decode();
      const detector = new window.BarcodeDetector();
      const codes = await detector.detect(img);
      if (codes && codes.length > 0 && codes[0].rawValue) {
        return handleDetectedBarcode(String(codes[0].rawValue).trim());
      }
    } catch (e) {}
  }

  if (scannerMode === 'ORDER' || scannerMode === 'MUTASI') {
    await autoMatchProductByScanPhoto(capturedImageDataUrl);
  }
}

function confirmScannerAction() {
  const pid = document.getElementById('scanner-matched-product').value;
  const qty = Math.max(1, parseInt(document.getElementById('scanner-scan-qty').value) || 1);
  const unit = document.getElementById('scanner-scan-unit').value;
  if (scannerMode === 'ORDER') {
    if (!pid) return alert('Pilih produk terlebih dahulu!');
    for (let i = 0; i < qty; i++) addToCart(pid, unit);
  } else if (scannerMode === 'STOK') {
    const scanPhotoCopy = capturedImageDataUrl;
    closeScannerModal();
    if (pid && pid !== '__NEW__') {
      openEditProductModal(pid, scanPhotoCopy);
    } else {
      openAddProductModal(scanPhotoCopy);
    }
    return;
  } else if (scannerMode === 'MUTASI') {
    if (!pid) return alert('Pilih produk terlebih dahulu!');
    document.getElementById('mutation-product-select').value = pid;
    document.getElementById('mutation-qty').value = qty;
    document.getElementById('mutation-unit').value = unit;
    document.getElementById('mutation-note').value = 'Input via Scan Kamera / Barcode';
  }
  closeScannerModal();
}

// --- HARGA, DISKON & STOK ---
function getOverheadPerKarton() {
  const totalExp = ownerExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  return Math.round(totalExp / Math.max(1, Number(pricingConfig.estMonthlyKarton) || 1));
}

function calculateRecommendedSellKarton(buyK, discType = 'PERCENT', discVal = 0) {
  const base = (Number(buyK) || 0) + getOverheadPerKarton();
  let targetNet = base * (1 + (Number(pricingConfig.targetMarginPct) || 0) / 100);
  if (discVal > 0) targetNet = discType === 'PERCENT' && discVal < 95 ? targetNet / (1 - discVal / 100) : targetNet + discVal;
  return Math.ceil(targetNet / 500) * 500;
}

function getProductPricing(p) {
  const bpk = Number(p.boxPerKarton) || 1, ppb = Number(p.pcsPerBox) || 1, ppk = bpk * ppb;
  const sellK = Number(p.priceKarton) || 0, buyK = Number(p.buyKarton) || 0;
  const dVal = Number(p.discValue) || 0;
  const discK = dVal > 0 ? (p.discType === 'PERCENT' ? Math.round(sellK * Math.min(100, dVal) / 100) : Math.min(sellK, dVal)) : 0;
  const netK = Math.max(0, sellK - discK);
  return { ppk, buyK, sellK, discK, netK, netBox: Math.round(netK / bpk), discBox: Math.round(discK / bpk), netPcs: Math.round(netK / ppk), discPcs: Math.round(discK / ppk), buyBox: Math.round(buyK / bpk), buyPcs: Math.round(buyK / ppk) };
}

function refreshAll() {
  document.getElementById('sidebar-store-name').textContent = storeProfile.name;
  document.getElementById('header-store-badge').textContent = storeProfile.name;
  document.getElementById('setting-store-name').value = storeProfile.name || '';
  document.getElementById('setting-store-address').value = storeProfile.address || '';
  document.getElementById('setting-store-phone').value = storeProfile.phone || '';
  updateGlobalOverdueAlert();
  updateGlobalExpiredAlert();
  populateExistingCustomerDropdown();
  showSelectedCustomerInfo();
  renderOrderCatalog();
  renderCart();
  renderOrderCorrectionList();
  renderCustomerSection();
  if (currentUser?.role === 'USER') {
    renderStockTable();
    renderExpiredSection();
    renderBiayaView();
    renderMutationView();
    renderClosingDashboard();
    renderUserAccounts();
  }
}

function renderOrderCatalog() {
  const q = (document.getElementById('search-order-product')?.value || '').toLowerCase();
  const list = products.filter(p => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q));
  document.getElementById('order-catalog-grid').innerHTML = list.map(p => {
    const pr = getProductPricing(p);
    const expSt = getProductExpiryStatus(p);
    const expTag = expSt.code === 'EXPIRED' ? `<span style="color:#e11d48;font-weight:800;"> • 🚨 EXPIRED</span>` : expSt.code === 'SOON' ? `<span style="color:#d97706;font-weight:800;"> • ⏳ Exp ${expSt.daysLeft}hr</span>` : '';
    const photoHtml = p.photo
      ? `<img src="${p.photo}" alt="${escapeHTML(p.name)}" style="width:46px;height:46px;border-radius:9px;object-fit:cover;border:1px solid var(--border-color);flex-shrink:0;background:#fff;">`
      : '';
    return `<div class="card-box">
      <div style="display:flex;align-items:center;gap:8px;">
        ${photoHtml}
        <div style="min-width:0;flex:1;">
          <div style="font-size:10px;font-weight:700;color:var(--neon-accent);">${escapeHTML(p.sku)} • Stok: ${p.stockPcs} Pcs${expTag}</div>
          <div style="font-weight:800;font-size:13px;margin:2px 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHTML(p.name)}</div>
          <div style="font-size:10px;color:var(--text-muted);">1 CTN=${p.boxPerKarton} BOX • 1 BOX=${p.pcsPerBox} PCS</div>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-top:8px;">
        <button onclick="addToCart('${p.id}','KARTON')" class="btn-action btn-amber" style="padding:6px 2px;font-size:10px;">+CTN<br>${formatRupiah(pr.netK)}</button>
        <button onclick="addToCart('${p.id}','BOX')" class="btn-action btn-slate" style="padding:6px 2px;font-size:10px;">+BOX<br>${formatRupiah(pr.netBox)}</button>
        <button onclick="addToCart('${p.id}','PCS')" class="btn-action btn-emerald" style="padding:6px 2px;font-size:10px;">+PCS<br>${formatRupiah(pr.netPcs)}</button>
      </div>
    </div>`;
  }).join('') || '<p style="font-size:12px;color:var(--text-muted);">Belum ada produk di stok. Klik tombol garis 3 (<b>☰</b>) lalu pilih <b>📦 Data Stok & Diskon</b> untuk menambah produk.</p>';
}

function addToCart(pid, unit) {
  const p = products.find(x => x.id === pid);
  if (!p) return;
  const expSt = getProductExpiryStatus(p);
  if (expSt.code === 'EXPIRED') {
    if (!confirm(`PERINGATAN: Produk "${p.name}" sudah EXPIRED (${formatIndoDate(p.expDate)}). Tetap masukkan ke order?`)) return;
  }
  const pr = getProductPricing(p);
  const mult = unit === 'KARTON' ? pr.ppk : unit === 'BOX' ? (Number(p.pcsPerBox) || 1) : 1;
  const price = unit === 'KARTON' ? pr.netK : unit === 'BOX' ? pr.netBox : pr.netPcs;
  const disc = unit === 'KARTON' ? pr.discK : unit === 'BOX' ? pr.discBox : pr.discPcs;
  const cost = unit === 'KARTON' ? pr.buyK : unit === 'BOX' ? pr.buyBox : pr.buyPcs;
  const ex = cart.find(c => c.id === pid && c.unit === unit);
  if (ex) ex.qty++;
  else cart.push({ id: pid, name: p.name, photo: p.photo || '', unit, mult, price, disc, cost, qty: 1 });
  renderCart();
}

function calculateCartTotals() {
  const discTotal = cart.reduce((s, c) => s + c.disc * c.qty, 0);
  const grandTotal = cart.reduce((s, c) => s + c.price * c.qty, 0);
  const costTotal = cart.reduce((s, c) => s + c.cost * c.qty, 0);
  return { subtotal: grandTotal + discTotal, discTotal, grandTotal, profit: grandTotal - costTotal };
}

function renderCart() {
  const t = calculateCartTotals();
  document.getElementById('cart-items-list').innerHTML = cart.map((c, idx) => `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:12px;padding:7px 9px;background:rgba(245,158,11,0.1);border:1px solid var(--border-color);border-radius:9px;">
      <div style="display:flex;align-items:center;gap:6px;min-width:0;">
        ${c.photo ? `<img src="${c.photo}" style="width:28px;height:28px;border-radius:6px;object-fit:cover;flex-shrink:0;">` : ''}
        <span style="overflow:hidden;text-overflow:ellipsis;"><b>${escapeHTML(c.name)}</b> (${escapeHTML(c.unit === 'KARTON' ? 'CTN' : c.unit)} x${c.qty})</span>
      </div>
      <span style="white-space:nowrap;">${formatRupiah(c.price * c.qty)} <button onclick="cart.splice(${idx},1);renderCart()" style="color:#e11d48;border:none;background:none;cursor:pointer;font-weight:800;">✕</button></span>
    </div>`).join('') || '<p style="font-size:12px;color:var(--text-muted);text-align:center;">Keranjang kosong</p>';
  document.getElementById('cart-subtotal-price').textContent = formatRupiah(t.subtotal);
  document.getElementById('cart-discount-amount').textContent = '- ' + formatRupiah(t.discTotal);
  document.getElementById('cart-total-price').textContent = formatRupiah(t.grandTotal);
  updatePaymentChange();
}

function clearCart() {
  cart = [];
  orderKtpDataUrl = '';
  document.getElementById('order-paid-input').value = '';
  document.getElementById('new-cust-name').value = '';
  document.getElementById('new-cust-phone').value = '';
  document.getElementById('new-cust-address').value = '';
  document.getElementById('order-ktp-preview-wrap').classList.add('hidden');
  renderCart();
}

function checkoutOrder(print) {
  if (!cart.length) return alert('Keranjang kosong!');
  const t = calculateCartTotals();
  const mode = document.getElementById('order-customer-mode').value;
  const payMethod = document.getElementById('order-payment-method').value;
  const rawPaid = parseFloat(document.getElementById('order-paid-input').value);
  const paid = isNaN(rawPaid) ? (payMethod === 'KREDIT' ? 0 : t.grandTotal) : rawPaid;

  let activeCustomer = null;
  let custDisplayName = 'Umum (Tidak Daftar)';
  let custPhone = '';

  if (mode === 'NEW') {
    const nName = document.getElementById('new-cust-name').value.trim();
    const nPhone = document.getElementById('new-cust-phone').value.trim();
    const nAddress = document.getElementById('new-cust-address').value.trim();
    if (!nName || !nPhone || !nAddress) {
      return alert('Untuk daftar pelanggan baru, wajib isi Nama Pelanggan, Nomor HP, dan Alamat!');
    }
    activeCustomer = {
      id: 'c' + Date.now(),
      name: nName,
      phone: nPhone,
      address: nAddress,
      ktpPhoto: orderKtpDataUrl || '',
      orderCount: 0,
      totalSpent: 0,
      cashSpent: 0,
      creditSpent: 0,
      creditBalance: 0,
      nextDueDate: '',
      createdAt: new Date().toLocaleDateString('id-ID')
    };
    customers.unshift(activeCustomer);
    custDisplayName = nName;
    custPhone = nPhone;
  } else if (mode === 'EXISTING') {
    const cid = document.getElementById('order-existing-customer-select').value;
    activeCustomer = customers.find(x => x.id === cid);
    if (!activeCustomer) return alert('Silakan pilih pelanggan lama dari daftar!');
    custDisplayName = activeCustomer.name;
    custPhone = activeCustomer.phone;
  } else {
    const gName = document.getElementById('order-guest-name').value.trim();
    custDisplayName = gName || 'Umum (Tidak Daftar)';
  }

  if (payMethod === 'KREDIT' && !activeCustomer) {
    return alert('Pembayaran KREDIT wajib menggunakan Pelanggan Lama atau Daftar Pelanggan Baru agar hutang & tempo tercatat!');
  }

  const creditRemaining = payMethod === 'KREDIT' ? Math.max(0, t.grandTotal - paid) : 0;
  const cashPaidEffective = payMethod === 'KREDIT' ? Math.min(t.grandTotal, paid) : t.grandTotal;
  const change = payMethod === 'CASH' ? Math.max(0, paid - t.grandTotal) : 0;
  const dueDateISO = payMethod === 'KREDIT' && creditRemaining > 0 ? getSelectedCreditDueDateISO() : '';
  const nowObj = new Date();
  const todayIso = getTodayISO();

  if (activeCustomer) {
    activeCustomer.orderCount = (activeCustomer.orderCount || 0) + 1;
    activeCustomer.totalSpent = (activeCustomer.totalSpent || 0) + t.grandTotal;
    activeCustomer.cashSpent = (activeCustomer.cashSpent || 0) + cashPaidEffective;
    if (payMethod === 'KREDIT') {
      activeCustomer.creditSpent = (activeCustomer.creditSpent || 0) + creditRemaining;
      activeCustomer.creditBalance = (activeCustomer.creditBalance || 0) + creditRemaining;
      if (dueDateISO) {
        if (!activeCustomer.nextDueDate || dueDateISO < activeCustomer.nextDueDate) {
          activeCustomer.nextDueDate = dueDateISO;
        }
      }
    }
  }

  const invoiceId = 'inv' + Date.now();
  const itemsSnapshot = cart.map(c => ({ ...c }));
  const itemsSummary = cart.map(c => `${c.name} (${c.qty} ${c.unit})`).join(', ');
  orderInvoices.unshift({
    id: invoiceId,
    customerId: activeCustomer ? activeCustomer.id : null,
    customerName: custDisplayName,
    customerPhone: custPhone,
    paymentMethod: payMethod,
    dueDate: dueDateISO,
    items: itemsSnapshot,
    itemsSummary,
    total: t.grandTotal,
    paid: cashPaidEffective,
    creditRemaining,
    status: 'AKTIF',
    isoDate: todayIso,
    date: nowObj.toLocaleString('id-ID')
  });

  cart.forEach(c => {
    const p = products.find(x => x.id === c.id);
    if (p) p.stockPcs = Math.max(0, p.stockPcs - c.qty * c.mult);
    logs.unshift({
      invoiceId,
      type: 'ORDER',
      productId: c.id,
      productName: c.name,
      qtyPcs: c.qty * c.mult,
      qtyLabel: `${c.qty} ${c.unit} [${payMethod}]`,
      total: c.price * c.qty,
      profit: (c.price - c.cost) * c.qty,
      isoDate: todayIso,
      hour: nowObj.getHours(),
      date: nowObj.toLocaleString('id-ID')
    });
  });

  if (print) {
    document.getElementById('rec-store-name').textContent = storeProfile.name;
    document.getElementById('rec-meta').innerHTML = `Pelanggan: ${escapeHTML(custDisplayName)}<br>Metode: <b>${escapeHTML(payMethod)}</b>${dueDateISO ? `<br>Jatuh Tempo: <b>${formatIndoDate(dueDateISO)}</b>` : ''}<br>Tgl: ${nowObj.toLocaleString('id-ID')}`;
    document.getElementById('rec-items').innerHTML = cart.map(c => `${escapeHTML(c.name)} (${c.qty} ${escapeHTML(c.unit)}) = ${formatRupiah(c.price * c.qty)}`).join('<br>');
    document.getElementById('rec-totals').innerHTML = payMethod === 'KREDIT'
      ? `Total: ${formatRupiah(t.grandTotal)}<br>DP Bayar: ${formatRupiah(cashPaidEffective)}<br><b>Sisa Kredit: ${formatRupiah(creditRemaining)}</b>`
      : `Total: ${formatRupiah(t.grandTotal)}<br>Bayar: ${formatRupiah(paid)}<br><b>Kembali: ${formatRupiah(change)}</b>`;
    document.getElementById('modal-receipt-preview').classList.remove('hidden');
  }

  clearCart();
  saveData();
  refreshAll();
}

// --- KOREKSI / PEMBATALAN ORDER ---
function renderOrderCorrectionList() {
  const box = document.getElementById('order-correction-list');
  if (!box) return;
  const activeInvoices = orderInvoices
    .filter(inv => inv.status !== 'DIBATALKAN' && inv.paymentMethod !== 'PELUNASAN KREDIT')
    .slice(0, 8);

  box.innerHTML = activeInvoices.map(inv => `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 9px;border-radius:9px;background:rgba(245,158,11,0.08);border:1px solid var(--border-color);font-size:11px;">
      <div style="min-width:0;flex:1;">
        <div style="font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHTML(inv.customerName)} • ${formatRupiah(inv.total)}</div>
        <div style="color:var(--text-muted);font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHTML(inv.itemsSummary)}</div>
      </div>
      <div style="display:flex;gap:4px;flex-shrink:0;">
        ${Array.isArray(inv.items) && inv.items.length ? `<button type="button" onclick="loadInvoiceToCartForCorrection('${inv.id}')" class="btn-action btn-amber" style="padding:4px 7px;font-size:10px;">Edit</button>` : ''}
        <button type="button" onclick="cancelOrCorrectInvoice('${inv.id}')" class="btn-action btn-rose" style="padding:4px 7px;font-size:10px;">Batal</button>
      </div>
    </div>
  `).join('') || '<div style="font-size:11px;color:var(--text-muted);text-align:center;">Belum ada order aktif untuk dikoreksi.</div>';
}

function rollbackInvoiceEffects(inv) {
  if (!inv || inv.status === 'DIBATALKAN') return;

  if (Array.isArray(inv.items) && inv.items.length) {
    inv.items.forEach(item => {
      const p = products.find(x => x.id === item.id);
      if (p) p.stockPcs += (Number(item.qty) || 0) * (Number(item.mult) || 1);
    });
  } else {
    logs.filter(l => l.invoiceId === inv.id && l.type === 'ORDER').forEach(l => {
      const p = products.find(x => x.id === l.productId || x.name === l.productName);
      if (p) p.stockPcs += Number(l.qtyPcs) || 0;
    });
  }

  if (inv.customerId) {
    const cust = customers.find(c => c.id === inv.customerId);
    if (cust) {
      cust.orderCount = Math.max(0, (cust.orderCount || 1) - 1);
      cust.totalSpent = Math.max(0, (cust.totalSpent || 0) - (Number(inv.total) || 0));
      cust.cashSpent = Math.max(0, (cust.cashSpent || 0) - (Number(inv.paid) || 0));
      if (inv.paymentMethod === 'KREDIT') {
        cust.creditSpent = Math.max(0, (cust.creditSpent || 0) - (Number(inv.creditRemaining) || 0));
        cust.creditBalance = Math.max(0, (cust.creditBalance || 0) - (Number(inv.creditRemaining) || 0));
        if (cust.creditBalance === 0) cust.nextDueDate = '';
      }
    }
  }

  inv.status = 'DIBATALKAN';
  logs = logs.filter(l => l.invoiceId !== inv.id);
  logs.unshift({
    type: 'KOREKSI_BATAL',
    productName: inv.customerName,
    qtyLabel: `Batal Order (${inv.itemsSummary})`,
    isoDate: getTodayISO(),
    date: new Date().toLocaleString('id-ID')
  });
}

function cancelOrCorrectInvoice(invId) {
  const inv = orderInvoices.find(x => x.id === invId);
  if (!inv || inv.status === 'DIBATALKAN') return;
  if (!confirm(`Batalkan / koreksi order "${inv.customerName}" (${formatRupiah(inv.total)})?\nStok barang dan saldo kredit pelanggan akan otomatis dikembalikan.`)) return;

  rollbackInvoiceEffects(inv);
  saveData();
  refreshAll();
  alert('Order berhasil dibatalkan dan stok produk sudah dikembalikan!');
}

function loadInvoiceToCartForCorrection(invId) {
  const inv = orderInvoices.find(x => x.id === invId);
  if (!inv || inv.status === 'DIBATALKAN' || !Array.isArray(inv.items)) return;
  if (!confirm(`Muat ulang order "${inv.customerName}" ke keranjang untuk dikoreksi?\nOrder lama akan dibatalkan & stoknya dikembalikan terlebih dahulu.`)) return;

  rollbackInvoiceEffects(inv);
  cart = inv.items.map(it => ({ ...it }));
  if (inv.customerId) {
    document.getElementById('order-customer-mode').value = 'EXISTING';
    handleOrderCustomerModeChange();
    document.getElementById('order-existing-customer-select').value = inv.customerId;
    showSelectedCustomerInfo();
  }
  saveData();
  refreshAll();
  alert('Item order telah dimuat ke Faktur Pesanan. Silakan ubah jumlahnya lalu klik Simpan.');
}

function updateInlineDiscount(pid, dType, dVal) {
  if (currentUser?.role !== 'USER') return alert('Akses ditolak!');
  const p = products.find(x => x.id === pid);
  if (!p) return;
  p.discType = dType;
  p.discValue = Math.max(0, parseFloat(dVal) || 0);
  saveData(); refreshAll();
}

function deleteProductById(pid) {
  if (currentUser?.role !== 'USER') return alert('Akses ditolak!');
  if (!confirm('Hapus produk ini dari stok?')) return;
  products = products.filter(x => x.id !== pid);
  saveData();
  refreshAll();
}

function renderStockTable() {
  const q = (document.getElementById('search-stok')?.value || '').toLowerCase();
  document.getElementById('stock-table-body').innerHTML = products
    .filter(p => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q))
    .map(p => {
      const pr = getProductPricing(p);
      const expSt = getProductExpiryStatus(p);
      const thumbHtml = p.photo
        ? `<img src="${p.photo}" alt="${escapeHTML(p.name)}" style="width:42px;height:42px;border-radius:8px;object-fit:cover;border:1px solid var(--border-color);background:#fff;flex-shrink:0;">`
        : `<div style="width:42px;height:42px;border-radius:8px;border:1px dashed var(--border-color);display:flex;align-items:center;justify-content:center;font-size:9px;color:var(--text-muted);text-align:center;flex-shrink:0;">No<br>Foto</div>`;
      return `<tr style="border-bottom:1px solid var(--border-color);">
        <td style="padding:10px 12px;">
          <div style="display:flex;align-items:center;gap:8px;">
            ${thumbHtml}
            <div>
              <b>${escapeHTML(p.name)}</b><br>
              <small style="color:var(--text-muted);">SKU/Barcode: ${escapeHTML(p.sku)}</small><br>
              <small style="color:var(--neon-accent);font-weight:700;">1 CTN = ${p.boxPerKarton} BOX | 1 BOX = ${p.pcsPerBox} PCS</small>
            </div>
          </div>
        </td>
        <td style="padding:10px 12px;text-align:right;">${formatRupiah(pr.buyK)}</td>
        <td style="padding:10px 12px;text-align:right;">${formatRupiah(pr.sellK)}</td>
        <td style="padding:10px 12px;text-align:center;">
          <select onchange="updateInlineDiscount('${p.id}',this.value,${p.discValue || 0})" class="form-input" style="width:auto;padding:4px 6px;">
            <option value="PERCENT" ${p.discType === 'PERCENT' ? 'selected' : ''}>%</option>
            <option value="NOMINAL" ${p.discType === 'NOMINAL' ? 'selected' : ''}>Rp</option>
          </select>
          <input type="number" value="${p.discValue || 0}" onchange="updateInlineDiscount('${p.id}','${p.discType || 'PERCENT'}',this.value)" class="form-input" style="width:65px;padding:4px 6px;">
        </td>
        <td style="padding:10px 12px;text-align:right;font-weight:800;color:var(--neon-accent);">${formatRupiah(pr.netK)}</td>
        <td style="padding:10px 12px;text-align:center;">
          <input type="date" value="${escapeHTML(p.expDate || '')}" onchange="updateProductExpDate('${p.id}',this.value)" class="form-input" style="width:auto;padding:3px 6px;font-size:11px;">
          ${p.expDate ? `<div style="font-size:9px;font-weight:800;color:${expSt.badgeColor};margin-top:2px;">${expSt.label}</div>` : ''}
        </td>
        <td style="padding:10px 12px;text-align:center;">
          <b>${p.stockPcs} Pcs</b><br>
          <small style="color:var(--text-muted);">${formatPcsToBreakdown(p.stockPcs, p.boxPerKarton, p.pcsPerBox)}</small>
        </td>
        <td style="padding:10px 12px;text-align:right;">
          <div style="display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap;">
            <button type="button" onclick="openEditProductModal('${p.id}')" class="btn-action btn-amber" style="padding:4px 8px;font-size:11px;">Koreksi</button>
            <button type="button" onclick="deleteProductById('${p.id}')" style="color:#e11d48;border:none;background:none;cursor:pointer;font-weight:700;">Hapus</button>
          </div>
        </td>
      </tr>`;
    }).join('');
}

function openAddProductModal(initialPhoto = '') {
  if (currentUser?.role !== 'USER') return alert('Akses ditolak!');
  document.getElementById('modal-product-title').textContent = 'Tambah Produk Baru';
  document.getElementById('edit-product-id').value = '';
  document.getElementById('manual-sku').value = 'SKU-' + Math.floor(1000 + Math.random() * 9000);
  document.getElementById('manual-name').value = '';
  document.getElementById('manual-buy-karton').value = '';
  document.getElementById('manual-sell-karton').value = '';
  document.getElementById('manual-disc-type').value = 'PERCENT';
  document.getElementById('manual-disc-value').value = 0;
  document.getElementById('manual-box-per-karton').value = 4;
  document.getElementById('manual-pcs-per-box').value = 12;
  document.getElementById('manual-stock-karton').value = 10;
  document.getElementById('manual-exp-date').value = '';
  productPhotoDataUrl = initialPhoto || '';
  setProductPhotoPreviewUI(productPhotoDataUrl);
  updateUnitConversionPreview();
  document.getElementById('modal-add-product').classList.remove('hidden');
}

function openEditProductModal(pid, overridePhoto = '') {
  if (currentUser?.role !== 'USER') return alert('Akses ditolak!');
  const p = products.find(x => x.id === pid);
  if (!p) return;
  const ppk = Math.max(1, (Number(p.boxPerKarton) || 1) * (Number(p.pcsPerBox) || 1));
  const estKtn = Math.round((Number(p.stockPcs) || 0) / ppk);

  document.getElementById('modal-product-title').textContent = 'Edit / Koreksi Produk Stok';
  document.getElementById('edit-product-id').value = p.id;
  document.getElementById('manual-sku').value = p.sku;
  document.getElementById('manual-name').value = p.name;
  document.getElementById('manual-buy-karton').value = p.buyKarton;
  document.getElementById('manual-sell-karton').value = p.priceKarton;
  document.getElementById('manual-disc-type').value = p.discType || 'PERCENT';
  document.getElementById('manual-disc-value').value = p.discValue || 0;
  document.getElementById('manual-box-per-karton').value = p.boxPerKarton || 4;
  document.getElementById('manual-pcs-per-box').value = p.pcsPerBox || 12;
  document.getElementById('manual-stock-karton').value = estKtn;
  document.getElementById('manual-exp-date').value = p.expDate || '';
  productPhotoDataUrl = overridePhoto || p.photo || '';
  setProductPhotoPreviewUI(productPhotoDataUrl);
  updateUnitConversionPreview();
  document.getElementById('modal-add-product').classList.remove('hidden');
}

function closeAddProductModal() { document.getElementById('modal-add-product').classList.add('hidden'); }

function saveManualProduct(e) {
  e.preventDefault();
  if (currentUser?.role !== 'USER') return alert('Akses ditolak!');
  const editId = document.getElementById('edit-product-id').value;
  const bpk = Math.max(1, parseInt(document.getElementById('manual-box-per-karton').value) || 1);
  const ppb = Math.max(1, parseInt(document.getElementById('manual-pcs-per-box').value) || 1);
  const ktn = Math.max(0, parseInt(document.getElementById('manual-stock-karton').value) || 0);

  const productData = {
    id: editId || ('p' + Date.now()),
    sku: document.getElementById('manual-sku').value.trim(),
    name: document.getElementById('manual-name').value.trim(),
    buyKarton: parseInt(document.getElementById('manual-buy-karton').value) || 0,
    priceKarton: parseInt(document.getElementById('manual-sell-karton').value) || 0,
    discType: document.getElementById('manual-disc-type').value,
    discValue: parseFloat(document.getElementById('manual-disc-value').value) || 0,
    expDate: document.getElementById('manual-exp-date').value || '',
    boxPerKarton: bpk,
    pcsPerBox: ppb,
    stockPcs: ktn * bpk * ppb,
    photo: productPhotoDataUrl || ''
  };

  if (editId) {
    const idx = products.findIndex(x => x.id === editId);
    if (idx !== -1) products[idx] = productData;
  } else {
    products.unshift(productData);
  }

  saveData(); closeAddProductModal(); refreshAll();
}

// --- RESET DATA DI MENU PENGATURAN ---
function resetAppDataScope(scope) {
  if (currentUser?.role !== 'USER') return alert('Akses ditolak! Hanya Admin (USER) yang dapat mereset data.');

  if (scope === 'TRANSACTIONS') {
    if (!confirm('Reset seluruh Riwayat Order & Mutasi Transaksi?\nData master Stok Produk dan Daftar Pelanggan tetap aman.')) return;
    orderInvoices = [];
    logs = [];
    cart = [];
    customers.forEach(c => {
      c.orderCount = 0;
      c.totalSpent = 0;
      c.cashSpent = 0;
      c.creditSpent = 0;
      c.creditBalance = 0;
      c.nextDueDate = '';
    });
    saveData();
    refreshAll();
    alert('Riwayat order dan transaksi berhasil direset!');
  } else if (scope === 'STOCK') {
    if (!confirm('Reset seluruh Data Stok Produk?\nSemua daftar produk di stok akan dihapus.')) return;
    products = [];
    cart = [];
    saveData();
    refreshAll();
    alert('Data stok produk berhasil direset!');
  } else if (scope === 'ALL') {
    const checkWord = prompt('PERINGATAN: Semua data Stok, Foto Produk, Order, Pelanggan, dan Biaya Owner akan dihapus.\nKetik "RESET" untuk melanjutkan:');
    if (String(checkWord || '').trim().toUpperCase() !== 'RESET') return;
    products = [];
    customers = [];
    orderInvoices = [];
    logs = [];
    ownerExpenses = [];
    cart = [];
    saveData();
    refreshAll();
    alert('Seluruh data aplikasi telah direset ke awal.');
  }
}

function addOwnerExpense(e) {
  e.preventDefault();
  if (currentUser?.role !== 'USER') return alert('Akses ditolak!');
  ownerExpenses.unshift({
    id: 'e' + Date.now(),
    category: document.getElementById('exp-category').value,
    name: document.getElementById('exp-name').value,
    amount: parseInt(document.getElementById('exp-amount').value) || 0
  });
  document.getElementById('exp-name').value = '';
  document.getElementById('exp-amount').value = '';
  saveData(); refreshAll();
}

function deleteOwnerExpense(expId) {
  if (currentUser?.role !== 'USER') return alert('Akses ditolak!');
  ownerExpenses = ownerExpenses.filter(x => x.id !== expId);
  saveData();
  refreshAll();
}

function savePricingSettings() {
  if (currentUser?.role !== 'USER') return;
  pricingConfig.estMonthlyKarton = Math.max(1, parseInt(document.getElementById('pricing-est-karton').value) || 1);
  pricingConfig.targetMarginPct = Math.max(0, parseFloat(document.getElementById('pricing-target-margin').value) || 0);
  saveData(); renderBiayaView();
}

function applySingleRecommended(pid) {
  if (currentUser?.role !== 'USER') return alert('Akses ditolak!');
  const p = products.find(x => x.id === pid);
  if (p) p.priceKarton = calculateRecommendedSellKarton(p.buyKarton, p.discType, p.discValue);
  saveData(); refreshAll();
}

function applyAllRecommendedPrices() {
  if (currentUser?.role !== 'USER') return alert('Akses ditolak!');
  products.forEach(p => { p.priceKarton = calculateRecommendedSellKarton(p.buyKarton, p.discType, p.discValue); });
  saveData(); refreshAll();
}

function renderBiayaView() {
  const totalExp = ownerExpenses.reduce((s, e) => s + e.amount, 0);
  const overhead = getOverheadPerKarton();
  document.getElementById('total-monthly-expense-text').textContent = formatRupiah(totalExp);
  document.getElementById('overhead-per-karton-text').textContent = `${formatRupiah(overhead)} / Ktn`;
  document.getElementById('owner-expenses-list').innerHTML = ownerExpenses.map(e => `
    <div style="display:flex;justify-content:space-between;font-size:12px;padding:7px 9px;background:rgba(245,158,11,0.1);border-radius:8px;">
      <span>[${escapeHTML(e.category)}] ${escapeHTML(e.name)}</span>
      <span><b>${formatRupiah(e.amount)}</b> <button onclick="deleteOwnerExpense('${e.id}')" style="color:#e11d48;border:none;background:none;cursor:pointer;">✕</button></span>
    </div>`).join('');

  document.getElementById('recommended-pricing-tbody').innerHTML = products.map(p => {
    const rec = calculateRecommendedSellKarton(p.buyKarton, p.discType, p.discValue);
    return `<tr style="border-bottom:1px solid var(--border-color);">
      <td style="padding:10px 12px;"><b>${escapeHTML(p.name)}</b></td>
      <td style="padding:10px 12px;text-align:right;">${formatRupiah(p.buyKarton)}</td>
      <td style="padding:10px 12px;text-align:right;color:#d97706;">+${formatRupiah(overhead)}</td>
      <td style="padding:10px 12px;text-align:right;">${formatRupiah(p.priceKarton)}</td>
      <td style="padding:10px 12px;text-align:right;font-weight:800;color:var(--neon-accent);">${formatRupiah(rec)}</td>
      <td style="padding:10px 12px;text-align:right;"><button onclick="applySingleRecommended('${p.id}')" class="btn-action btn-amber" style="padding:4px 8px;font-size:11px;">Pakai</button></td>
    </tr>`;
  }).join('');
}

function renderMutationView() {
  document.getElementById('mutation-product-select').innerHTML = products.map(p => `<option value="${p.id}">${escapeHTML(p.name)} (${p.stockPcs} Pcs)</option>`).join('');
  document.getElementById('transaction-history-list').innerHTML = logs.map(l => `<div style="font-size:12px;padding:7px;border-bottom:1px solid var(--border-color);"><b>[${escapeHTML(l.type)}] ${escapeHTML(l.productName)}</b> (${escapeHTML(l.qtyLabel)}) — <span style="color:var(--text-muted);">${escapeHTML(l.date)}</span></div>`).join('');
}

function submitStockMutation(e) {
  e.preventDefault();
  if (currentUser?.role !== 'USER') return alert('Akses ditolak!');
  const type = document.getElementById('mutation-type').value;
  const p = products.find(x => x.id === document.getElementById('mutation-product-select').value);
  if (!p) return;
  const qty = parseInt(document.getElementById('mutation-qty').value) || 1;
  const unit = document.getElementById('mutation-unit').value;
  const mult = unit === 'KARTON' ? p.boxPerKarton * p.pcsPerBox : unit === 'BOX' ? p.pcsPerBox : 1;
  p.stockPcs = type === 'IN' ? p.stockPcs + qty * mult : Math.max(0, p.stockPcs - qty * mult);
  logs.unshift({ type, productId: p.id, productName: p.name, qtyLabel: `${qty} ${unit}`, isoDate: getTodayISO(), date: new Date().toLocaleString('id-ID') });
  saveData(); refreshAll();
}

function saveStoreProfile(e) {
  e.preventDefault();
  if (currentUser?.role !== 'USER') return alert('Akses ditolak!');
  storeProfile.name = document.getElementById('setting-store-name').value;
  storeProfile.address = document.getElementById('setting-store-address').value;
  storeProfile.phone = document.getElementById('setting-store-phone').value;
  saveData(); refreshAll(); alert('Profil toko disimpan!');
}

// --- DASHBOARD FILTER TANGGAL, BULAN, TAHUN, TREND & SARAN OWNER ---
function renderClosingDashboard() {
  const allOrds = logs.filter(l => l.type === 'ORDER');
  const allOmz = allOrds.reduce((s, o) => s + (o.total || 0), 0);
  const allProf = allOrds.reduce((s, o) => s + (o.profit || 0), 0);
  if (document.getElementById('closing-summary-text')) {
    document.getElementById('closing-summary-text').textContent = `Omzet: ${formatRupiah(allOmz)} | Laba: ${formatRupiah(allProf)}`;
  }

  initDashboardFilterInputs();
  const mode = document.getElementById('dash-filter-mode')?.value || 'MONTH';
  const selDate = document.getElementById('dash-filter-date')?.value || getTodayISO();
  const selMonth = document.getElementById('dash-filter-month')?.value || getCurrentMonthISO();
  const selYear = document.getElementById('dash-filter-year')?.value || String(new Date().getFullYear());

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  let filteredOrds = allOrds;
  let periodLabel = 'Semua Waktu';
  let trendTitle = '📈 Trend Penjualan & Laba (Per Bulan)';
  let buckets = [];

  if (mode === 'DATE') {
    filteredOrds = allOrds.filter(o => parseLogDateInfo(o).isoDate === selDate);
    periodLabel = `Tanggal: ${formatIndoDate(selDate)}`;
    trendTitle = `📈 Trend Per Jam (${formatIndoDate(selDate)})`;
    const slotLabels = ['06-09', '09-12', '12-15', '15-18', '18-21', '21-24'];
    buckets = slotLabels.map((lbl, idx) => ({ key: idx, label: lbl, omzet: 0, profit: 0 }));
    filteredOrds.forEach(o => {
      const hr = parseLogDateInfo(o).hour;
      const slotIdx = hr < 9 ? 0 : hr < 12 ? 1 : hr < 15 ? 2 : hr < 18 ? 3 : hr < 21 ? 4 : 5;
      buckets[slotIdx].omzet += Number(o.total) || 0;
      buckets[slotIdx].profit += Number(o.profit) || 0;
    });
  } else if (mode === 'MONTH') {
    filteredOrds = allOrds.filter(o => parseLogDateInfo(o).month === selMonth);
    const [yr, mo] = selMonth.split('-');
    const daysInMonth = new Date(Number(yr), Number(mo), 0).getDate();
    periodLabel = `Bulan: ${monthNames[Number(mo) - 1] || mo} ${yr}`;
    trendTitle = `📈 Trend Harian (${monthNames[Number(mo) - 1] || mo} ${yr})`;
    buckets = Array.from({ length: daysInMonth }, (_, i) => ({ key: i + 1, label: String(i + 1), omzet: 0, profit: 0 }));
    filteredOrds.forEach(o => {
      const d = parseLogDateInfo(o).dayNum;
      if (buckets[d - 1]) {
        buckets[d - 1].omzet += Number(o.total) || 0;
        buckets[d - 1].profit += Number(o.profit) || 0;
      }
    });
  } else if (mode === 'YEAR') {
    filteredOrds = allOrds.filter(o => parseLogDateInfo(o).year === selYear);
    periodLabel = `Tahun: ${selYear}`;
    trendTitle = `📈 Trend Bulanan (Tahun ${selYear})`;
    buckets = monthNames.map((mName, idx) => ({ key: idx + 1, label: mName, omzet: 0, profit: 0 }));
    filteredOrds.forEach(o => {
      const mIdx = parseLogDateInfo(o).monthNum - 1;
      if (buckets[mIdx]) {
        buckets[mIdx].omzet += Number(o.total) || 0;
        buckets[mIdx].profit += Number(o.profit) || 0;
      }
    });
  } else {
    buckets = monthNames.map((mName, idx) => ({ key: idx + 1, label: mName, omzet: 0, profit: 0 }));
    filteredOrds.forEach(o => {
      const mIdx = parseLogDateInfo(o).monthNum - 1;
      if (buckets[mIdx]) {
        buckets[mIdx].omzet += Number(o.total) || 0;
        buckets[mIdx].profit += Number(o.profit) || 0;
      }
    });
  }

  const omz = filteredOrds.reduce((s, o) => s + (o.total || 0), 0);
  const prof = filteredOrds.reduce((s, o) => s + (o.profit || 0), 0);
  const exp = ownerExpenses.reduce((s, e) => s + e.amount, 0);
  const periodExp = mode === 'YEAR' ? exp * 12 : mode === 'DATE' ? Math.round(exp / 30) : exp;
  const realNet = prof - periodExp;
  const marginPct = omz > 0 ? ((prof / omz) * 100).toFixed(1) : '0';

  if (document.getElementById('dash-active-period-label')) document.getElementById('dash-active-period-label').textContent = `Filter Aktif: ${periodLabel}`;
  if (document.getElementById('dash-trend-title')) document.getElementById('dash-trend-title').textContent = trendTitle;
  document.getElementById('stat-omzet').textContent = formatRupiah(omz);
  if (document.getElementById('stat-order-count')) document.getElementById('stat-order-count').textContent = `${filteredOrds.length} Item Terjual`;
  document.getElementById('stat-net-profit').textContent = formatRupiah(prof);
  if (document.getElementById('stat-margin-pct')) document.getElementById('stat-margin-pct').textContent = `Margin Laba: ${marginPct}%`;
  document.getElementById('stat-owner-exp').textContent = formatRupiah(periodExp);
  if (document.getElementById('stat-real-net')) {
    const netEl = document.getElementById('stat-real-net');
    netEl.textContent = formatRupiah(realNet);
    netEl.style.color = realNet >= 0 ? '#059669' : '#e11d48';
  }

  renderDashboardTrendChart(buckets);
  renderOwnerBusinessInsights(omz, prof, periodExp, realNet);
}

function renderDashboardTrendChart(buckets) {
  const container = document.getElementById('dash-trend-chart-container');
  const peakBadge = document.getElementById('dash-trend-peak-badge');
  if (!container) return;

  const maxVal = Math.max(1, ...buckets.map(b => b.omzet));
  const peakBucket = buckets.reduce((best, cur) => (cur.omzet > best.omzet ? cur : best), { label: '-', omzet: 0 });
  if (peakBadge) {
    peakBadge.textContent = peakBucket.omzet > 0 ? `Puncak (${peakBucket.label}): ${formatRupiah(peakBucket.omzet)}` : 'Belum ada transaksi di periode ini';
  }

  container.innerHTML = buckets.map(b => {
    const omzHeightPct = b.omzet > 0 ? Math.max(8, Math.round((b.omzet / maxVal) * 140)) : 3;
    const profHeightPct = b.profit > 0 ? Math.max(6, Math.round((b.profit / maxVal) * 140)) : 2;
    const topLabel = b.omzet > 0 ? formatCompactRp(b.omzet) : '';
    return `<div style="flex:1;min-width:26px;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:4px;" title="${b.label}: Omzet ${formatRupiah(b.omzet)} | Laba ${formatRupiah(b.profit)}">
      <div style="font-size:9px;font-weight:800;color:var(--neon-accent);white-space:nowrap;">${topLabel}</div>
      <div style="display:flex;align-items:flex-end;gap:2px;height:145px;">
        <div style="width:10px;height:${omzHeightPct}px;border-radius:4px 4px 0 0;background:linear-gradient(180deg,#f59e0b,#d97706);transition:height 0.25s;"></div>
        <div style="width:8px;height:${profHeightPct}px;border-radius:4px 4px 0 0;background:linear-gradient(180deg,#10b981,#059669);transition:height 0.25s;"></div>
      </div>
      <div style="font-size:10px;font-weight:700;color:var(--text-muted);">${b.label}</div>
    </div>`;
  }).join('');
}

// --- SARAN BISNIS OWNER, SARAN RESTOCK & SARAN KURANGI BARANG ---
function renderOwnerBusinessInsights(omz, prof, periodExp, realNet) {
  const adviceBox = document.getElementById('owner-business-advice-list');
  const restockBox = document.getElementById('owner-restock-advice-list');
  const reduceBox = document.getElementById('owner-reduce-advice-list');
  const restockCostBadge = document.getElementById('restock-est-cost-badge');
  if (!adviceBox || !restockBox || !reduceBox) return;

  const advices = [];
  if (omz === 0) {
    advices.push('📌 <b>Belum ada transaksi pada periode ini:</b> Pastikan kasir/sales aktif menginput penjualan di menu <b>🛒 ORDER</b> agar sistem dapat menganalisa margin & perputaran barang.');
  } else if (realNet < 0) {
    advices.push(`🚨 <b>Laba Bersih Negatif (${formatRupiah(realNet)}):</b> Laba produk (${formatRupiah(prof)}) belum menutup beban biaya owner (${formatRupiah(periodExp)}). Segera evaluasi biaya operasional atau naikkan margin harga jual di menu <b>💰 Biaya & Saran Harga</b>.`);
  } else {
    advices.push(`✅ <b>Bisnis Sehat & Profitabel:</b> Estimasi laba bersih periode ini positif sebesar <b>${formatRupiah(realNet)}</b>. Pertahankan stok produk terlaris agar omzet tidak hilang.`);
  }

  const totalCredit = customers.reduce((s, c) => s + (c.creditBalance || 0), 0);
  const overdueCount = customers.filter(c => getCustomerCreditDueStatus(c).isOverdue).length;
  if (overdueCount > 0) {
    advices.push(`⚠️ <b>Penagihan Piutang Mendesak:</b> Terdapat <b>${overdueCount} pelanggan lewat jatuh tempo</b> dengan total piutang kredit berjalan <b>${formatRupiah(totalCredit)}</b>. Prioritaskan penagihan agar perputaran modal belanja tidak terhambat.`);
  } else if (totalCredit > 0) {
    advices.push(`💳 <b>Kontrol Piutang Kredit:</b> Total piutang kredit pelanggan saat ini <b>${formatRupiah(totalCredit)}</b> (semua masih dalam masa tempo).`);
  }

  const expDangerCount = products.filter(p => p.stockPcs > 0 && ['EXPIRED', 'SOON'].includes(getProductExpiryStatus(p).code)).length;
  if (expDangerCount > 0) {
    advices.push(`⏳ <b>Antisipasi Kerugian Kadaluarsa:</b> Ada <b>${expDangerCount} produk</b> yang sudah/hampir expired. Cek menu <b>⚠️ Barang Expired</b> untuk menarik stok rusak atau memberi diskon cuci gudang.`);
  }

  adviceBox.innerHTML = advices.map(txt => `<div style="padding:9px 11px;border-radius:10px;background:rgba(245,158,11,0.1);border:1px solid var(--border-color);">${txt}</div>`).join('');

  const allOrders = logs.filter(l => l.type === 'ORDER');
  const soldByPid = {};
  const soldByName = {};
  allOrders.forEach(o => {
    const qtyPcs = Number(o.qtyPcs) || 1;
    if (o.productId) soldByPid[o.productId] = (soldByPid[o.productId] || 0) + qtyPcs;
    if (o.productName) soldByName[o.productName] = (soldByName[o.productName] || 0) + qtyPcs;
  });

  const restockRecommendations = [];
  const reduceRecommendations = [];
  let totalEstRestockCost = 0;

  products.forEach(p => {
    const pr = getProductPricing(p);
    const totalSoldPcs = soldByPid[p.id] ?? soldByName[p.name] ?? 0;
    const avgDailyPcs = totalSoldPcs / 30;
    const targetStock14Days = Math.max(pr.ppk, Math.ceil(avgDailyPcs * 14));
    const isLowStock = p.stockPcs <= pr.ppk || (avgDailyPcs > 0 && p.stockPcs < targetStock14Days);

    if (isLowStock && getProductExpiryStatus(p).code !== 'EXPIRED') {
      const needPcs = Math.max(pr.ppk, targetStock14Days - p.stockPcs);
      const breakdownText = formatPcsToBreakdown(needPcs, p.boxPerKarton, p.pcsPerBox);
      const estModal = Math.round(needPcs * pr.buyPcs);
      totalEstRestockCost += estModal;
      restockRecommendations.push({
        product: p,
        totalSoldPcs,
        needPcs,
        breakdownText,
        estModal,
        urgency: p.stockPcs === 0 ? 1 : 2
      });
    } else if (p.stockPcs > pr.ppk * 2 && totalSoldPcs <= Math.max(2, Math.round(pr.ppk * 0.25))) {
      const excessPcs = Math.max(0, p.stockPcs - pr.ppk);
      reduceRecommendations.push({
        product: p,
        totalSoldPcs,
        excessText: formatPcsToBreakdown(excessPcs, p.boxPerKarton, p.pcsPerBox),
        tiedCapital: Math.round(p.stockPcs * pr.buyPcs)
      });
    }
  });

  restockRecommendations.sort((a, b) => a.urgency - b.urgency || b.totalSoldPcs - a.totalSoldPcs);
  if (restockCostBadge) restockCostBadge.textContent = `Est. Modal: ${formatRupiah(totalEstRestockCost)}`;

  restockBox.innerHTML = restockRecommendations.map(item => `
    <div style="padding:9px 11px;border-radius:10px;background:rgba(16,185,129,0.1);border:1px solid rgba(16,185,129,0.35);font-size:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
        <b style="font-size:13px;">${escapeHTML(item.product.name)}</b>
        <span style="font-size:10px;font-weight:800;padding:2px 7px;border-radius:6px;background:${item.product.stockPcs === 0 ? 'rgba(225,29,72,0.18)' : 'rgba(245,158,11,0.2)'};color:${item.product.stockPcs === 0 ? '#be123c' : '#b45309'};">
          Sisa: ${formatPcsToBreakdown(item.product.stockPcs, item.product.boxPerKarton, item.product.pcsPerBox)}
        </span>
      </div>
      <div style="margin-top:4px;color:#059669;font-weight:800;">
        ✅ Saran Belanja: ${item.breakdownText} <span style="font-weight:600;color:var(--text-muted);">(${item.needPcs} Pcs • Modal ± ${formatRupiah(item.estModal)})</span>
      </div>
    </div>
  `).join('') || '<p style="font-size:12px;color:var(--text-muted);text-align:center;padding:12px;">Semua stok produk saat ini dalam kondisi aman.</p>';

  reduceBox.innerHTML = reduceRecommendations.map(item => `
    <div style="padding:9px 11px;border-radius:10px;background:rgba(225,29,72,0.09);border:1px solid rgba(225,29,72,0.3);font-size:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
        <b style="font-size:13px;">${escapeHTML(item.product.name)}</b>
        <span style="font-size:10px;font-weight:800;color:#e11d48;">Terjual: ${item.totalSoldPcs} Pcs</span>
      </div>
      <div style="margin-top:4px;color:var(--text-main);">
        📉 Stok menumpuk <b>${formatPcsToBreakdown(item.product.stockPcs, item.product.boxPerKarton, item.product.pcsPerBox)}</b> (Modal tertahan ${formatRupiah(item.tiedCapital)}).
      </div>
      <div style="margin-top:3px;font-size:11px;font-weight:700;color:#be123c;">
        💡 Saran: Tunda pembelian baru & kurangi stok sekitar ${item.excessText} lewat paket promo.
      </div>
    </div>
  `).join('') || '<p style="font-size:12px;color:var(--text-muted);text-align:center;padding:12px;">Tidak ada barang menumpuk / slow-moving saat ini.</p>';
}

function exportClosingToExcel() {
  if (currentUser?.role !== 'USER') return alert('Akses ditolak!');
  const rows = logs.map(l => `<tr><td>${escapeHTML(l.date)}</td><td>${escapeHTML(l.type)}</td><td>${escapeHTML(l.productName)}</td><td>${escapeHTML(l.qtyLabel)}</td><td>${l.total || 0}</td></tr>`).join('');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([`<table border="1">${rows}</table>`], { type: 'application/vnd.ms-excel' }));
  a.download = 'Closingan.xls';
  a.click();
}

// --- EXPORT / SHARE & IMPORT FULL BACKUP DATA ANTAR HP ---
async function shareOrExportFullBackup() {
  if (currentUser?.role !== 'USER') return alert('Akses ditolak! Hanya Admin yang dapat membuat backup data.');
  const backupPayload = {
    app: 'WARUNGKU_BOSS',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      storeProfile,
      userAccounts,
      products,
      customers,
      orderInvoices,
      logs,
      ownerExpenses,
      pricingConfig,
      initialSetupDone: true
    }
  };

  const jsonString = JSON.stringify(backupPayload);
  const dateStamp = getTodayISO();
  const safeStoreName = (storeProfile.name || 'WARUNGKU_BOSS').replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `Backup_${safeStoreName}_${dateStamp}.json`;
  const blob = new Blob([jsonString], { type: 'application/json' });
  const file = new File([blob], fileName, { type: 'application/json' });

  const statusEl = document.getElementById('backup-status-info');

  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        title: `Backup Data ${storeProfile.name || 'WARUNGKU BOSS'}`,
        text: `File cadangan data toko tanggal ${formatIndoDate(dateStamp)}. Muat file ini di aplikasi WARUNGKU BOSS pada HP baru.`,
        files: [file]
      });
      if (statusEl) statusEl.textContent = `✅ File backup "${fileName}" berhasil dibagikan!`;
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  if (statusEl) {
    statusEl.textContent = `✅ File "${fileName}" tersimpan di folder Download HP. Kirim file ini ke HP baru via WhatsApp / Bluetooth / Quick Share.`;
  }
  alert(`File backup "${fileName}" berhasil dibuat!\n\nSilakan kirim file tersebut ke HP baru (lewat WhatsApp Dokumen, Bluetooth, atau Quick Share), lalu pilih "Muat Data dari HP Lama" di HP baru.`);
}

function importFullBackupFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = ev => {
    try {
      const parsed = JSON.parse(ev.target.result);
      if (!parsed || parsed.app !== 'WARUNGKU_BOSS' || !parsed.data) {
        return alert('File tidak valid! Pastikan Anda memilih file Backup dari aplikasi WARUNGKU BOSS.');
      }

      const d = parsed.data;
      const infoToko = d.storeProfile?.name || 'WARUNGKU BOSS';
      const jmlProduk = Array.isArray(d.products) ? d.products.length : 0;
      const jmlPelanggan = Array.isArray(d.customers) ? d.customers.length : 0;
      const jmlTransaksi = Array.isArray(d.logs) ? d.logs.length : 0;

      const konfirmasi = confirm(
        `Ditemukan Data Toko:\n` +
        `• Nama Toko: ${infoToko}\n` +
        `• Jumlah Produk: ${jmlProduk} item\n` +
        `• Jumlah Pelanggan: ${jmlPelanggan} orang\n` +
        `• Riwayat Transaksi: ${jmlTransaksi} catatan\n\n` +
        `Data di HP ini akan diganti dengan data tersebut. Lanjutkan?`
      );
      if (!konfirmasi) {
        event.target.value = '';
        return;
      }

      storeProfile = d.storeProfile || storeProfile;
      userAccounts = Array.isArray(d.userAccounts) && d.userAccounts.length ? d.userAccounts : userAccounts;
      products = Array.isArray(d.products) ? d.products : [];
      customers = Array.isArray(d.customers) ? d.customers : [];
      orderInvoices = Array.isArray(d.orderInvoices) ? d.orderInvoices : [];
      logs = Array.isArray(d.logs) ? d.logs : [];
      ownerExpenses = Array.isArray(d.ownerExpenses) ? d.ownerExpenses : [];
      pricingConfig = d.pricingConfig || pricingConfig;
      initialSetupDone = true;

      localStorage.setItem('sp_initial_setup_done', 'true');
      saveData();

      alert('Seluruh data dari HP lama berhasil dipulihkan! Aplikasi akan dimuat ulang. Silakan login menggunakan User & Password dari HP lama Anda.');
      sessionStorage.removeItem('sp_logged_in_user');
      location.reload();
    } catch (err) {
      alert('Gagal membaca file backup. Pastikan file tidak rusak.');
    } finally {
      event.target.value = '';
    }
  };
  reader.readAsText(file);
}

initApp();
