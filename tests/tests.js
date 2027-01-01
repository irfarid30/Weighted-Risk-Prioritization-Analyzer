/* Jalankan dengan membuka tests/index.html, atau `node tests/tests.js`. Angka acuannya dari docs/riset-pcm.md. */
(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports;
  const Core = isNode ? require('../js/core.js') : self.Core;
  const Combos = isNode ? require('../js/combos.js') : self.Combos;
  const results = [];

  function test(name, fn) {
    try { fn(); results.push({ name, ok: true }); }
    catch (e) { results.push({ name, ok: false, error: e.message }); }
  }
  function equal(actual, expected, what) {
    const a = JSON.stringify(actual);
    const b = JSON.stringify(expected);
    if (a !== b) throw new Error(`${what || 'nilai'}: dapat ${a}, seharusnya ${b}`);
  }
  function near(actual, expected, tol, what) {
    if (!(Math.abs(actual - expected) <= tol)) throw new Error(`${what || 'nilai'}: dapat ${actual}, seharusnya ${expected} ± ${tol}`);
  }
  function throws(fn, what) {
    try { fn(); } catch (e) { return; }
    throw new Error(`${what}: seharusnya ditolak`);
  }
  const names = (a) => a.ranking.map((r) => r.module.name);
  const noModules = (values, n) => Core.analyze(Core.makeState('', Array(n).fill('x'), values, []));

  test('Skala: langkah dan nilai saling membalik', () => {
    for (let s = -8; s <= 8; s++) equal(Core.valueToNearestStep(Core.stepToValue(s)), s);
    near(Core.stepToValue(-2), 1 / 3, 1e-12);
    equal(Core.valueToNearestStep(50), 8);
    equal(Core.valueToNearestStep(1 / 50), -8);
  });

  test('Contoh web: bobot, lambda, CR, dan skor', () => {
    const a = Core.analyze(Core.samples.web());
    [0.477, 0.288, 0.154, 0.081].forEach((w, i) => near(a.weights[i], w, 0.0005));
    near(a.lambda, 4.0211, 0.00005);
    near(a.consistency.cr, 0.008, 0.0005);
    equal(a.consistency.ok, true);
    equal(names(a), ['Checkout', 'Login', 'Pencarian', 'Laporan']);
    [4.36, 3.96, 2.32, 2.12].forEach((s, i) => near(a.ranking[i].score, s, 0.005));
  });

  test('Contoh WMS: bobot, CR, urutan, dan kategori', () => {
    const a = Core.analyze(Core.samples.wms());
    [0.408, 0.251, 0.145, 0.132, 0.064].forEach((w, i) => near(a.weights[i], w, 0.0005));
    near(a.consistency.cr, 0.010, 0.0005);
    equal(names(a), ['Integrasi ERP', 'Picking', 'Penerimaan barang', 'Packing dan pengiriman', 'Stock opname', 'Putaway', 'Laporan']);
    equal(a.ranking.map((r) => r.tier), ['high', 'high', 'medium', 'medium', 'medium', 'low', 'low']);
    near(a.ranking[4].score, 3.502, 0.0005);
  });

  test('WMS: urutan tahan, tetapi Stock opname berpindah kategori di 9 dari 20', () => {
    const a = Core.analyze(Core.samples.wms());
    equal([a.weightSensitivity.total, a.weightSensitivity.orderChanges, a.weightSensitivity.tierChanges], [20, 0, 9]);
    a.ranking.forEach((r) => equal(r.weightTierMoves, r.module.name === 'Stock opname' ? { low: 9 } : {}, r.module.name));
  });

  test('WMS: sensitivitas skor modul', () => {
    const s = Core.analyze(Core.samples.wms()).scoreSensitivity;
    equal([s.total, s.orderChanges], [58, 18]);
  });

  test('Penilaian melingkar: bobot rata, CR 1,15, ditolak', () => {
    const a = noModules([3, 1 / 3, 3], 3);
    a.weights.forEach((w) => near(w, 1 / 3, 1e-9));
    near(a.consistency.cr, 1.15, 0.005);
    equal(a.consistency.ok, false);
  });

  test('Salah input 5 menjadi 1/5: CR 0,48 dan sel itu ditunjuk pertama', () => {
    const state = Core.samples.wms();
    state.comparisons['c1|c5'] = -4;
    const a = Core.analyze(state);
    near(a.consistency.cr, 0.48, 0.005);
    equal([a.conflicts[0].i, a.conflicts[0].j], [0, 4]);
    if (!(a.conflicts[0].crAfter < 0.1)) throw new Error('mengikuti nilai tersirat seharusnya menurunkan CR');
  });

  test('Matriks konsisten sempurna: CR nol, kedua metode sama', () => {
    const a = noModules([2, 4, 2], 3);
    near(a.consistency.cr, 0, 1e-9);
    a.weights.forEach((w, i) => near(w, a.geometric[i], 1e-9));
    near(a.conflicts[0].deviation, 0, 1e-9);
  });

  test('Batas CR: 0,05 untuk 3 kriteria, 0,10 untuk lainnya; 2 kriteria selalu konsisten', () => {
    equal([3, 4, 9].map((n) => Core.consistency(n, n).limit), [0.05, 0.1, 0.1]);
    const a = noModules([9], 2);
    near(a.weights[0], 0.9, 1e-9);
    equal([a.consistency.ok, a.conflicts.length], [true, 0]);
  });

  test('Nilai ekstrem 9 hanya digeser ke arah yang masih ada di skala', () => {
    const s = Core.makeState('', ['a', 'b'], [9], [['m', [3, 3]]]);
    equal(Core.analyze(s).weightSensitivity.total, 1);
  });

  test('Data belum lengkap tidak dihitung diam-diam', () => {
    const s = Core.samples.wms();
    delete s.comparisons['c1|c2'];
    const a = Core.analyze(s);
    equal([a.ready, a.missing], [false, 1]);
    const t = Core.samples.wms();
    delete t.modules[0].scores.c1;
    const b = Core.analyze(t);
    equal([b.ranking.length, b.incomplete.length], [6, 1]);
  });

  test('Skor seri mendapat peringkat sama; seri tidak dihitung sebagai berbalik', () => {
    const s = Core.makeState('', ['a', 'b'], [1], [['x', [3, 3]], ['y', [3, 3]], ['z', [1, 1]]]);
    equal(Core.analyze(s).ranking.map((r) => r.rank), [1, 1, 3]);
    equal(Core.findFlips([1, 1], [1, 2]), []);
    equal(Core.findFlips([2, 1], [1, 2]), [[0, 1]]);
  });

  test('Skor tepat di ambang masuk kategori atas', () => {
    const t = { high: 4.5, medium: 3.5 };
    equal([4.5, 4.4999, 3.5, 3.4999].map((x) => Core.tierOf(x, t)), ['high', 'medium', 'medium', 'low']);
  });

  test('Ambang terbalik tidak menghasilkan peringkat', () => {
    const s = Core.samples.wms();
    s.thresholds = { high: 3, medium: 4 };
    const a = Core.analyze(s);
    equal([a.thresholdsValid, a.ranking === undefined], [false, true]);
  });

  test('Simpan dan muat ulang tidak mengubah data', () => {
    ['wms', 'web', 'blank'].forEach((k) => {
      const s = Core.samples[k]();
      equal(Core.normalizeState(JSON.parse(JSON.stringify(s))), s, k);
    });
  });

  test('File rusak ditolak', () => {
    const broken = (edit) => { const s = Core.samples.wms(); edit(s); return () => Core.normalizeState(s); };
    throws(() => Core.normalizeState(null), 'null');
    throws(() => Core.normalizeState({}), 'objek kosong');
    throws(broken((s) => { s.comparisons['c1|c2'] = 99; }), 'perbandingan di luar skala');
    throws(broken((s) => { s.modules[0].scores.c1 = 6; }), 'skor di luar skala');
    throws(broken((s) => { s.criteria[1].id = 'c1'; }), 'id ganda');
    throws(broken((s) => { s.criteria = s.criteria.slice(0, 1); }), 'satu kriteria');
  });

  test('Ekspor: karakter khusus aman, peringatan ikut tercetak', () => {
    const s = Core.samples.wms();
    s.modules[0].name = '=A|B "x"';
    s.comparisons['c1|c5'] = -4;
    const a = Core.analyze(s);
    const md = Core.toMarkdown(s, a, Core.analyzeFmea(s), s.designs.map(Combos.solve), '2 Januari 2027');
    const csv = Core.toCsv(s, a);
    if (!md.includes('=A\\|B')) throw new Error('tanda | di Markdown tidak diamankan');
    if (!md.includes('Penilaian kriteria belum konsisten')) throw new Error('peringatan CR hilang');
    if (!csv.includes('"\'=A|B ""x"""')) throw new Error('rumus di CSV tidak diamankan');
    equal(csv.trim().split('\r\n').length, 8, 'baris CSV');
  });

  test('Aturan kritis: modul naik ke Tinggi dan ke atas modul Sedang, skor tidak berubah', () => {
    const s = Core.samples.wms();
    s.critical.c1 = 5;
    const a = Core.analyze(s);
    equal(names(a).slice(0, 5), ['Integrasi ERP', 'Picking', 'Penerimaan barang', 'Stock opname', 'Packing dan pengiriman']);
    const so = a.ranking[3];
    equal([so.tier, so.criticalBy], ['high', [0]]);
    near(so.score, 3.502, 0.0005);
    equal(a.weightSensitivity.tierChanges, 0, 'bobot bergeser tidak melepas status kritis');
    const loses = a.scoreSensitivity.trials.find((t) => t.module === so.index && t.criterion === 0 && t.to === 4);
    equal(loses.tiers, [{ module: so.index, from: 'high', to: 'low' }]);
  });

  test('FMEA: bobot, skor, RPN, dan peringkat sesuai riset', () => {
    const f = Core.analyzeFmea(Core.samples.wms());
    [0.540, 0.163, 0.297].forEach((w, i) => near(f.weights[i], w, 0.0005));
    equal(f.consistency.ok, true);
    equal(f.ranking.map((r) => r.item.id), ['f1', 'f2', 'f3', 'f4', 'f5']);
    equal(f.ranking.map((r) => r.rpn), [252, 120, 240, 128, 126]);
    equal(f.ranking.map((r) => r.rpnRank), [1, 5, 2, 3, 4]);
    [7.59, 7.50, 6.92, 4.65, 4.54].forEach((x, i) => near(f.ranking[i].score, x, 0.005));
  });

  test('FMEA: Severity tinggi didahulukan walau skornya rendah, dan bisa dimatikan', () => {
    const s = Core.samples.wms();
    s.fmea.items.push({ id: 'f6', name: 'x', moduleId: '', s: 9, o: 1, d: 1 });
    equal(Core.analyzeFmea(s).ranking[2].item.id, 'f6');
    s.fmea.criticalSeverity = null;
    equal(Core.analyzeFmea(s).ranking[2].item.id, 'f3');
    delete s.fmea.items[0].o;
    equal(Core.analyzeFmea(s).incomplete.map((x) => x.id), ['f1']);
  });

  const withTests = (data) => {
    const s = Core.samples.wms();
    Object.entries(data).forEach(([id, [tested, failed]]) => Object.assign(s.fmea.items.find((x) => x.id === id), { tested, failed }));
    return s;
  };

  test('Bayesian: contoh riset, lot karantina naik ke posisi pertama', () => {
    const f = Core.analyzeFmea(withTests({ f2: [30, 4], f1: [30, 1], f3: [30, 9] }));
    equal(f.ranking.slice(0, 3).map((r) => [r.item.id, r.rankBefore]), [['f2', 2], ['f1', 1], ['f3', 3]]);
    [1.5, 1.25, 3.5].forEach((o, i) => near(f.ranking[i].occurrence, o, 1e-9));
    [7.42, 7.14, 6.67].forEach((x, i) => near(f.ranking[i].score, x, 0.005));
    near(f.ranking[0].rpn, 90, 1e-9);
    equal([f.hasEvidence, f.ranking[3].occurrence, f.ranking[3].evidence], [true, 8, 'none']);
  });

  test('Bayesian: hasil tetap di skala 1-10 dan makin mengikuti data', () => {
    const o = (start, tested, failed, strength) => Core.updatedOccurrence({ o: start, tested, failed }, strength || 10);
    equal([o(1, 30, 0), o(10, 50, 50), o(5, 0, 0)], [1, 10, 5]);
    near(o(2, 100000, 50000), 5, 0.001);
    near(o(2, 10, 10, 1000), 2.08, 0.01);
    near(o(3, 50, 15), 3, 1e-9);
    // Memperbarui dua kali sama dengan memasukkan jumlah kumulatifnya sekaligus.
    near(o(o(4, 20, 3), 15, 5, 30), o(4, 35, 8), 1e-9);
  });

  test('Bayesian: data janggal tidak dipakai dan dilaporkan', () => {
    const s = withTests({ f1: [5, 6], f2: [5, undefined], f3: [0, 0] });
    const f = Core.analyzeFmea(s);
    equal(f.invalidEvidence.map((x) => x.id), ['f1', 'f2']);
    equal([f.hasEvidence, f.ranking.map((r) => r.item.id)], [false, ['f1', 'f2', 'f3', 'f4', 'f5']]);
    if (!Core.toMarkdown(s, Core.analyze(s), f, [], 'x').includes('Hasil uji tidak dipakai')) throw new Error('peringatan hilang');
  });

  test('Bayesian: data tersimpan, diekspor, dan file lama memakai bawaan 10', () => {
    const s = withTests({ f2: [30, 4] });
    equal(Core.normalizeState(JSON.parse(JSON.stringify(s))).fmea, s.fmea);
    delete s.fmea.priorStrength;
    equal(Core.normalizeState(s).fmea.priorStrength, 10);
    s.fmea.priorStrength = 10;
    const f = Core.analyzeFmea(s);
    if (!Core.toMarkdown(s, Core.analyze(s), f, [], 'x').includes('| 4 gagal dari 30 | 1,50 |')) throw new Error('Markdown');
    if (!Core.fmeaToCsv(s, f).includes(';10;2;30;4;"1,50";6;')) throw new Error('CSV');
    s.fmea.items[0].tested = -1;
    throws(() => Core.normalizeState(s), 'jumlah uji negatif');
  });

  test('Kombinasi: contoh riset, pairwise 11 dan diperkuat 18', () => {
    const d = Core.samples.wms().designs[0];
    const strong = Combos.solve(d);
    equal(strong.coverage, { combinations: 162, pairs: { covered: 78, total: 78, excluded: 0 }, triples: { covered: 18, total: 18, excluded: 0 }, skippedPairs: [] });
    equal(strong.rows.length, 18);
    const plain = Combos.solve({ ...d, strong: [] });
    equal([plain.rows.length, plain.coverage.pairs.covered], [11, 78]);
    equal(Combos.solve(d).rows, strong.rows, 'hasil harus sama tiap kali');
  });

  test('Kombinasi: cakupan penuh untuk berbagai ukuran', () => {
    [[[2, 2], []], [[2, 2, 2], [0, 1, 2]], [[5, 4, 3, 2], []], [[2, 7, 3, 4, 2, 5], [1, 3, 5]], [Array(12).fill(10), []], [Array(8).fill(4), [0, 1, 2, 3, 4, 5]]].forEach(([sizes, strong]) => {
      const c = Combos.coverage(sizes, strong, Combos.generate(sizes, strong));
      equal([c.pairs.covered, c.triples.covered], [c.pairs.total, c.triples.total], sizes.join('x'));
    });
  });

  test('Kombinasi: cakupan yang kurang terdeteksi', () => {
    equal(Combos.coverage([2, 2], [], [[0, 0], [1, 1]]).pairs, { covered: 2, total: 4, excluded: 0 });
  });

  test('Kombinasi: input yang belum cukup diberi penjelasan', () => {
    const p = (id, values) => ({ id, name: id, values });
    const solve = (parameters, strong) => Combos.solve({ name: '', parameters, strong: strong || [] });
    [solve([p('a', '1,2')]), solve([p('a', '1,2'), p('b', 'x, X')]), solve([p('a', '1,2'), p('b', '1,2')], ['a', 'b']),
      solve([p('a', '1,2'), p('b', '1,2,3,4,5,6,7,8,9,10,11')])].forEach((x) => {
      if (!x.error) throw new Error('seharusnya ada pesan');
    });
    equal(Combos.parseValues(' a, b,,A ,c'), ['a', 'b', 'c']);
  });

  const rule = (a, aValue, b, bValue) => ({ id: 'r' + a + b + aValue, a, aValue, b, bValue });

  test('Mustahil: kombinasi terlarang tidak muncul dan sisanya tetap tercakup', () => {
    const d = Core.samples.wms().designs[0];
    d.rules = [rule('p1', 'Per order', 'p5', 'Dua bersamaan'), rule('p4', 'putus', 'p2', 'FEFO')];
    const s = Combos.solve(d);
    if (s.rows.some((x) => (x[0] === 'Per order' && x[4] === 'Dua bersamaan') || (x[3] === 'Putus' && x[1] === 'FEFO'))) throw new Error('kombinasi terlarang muncul');
    equal(s.coverage.pairs, { covered: 76, total: 76, excluded: 2 });
    equal(s.coverage.triples, { covered: 18, total: 18, excluded: 0 });
    equal([s.impliedTexts, s.unused], [[], []]);
  });

  test('Mustahil: akibat tidak langsung dikenali', () => {
    // a=1 memaksa b=2, dan b=2 melarang c=1, jadi a=1 dengan c=1 ikut mustahil.
    const d = {
      name: '', strong: [], parameters: ['a', 'b', 'c'].map((id) => ({ id, name: id, values: '1,2' })),
      rules: [rule('a', '1', 'b', '1'), rule('c', '1', 'b', '2')]
    };
    const s = Combos.solve(d);
    equal(s.impliedTexts, ['a 1 + c 1']);
    equal(s.coverage.pairs, { covered: 9, total: 9, excluded: 3 });
  });

  test('Mustahil: cocok dengan pencacahan semua kombinasi pada 60 kasus acak', () => {
    let seed = 7;
    const rnd = (n) => { seed = (seed * 16807) % 2147483647; return seed % n; };
    for (let k = 0; k < 60; k++) {
      const sizes = Array.from({ length: 3 + rnd(3) }, () => 2 + rnd(3));
      const strong = k % 2 ? [0, 1, 2] : [];
      const rules = Array.from({ length: 1 + rnd(7) }, () => {
        const p = rnd(sizes.length - 1);
        const q = p + 1 + rnd(sizes.length - 1 - p);
        return [p, rnd(sizes[p]), q, rnd(sizes[q])];
      });
      const ok = (row) => rules.every(([p, v, q, u]) => row[p] !== v || row[q] !== u);
      const valid = sizes.reduce((rows, n) => rows.flatMap((x) => Array.from({ length: n }, (_, v) => [...x, v])), [[]]).filter(ok);
      const params = { name: '', strong: [], parameters: sizes.map((n, i) => ({ id: 'p' + i, name: '', values: Array.from({ length: n }, (_, v) => v).join() })), rules: rules.map(([p, v, q, u]) => rule('p' + p, String(v), 'p' + q, String(u))) };
      equal(Boolean(Combos.check(params).error), valid.length === 0, 'kasus ' + k);
      if (!valid.length) continue;
      const rows = Combos.generate(sizes, strong, rules, 3);
      if (!rows.every(ok)) throw new Error('kasus ' + k + ': baris terlarang');
      const truth = Combos.coverage(sizes, strong, valid);
      const got = Combos.coverage(sizes, strong, rows, rules);
      equal([got.pairs.covered, got.pairs.total, got.triples.covered, got.triples.total],
        [truth.pairs.covered, truth.pairs.covered, truth.triples.covered, truth.triples.covered], 'kasus ' + k);
    }
  });

  test('Mustahil: aturan keliru dan nilai yang terkunci dijelaskan', () => {
    const d = { name: '', strong: [], parameters: ['a', 'b'].map((id) => ({ id, name: id, values: '1,2' })) };
    const error = (...rules) => Combos.solve({ ...d, rules }).error || '';
    [[error(rule('a', '', 'b', '1')), 'belum lengkap'], [error(rule('a', '1', 'a', '2')), 'berbeda'], [error(rule('a', '9', 'b', '1')), 'sudah tidak ada'],
      [error(rule('a', '1', 'b', '1'), rule('a', '1', 'b', '2'), rule('a', '2', 'b', '1'), rule('a', '2', 'b', '2')), 'saling mengunci']].forEach(([got, want]) => {
      if (!got.includes(want)) throw new Error(`"${got}" tidak memuat "${want}"`);
    });
    equal(Combos.solve({ ...d, rules: [rule('a', '1', 'b', '1'), rule('a', '1', 'b', '2')] }).unused, ['a 1']);
  });

  test('Mustahil: aturan ikut tersimpan dan tercetak di Markdown', () => {
    const s = Core.samples.wms();
    s.designs[0].rules = [{ id: 'r1', a: 'p1', aValue: 'Wave', b: 'p5', bValue: 'Satu' }];
    equal(Core.normalizeState(JSON.parse(JSON.stringify(s))), s);
    const md = Core.toMarkdown(s, Core.analyze(s), Core.analyzeFmea(s), s.designs.map(Combos.solve), 'x');
    if (!md.includes('Kombinasi mustahil: Metode Wave + Operator Satu.')) throw new Error('aturan tidak tercetak');
  });

  test('File versi 1 tetap bisa dibuka', () => {
    const { version, title, criteria, comparisons, modules, thresholds } = Core.samples.wms();
    equal(version, 2);
    const s = Core.normalizeState({ version: 1, title, criteria, comparisons, modules, thresholds });
    equal([s.version, s.critical, s.fmea.items, s.fmea.criticalSeverity, s.designs], [2, {}, [], 9, []]);
    equal(Core.analyze(s).ranking.length, 7);
  });

  test('Rujukan ke modul atau risiko yang sudah hilang dikosongkan', () => {
    const s = Core.samples.wms();
    s.fmea.items[0].moduleId = 'zzz';
    s.designs[0].failureId = 'zzz';
    s.designs[0].strong.push('zzz');
    const n = Core.normalizeState(s);
    equal([n.fmea.items[0].moduleId, n.designs[0].failureId, n.designs[0].strong], ['', '', ['p3', 'p4', 'p5']]);
  });

  test('Ekspor memuat FMEA dan kombinasi uji', () => {
    const s = Core.samples.wms();
    const f = Core.analyzeFmea(s);
    const md = Core.toMarkdown(s, Core.analyze(s), f, s.designs.map(Combos.solve), 'x');
    ['## Risiko (FMEA)', 'Risiko yang diuji: Lot karantina ikut terkirim.', '18 test case dari 162 kombinasi', '| 18 | '].forEach((t) => {
      if (!md.includes(t)) throw new Error('tidak ada: ' + t);
    });
    equal(Core.fmeaToCsv(s, f).trim().split('\r\n').length, 6);
  });

  const failed = results.filter((r) => !r.ok);
  if (isNode) {
    results.forEach((r) => console.log(`${r.ok ? 'LULUS' : 'GAGAL'}  ${r.name}${r.ok ? '' : '\n       ' + r.error}`));
    console.log(`\n${results.length - failed.length} dari ${results.length} lulus`);
    if (failed.length) process.exitCode = 1;
  } else {
    document.getElementById('summary').textContent = `${results.length - failed.length} dari ${results.length} test lulus`;
    const list = document.getElementById('results');
    results.forEach((r) => {
      const li = document.createElement('li');
      li.className = r.ok ? 'pass' : 'fail';
      li.textContent = `${r.ok ? 'LULUS' : 'GAGAL'}: ${r.name}${r.ok ? '' : ' (' + r.error + ')'}`;
      list.append(li);
    });
  }
})();
