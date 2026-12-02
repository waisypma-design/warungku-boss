const DB_KEY = 'WARUNGKU_BOSS_STORE_V2';

let db = {
  produk: [],
  order: []
};

let sedangEditId = null;
let fotoProdukBuffer = '';

function initApp() {
  const saved = localStorage.getItem(DB_KEY);
  if (saved) {
    try {
      db = JSON.parse(saved);
    } catch (err) {
      db = { produk: [], order: [] };
    }
  }
  renderSemua();
}

function simpanDb() {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
  renderSemua();
}

function pindahTab(idTab, btnEl) {
  document.querySelectorAll('.panel').forEach((el) => el.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach((el) => el.classList.remove('active'));
  document.getElementById(idTab).classList.add('active');
  if (btnEl) btnEl.classList.add('active');
}

function formatRupiah(angka) {
  return 'Rp ' + Number(angka || 0).toLocaleString('id-ID');
}

function hitungHargaNetto(hargaJual, tipeDiskon, nilaiDiskon) {
  const jual = Number(hargaJual || 0);
  const disc = Number(nilaiDiskon || 0);
  if (tipeDiskon === 'pct') {
    return Math.max(0, Math.round(jual - (jual * disc) / 100));
  }
  return Math.max(0, jual - disc);
}

function updateRingkasanSatuan() {
  const ctn = Number(document.getElementById('inputCtn').value || 0);
  const box = Math.max(1, Number(document.getElementById('inputBox').value || 1));
  const pcs = Math.max(1, Number(document.getElementById('inputPcs').value || 1));
  const totalPcs = ctn * box * pcs;

  document.getElementById('teksKonversiSatuan').innerText =
    `Keterangan: ${ctn} CTN | 1 CTN = ${box} BOX | 1 BOX = ${pcs} PCS | Total = ${totalPcs.toLocaleString('id-ID')} PCS`;
}

function kompresFoto(file, maxSize = 260, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(maxSize / img.width, maxSize / img.height, 1);
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function handleFotoProduk(event) {
  const file = event.target.files[0];
  if (!file) return;
  fotoProdukBuffer = await kompresFoto(file);
  tampilkanPreviewFoto(fotoProdukBuffer);
}

function tampilkanPreviewFoto(src) {
  const wrap = document.getElementById('previewFotoContainer');
  const img = document.getElementById('imgPreviewProduk');
  if (src) {
    img.src = src;
    wrap.style.display = 'flex';
  } else {
    img.src = '';
    wrap.style.display = 'none';
  }
}

function hapusFotoSementara() {
  fotoProdukBuffer = '';
  document.getElementById('inputFotoProduk').value = '';
  tampilkanPreviewFoto('');
}

function bukaModalProduk(idProduk = null, langsungKamera = false) {
  sedangEditId = idProduk;
  const backdrop = document.getElementById('modalProdukBackdrop');
  backdrop.classList.add('open');

  if (idProduk) {
    const item = db.produk.find((p) => p.id === idProduk);
    if (!item) return;
    document.getElementById('modalProdukTitle').innerText = 'Edit / Koreksi Produk';
    document.getElementById('inputSku').value = item.sku;
    document.getElementById('inputNama').value = item.nama;
    document.getElementById('inputHargaBeli').value = item.hargaBeli;
    document.getElementById('inputHargaJual').value = item.hargaJual;
    document.getElementById('inputTipeDiskon').value = item.tipeDiskon || 'pct';
    document.getElementById('inputNilaiDiskon').value = item.nilaiDiskon || 0;
    document.getElementById('inputCtn').value = item.ctn ?? 0;
    document.getElementById('inputBox').value = item.isiBoxPerCtn ?? 12;
    document.getElementById('inputPcs').value = item.isiPcsPerBox ?? 10;
    document.getElementById('inputExpired').value = item.expired || '';
    fotoProdukBuffer = item.foto || '';
  } else {
    document.getElementById('modalProdukTitle').innerText = 'Tambah Produk Baru';
    document.getElementById('inputSku').value = 'SKU-' + Math.floor(1000 + Math.random() * 9000);
    document.getElementById('inputNama').value = '';
    document.getElementById('inputHargaBeli').value = '';
    document.getElementById('inputHargaJual').value = '';
    document.getElementById('inputTipeDiskon').value = 'pct';
    document.getElementById('inputNilaiDiskon').value = 0;
    document.getElementById('inputCtn').value = 1;
    document.getElementById('inputBox').value = 12;
    document.getElementById('inputPcs').value = 10;
    document.getElementById('inputExpired').value = '';
    fotoProdukBuffer = '';
  }

  document.getElementById('inputFotoProduk').value = '';
  tampilkanPreviewFoto(fotoProdukBuffer);
  updateRingkasanSatuan();

  if (langsungKamera) {
    setTimeout(() => document.getElementById('inputFotoProduk').click(), 120);
  }
}

function tutupModalProduk() {
  document.getElementById('modalProdukBackdrop').classList.remove('open');
  sedangEditId = null;
}

function simpanProduk() {
  const sku = document.getElementById('inputSku').value.trim() || 'SKU-0000';
  const nama = document.getElementById('inputNama').value.trim();
  if (!nama) {
    alert('Nama produk wajib diisi.');
    return;
  }

  const hargaBeli = Number(document.getElementById('inputHargaBeli').value || 0);
  const hargaJual = Number(document.getElementById('inputHargaJual').value || 0);
  const tipeDiskon = document.getElementById('inputTipeDiskon').value;
  const nilaiDiskon = Number(document.getElementById('inputNilaiDiskon').value || 0);
  const ctn = Number(document.getElementById('inputCtn').value || 0);
  const isiBoxPerCtn = Math.max(1, Number(document.getElementById('inputBox').value || 1));
  const isiPcsPerBox = Math.max(1, Number(document.getElementById('inputPcs').value || 1));
  const totalStokPcs = ctn * isiBoxPerCtn * isiPcsPerBox;
  const expired = document.getElementById('inputExpired').value;

  const payload = {
    id: sedangEditId || ('PRD-' + Date.now()),
    sku,
    nama,
    hargaBeli,
    hargaJual,
    tipeDiskon,
    nilaiDiskon,
    ctn,
    isiBoxPerCtn,
    isiPcsPerBox,
    totalStokPcs,
    expired,
    foto: fotoProdukBuffer
  };

  if (sedangEditId) {
    const idx = db.produk.findIndex((p) => p.id === sedangEditId);
    if (idx !== -1) db.produk[idx] = payload;
  } else {
    db.produk.unshift(payload);
  }

  simpanDb();
  tutupModalProduk();
}

function hapusProduk(idProduk) {
  if (!confirm('Hapus produk ini dari daftar stok?')) return;
  db.produk = db.produk.filter((p) => p.id !== idProduk);
  simpanDb();
}

function formatRincianStok(p) {
  const pcsPerCtn = (p.isiBoxPerCtn || 1) * (p.isiPcsPerBox || 1);
  const sisaCtn = Math.floor(p.totalStokPcs / pcsPerCtn);
  const sisaSetelahCtn = p.totalStokPcs % pcsPerCtn;
  const sisaBox = Math.floor(sisaSetelahCtn / (p.isiPcsPerBox || 1));
  const sisaPcs = sisaSetelahCtn % (p.isiPcsPerBox || 1);
  return `${p.totalStokPcs.toLocaleString('id-ID')} Pcs (${sisaCtn} CTN, ${sisaBox} BOX, ${sisaPcs} PCS)`;
}

function badgeExpired(tglStr) {
  if (!tglStr) return '-';
  const hariIni = new Date();
  hariIni.setHours(0, 0, 0, 0);
  const expDate = new Date(tglStr);
  const selisihHari = Math.ceil((expDate - hariIni) / (1000 * 60 * 60 * 24));

  if (selisihHari < 0) {
    return `${tglStr}<br><span class="badge badge-exp">Expired (${Math.abs(selisihHari)} hr lalu)</span>`;
  }
  if (selisihHari <= 30) {
    return `${tglStr}<br><span class="badge badge-warn">Hampir Exp (${selisihHari} hr lagi)</span>`;
  }
  return `${tglStr}<br><span class="badge badge-ok">Aman (${selisihHari} hr lagi)</span>`;
}

// === PENCOCOKAN FOTO OTOMATIS DI MENU ORDER ===
function ekstrakSignatureGambar(base64) {
  return new Promise((resolve) => {
    if (!base64) return resolve(null);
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
    img.src = base64;
  });
}

function hitungSkorMirip(sigA, sigB) {
  if (!sigA || !sigB) return 0;
  let diffTotal = 0;
  const pixels = sigA.length / 4;
  for (let i = 0; i < sigA.length; i += 4) {
    const dr = Math.abs(sigA[i] - sigB[i]);
    const dg = Math.abs(sigA[i + 1] - sigB[i + 1]);
    const db = Math.abs(sigA[i + 2] - sigB[i + 2]);
    diffTotal += (dr + dg + db) / 3;
  }
  const avgDiff = diffTotal / pixels;
  return Math.max(0, Math.round((1 - avgDiff / 255) * 100));
}

async function prosesScanFotoOrder(event) {
  const file = event.target.files[0];
  if (!file) return;

  const fotoScan = await kompresFoto(file);
  const sigScan = await ekstrakSignatureGambar(fotoScan);
  const daftarBerfoto = db.produk.filter((p) => p.foto);

  if (daftarBerfoto.length === 0) {
    document.getElementById('scanStatusText').innerText = 'Belum ada produk berfoto di master Stok';
    document.getElementById('scanDetailText').innerText =
      'Tambahkan foto produk terlebih dahulu di tab Stok Produk agar pencocokan otomatis berjalan.';
    return;
  }

  let terbaik = null;
  for (const prod of daftarBerfoto) {
    const sigStok = await ekstrakSignatureGambar(prod.foto);
    const skor = hitungSkorMirip(sigScan, sigStok);
    if (!terbaik || skor > terbaik.skor) {
      terbaik = { prod, skor };
    }
  }

  if (terbaik && terbaik.prod) {
    document.getElementById('orderSelectProduk').value = terbaik.prod.id;
    tampilkanKartuProdukOrder(terbaik.prod, `Cocok Otomatis dengan Stok (${terbaik.skor}%)`);
  }
}

function sinkronFotoOrderDariDropdown() {
  const id = document.getElementById('orderSelectProduk').value;
  const prod = db.produk.find((p) => p.id === id);
  if (prod) {
    tampilkanKartuProdukOrder(prod, 'Produk Dipilih');
  }
}

function tampilkanKartuProdukOrder(prod, labelHeader) {
  const imgEl = document.getElementById('scanMatchedImg');
  const phEl = document.getElementById('scanThumbPlaceholder');

  if (prod.foto) {
    imgEl.src = prod.foto;
    imgEl.style.display = 'block';
    phEl.style.display = 'none';
  } else {
    imgEl.style.display = 'none';
    phEl.style.display = 'flex';
  }

  const nettoKtn = hitungHargaNetto(prod.hargaJual, prod.tipeDiskon, prod.nilaiDiskon);
  document.getElementById('scanStatusText').innerText = `${labelHeader}: ${prod.nama} (${prod.sku})`;
  document.getElementById('scanDetailText').innerText =
    `Stok: ${formatRincianStok(prod)} | Isi: 1 CTN = ${prod.isiBoxPerCtn} BOX, 1 BOX = ${prod.isiPcsPerBox} PCS | Harga Netto/Ktn: ${formatRupiah(nettoKtn)}`;
}

function konversiKePcs(prod, qty, satuan) {
  if (satuan === 'CTN') return qty * prod.isiBoxPerCtn * prod.isiPcsPerBox;
  if (satuan === 'BOX') return qty * prod.isiPcsPerBox;
  return qty;
}

function hitungHargaPerPcs(prod) {
  const nettoKtn = hitungHargaNetto(prod.hargaJual, prod.tipeDiskon, prod.nilaiDiskon);
  const totalPcsPerKtn = Math.max(1, prod.isiBoxPerCtn * prod.isiPcsPerBox);
  return nettoKtn / totalPcsPerKtn;
}

function simpanOrderBaru() {
  const idProduk = document.getElementById('orderSelectProduk').value;
  const satuan = document.getElementById('orderSatuanSelect').value;
  const qty = Number(document.getElementById('orderQtyInput').value || 0);
  const prod = db.produk.find((p) => p.id === idProduk);

  if (!prod || qty <= 0) {
    alert('Pilih produk dan jumlah order yang valid.');
    return;
  }

  const qtyPcs = konversiKePcs(prod, qty, satuan);
  if (qtyPcs > prod.totalStokPcs) {
    alert(`Stok tidak mencukupi. Sisa stok: ${prod.totalStokPcs} Pcs.`);
    return;
  }

  prod.totalStokPcs -= qtyPcs;
  const hargaPcs = hitungHargaPerPcs(prod);
  const totalBayar = Math.round(qtyPcs * hargaPcs);

  db.order.unshift({
    id: 'ORD-' + Date.now(),
    idProduk: prod.id,
    namaProduk: prod.nama,
    foto: prod.foto || '',
    satuan,
    qty,
    qtyPcs,
    totalBayar,
    status: 'Selesai'
  });

  simpanDb();
}

function koreksiOrder(idOrder) {
  const ord = db.order.find((o) => o.id === idOrder);
  if (!ord) return;
  const prod = db.produk.find((p) => p.id === ord.idProduk);

  const inputBaru = prompt(
    `Koreksi jumlah order "${ord.namaProduk}" dalam satuan ${ord.satuan} (saat ini: ${ord.qty} ${ord.satuan}, isi 0 untuk membatalkan order):`,
    ord.qty
  );
  if (inputBaru === null) return;

  const qtyBaru = Number(inputBaru);
  if (Number.isNaN(qtyBaru) || qtyBaru < 0) {
    alert('Angka koreksi tidak valid.');
    return;
  }

  const qtyPcsLama = ord.qtyPcs;
  const qtyPcsBaru = prod ? konversiKePcs(prod, qtyBaru, ord.satuan) : qtyBaru;
  const selisihPcs = qtyPcsBaru - qtyPcsLama;

  if (prod) {
    if (selisihPcs > prod.totalStokPcs) {
      alert('Stok tidak cukup untuk menambah jumlah order ini.');
      return;
    }
    prod.totalStokPcs = Math.max(0, prod.totalStokPcs - selisihPcs);
  }

  const hargaPcs = prod ? hitungHargaPerPcs(prod) : (ord.totalBayar / Math.max(1, qtyPcsLama));
  ord.qty = qtyBaru;
  ord.qtyPcs = qtyPcsBaru;
  ord.totalBayar = Math.round(qtyPcsBaru * hargaPcs);
  ord.status = qtyBaru === 0 ? 'Dibatalkan' : 'Dikoreksi';

  simpanDb();
}

function resetData(tipe) {
  const label =
    tipe === 'semua'
      ? 'SEMUA DATA (Stok Produk dan Riwayat Order)'
      : tipe === 'stok'
      ? 'SEMUA DATA STOK PRODUK'
      : 'SEMUA RIWAYAT ORDER';

  if (!confirm(`Yakin ingin menghapus ${label}?`)) return;

  if (tipe === 'semua') {
    db = { produk: [], order: [] };
  } else if (tipe === 'stok') {
    db.produk = [];
  } else if (tipe === 'order') {
    db.order = [];
  }
  simpanDb();
}

function exportBackupJson() {
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `backup-warungku-boss-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importBackupJson(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      if (Array.isArray(parsed.produk) && Array.isArray(parsed.order)) {
        db = parsed;
        simpanDb();
        alert('Data backup berhasil dimuat.');
      } else {
        alert('Format file backup tidak sesuai.');
      }
    } catch (err) {
      alert('Gagal membaca file backup JSON.');
    }
  };
  reader.readAsText(file);
}

function renderTabelStok() {
  const keyword = (document.getElementById('cariProdukInput').value || '').toLowerCase();
  const tbody = document.getElementById('tbodyStok');
  const filtered = db.produk.filter(
    (p) => p.nama.toLowerCase().includes(keyword) || p.sku.toLowerCase().includes(keyword)
  );

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; color:#6b7280;">Belum ada produk di stok.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((p) => {
      const netto = hitungHargaNetto(p.hargaJual, p.tipeDiskon, p.nilaiDiskon);
      const labelDisc = p.tipeDiskon === 'pct' ? `${p.nilaiDiskon}%` : formatRupiah(p.nilaiDiskon);
      return `
        <tr>
          <td>
            ${
              p.foto
                ? `<img src="${p.foto}" class="thumb-img" alt="${p.nama}" />`
                : `<div class="thumb-placeholder">Tanpa<br>Foto</div>`
            }
          </td>
          <td>
            <b>${p.nama}</b><br>
            <small style="color:#6b7280;">${p.sku}</small><br>
            <small style="color:#92400e;">Isi: 1 CTN = ${p.isiBoxPerCtn} BOX | 1 BOX = ${p.isiPcsPerBox} PCS</small>
          </td>
          <td>${formatRupiah(p.hargaBeli)}</td>
          <td>${formatRupiah(p.hargaJual)}</td>
          <td>${labelDisc}</td>
          <td><b>${formatRupiah(netto)}</b></td>
          <td>${badgeExpired(p.expired)}</td>
          <td><b>${formatRincianStok(p)}</b></td>
          <td>
            <button class="btn btn-blue" style="padding:6px 10px; font-size:12px;" onclick="bukaModalProduk('${p.id}')">Koreksi</button>
            <button class="btn btn-red" style="padding:6px 10px; font-size:12px;" onclick="hapusProduk('${p.id}')">Hapus</button>
          </td>
        </tr>
      `;
    })
    .join('');
}

function renderDropdownDanOrder() {
  const select = document.getElementById('orderSelectProduk');
  const prevVal = select.value;
  select.innerHTML = '';

  db.produk.forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = `${p.nama} (${p.sku}) — Stok: ${p.totalStokPcs} Pcs`;
    select.appendChild(opt);
  });

  if (prevVal && db.produk.some((p) => p.id === prevVal)) {
    select.value = prevVal;
  }

  const tbodyOrder = document.getElementById('tbodyOrder');
  if (db.order.length === 0) {
    tbodyOrder.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#6b7280;">Belum ada riwayat order.</td></tr>`;
    return;
  }

  tbodyOrder.innerHTML = db.order
    .map(
      (o) => `
      <tr>
        <td>
          ${
            o.foto
              ? `<img src="${o.foto}" class="thumb-img" alt="${o.namaProduk}" />`
              : `<div class="thumb-placeholder">Tanpa<br>Foto</div>`
          }
        </td>
        <td><b>${o.namaProduk}</b><br><small style="color:#6b7280;">${o.id}</small></td>
        <td>${o.qty} ${o.satuan} (${o.qtyPcs} Pcs)</td>
        <td><b>${formatRupiah(o.totalBayar)}</b></td>
        <td><span class="badge ${o.status === 'Dibatalkan' ? 'badge-exp' : 'badge-ok'}">${o.status}</span></td>
        <td>
          <button class="btn btn-orange" style="padding:6px 10px; font-size:12px;" onclick="koreksiOrder('${o.id}')">
            Koreksi / Batal
          </button>
        </td>
      </tr>
    `
    )
    .join('');
}

function renderSemua() {
  renderTabelStok();
  renderDropdownDanOrder();
}

initApp();
