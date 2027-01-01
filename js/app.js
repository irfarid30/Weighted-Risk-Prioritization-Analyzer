(function () {
  'use strict';
  const C = window.Core;
  const Combos = window.Combos;
  const KEY = 'pemeriksa-prioritas-uji';
  const $ = (id) => document.getElementById(id);

  /** Buat elemen. Teks selalu lewat textContent, jadi nama dari pengguna tidak pernah menjadi HTML. */
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (v !== false && v !== undefined) el.setAttribute(k, v === true ? '' : v);
    });
    el.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
    return el;
  }
  const table = (head, rows) => h('div', { class: 'scroll' }, h('table', {},
    h('thead', {}, h('tr', {}, head.map((x) => h('th', { scope: 'col', class: x.n && 'n' }, x.n || x)))),
    h('tbody', {}, rows)));
  const tag = (tier) => h('span', { class: 'tag ' + tier }, C.TIERS[tier].label);
  const status = (kind, ...kids) => h('p', { class: 'status ' + kind }, ...kids);

  let state = load();
  let analysis = null;
  let fmea = null;
  let activeDesign = null;
  let solved = null; // Hasil terakhir beserta isi rancangannya, supaya hasil basi tidak ditampilkan.
  let previous = null;
  let storageOk = true;

  function load() {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved) return C.normalizeState(JSON.parse(saved));
    } catch (e) { /* Penyimpanan rusak atau diblokir: mulai dari contoh. */ }
    return C.samples.wms();
  }
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); storageOk = true; }
    catch (e) {
      if (storageOk) notify('Browser tidak bisa menyimpan otomatis. Pakai "Simpan file" agar data tidak hilang.', false);
      storageOk = false;
    }
  }

  function notify(text, canUndo) {
    $('notice-text').textContent = text;
    $('undo').hidden = !canUndo;
    $('notice').hidden = false;
  }
  function hideNotice() { $('notice').hidden = true; previous = null; }

  /** Perubahan yang menghapus data: simpan salinan agar bisa diurungkan. */
  function replaceWithUndo(text, change) {
    const copy = JSON.stringify(state);
    change();
    renderAll();
    previous = copy;
    notify(text, true);
  }
  function edited() {
    if (!$('notice').hidden) hideNotice();
    update();
  }

  const newId = (prefix, list) => {
    const max = list.reduce((m, x) => Math.max(m, Number((x.id.match(/\d+$/) || [0])[0]) || 0), 0);
    return prefix + (max + 1);
  };
  /** Nama dari rujukan: angka untuk kriteria, "f0" sampai "f2" untuk faktor FMEA. */
  const critName = (ref) => (String(ref)[0] === 'f' ? C.FACTORS[String(ref)[1]].name : C.nameOf(state.criteria[ref]));
  const moduleSet = { prefix: '', count: () => state.criteria.length, ref: (i) => i, id: (i) => state.criteria[i].id, store: () => state.comparisons };
  const fmeaSet = { prefix: 'f', count: () => 3, ref: (i) => 'f' + i, id: (i) => C.FACTORS[i].id, store: () => state.fmea.comparisons };

  // ---------- Bagian input: dibangun ulang hanya saat baris bertambah, berkurang, atau proyek diganti ----------

  function renderAll() {
    $('title').value = state.title;
    $('th-high').value = state.thresholds.high;
    $('th-medium').value = state.thresholds.medium;
    $('critical-severity').value = state.fmea.criticalSeverity === null ? '' : String(state.fmea.criticalSeverity);
    renderCriteria();
    renderPairs(moduleSet);
    renderModules();
    renderPairs(fmeaSet);
    renderFailures();
    renderEvidence();
    renderDesign();
    patchNames();
    update();
  }

  function renderCriteria() {
    $('criteria').replaceChildren(...state.criteria.map((c, i) => h('li', {}, h('div', { class: 'row' },
      h('input', {
        type: 'text', value: c.name, 'aria-label': `Nama kriteria ${i + 1}`, autocomplete: 'off',
        oninput: (e) => { c.name = e.target.value; patchNames(); edited(); }
      }),
      criticalSelect(c, i),
      h('button', {
        type: 'button', disabled: state.criteria.length <= C.MIN_CRITERIA, 'aria-label': `Hapus kriteria ${i + 1}`,
        onclick: () => replaceWithUndo(`Kriteria "${C.nameOf(c)}" dihapus beserta perbandingan dan skornya.`, () => {
          state.criteria.splice(i, 1);
          delete state.critical[c.id];
          Object.keys(state.comparisons).forEach((k) => { if (k.split('|').includes(c.id)) delete state.comparisons[k]; });
          state.modules.forEach((m) => { delete m.scores[c.id]; });
        })
      }, 'Hapus')))));
    $('add-criterion').disabled = state.criteria.length >= C.MAX_CRITERIA;
  }

  const STRENGTH = ['', 'antara sama dan sedikit', 'sedikit', 'antara sedikit dan jelas', 'jelas', 'antara jelas dan sangat', 'sangat', 'antara sangat dan mutlak', 'mutlak'];

  function criticalSelect(c, i) {
    const select = h('select', {
      'aria-label': `Aturan kritis kriteria ${i + 1}`,
      onchange: (e) => {
        if (e.target.value === '') delete state.critical[c.id];
        else state.critical[c.id] = Number(e.target.value);
        edited();
      }
    }, h('option', { value: '' }, 'Tanpa aturan kritis'), h('option', { value: '5' }, 'Kritis bila skor 5'),
    [4, 3, 2, 1].filter((v) => v > 2 || v === state.critical[c.id]).map((v) => h('option', { value: String(v) }, `Kritis bila skor ${v} ke atas`)));
    select.value = state.critical[c.id] === undefined ? '' : String(state.critical[c.id]);
    return select;
  }

  function renderPairs(set) {
    const comparisons = set.store();
    $(set.prefix + 'pairs').replaceChildren(...C.pairsOf(set.count()).map(([a, b], k) => {
      const key = C.pairKey(set.id(a), set.id(b));
      const i = set.ref(a);
      const j = set.ref(b);
      const options = (sign, winner) => [1, 2, 3, 4, 5, 6, 7, 8].map((s) => h('option', { value: String(s * sign), 'data-winner': winner }));
      const select = h('select', {
        id: set.prefix + 'pair-' + k,
        onchange: (e) => {
          if (e.target.value === '') delete comparisons[key];
          else comparisons[key] = Number(e.target.value);
          edited();
        }
      },
      h('option', { value: '' }, 'Belum dinilai'),
      h('option', { value: '0' }, '1 · Sama penting'),
      h('optgroup', { 'data-crit': i }, options(1, i)),
      h('optgroup', { 'data-crit': j }, options(-1, j)));
      select.value = comparisons[key] === undefined ? '' : String(comparisons[key]);
      return h('div', { class: 'pair', id: set.prefix + 'pair-row-' + k },
        h('label', { for: set.prefix + 'pair-' + k }, h('span', { 'data-crit': i }), h('span', { class: 'vs' }, 'dibanding'), h('span', { 'data-crit': j })),
        select);
    }));
  }

  function renderModules() {
    $('modules').replaceChildren(
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Modul'),
        state.criteria.map((c, i) => h('th', { scope: 'col', 'data-crit': i })),
        h('th', { scope: 'col' }, 'Skenario uji (opsional)'), h('th', { scope: 'col' }, h('span', { 'aria-label': 'Aksi' })))),
      h('tbody', {}, state.modules.map((m, k) => h('tr', {},
        h('td', {}, h('input', {
          type: 'text', value: m.name, 'aria-label': `Nama modul ${k + 1}`, autocomplete: 'off',
          oninput: (e) => { m.name = e.target.value; edited(); }
        })),
        state.criteria.map((c, i) => h('td', {}, scoreSelect(m, c, k, i))),
        h('td', {}, h('input', {
          type: 'text', value: m.note, 'aria-label': `Skenario uji modul ${k + 1}`, autocomplete: 'off',
          oninput: (e) => { m.note = e.target.value; edited(); }
        })),
        h('td', {}, h('button', {
          type: 'button', 'aria-label': `Hapus modul ${k + 1}`,
          onclick: () => replaceWithUndo(`Modul "${C.nameOf(m)}" dihapus.`, () => {
            state.modules.splice(k, 1);
            state.fmea.items.forEach((x) => { if (x.moduleId === m.id) x.moduleId = ''; });
          })
        }, 'Hapus'))))));
  }

  function scoreSelect(m, c, k, i) {
    const select = h('select', {
      'data-score': `${k}:${i}`,
      onchange: (e) => {
        if (e.target.value === '') delete m.scores[c.id];
        else m.scores[c.id] = Number(e.target.value);
        edited();
      }
    }, h('option', { value: '' }, '–'), [1, 2, 3, 4, 5].map((s) => h('option', { value: String(s) }, String(s))));
    select.value = m.scores[c.id] === undefined ? '' : String(m.scores[c.id]);
    return select;
  }

  function numberSelect(item, key, max, label) {
    const select = h('select', {
      'aria-label': label,
      onchange: (e) => {
        if (e.target.value === '') delete item[key];
        else item[key] = Number(e.target.value);
        edited();
      }
    }, h('option', { value: '' }, '–'), Array.from({ length: max }, (_, i) => h('option', { value: String(i + 1) }, String(i + 1))));
    select.value = item[key] === undefined ? '' : String(item[key]);
    return select;
  }

  /** Pilihan yang merujuk item lain, dengan opsi kosong. */
  function refSelect(item, key, list, label, empty) {
    const select = h('select', { 'aria-label': label, onchange: (e) => { item[key] = e.target.value; edited(); } },
      h('option', { value: '' }, empty), list.map((x) => h('option', { value: x.id }, C.nameOf(x))));
    select.value = item[key];
    return select;
  }

  function renderFailures() {
    const items = state.fmea.items;
    $('failures').replaceChildren(
      h('thead', {}, h('tr', {}, ['Cara gagal', 'Modul', ...C.FACTORS.map((f) => f.name)].map((x) => h('th', { scope: 'col' }, x)),
        h('th', { scope: 'col' }, h('span', { 'aria-label': 'Aksi' })))),
      h('tbody', {}, items.map((x, k) => h('tr', {},
        h('td', {}, h('input', {
          type: 'text', value: x.name, 'aria-label': `Cara gagal ${k + 1}`, autocomplete: 'off',
          oninput: (e) => { x.name = e.target.value; edited(); }
        })),
        h('td', {}, refSelect(x, 'moduleId', state.modules, `Modul untuk cara gagal ${k + 1}`, 'Tanpa modul')),
        C.FACTORS.map((f) => h('td', {}, numberSelect(x, f.id, 10, `${f.name}, cara gagal ${k + 1}`))),
        h('td', {}, h('button', {
          type: 'button', 'aria-label': `Hapus cara gagal ${k + 1}`,
          onclick: () => replaceWithUndo(`Cara gagal "${C.nameOf(x)}" dihapus.`, () => {
            items.splice(k, 1);
            state.designs.forEach((d) => { if (d.failureId === x.id) d.failureId = ''; });
          })
        }, 'Hapus'))))));
  }

  /** Angka bulat dalam batas kolomnya, atau undefined bila kosong atau tidak valid. */
  function readCount(input) {
    const v = Number(input.value);
    return input.value !== '' && Number.isInteger(v) && v >= Number(input.min) && v <= C.MAX_TESTS ? v : undefined;
  }

  function renderEvidence() {
    $('strength').value = state.fmea.priorStrength;
    const count = (x, k, key, label) => h('td', {}, h('input', {
      type: 'number', min: 0, max: C.MAX_TESTS, step: 1, value: x[key] === undefined ? '' : x[key], 'aria-label': `${label}, cara gagal ${k + 1}`,
      oninput: (e) => {
        const v = readCount(e.target);
        if (v === undefined) delete x[key];
        else x[key] = v;
        edited();
      }
    }));
    $('evidence').replaceChildren(
      h('thead', {}, h('tr', {}, ['Cara gagal', 'Kali diuji', 'Gagal'].map((x) => h('th', { scope: 'col' }, x)),
        ['Occurrence awal', 'Occurrence baru'].map((x) => h('th', { scope: 'col', class: 'n' }, x)))),
      h('tbody', {}, state.fmea.items.map((x, k) => h('tr', {}, h('th', { scope: 'row', id: 'ev-name-' + k }),
        count(x, k, 'tested', 'Kali diuji'), count(x, k, 'failed', 'Gagal'),
        h('td', { class: 'n', id: 'ev-old-' + k }), h('td', { class: 'n', id: 'ev-new-' + k })))));
  }

  /** Perbarui teks di tabel hasil uji tanpa mengganti kolom isian yang sedang diketik. */
  function patchEvidence() {
    state.fmea.items.forEach((x, k) => {
      $('ev-name-' + k).textContent = C.nameOf(x);
      $('ev-old-' + k).textContent = x.o === undefined ? '–' : String(x.o);
      const e = C.evidenceOf(x);
      $('ev-new-' + k).textContent = e === 'invalid' ? 'Periksa angkanya'
        : e === 'none' ? 'Belum ada data'
          : x.o === undefined ? '–' : C.num(C.updatedOccurrence(x, state.fmea.priorStrength), 2);
    });
  }

  const currentDesign = () => state.designs.find((d) => d.id === activeDesign) || state.designs[0];

  function renderDesign() {
    const d = currentDesign();
    activeDesign = d ? d.id : null;
    $('design').replaceChildren(...state.designs.map((x) => h('option', { value: x.id }, C.nameOf(x))));
    if (d) $('design').value = d.id;
    $('design-picker').hidden = $('delete-design').hidden = !d;
    if (!d) { $('design-editor').replaceChildren(status('', 'Belum ada rancangan. Tambahkan satu untuk mulai.')); return; }
    $('design-editor').replaceChildren(
      h('div', { class: 'fields' },
        h('label', { class: 'field' }, 'Nama rancangan', h('input', {
          type: 'text', id: 'design-name', value: d.name, autocomplete: 'off',
          oninput: (e) => { d.name = e.target.value; $('design').selectedOptions[0].textContent = C.nameOf(d); edited(); }
        })),
        h('label', { class: 'field' }, 'Risiko yang diuji', refSelect(d, 'failureId', state.fmea.items, 'Risiko yang diuji', 'Tidak ditautkan'))),
      h('h3', {}, 'Parameter'),
      h('p', { class: 'hint' }, 'Pisahkan nilai dengan koma. Centang "Perkuat" pada minimal tiga parameter yang bila bertemu paling berbahaya; semua kombinasi tiga nilainya akan diuji.'),
      h('div', { class: 'scroll' }, h('table', { id: 'parameters' },
        h('thead', {}, h('tr', {}, ['Parameter', 'Nilai', 'Perkuat'].map((x) => h('th', { scope: 'col' }, x)), h('th', { scope: 'col' }, h('span', { 'aria-label': 'Aksi' })))),
        h('tbody', {}, d.parameters.map((p, k) => h('tr', {},
          h('td', {}, h('input', {
            type: 'text', value: p.name, 'aria-label': `Nama parameter ${k + 1}`, autocomplete: 'off',
            oninput: (e) => { p.name = e.target.value; renderRules(d); edited(); }
          })),
          h('td', {}, h('input', {
            type: 'text', value: p.values, 'aria-label': `Nilai parameter ${k + 1}`, autocomplete: 'off', placeholder: 'Contoh: Stabil, Lambat, Putus',
            oninput: (e) => { p.values = e.target.value; renderRules(d); edited(); }
          })),
          h('td', {}, h('input', {
            type: 'checkbox', checked: d.strong.includes(p.id), 'aria-label': `Perkuat parameter ${k + 1}`,
            onchange: (e) => {
              d.strong = d.parameters.map((x) => x.id).filter((id) => (id === p.id ? e.target.checked : d.strong.includes(id)));
              edited();
            }
          })),
          h('td', {}, h('button', {
            type: 'button', 'aria-label': `Hapus parameter ${k + 1}`,
            onclick: () => replaceWithUndo(`Parameter "${C.nameOf(p)}" dihapus beserta aturan mustahilnya.`, () => {
              d.parameters.splice(k, 1);
              d.strong = d.strong.filter((id) => id !== p.id);
              d.rules = d.rules.filter((x) => x.a !== p.id && x.b !== p.id);
            })
          }, 'Hapus'))))))),
      h('button', {
        type: 'button', disabled: d.parameters.length >= Combos.LIMITS.parameters,
        onclick: () => {
          d.parameters.push({ id: newId('p', d.parameters), name: '', values: '' });
          hideNotice();
          renderAll();
          $('parameters').querySelector('tbody tr:last-child input').focus();
        }
      }, 'Tambah parameter'),
      h('h3', {}, 'Kombinasi mustahil (opsional)'),
      h('p', { class: 'hint' }, 'Isi hanya pasangan nilai yang memang tidak bisa dibuat. Kombinasi yang bisa dicoba tetapi harus ditolak sistem jangan dimasukkan, karena penolakannya justru perlu diuji.'),
      h('div', { id: 'rules' }),
      h('button', {
        type: 'button', id: 'add-rule',
        onclick: () => {
          d.rules.push({ id: newId('r', d.rules), a: '', aValue: '', b: '', bValue: '' });
          hideNotice();
          renderRules(d);
          edited();
          $(`rule-${d.rules.length - 1}-a`).focus();
        }
      }, 'Tambah aturan'));
    renderRules(d);
  }

  /** Disusun ulang saat parameter diketik, supaya pilihan nilainya selalu cocok. Fokus di dalamnya dipertahankan. */
  function renderRules(d) {
    const focused = document.activeElement && document.activeElement.id;
    $('add-rule').disabled = d.parameters.length < 2;
    const side = (x, k, key) => {
      const valueKey = key + 'Value';
      const other = key === 'a' ? 'b' : 'a';
      const which = key === 'a' ? 'pertama' : 'kedua';
      const param = d.parameters.find((p) => p.id === x[key]);
      const values = param ? Combos.parseValues(param.values) : [];
      const current = values.find((v) => v.toLowerCase() === x[valueKey].toLowerCase());
      const paramSelect = h('select', {
        id: `rule-${k}-${key}`, 'aria-label': `Parameter ${which}, aturan ${k + 1}`,
        onchange: (e) => { x[key] = e.target.value; x[valueKey] = ''; renderRules(d); edited(); }
      }, h('option', { value: '' }, 'Pilih parameter'),
      d.parameters.filter((p) => p.id !== x[other]).map((p) => h('option', { value: p.id }, C.nameOf(p))));
      paramSelect.value = x[key];
      const valueSelect = h('select', {
        id: `rule-${k}-${key}-value`, 'aria-label': `Nilai ${which}, aturan ${k + 1}`, disabled: !param,
        onchange: (e) => { x[valueKey] = e.target.value; renderRules(d); edited(); }
      }, h('option', { value: '' }, 'Pilih nilai'), values.map((v) => h('option', { value: v }, v)),
      x[valueKey] && !current ? h('option', { value: x[valueKey] }, `${x[valueKey]} (sudah tidak ada)`) : null);
      valueSelect.value = current || x[valueKey];
      return h('div', { class: 'bar' }, paramSelect, valueSelect);
    };
    $('rules').replaceChildren(...d.rules.map((x, k) => h('div', { class: 'rule' },
      side(x, k, 'a'), h('span', { class: 'vs' }, 'tidak bisa bersama'), side(x, k, 'b'),
      h('button', {
        type: 'button', 'aria-label': `Hapus aturan ${k + 1}`,
        onclick: () => replaceWithUndo(`Aturan mustahil nomor ${k + 1} dihapus.`, () => { d.rules.splice(k, 1); })
      }, 'Hapus'))));
    if (focused && focused.startsWith('rule-') && $(focused)) $(focused).focus();
  }

  /** Nama kriteria muncul di banyak tempat; perbarui di tempat supaya fokus ketik tidak hilang. */
  function patchNames() {
    document.querySelectorAll('[data-crit]').forEach((el) => {
      const name = critName(el.dataset.crit);
      if (el.tagName === 'OPTGROUP') el.label = `${name} lebih penting`;
      else el.textContent = name;
    });
    // Nama yang unggul ditulis di tiap pilihan, supaya 5 dan 1/5 tidak tertukar saat daftar tertutup.
    document.querySelectorAll('[data-winner]').forEach((el) => {
      const step = Number(el.value);
      el.textContent = `${C.stepLabel(step)} · ${critName(el.dataset.winner)}: ${STRENGTH[Math.abs(step)]} lebih penting`;
    });
    document.querySelectorAll('[data-score]').forEach((el) => {
      const [k, i] = el.dataset.score.split(':').map(Number);
      el.setAttribute('aria-label', `Skor ${critName(i)}, modul ${k + 1}`);
    });
  }

  // ---------- Bagian hasil ----------

  function update() {
    analysis = C.analyze(state);
    fmea = C.analyzeFmea(state);
    persist();
    const a = analysis;
    $('pairs-progress').textContent = a.missing
      ? `${a.pairCount - a.missing} dari ${a.pairCount} perbandingan sudah dinilai. Lengkapi semuanya untuk melihat bobot.`
      : `Semua ${a.pairCount} perbandingan sudah dinilai.`;
    renderConsistency(a, moduleSet);
    renderRanking(a);
    renderSensitivity(a);
    renderFmea();
    renderCombos();
    $('export-csv').disabled = !a.ranking;
    $('export-fmea').disabled = !fmea.ranking;
    const broken = state.designs.filter((d) => solveFailsQuickly(d));
    $('export-md').disabled = !a.ranking && !fmea.ranking && broken.length === state.designs.length;
    $('export-hint').textContent = 'Menggabungkan prioritas modul, risiko, dan kombinasi uji yang sudah lengkap.'
      + (broken.length ? ` Rancangan yang belum lengkap tidak ikut: ${broken.map(C.nameOf).join(', ')}.` : '');
  }

  const solveFailsQuickly = (d) => Boolean(Combos.check(d).error);

  function renderFmea() {
    const f = fmea;
    $('fpairs-progress').textContent = f.missing ? `${f.pairCount - f.missing} dari ${f.pairCount} perbandingan sudah dinilai.` : '';
    renderConsistency(f, fmeaSet);
    patchEvidence();
    const box = $('franking');
    if (!f.ready) { box.replaceChildren(status('', 'Lengkapi perbandingan di langkah 1.')); return; }
    const kids = [];
    if (!f.consistency.ok) kids.push(status('bad', 'Peringkat ini berasal dari penilaian yang bertentangan, jadi belum layak dipakai.'));
    if (f.incomplete.length) kids.push(status('warn', `Belum masuk peringkat karena skornya belum lengkap: ${f.incomplete.map(C.nameOf).join(', ')}.`));
    if (!f.ranking) { box.replaceChildren(...kids, status('', 'Tambahkan cara gagal dan lengkapi skornya di langkah 2.')); return; }
    if (f.invalidEvidence.length) kids.push(status('warn', `Hasil uji belum dipakai karena belum lengkap atau jumlah gagal melebihi jumlah uji: ${f.invalidEvidence.map(C.nameOf).join(', ')}.`));
    const uncovered = f.ranking.filter((r) => r.critical && !C.designNames(state, r.item));
    if (uncovered.length) kids.push(status('warn', `Risiko kritis yang belum punya kombinasi uji: ${uncovered.map((r) => C.nameOf(r.item)).join(', ')}.`));
    const move = (r) => (r.rank === r.rankBefore ? 'Tetap' : `${r.rank < r.rankBefore ? 'Naik' : 'Turun'} dari ${r.rankBefore}`);
    const e = f.hasEvidence;
    kids.push(table([{ n: 'Peringkat' }, ...(e ? ['Setelah data uji'] : []), 'Cara gagal', 'Modul', ...(e ? [{ n: 'O dipakai' }] : []), { n: 'Skor berbobot' }, { n: 'RPN' }, { n: 'Peringkat RPN' }, 'Kombinasi uji'],
      f.ranking.map((r) => h('tr', {}, h('td', { class: 'n' }, String(r.rank)), e ? h('td', {}, move(r)) : null,
        h('th', { scope: 'row' }, C.nameOf(r.item), ' ', r.critical ? h('span', { class: 'tag high' }, 'Kritis') : null),
        h('td', {}, C.moduleName(state, r.item)), e ? h('td', { class: 'n' }, String(C.flexNum(r.occurrence))) : null,
        h('td', { class: 'n' }, C.num(r.score, 2)),
        h('td', { class: 'n' }, String(C.flexNum(r.rpn))), h('td', { class: 'n' }, String(r.rpnRank)),
        h('td', {}, C.designNames(state, r.item) || 'Belum ada')))),
    h('p', { class: 'hint' }, `RPN = S × O × D menganggap ketiganya sama penting. Saat bobot digeser satu tingkat, urutan berbalik di ${f.orderChanges} dari ${f.trials} percobaan.`));
    if (e) {
      kids.push(status(f.strengthMatters ? 'warn' : '', f.strengthMatters
        ? 'Urutan berubah bila kekuatan perkiraan awal dibagi dua atau dikali dua. Data uji belum cukup untuk memastikan urutan ini.'
        : 'Urutan tetap sama walau kekuatan perkiraan awal dibagi dua atau dikali dua.'));
    }
    box.replaceChildren(...kids);
  }

  function renderCombos() {
    const d = currentDesign();
    const fresh = d && solved && solved.source === JSON.stringify(d);
    $('solve').disabled = !d;
    $('export-combos').hidden = !fresh || Boolean(solved.result.error);
    if (!fresh) { $('combos').replaceChildren(); return; }
    const s = solved.result;
    $('combos').replaceChildren(...(s.error ? [status('warn', s.error)] : [
      status('', C.coverageText(s.rows.length, s.coverage)),
      ...(s.unused.length ? [status('warn', `Tidak pernah diuji karena aturan mustahil: ${s.unused.join(', ')}. Pastikan ini memang disengaja.`)] : []),
      ...(s.impliedTexts.length ? [h('details', {}, h('summary', {}, `Ikut mustahil akibat gabungan aturan (${s.impliedTexts.length})`),
        h('ul', {}, s.impliedTexts.map((x) => h('li', {}, x))))] : []),
      table([{ n: 'No.' }, ...s.names], s.rows.map((row, k) => h('tr', {}, h('td', { class: 'n' }, String(k + 1)), row.map((v) => h('td', {}, v)))))
    ]));
  }

  function renderConsistency(a, set) {
    const box = $(set.prefix + 'consistency');
    const label = (i) => critName(set.ref(i));
    $(set.prefix + 'pairs').querySelectorAll('.flag').forEach((el) => el.classList.remove('flag'));
    if (!a.ready) { box.replaceChildren(); return; }
    const c = a.consistency;
    const kids = [];
    if (a.n < 3) kids.push(status('', 'Dengan dua kriteria, penilaian selalu konsisten.'));
    else if (c.ok) kids.push(status('', h('strong', {}, 'Penilaian konsisten. '), `CR ${C.num(c.cr)}, di bawah batas ${C.num(c.limit, 2)}.`));
    else {
      kids.push(status('bad', h('strong', {}, 'Penilaian bertentangan. '),
        `CR ${C.num(c.cr)}, seharusnya di bawah ${C.num(c.limit, 2)}. Tinjau ulang perbandingan di bawah sebelum memakai hasilnya.`));
      const top = a.conflicts.slice(0, 3);
      // Dengan tiga kriteria, ketiga perbandingan selalu menyimpang sama besar.
      const allTied = a.conflicts[a.conflicts.length - 1].deviation > top[0].deviation - 1e-6;
      if (!allTied) top.filter((x) => x.deviation > top[0].deviation - 1e-6).forEach((x) => $(set.prefix + 'pair-row-' + x.pair).classList.add('flag'));
      kids.push(h('h3', {}, allTied ? 'Perbandingan yang saling bertentangan' : 'Perbandingan yang paling bertentangan'),
        allTied ? h('p', {}, 'Semuanya menyimpang sama besar, jadi tidak bisa ditentukan mana yang keliru. Periksa satu per satu.') : null,
        table(['Perbandingan', { n: 'Nilai Anda' }, { n: 'Tersirat dari penilaian lain' }, { n: 'CR bila diganti' }],
          top.map((x) => h('tr', {}, h('th', { scope: 'row' }, `${label(x.i)} dibanding ${label(x.j)}`),
            h('td', { class: 'n' }, C.stepLabel(x.step)), h('td', { class: 'n' }, C.stepLabel(x.suggestedStep)),
            h('td', { class: 'n' }, C.num(x.crAfter))))),
        h('p', { class: 'hint' }, 'Nilai tersirat hanya petunjuk. Ubah penilaian bila memang keliru, bukan sekadar agar CR turun.'));
    }
    kids.push(h('h3', {}, 'Bobot'),
      table(['Kriteria', { n: 'Eigenvector (dipakai)' }, { n: 'Rata-rata geometrik' }],
        a.weights.map((w, i) => h('tr', {}, h('th', { scope: 'row' }, label(i)),
          h('td', { class: 'n' }, C.percent(w)), h('td', { class: 'n' }, C.percent(a.geometric[i]))))));
    box.replaceChildren(...kids.filter(Boolean));
  }

  function renderRanking(a) {
    const box = $('ranking');
    if (!C.thresholdsValid(state.thresholds)) {
      box.replaceChildren(status('warn', 'Ambang harus antara 1 dan 5, dan ambang Tinggi harus lebih besar dari ambang Sedang.'));
      return;
    }
    if (!a.ready) { box.replaceChildren(status('', 'Lengkapi perbandingan kriteria di langkah 2.')); return; }
    const kids = [];
    if (!a.consistency.ok) kids.push(status('bad', 'Urutan ini berasal dari penilaian yang bertentangan, jadi belum layak dipakai.'));
    if (a.incomplete.length) kids.push(status('warn', `Belum masuk peringkat karena skornya belum lengkap: ${a.incomplete.map(C.nameOf).join(', ')}.`));
    if (!a.ranking) kids.push(status('', 'Tambahkan modul dan lengkapi skornya di langkah 3.'));
    else kids.push(table([{ n: 'Peringkat' }, 'Modul', { n: 'Skor' }, { n: 'Rata-rata biasa' }, 'Prioritas', 'Kedalaman uji'],
      a.ranking.map((r) => h('tr', {}, h('td', { class: 'n' }, String(r.rank)), h('th', { scope: 'row' }, C.nameOf(r.module)),
        h('td', { class: 'n' }, C.num(r.score)), h('td', { class: 'n' }, C.num(r.average, 2)),
        h('td', {}, tag(r.tier), r.criticalBy.length ? h('div', { class: 'hint' }, 'Kritis: ' + r.criticalBy.map(critName).join(', ')) : null),
        h('td', {}, C.TIERS[r.tier].depth)))));
    box.replaceChildren(...kids);
  }

  function renderSensitivity(a) {
    const box = $('sensitivity');
    if (!a.ranking) { box.replaceChildren(h('p', { class: 'hint' }, 'Tersedia setelah prioritas uji terhitung.')); return; }
    const w = a.weightSensitivity;
    const s = a.scoreSensitivity;
    const name = (m) => C.nameOf(a.modules[m]);
    const methodSame = !a.methodFlips.length && !a.methodTierMoves.length;
    const effects = (t) => t.flips.map(([x, y]) => `${name(y)} melewati ${name(x)}`)
      .concat(t.tiers.map((x) => `${name(x.module)}: ${C.TIERS[x.from].label} menjadi ${C.TIERS[x.to].label}`)).join('; ');
    const changed = (x) => x.trials.filter((t) => t.flips.length || t.tiers.length);
    const details = (title, head, rows) => rows.length ? h('details', {}, h('summary', {}, `${title} (${rows.length})`), table(head, rows)) : null;

    box.replaceChildren(
      table(['Percobaan', { n: 'Jumlah' }, { n: 'Urutan berbalik' }, { n: 'Kategori berubah' }], [
        ['Perbandingan kriteria digeser satu tingkat', w], ['Skor modul digeser satu angka', s]
      ].map(([label, x]) => h('tr', {}, h('th', { scope: 'row' }, label), h('td', { class: 'n' }, String(x.total)),
        h('td', { class: 'n' }, String(x.orderChanges)), h('td', { class: 'n' }, String(x.tierChanges))))),
      status(methodSame ? '' : 'warn', methodSame
        ? 'Eigenvector dan rata-rata geometrik menghasilkan urutan dan kategori yang sama.'
        : 'Eigenvector dan rata-rata geometrik berbeda: ' + effects({ flips: a.methodFlips, tiers: a.methodTierMoves }) + '.'),
      h('h3', {}, 'Ketahanan tiap modul'),
      table(['Modul', 'Prioritas', { n: 'Rentang skor bila bobot bergeser' }, 'Kategori bila bobot bergeser', { n: 'Kategori berubah bila skornya bergeser' }],
        a.ranking.map((r) => h('tr', {}, h('th', { scope: 'row' }, C.nameOf(r.module)), h('td', {}, tag(r.tier)),
          h('td', { class: 'n' }, `${C.num(r.min)} sampai ${C.num(r.max)}`), h('td', {}, C.stabilityText(r, w.total)),
          h('td', { class: 'n' }, `${r.scoreTierMoves} dari ${r.scoreTrials}`)))),
      ...[
        details('Perbandingan kriteria yang mengubah hasil', ['Perbandingan', 'Pergeseran', 'Akibat'],
          changed(w).map((t) => h('tr', {}, h('th', { scope: 'row' }, `${critName(t.i)} dibanding ${critName(t.j)}`),
            h('td', {}, `${C.stepLabel(t.from)} menjadi ${C.stepLabel(t.to)}`), h('td', {}, effects(t))))),
        details('Skor modul yang mengubah hasil', ['Modul', 'Kriteria', 'Pergeseran', 'Akibat'],
          changed(s).map((t) => h('tr', {}, h('th', { scope: 'row' }, name(t.module)), h('td', {}, critName(t.criterion)),
            h('td', {}, `${t.from} menjadi ${t.to}`), h('td', {}, effects(t)))))
      ].filter(Boolean));
  }

  // ---------- Aksi ----------

  function download(ext, type, text, kind) {
    const slug = state.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'proyek';
    const url = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
    const link = h('a', { href: url, download: `${kind || 'prioritas-uji'}-${slug}.${ext}` });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  $('title').addEventListener('input', (e) => { state.title = e.target.value; edited(); });
  [['th-high', 'high'], ['th-medium', 'medium']].forEach(([id, key]) => $(id).addEventListener('input', (e) => {
    state.thresholds[key] = e.target.value === '' ? NaN : Number(e.target.value);
    edited();
  }));
  $('add-criterion').addEventListener('click', () => {
    state.criteria.push({ id: newId('c', state.criteria), name: '' });
    hideNotice();
    renderAll();
    $('criteria').querySelector('li:last-child input').focus();
  });
  $('add-module').addEventListener('click', () => {
    state.modules.push({ id: newId('m', state.modules), name: '', scores: {}, note: '' });
    hideNotice();
    renderAll();
    $('modules').querySelector('tbody tr:last-child input').focus();
  });
  $('sample').addEventListener('change', (e) => {
    const make = C.samples[e.target.value];
    e.target.value = '';
    if (make) replaceWithUndo('Proyek diganti.', () => { state = make(); });
  });
  $('undo').addEventListener('click', () => {
    if (previous === null) return;
    state = JSON.parse(previous);
    hideNotice();
    renderAll();
  });
  $('open').addEventListener('click', () => $('file').click());
  $('file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const next = C.normalizeState(JSON.parse(await file.text()));
      replaceWithUndo(`"${file.name}" dibuka.`, () => { state = next; });
    } catch (err) {
      previous = null;
      notify(`"${file.name}" tidak bisa dibuka. ${err instanceof SyntaxError ? 'Isinya bukan JSON yang valid.' : err.message}`, false);
    }
  });
  $('save').addEventListener('click', () => download('json', 'application/json', JSON.stringify(state, null, 2)));
  $('export-md').addEventListener('click', () => download('md', 'text/markdown',
    C.toMarkdown(state, analysis, fmea, state.designs.map(Combos.solve).filter((x) => !x.error),
      new Date().toLocaleDateString('id-ID', { dateStyle: 'long' }))));
  $('export-csv').addEventListener('click', () => download('csv', 'text/csv', C.toCsv(state, analysis), 'prioritas-modul'));
  $('export-fmea').addEventListener('click', () => download('csv', 'text/csv', C.fmeaToCsv(state, fmea), 'risiko'));
  $('export-combos').addEventListener('click', () => download('csv', 'text/csv',
    C.csvTable(['No.', ...solved.result.names], solved.result.rows.map((r, k) => [k + 1, ...r])), 'test-case'));

  $('critical-severity').addEventListener('change', (e) => {
    state.fmea.criticalSeverity = e.target.value === '' ? null : Number(e.target.value);
    edited();
  });
  $('strength').addEventListener('input', (e) => {
    const v = readCount(e.target);
    if (v === undefined) return; // Tetap pakai nilai terakhir yang valid selama pengguna mengetik.
    state.fmea.priorStrength = v;
    edited();
  });
  $('strength').addEventListener('change', (e) => { e.target.value = state.fmea.priorStrength; });
  $('add-failure').addEventListener('click', () => {
    state.fmea.items.push({ id: newId('f', state.fmea.items), name: '', moduleId: '' });
    hideNotice();
    renderAll();
    $('failures').querySelector('tbody tr:last-child input').focus();
  });
  $('design').addEventListener('change', (e) => { activeDesign = e.target.value; renderAll(); });
  $('add-design').addEventListener('click', () => {
    const id = newId('d', state.designs);
    state.designs.push({
      id, name: '', failureId: '', strong: [], rules: [],
      parameters: [{ id: 'p1', name: '', values: '' }, { id: 'p2', name: '', values: '' }]
    });
    activeDesign = id;
    hideNotice();
    renderAll();
    $('design-name').focus();
  });
  $('delete-design').addEventListener('click', () => {
    const d = currentDesign();
    replaceWithUndo(`Rancangan "${C.nameOf(d)}" dihapus.`, () => { state.designs = state.designs.filter((x) => x !== d); });
  });
  $('solve').addEventListener('click', () => {
    const d = currentDesign();
    solved = { source: JSON.stringify(d), result: Combos.solve(d) };
    renderCombos();
  });

  /** Bagian yang tampil mengikuti alamat (#modul, #fmea, #kombinasi), jadi tombol Kembali berfungsi. */
  function showView() {
    const views = [...document.querySelectorAll('[data-view]')];
    const name = (views.find((v) => '#' + v.dataset.view === location.hash) || views[0]).dataset.view;
    views.forEach((v) => { v.hidden = v.dataset.view !== name; });
    document.querySelectorAll('.views a').forEach((a) => {
      if (a.hash === '#' + name) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }
  // Nama modul dan risiko dipakai di bagian lain, jadi susun ulang saat berpindah.
  window.addEventListener('hashchange', () => { showView(); renderAll(); });

  showView();
  renderAll();
})();
