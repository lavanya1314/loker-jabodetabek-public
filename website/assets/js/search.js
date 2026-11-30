/* search.js — pencarian & filter lowongan real-time client-side (Tahap 11).
   Sumber data: search-index.json.
   Tanpa server, tanpa request per ketikan.
   Filter: lokasi (kab/kota Jabodetabek), tipe kerja, rentang gaji, skill, sumber.
   Fallback: JSON inline dari partial search.html; tanpa index, filter lokasi/tipe/gaji
   tetap jalan dari data-* kartu.
   Aksesibilitas: label ARIA, live region jumlah hasil, navigasi keyboard panah di daftar hasil.
   Penyembunyian memakai kelas .search-hidden agar pagination beranda tetap utuh. */
(function () {
  'use strict';

  var DEBOUNCE_MS = 150;

  var WILAYAH = [
    { v: 'jakarta', l: 'Jakarta' },
    { v: 'bekasi', l: 'Bekasi' },
    { v: 'bogor', l: 'Bogor' },
    { v: 'depok', l: 'Depok' },
    { v: 'tangerang', l: 'Tangerang' },
    { v: 'karawang', l: 'Karawang' }
  ];

  var GAJI = [
    { v: 'lt3', l: 'Di bawah 3 jt /bulan' },
    { v: '3-5', l: '3-5 jt /bulan' },
    { v: '5-10', l: '5-10 jt /bulan' },
    { v: 'gt10', l: 'Di atas 10 jt /bulan' },
    { v: 'nogaji', l: 'Tanpa info gaji' }
  ];

  var TIPE_LABEL = {
    fulltime: 'Full Time',
    parttime: 'Part Time',
    contract: 'Contract',
    freelance: 'Freelance',
    internship: 'Internship',
    remote: 'Remote',
    temporary: 'Temporary'
  };

  var TIPE_RE = [
    ['fulltime', /full\s*time|waktu\s*penuh|penuh\s*waktu/],
    ['parttime', /part\s*time|paruh\s*waktu/],
    ['contract', /contract|kontrak/],
    ['freelance', /freelance/],
    ['internship', /internship|intern|practice|magang/],
    ['remote', /remote|work\s*from\s*home|jaringan\s*jarak/],
    ['temporary', /temporary|sementara/]
  ];

  /* ---------- util ---------- */

  function num(v) {
    var n = parseFloat(String(v).replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
    return isNaN(n) ? null : n;
  }

  // Ambil nilai pertama yang terisi dari beberapa nama field.
  function pick(o, names) {
    for (var i = 0; i < names.length; i++) {
      var v = o[names[i]];
      if (v !== undefined && v !== null && v !== '') return v;
    }
    return '';
  }

  function lower(s) { return String(s == null ? '' : s).toLowerCase(); }

  function rapikan(s) { return lower(s).replace(/\s+/g, ' ').trim(); }

  // Slug dari URL (tanpa query & garis miring akhir).
  function keySlug(url) {
    var s = String(url || '').split('?')[0].split('#')[0].replace(/\/+$/, '');
    var bagian = s.split('/');
    return lower(bagian[bagian.length - 1]);
  }

  function normTipe(v) {
    var s = rapikan(v);
    if (!s) return '';
    for (var i = 0; i < TIPE_RE.length; i++) {
      if (TIPE_RE[i][1].test(s)) return TIPE_RE[i][0];
    }
    return s.replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function normSkills(v) {
    var out = [];
    if (Array.isArray(v)) {
      out = v.map(function (x) { return String(x == null ? '' : x).trim(); });
    } else if (typeof v === 'string') {
      out = v.split(/[,;|]/);
    } else {
      return out;
    }
    return out.filter(function (x) { return x !== ''; });
  }

  // Angka gaji dalam juta rupiah per bulan. null = tidak ada angka.
  function angkaGaji(v) {
    if (v === undefined || v === null) return null;
    var t = lower(v).replace(/rp/g, ' ').replace(/\s+/g, ' ').trim();
    if (!t) return null;
    var m;
    if ((m = t.match(/(\d+(?:[.,]\d{1,2})?)\s*(?:jt|juta)/))) return num(m[1]);
    if ((m = t.match(/(\d+(?:[.,]\d{1,2})?)\s*(?:rb|ribu)/))) {
      var rb = num(m[1]);
      return rb === null ? null : rb / 1000;
    }
    m = t.match(/\d[\d.,]*/);
    if (!m) return null;
    var raw = m[0];
    if (/[.,]\d{3}(?:\D|$)/.test(raw)) {
      var polos = parseInt(raw.replace(/[.,]/g, ''), 10);
      if (isNaN(polos)) return null;
      return polos >= 1000000 ? polos / 1000000 : polos / 1000;
    }
    return num(raw);
  }

  function binGaji(n) {
    if (n === null || n === undefined) return 'nogaji';
    if (n < 3) return 'lt3';
    if (n < 5) return '3-5';
    if (n < 10) return '5-10';
    return 'gt10';
  }

  function wilayahDari(lokasi) {
    var s = lower(lokasi);
    for (var i = 0; i < WILAYAH.length; i++) {
      if (s.indexOf(WILAYAH[i].v) !== -1) return WILAYAH[i].v;
    }
    return '';
  }

  function judulTipe(v) {
    var s = rapikan(v);
    if (!s) return '';
    if (TIPE_LABEL[s]) return TIPE_LABEL[s];
    return s.replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }

  /* ---------- normalisasi item index ---------- */

  function normItem(o) {
    var jdl = String(pick(o, ['judul', 'title', 'posisi', 'position', 'nama']));
    var perusahaan = String(pick(o, ['perusahaan', 'company', 'nama_perusahaan']));
    var lokasi = String(pick(o, ['lokasi', 'location', 'kota', 'kabupaten']));
    var gaji = String(pick(o, ['gaji', 'salary', 'gaji_text']));
    var tipeRaw = String(pick(o, ['tipe', 'tipe_pekerjaan', 'job_type', 'type', 'employment_type']));
    var sumber = String(pick(o, ['sumber', 'source', 'site', 'portal']));
    var url = String(pick(o, ['url', 'permalink', 'link']));
    var slug = String(pick(o, ['slug', 'slugify']));
    var skills = normSkills(pick(o, ['skills', 'skill', 'keahlian', 'tags']));
    var tanggal = String(pick(o, ['date', 'tanggal', 'published', 'published_at']));
    if (!slug && url) slug = keySlug(url);
    return {
      slug: lower(slug),
      judul: jdl,
      perusahaan: perusahaan,
      lokasi: lokasi,
      gaji: gaji,
      tipeRaw: tipeRaw,
      sumber: sumber,
      url: url,
      skills: skills,
      tanggal: tanggal
    };
  }

  // Turunkan field turunan (tipe ternormalisasi, gaji angka, kunci skill, teks cari).
  function turunan(it) {
    it.tipe = normTipe(it.tipeRaw);
    it.gajiNum = angkaGaji(it.gaji);
    it.sumberKey = rapikan(it.sumber);
    it.skillKeys = it.skills.map(rapikan).filter(Boolean);
    it.teks = [it.judul, it.perusahaan, it.lokasi, it.gaji, it.tipeRaw, it.sumber]
      .concat(it.skills).join(' ').toLowerCase();
    it.tc = rapikan(it.judul + ' ' + it.perusahaan);
    return it;
  }

  // Gabungkan entri index dengan data kartu (index boleh belum memuat skill/tipe/sumber).
  function gabung(a, b) {
    if (!a) return turunan(b);
    if (!b) return turunan(a);
    return turunan({
      slug: a.slug || b.slug,
      judul: a.judul || b.judul,
      perusahaan: a.perusahaan || b.perusahaan,
      lokasi: a.lokasi || b.lokasi,
      gaji: a.gaji || b.gaji,
      tipeRaw: a.tipeRaw || b.tipeRaw,
      sumber: a.sumber || b.sumber,
      url: a.url || b.url,
      skills: a.skills.length ? a.skills : b.skills,
      tanggal: a.tanggal || b.tanggal
    });
  }

  // Pseudo item dari kartu existing (fallback saat index tidak tersedia).
  function itemDariKartu(k) {
    var d = k.dataset;
    return turunan(normItem({
      judul: d.mPosisi || '',
      perusahaan: d.mPerusahaan || '',
      lokasi: d.mLokasi || '',
      gaji: d.mGaji || '',
      tipe: d.mTipe || '',
      url: d.mUrl || '',
      skills: []
    }));
  }

  /* ---------- init satu blok pencarian ---------- */

  function initRoot(root) {
    if (root.getAttribute('data-search-ready') === '1') return;
    var input = root.querySelector('[data-search-input]');
    if (!input) return;
    root.setAttribute('data-search-ready', '1');

    var selects = {
      lokasi: root.querySelector('[data-filter-lokasi]'),
      tipe: root.querySelector('[data-filter-tipe]'),
      gaji: root.querySelector('[data-filter-gaji]'),
      skill: root.querySelector('[data-filter-skill]'),
      sumber: root.querySelector('[data-filter-sumber]')
    };

    var kontener = root.querySelector('[data-job-cards]')
      || document.querySelector('[data-job-cards]')
      || document.getElementById('jobCardsContainer');
    if (!kontener) return;

    var statusEl = root.querySelector('[data-search-status]');
    var jumlahEl = document.getElementById('jumlahHasil');
    var kosongEl = root.querySelector('[data-search-empty]') || document.getElementById('hasilKosong');

    var state = { q: '', lokasi: '', tipe: '', gaji: '', skill: '', sumber: '' };
    var index = [];
    var petaSlug = {};
    var petaTC = {};
    var itemKartu = new Map();
    var timer = null;

    function kartuList() {
      return Array.prototype.slice.call(kontener.querySelectorAll('.job-card'));
    }

    function kandidatUrl() {
      var urls = [];
      var attr = root.getAttribute('data-search-index') || '';
      if (attr) urls.push(attr);
      urls.push('/search-index.json', '/data/search-index.json');
      return urls.filter(function (u, i) { return urls.indexOf(u) === i; });
    }

    function ambilArray(data) {
      if (Array.isArray(data)) return data;
      if (!data || typeof data !== 'object') return [];
      var kunci = ['items', 'data', 'lowongan', 'posts', 'results'];
      for (var i = 0; i < kunci.length; i++) {
        if (Array.isArray(data[kunci[i]])) return data[kunci[i]];
      }
      return [];
    }

    // Fallback: JSON index yang di-inline partials/search.html (dipakai bila fetch gagal).
    function inlineIndex() {
      var el = document.getElementById('searchIndexData');
      if (!el) return null;
      try {
        return JSON.parse(el.textContent || 'null');
      } catch (e) {
        return null;
      }
    }

    function muatIndex() {
      var urls = kandidatUrl();
      function coba(i) {
        if (i >= urls.length) return Promise.resolve(inlineIndex());
        return fetch(urls[i], { credentials: 'same-origin' })
          .then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
          })
          .catch(function () { return coba(i + 1); });
      }
      return coba(0);
    }

    // Pasang item ke setiap kartu: entri index bila cocok, digabung dengan data kartu.
    function pasangItem() {
      var cards = kartuList();
      itemKartu = new Map();
      cards.forEach(function (k) {
        var it = null;
        var url = k.getAttribute('data-m-url') || '';
        var slug = keySlug(url);
        if (slug && petaSlug[slug]) it = petaSlug[slug];
        if (!it && slug) {
          var slugKartu = slug.replace(/^posts\//, '').replace(/^lowongan\//, '');
          if (petaSlug[slugKartu]) it = petaSlug[slugKartu];
        }
        if (!it) {
          var tc = rapikan((k.getAttribute('data-m-posisi') || '') + ' ' + (k.getAttribute('data-m-perusahaan') || ''));
          if (tc && petaTC[tc]) it = petaTC[tc];
        }
        itemKartu.set(k, gabung(it, itemDariKartu(k)));
      });
    }

    function tambahOpsi(sel, opsi) {
      if (!sel) return;
      Array.prototype.slice.call(sel.querySelectorAll('option[data-dinamis]')).forEach(function (o) { o.remove(); });
      opsi.forEach(function (o) {
        var el = document.createElement('option');
        el.value = o.v;
        el.textContent = o.l;
        el.setAttribute('data-dinamis', '1');
        sel.appendChild(el);
      });
    }

    function hitungOpsi() {
      var items = index.concat(Array.from(itemKartu.values()));
      var tipe = {};
      var skill = {};
      var sumber = {};
      items.forEach(function (it) {
        if (it.tipe) tipe[it.tipe] = (tipe[it.tipe] || 0) + 1;
        it.skillKeys.forEach(function (s) { skill[s] = (skill[s] || 0) + 1; });
        if (it.sumberKey) sumber[it.sumberKey] = (sumber[it.sumberKey] || 0) + 1;
      });

      var optTipe = Object.keys(tipe).sort().map(function (k) {
        return { v: k, l: judulTipe(k) };
      });

      var optSkill = Object.keys(skill).sort(function (a, b) {
        return skill[b] - skill[a] || a.localeCompare(b);
      }).slice(0, 40).map(function (k) { return { v: k, l: k }; });

      var optSumber = Object.keys(sumber).sort().map(function (k) {
        return { v: k, l: k }; });

      // Lokasi: daftar tetap kab/kota Jabodetabek (tidak bergantung isi index).
      tambahOpsi(selects.lokasi, WILAYAH.map(function (w) { return { v: w.v, l: w.l }; }));
      tambahOpsi(selects.tipe, optTipe);
      tambahOpsi(selects.gaji, GAJI.map(function (g) { return { v: g.v, l: g.l }; }));
      tambahOpsi(selects.skill, optSkill);
      tambahOpsi(selects.sumber, optSumber);
    }

    function cocok(it, token) {
      if (token.length) {
        for (var i = 0; i < token.length; i++) {
          if (it.teks.indexOf(token[i]) === -1) return false;
        }
      }
      if (state.lokasi && wilayahDari(it.lokasi) !== state.lokasi) return false;
      if (state.tipe && it.tipe !== state.tipe) return false;
      if (state.gaji && binGaji(it.gajiNum) !== state.gaji) return false;
      if (state.skill && it.skillKeys.indexOf(state.skill) === -1) return false;
      if (state.sumber && it.sumberKey !== state.sumber) return false;
      return true;
    }

    function terapkan() {
      var token = rapikan(state.q).split(' ').filter(Boolean);
      var cards = kartuList();

      var cocokCount = 0;
      cards.forEach(function (k) {
        var it = itemKartu.get(k) || itemDariKartu(k);
        var ok = cocok(it, token);
        k.classList.toggle('search-hidden', !ok);
        if (ok) {
          cocokCount++;
        }
      });

      var pesan = cocokCount + ' lowongan ditemukan';
      if (statusEl) statusEl.textContent = pesan;
      if (jumlahEl && jumlahEl !== statusEl) jumlahEl.textContent = pesan;
      if (kosongEl) kosongEl.hidden = !(cards.length > 0 && cocokCount === 0);
      root.setAttribute('data-search-count', String(cocokCount));
      return cocokCount;
    }

    function setState(kunci, nilai) {
      state[kunci] = nilai;
      terapkan();
    }

    /* input: debounce 150 ms */
    input.addEventListener('input', function () {
      var nilai = input.value;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () { setState('q', rapikan(nilai)); }, DEBOUNCE_MS);
    });

    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && input.value) {
        input.value = '';
        if (timer) clearTimeout(timer);
        setState('q', '');
        e.stopPropagation();
      } else if (e.key === 'ArrowDown') {
        var first = selects.lokasi || selects.tipe || selects.gaji || selects.skill || selects.sumber;
        if (first) {
          e.preventDefault();
          first.focus();
        }
      }
    });

    var tombol = root.querySelector('[data-search-submit]');
    if (tombol) {
      tombol.addEventListener('click', function () {
        if (timer) clearTimeout(timer);
        setState('q', rapikan(input.value));
      });
    }

    Object.keys(selects).forEach(function (kunci) {
      var sel = selects[kunci];
      if (!sel) return;
      sel.addEventListener('change', function () { setState(kunci, sel.value); });
    });

    /* navigasi keyboard daftar hasil */
    kontener.addEventListener('keydown', function (e) {
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].indexOf(e.key) === -1) return;
      var k = e.target.closest ? e.target.closest('.job-card') : null;
      if (!k) return;
      var list = kartuList().filter(function (x) {
        return !x.classList.contains('search-hidden') && !x.hidden;
      });
      if (!list.length) return;
      var i = list.indexOf(k);
      var next = null;
      if (e.key === 'ArrowDown') next = list[(i + 1) % list.length];
      else if (e.key === 'ArrowUp') next = list[(i - 1 + list.length) % list.length];
      else if (e.key === 'Home') next = list[0];
      else next = list[list.length - 1];
      if (!next) return;
      e.preventDefault();
      var target = next.querySelector('button:not([disabled]), a[href]') || next;
      target.focus();
    });

    /* muat index lalu segarkan opsi + hasil */
    muatIndex().then(function (data) {
      var arr = ambilArray(data);
      if (!arr.length) return;
      index = arr.map(function (o) { return o && typeof o === 'object' ? turunan(normItem(o)) : null; })
        .filter(Boolean);
      index.forEach(function (it) {
        if (it.slug) petaSlug[it.slug] = it;
        if (it.slug) petaSlug[keySlug(it.slug)] = it;
        if (it.tc) petaTC[it.tc] = it;
      });
      pasangItem();
      hitungOpsi();
      terapkan();
    }).catch(function () { /* index tidak tersedia: tetap pakai data kartu */ });

    /* state awal: item dari kartu, lalu terapkan */
    pasangItem();
    hitungOpsi();
    terapkan();

    window.LokerSearch = {
      setState: setState,
      apply: terapkan,
      state: state,
      items: function () { return index; }
    };
  }

  function init() {
    if (!document.getElementById('searchHideStyle')) {
      var st = document.createElement('style');
      st.id = 'searchHideStyle';
      st.textContent = '.search-hidden{display:none !important}';
      document.head.appendChild(st);
    }
    var roots = document.querySelectorAll('[data-search-root]');
    for (var i = 0; i < roots.length; i++) initRoot(roots[i]);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
