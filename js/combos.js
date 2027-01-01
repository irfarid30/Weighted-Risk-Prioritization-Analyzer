/*
 * Penyusun kombinasi uji: semua pasangan nilai tercakup, dan parameter yang diperkuat
 * tercakup sampai kombinasi tiga (variable-strength covering array).
 * Memakai pencarian greedy dengan acak berbenih tetap, jadi input sama selalu memberi hasil sama.
 * Aturan kombinasi mustahil berbentuk pasangan: [p, v, q, u] berarti p=v tidak bisa bersama q=u.
 * Hasilnya ringkas, tetapi tidak dijamin jumlah paling sedikit.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Combos = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LIMITS = { parameters: 12, values: 10, targets: 20000 };
  const CANDIDATES = 20;

  function parseValues(text) {
    const seen = new Set();
    return text.split(/[,\n]/).map((s) => s.trim()).filter((s) => {
      const key = s.toLowerCase();
      if (!s || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function choose(items, k) {
    if (k === 0) return [[]];
    return items.flatMap((x, i) => choose(items.slice(i + 1), k - 1).map((rest) => [x, ...rest]));
  }
  const product = (sizes) => sizes.reduce((a, b) => a * b, 1);

  function interactions(sizes, strong) {
    const all = sizes.map((_, i) => i);
    return [...choose(all, 2), ...choose(strong, 3)];
  }

  /** Nomor urut sebuah kombinasi nilai di dalam interaksinya. */
  const slot = (params, sizes, row) => params.reduce((acc, p) => acc * sizes[p] + row[p], 0);

  function random(seed) {
    let s = seed;
    return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  }

  /**
   * Buat pemeriksa: bisakah baris yang baru terisi sebagian (-1 = kosong) dilengkapi tanpa melanggar aturan?
   * Ini menangkap kombinasi yang mustahil secara tidak langsung, akibat gabungan beberapa aturan.
   */
  function completer(sizes, rules) {
    if (!rules.length) return () => true;
    const bans = sizes.map((n) => Array.from({ length: n }, () => []));
    rules.forEach(([p, v, q, u]) => { bans[p][v].push([q, u]); bans[q][u].push([p, v]); });
    const ruled = sizes.map((_, p) => p).filter((p) => bans[p].some((b) => b.length));
    const allowed = (row, p, v) => bans[p][v].every(([q, u]) => row[q] !== u);
    const fill = (row) => {
      let next = -1;
      let options = null;
      for (const p of ruled) {
        if (row[p] >= 0) continue;
        const ok = [];
        for (let v = 0; v < sizes[p]; v++) if (allowed(row, p, v)) ok.push(v);
        if (!ok.length) return false;
        if (!options || ok.length < options.length) { next = p; options = ok; }
      }
      if (next < 0) return true;
      const found = options.some((v) => { row[next] = v; return fill(row); });
      row[next] = -1;
      return found;
    };
    return (row) => ruled.every((p) => row[p] < 0 || allowed(row, p, row[p])) && fill(row.slice());
  }

  /** Semua kombinasi nilai untuk satu kelompok parameter, sebagai baris yang terisi sebagian. */
  function partialRows(group, sizes) {
    return group.reduce((rows, p) => rows.flatMap((row) => Array.from({ length: sizes[p] }, (_, v) => {
      const next = row.slice();
      next[p] = v;
      return next;
    })), [Array(sizes.length).fill(-1)]);
  }

  function generate(sizes, strong, rules = [], maxRestarts = 300) {
    const list = interactions(sizes, strong);
    const completable = completer(sizes, rules);
    const offsets = [];
    let total = 0;
    list.forEach((t) => { offsets.push(total); total += product(t.map((p) => sizes[p])); });
    const impossible = new Uint8Array(total);
    if (rules.length) {
      list.forEach((t, k) => partialRows(t, sizes).forEach((row) => {
        if (!completable(row)) impossible[offsets[k] + slot(t, sizes, row)] = 1;
      }));
    }
    const possible = total - impossible.reduce((a, b) => a + b, 0);
    const byParam = sizes.map((_, p) => list.map((_, k) => k).filter((k) => list[k].includes(p)));
    const rnd = random(20270102);
    const restarts = Math.max(1, Math.min(maxRestarts, Math.floor(30000 / total)));
    // Satu baris hanya memuat satu kombinasi per kelompok, jadi kelompok terbesar adalah batas bawah jumlah baris.
    const floor = Math.max(...list.map((t, k) => {
      const size = product(t.map((p) => sizes[p]));
      return size - impossible.subarray(offsets[k], offsets[k] + size).reduce((a, b) => a + b, 0);
    }));
    let best = null;

    for (let attempt = 0; attempt < restarts && !(best && best.length === floor); attempt++) {
      const covered = impossible.slice();
      let left = possible;
      const rows = [];
      while (left > 0 && (!best || rows.length < best.length - 1)) {
        let pick = null;
        let pickGain = 0;
        for (let c = 0; c < CANDIDATES; c++) {
          const row = buildRow(covered);
          const gain = list.reduce((n, t, k) => n + (covered[offsets[k] + slot(t, sizes, row)] ? 0 : 1), 0);
          if (gain > pickGain) { pick = row; pickGain = gain; }
        }
        list.forEach((t, k) => { covered[offsets[k] + slot(t, sizes, pick)] = 1; });
        left -= pickGain;
        rows.push(pick);
      }
      if (left === 0) best = rows;
    }
    return best;

    /** Mulai dari satu kombinasi yang belum tercakup, lalu isi parameter lain yang paling menguntungkan. */
    function buildRow(covered) {
      let at = Math.floor(rnd() * total);
      while (covered[at]) at = (at + 1) % total;
      let k = list.length - 1;
      while (offsets[k] > at) k--;
      const row = Array(sizes.length).fill(-1);
      let rest = at - offsets[k];
      for (let q = list[k].length - 1; q >= 0; q--) {
        const p = list[k][q];
        row[p] = rest % sizes[p];
        rest = Math.floor(rest / sizes[p]);
      }
      const order = row.map((_, p) => p).filter((p) => row[p] < 0);
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      order.forEach((p) => {
        const relevant = byParam[p].filter((t) => list[t].every((x) => x === p || row[x] >= 0));
        const gains = Array.from({ length: sizes[p] }, (_, v) => {
          row[p] = v;
          return relevant.reduce((n, t) => n + (covered[offsets[t] + slot(list[t], sizes, row)] ? 0 : 1), 0);
        });
        // Ambil nilai paling menguntungkan yang masih bisa dilengkapi. Selalu ada, karena baris sebelumnya bisa dilengkapi.
        do {
          const top = Math.max(...gains);
          const ties = gains.map((g, v) => v).filter((v) => gains[v] === top);
          row[p] = ties[Math.floor(rnd() * ties.length)];
          gains[row[p]] = -1;
        } while (!completable(row));
      });
      return row;
    }
  }

  /** Hitung ulang cakupan dari barisnya saja, terpisah dari proses penyusunan. */
  function coverage(sizes, strong, rows, rules = []) {
    const completable = completer(sizes, rules);
    const skippedPairs = [];
    const count = (groups, skipped) => {
      const total = groups.reduce((n, g) => n + product(g.map((p) => sizes[p])), 0);
      let excluded = 0;
      if (rules.length) {
        groups.forEach((g) => partialRows(g, sizes).forEach((row) => {
          if (completable(row)) return;
          excluded++;
          if (skipped) skipped.push(g.flatMap((p) => [p, row[p]]));
        }));
      }
      return {
        covered: groups.reduce((n, g) => n + new Set(rows.map((r) => g.map((p) => r[p]).join(','))).size, 0),
        total: total - excluded, excluded
      };
    };
    const pairs = count(choose(sizes.map((_, i) => i), 2), skippedPairs);
    return { combinations: product(sizes), pairs, triples: count(choose(strong, 3)), skippedPairs };
  }

  /** Ubah aturan dari teks nilai menjadi indeks. Mengembalikan { error } bila ada yang tidak cocok lagi. */
  function readRules(design, params) {
    const rules = [];
    for (const [k, x] of (design.rules || []).entries()) {
      const p = params.findIndex((y) => y.id === x.a);
      const q = params.findIndex((y) => y.id === x.b);
      const label = `Aturan mustahil nomor ${k + 1}`;
      if (p < 0 || q < 0 || !x.aValue || !x.bValue) return { error: `${label} belum lengkap.` };
      if (p === q) return { error: `${label} harus memakai dua parameter yang berbeda.` };
      const find = (i, value) => params[i].values.findIndex((v) => v.toLowerCase() === value.toLowerCase());
      const v = find(p, x.aValue);
      const u = find(q, x.bValue);
      if (v < 0 || u < 0) {
        const [i, value] = v < 0 ? [p, x.aValue] : [q, x.bValue];
        return { error: `${label} memakai nilai "${value}" yang sudah tidak ada di ${params[i].name}.` };
      }
      rules.push(p < q ? [p, v, q, u] : [q, u, p, v]);
    }
    return { rules };
  }

  /** Periksa rancangan tanpa menyusunnya. Mengembalikan { error } bila datanya belum cukup. */
  function check(design) {
    const params = design.parameters.map((p, i) => ({
      id: p.id, name: p.name.trim() || `Parameter ${i + 1}`, values: parseValues(p.values)
    }));
    if (params.length < 2) return { error: 'Tambahkan minimal dua parameter.' };
    if (params.length > LIMITS.parameters) return { error: `Pakai paling banyak ${LIMITS.parameters} parameter.` };
    const few = params.find((p) => p.values.length < 2);
    if (few) return { error: `"${few.name}" perlu minimal dua nilai berbeda, dipisahkan koma.` };
    const many = params.find((p) => p.values.length > LIMITS.values);
    if (many) return { error: `"${many.name}" punya ${many.values.length} nilai. Kelompokkan menjadi paling banyak ${LIMITS.values}.` };
    const strong = params.map((p, i) => i).filter((i) => design.strong.includes(params[i].id));
    if (strong.length === 1 || strong.length === 2) {
      return { error: 'Penguatan butuh minimal tiga parameter. Centang tiga atau lebih, atau kosongkan semuanya.' };
    }
    const sizes = params.map((p) => p.values.length);
    const targets = interactions(sizes, strong).reduce((n, t) => n + product(t.map((p) => sizes[p])), 0);
    if (targets > LIMITS.targets) return { error: 'Terlalu banyak kombinasi. Kurangi nilai atau parameter yang diperkuat.' };
    const { error, rules } = readRules(design, params);
    if (error) return { error };
    if (!completer(sizes, rules)(Array(sizes.length).fill(-1))) {
      return { error: 'Aturan mustahil saling mengunci, sehingga tidak ada satu pun kombinasi yang tersisa. Hapus salah satunya.' };
    }
    return { params, sizes, strong, rules };
  }

  function solve(design) {
    const { error, params, sizes, strong, rules } = check(design);
    if (error) return { error };
    const indexes = generate(sizes, strong, rules);
    const pairText = ([p, v, q, u]) => `${params[p].name} ${params[p].values[v]} + ${params[q].name} ${params[q].values[u]}`;
    const cov = coverage(sizes, strong, indexes, rules);
    const direct = new Set(rules.map(String));
    return {
      design, names: params.map((p) => p.name), indexes,
      rows: indexes.map((r) => r.map((v, p) => params[p].values[v])),
      coverage: cov,
      ruleTexts: rules.map(pairText),
      impliedTexts: cov.skippedPairs.filter((x) => !direct.has(String(x))).map(pairText),
      // Semua pasangan yang mungkin sudah tercakup, jadi nilai yang tidak muncul memang dikunci aturan.
      unused: params.flatMap((p, i) => p.values.filter((_, v) => !indexes.some((row) => row[i] === v)).map((v) => `${p.name} ${v}`))
    };
  }

  return { LIMITS, parseValues, generate, coverage, check, solve };
});
