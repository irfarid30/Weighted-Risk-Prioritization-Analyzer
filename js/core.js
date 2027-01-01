/*
 * Inti hitungan. Tidak menyentuh DOM, sehingga bisa diuji di browser maupun Node.
 *
 * Penilaian disimpan sebagai "langkah" bulat -8..8 pada skala Saaty:
 *   0 = sama penting, 2 = nilai 3 (elemen pertama unggul), -2 = nilai 1/3.
 * Dengan begitu "geser satu tingkat" selalu berarti langkah ±1.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const EPS = 1e-9;
  const MAX_STEP = 8;
  const MIN_CRITERIA = 2;
  const MAX_CRITERIA = 10;
  // Random Index Saaty (500 matriks acak). Indeks = ukuran matriks.
  const RI = [0, 0, 0, 0.58, 0.90, 1.12, 1.24, 1.32, 1.41, 1.45, 1.49];

  const TIERS = {
    high: { label: 'Tinggi', depth: 'Otomatis di setiap build, termasuk skenario gagal' },
    medium: { label: 'Sedang', depth: 'Regression di setiap rilis' },
    low: { label: 'Rendah', depth: 'Smoke test dan uji saat modul berubah' }
  };
  const TIER_ORDER = ['high', 'medium', 'low'];

  const sum = (xs) => xs.reduce((a, b) => a + b, 0);

  function stepToValue(step) {
    return step >= 0 ? step + 1 : 1 / (1 - step);
  }

  function valueToNearestStep(value) {
    const step = value >= 1 ? Math.round(value) - 1 : 1 - Math.round(1 / value);
    return Math.max(-MAX_STEP, Math.min(MAX_STEP, step));
  }

  function pairsOf(n) {
    const pairs = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pairs.push([i, j]);
    return pairs;
  }

  function buildMatrix(n, steps) {
    const m = Array.from({ length: n }, () => Array(n).fill(1));
    pairsOf(n).forEach(([i, j], k) => {
      m[i][j] = stepToValue(steps[k]);
      m[j][i] = 1 / m[i][j];
    });
    return m;
  }

  /** Eigenvector utama lewat power iteration. */
  function eigenWeights(matrix) {
    const n = matrix.length;
    let w = Array(n).fill(1 / n);
    let lambda = n;
    for (let it = 0; it < 10000; it++) {
      const y = matrix.map((row) => sum(row.map((a, j) => a * w[j])));
      lambda = sum(y);
      const next = y.map((v) => v / lambda);
      const delta = Math.max(...next.map((v, i) => Math.abs(v - w[i])));
      w = next;
      if (delta < 1e-14) break;
    }
    return { weights: w, lambda };
  }

  function geometricWeights(matrix) {
    const g = matrix.map((row) => Math.exp(sum(row.map(Math.log)) / row.length));
    const total = sum(g);
    return g.map((v) => v / total);
  }

  function consistency(lambda, n) {
    const limit = n === 3 ? 0.05 : 0.10;
    if (n < 3) return { ci: 0, cr: 0, limit, ok: true };
    const ci = Math.max(0, (lambda - n) / (n - 1));
    const cr = ci / RI[n];
    return { ci, cr, limit, ok: cr < limit };
  }

  /**
   * Urutkan penilaian dari yang paling bertentangan dengan penilaian lain.
   * Pembanding tiap sel a_ij adalah rata-rata geometrik jalur tak langsung a_ik × a_kj.
   */
  function rankConflicts(n, steps) {
    if (n < 3) return [];
    const m = buildMatrix(n, steps);
    return pairsOf(n).map(([i, j], k) => {
      let logs = 0;
      for (let t = 0; t < n; t++) if (t !== i && t !== j) logs += Math.log(m[i][t] * m[t][j]);
      const implied = Math.exp(logs / (n - 2));
      const suggestedStep = valueToNearestStep(implied);
      const trial = steps.slice();
      trial[k] = suggestedStep;
      const crAfter = consistency(eigenWeights(buildMatrix(n, trial)).lambda, n).cr;
      return {
        pair: k, i, j, step: steps[k], implied, suggestedStep, crAfter,
        deviation: Math.abs(Math.log(m[i][j] / implied))
      };
    }).sort((a, b) => b.deviation - a.deviation);
  }

  const weightedScore = (weights, scores) => sum(weights.map((w, i) => w * scores[i]));

  function tierOf(score, thresholds) {
    if (score >= thresholds.high - EPS) return 'high';
    if (score >= thresholds.medium - EPS) return 'medium';
    return 'low';
  }

  /** Pasangan modul yang urutannya berbalik. Dari seri menjadi tidak seri tidak dihitung. */
  function findFlips(before, after, only) {
    const flips = [];
    const check = (a, b) => {
      const d0 = before[a] - before[b];
      const d1 = after[a] - after[b];
      if (d0 > EPS && d1 < -EPS) flips.push([a, b]);
      else if (d0 < -EPS && d1 > EPS) flips.push([b, a]);
    };
    if (only !== undefined) {
      for (let b = 0; b < before.length; b++) if (b !== only) check(only, b);
    } else {
      pairsOf(before.length).forEach(([a, b]) => check(a, b));
    }
    return flips;
  }

  function summarize(trials) {
    return {
      total: trials.length,
      orderChanges: trials.filter((t) => t.flips.length).length,
      tierChanges: trials.filter((t) => t.tiers.length).length,
      trials
    };
  }

  /**
   * Nilai satu modul. Modul kritis selalu Tinggi, berapa pun skornya.
   * `key` dipakai untuk mengurutkan: kategori dulu, baru skor.
   */
  function judge(weights, row, rules) {
    const score = weightedScore(weights, row);
    const criticalBy = row.map((v, c) => c).filter((c) => rules.limits[c] !== undefined && row[c] >= rules.limits[c]);
    const tier = criticalBy.length ? 'high' : tierOf(score, rules.thresholds);
    return { score, tier, criticalBy, key: score + 10 * (TIER_ORDER.length - TIER_ORDER.indexOf(tier)) };
  }

  const keysOf = (judged) => judged.map((x) => x.key);

  /** Semua matriks yang didapat dengan menggeser satu perbandingan satu tingkat. */
  function shiftedWeights(n, steps) {
    const out = [];
    pairsOf(n).forEach(([i, j], k) => [-1, 1].forEach((d) => {
      const to = steps[k] + d;
      if (Math.abs(to) > MAX_STEP) return;
      const next = steps.slice();
      next[k] = to;
      out.push({ i, j, from: steps[k], to, weights: eigenWeights(buildMatrix(n, next)).weights });
    }));
    return out;
  }

  /** Geser setiap perbandingan kriteria satu tingkat ke atas dan ke bawah. */
  function weightSensitivity(n, steps, rows, base, rules) {
    return summarize(shiftedWeights(n, steps).map(({ weights, ...shift }) => {
      const after = rows.map((r) => judge(weights, r, rules));
      return {
        ...shift, scores: after.map((x) => x.score),
        flips: findFlips(keysOf(base), keysOf(after)), tiers: tierMoves(base, after)
      };
    }));
  }

  /** Geser setiap skor modul satu angka ke atas dan ke bawah. */
  function scoreSensitivity(weights, rows, base, rules) {
    const trials = [];
    rows.forEach((row, m) => row.forEach((value, c) => {
      [-1, 1].forEach((d) => {
        const to = value + d;
        if (to < 1 || to > 5) return;
        const nextRow = row.slice();
        nextRow[c] = to;
        const after = base.slice();
        after[m] = judge(weights, nextRow, rules);
        trials.push({
          module: m, criterion: c, from: value, to,
          flips: findFlips(keysOf(base), keysOf(after), m), tiers: tierMoves(base, after)
        });
      });
    }));
    return summarize(trials);
  }

  function tierMoves(before, after) {
    const moves = [];
    before.forEach((x, m) => {
      if (x.tier !== after[m].tier) moves.push({ module: m, from: x.tier, to: after[m].tier });
    });
    return moves;
  }

  /** Isi `rank` pada daftar yang sudah terurut; nilai sama mendapat peringkat sama. */
  function assignRanks(sorted, valueOf, field) {
    sorted.forEach((x, k) => {
      const prev = sorted[k - 1];
      x[field] = prev && Math.abs(valueOf(prev) - valueOf(x)) <= EPS ? prev[field] : k + 1;
    });
  }

  function sortDesc(list, valueOf) {
    return list.sort((a, b) => (Math.abs(valueOf(b) - valueOf(a)) > EPS ? valueOf(b) - valueOf(a) : a.index - b.index));
  }

  /** Bobot, CR, dan penilaian yang bertentangan dari satu set perbandingan. */
  function judgeComparisons(n, steps) {
    const matrix = buildMatrix(n, steps);
    const { weights, lambda } = eigenWeights(matrix);
    return {
      steps, matrix, weights, lambda, geometric: geometricWeights(matrix),
      consistency: consistency(lambda, n), conflicts: rankConflicts(n, steps)
    };
  }

  const pairKey = (a, b) => a + '|' + b;

  function thresholdsValid(t) {
    return Number.isFinite(t.high) && Number.isFinite(t.medium) &&
      t.medium >= 1 && t.high <= 5 && t.medium < t.high;
  }

  /** Hitung semuanya dari state. `ready` false berarti masih ada perbandingan kosong. */
  function analyze(state) {
    const criteria = state.criteria;
    const n = criteria.length;
    const pairs = pairsOf(n);
    const steps = pairs.map(([i, j]) => state.comparisons[pairKey(criteria[i].id, criteria[j].id)]);
    const missing = steps.filter((s) => s === undefined).length;
    const result = { ready: false, pairCount: pairs.length, missing, n };
    if (missing || n < MIN_CRITERIA) return result;

    Object.assign(result, judgeComparisons(n, steps), { ready: true, thresholdsValid: thresholdsValid(state.thresholds) });
    const { weights, geometric } = result;

    const complete = state.modules.filter((m) => criteria.every((c) => m.scores[c.id] !== undefined));
    result.incomplete = state.modules.filter((m) => !complete.includes(m));
    result.modules = complete;
    if (!complete.length || !result.thresholdsValid) return result;

    const rows = complete.map((m) => criteria.map((c) => m.scores[c.id]));
    const rules = { thresholds: state.thresholds, limits: criteria.map((c) => state.critical[c.id]) };
    const base = rows.map((r) => judge(weights, r, rules));
    const baseGeo = rows.map((r) => judge(geometric, r, rules));
    const bySensitivity = weightSensitivity(n, steps, rows, base, rules);
    const byScore = scoreSensitivity(weights, rows, base, rules);

    result.weightSensitivity = bySensitivity;
    result.scoreSensitivity = byScore;
    result.methodFlips = findFlips(keysOf(base), keysOf(baseGeo));
    result.methodTierMoves = tierMoves(base, baseGeo);
    result.ranking = sortDesc(complete.map((module, m) => {
      const reach = {};
      bySensitivity.trials.forEach((t) => t.tiers.forEach((x) => {
        if (x.module === m) reach[x.to] = (reach[x.to] || 0) + 1;
      }));
      const own = byScore.trials.filter((t) => t.module === m);
      const all = bySensitivity.trials.map((t) => t.scores[m]).concat(base[m].score);
      return {
        index: m, module, ...base[m], average: sum(rows[m]) / n,
        min: Math.min(...all), max: Math.max(...all),
        weightTierMoves: reach,
        scoreTierMoves: own.filter((t) => t.tiers.length).length,
        scoreTrials: own.length
      };
    }), (x) => x.key);
    assignRanks(result.ranking, (x) => x.key, 'rank');
    return result;
  }

  // ---------- FMEA ----------

  const FACTORS = [
    { id: 's', name: 'Severity', hint: 'dampak' },
    { id: 'o', name: 'Occurrence', hint: 'peluang terjadi' },
    { id: 'd', name: 'Detection', hint: 'sulit terdeteksi' }
  ];

  const MAX_TESTS = 1000000;
  const DEFAULT_STRENGTH = 10;

  /** 'none' belum ada data, 'invalid' tidak lengkap atau gagal melebihi jumlah uji, 'ok' bisa dipakai. */
  function evidenceOf(item) {
    const { tested, failed } = item;
    if (tested === undefined && failed === undefined) return 'none';
    if (tested === undefined || failed === undefined || failed > tested) return 'invalid';
    return tested === 0 ? 'none' : 'ok';
  }

  /**
   * Pembaruan Beta-Binomial. O dibaca sebagai peluang gagal O/10, dan `strength` adalah
   * banyaknya uji yang dianggap setara dengan perkiraan awal. Hasil dijaga di skala 1-10.
   */
  function updatedOccurrence(item, strength) {
    if (evidenceOf(item) !== 'ok') return item.o;
    const posterior = (strength * item.o / 10 + item.failed) / (strength + item.tested);
    return Math.max(1, Math.min(10, 10 * posterior));
  }

  /** Peringkat cara gagal dengan bobot PCM, berdampingan dengan RPN klasik. */
  function analyzeFmea(state) {
    const { comparisons, items, criticalSeverity, priorStrength } = state.fmea;
    const n = FACTORS.length;
    const steps = pairsOf(n).map(([i, j]) => comparisons[pairKey(FACTORS[i].id, FACTORS[j].id)]);
    const missing = steps.filter((s) => s === undefined).length;
    const result = { ready: false, pairCount: steps.length, missing, n };
    if (missing) return result;
    Object.assign(result, judgeComparisons(n, steps), { ready: true });

    const complete = items.filter((x) => FACTORS.every((f) => x[f.id] !== undefined));
    result.incomplete = items.filter((x) => !complete.includes(x));
    if (!complete.length) return result;

    const rowsAt = (strength) => complete.map((x) => [x.s, updatedOccurrence(x, strength), x.d]);
    const rows = rowsAt(priorStrength);
    const isCritical = (x) => criticalSeverity !== null && x.s >= criticalSeverity;
    const keys = (weights, from = rows) => from.map((r, k) => weightedScore(weights, r) + (isCritical(complete[k]) ? 100 : 0));
    const base = keys(result.weights);
    const shifts = shiftedWeights(n, steps);
    result.trials = shifts.length;
    result.orderChanges = shifts.filter((t) => findFlips(base, keys(t.weights)).length).length;
    result.hasEvidence = complete.some((x) => evidenceOf(x) === 'ok');
    result.invalidEvidence = complete.filter((x) => evidenceOf(x) === 'invalid');
    // Perkiraan awal bersifat subjektif, jadi periksa apakah urutan bergantung padanya.
    result.strengthMatters = [0.5, 2].some((k) => findFlips(base, keys(result.weights, rowsAt(priorStrength * k))).length > 0);
    const before = keys(result.weights, complete.map((x) => [x.s, x.o, x.d]));
    const ranking = complete.map((item, index) => ({
      index, item, before: before[index], occurrence: rows[index][1], evidence: evidenceOf(item), key: base[index], critical: isCritical(item),
      score: weightedScore(result.weights, rows[index]), rpn: item.s * rows[index][1] * item.d
    }));
    assignRanks(sortDesc(ranking, (x) => x.before), (x) => x.before, 'rankBefore');
    assignRanks(sortDesc(ranking, (x) => x.rpn), (x) => x.rpn, 'rpnRank');
    assignRanks(sortDesc(ranking, (x) => x.key), (x) => x.key, 'rank');
    result.ranking = ranking;
    return result;
  }

  /** Periksa data dari file atau penyimpanan browser. Melempar Error bila tidak bisa dipakai. */
  function normalizeState(raw) {
    const fail = (msg) => { throw new Error(msg); };
    const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
    // Versi 1 belum punya aturan kritis, FMEA, dan kombinasi uji; bagian itu diisi bawaannya.
    if (!isObj(raw) || ![1, 2].includes(raw.version)) fail('File ini bukan proyek dari tool ini.');
    if (!Array.isArray(raw.criteria) || !Array.isArray(raw.modules)) fail('Daftar kriteria atau modul tidak ada.');
    if (raw.criteria.length < MIN_CRITERIA || raw.criteria.length > MAX_CRITERIA) {
      fail(`Jumlah kriteria harus ${MIN_CRITERIA} sampai ${MAX_CRITERIA}.`);
    }
    const items = (list, what) => {
      const seen = new Set();
      return list.map((x) => {
        if (!isObj(x) || typeof x.id !== 'string' || !/^[a-z0-9-]+$/i.test(x.id) || seen.has(x.id)) {
          fail(`Ada ${what} dengan id yang rusak atau ganda.`);
        }
        seen.add(x.id);
        return { id: x.id, name: String(x.name === undefined ? '' : x.name) };
      });
    };
    const intIn = (v, lo, hi, what) => {
      if (!Number.isInteger(v) || v < lo || v > hi) fail(`${what} harus bilangan bulat ${lo} sampai ${hi}.`);
      return v;
    };
    const criteria = items(raw.criteria, 'kriteria');
    const comparisons = {};
    const source = isObj(raw.comparisons) ? raw.comparisons : {};
    pairsOf(criteria.length).forEach(([i, j]) => {
      const key = pairKey(criteria[i].id, criteria[j].id);
      if (source[key] !== undefined) comparisons[key] = intIn(source[key], -MAX_STEP, MAX_STEP, 'Perbandingan');
    });
    const modules = items(raw.modules, 'modul').map((m, k) => {
      const src = isObj(raw.modules[k].scores) ? raw.modules[k].scores : {};
      const scores = {};
      criteria.forEach((c) => {
        if (src[c.id] !== undefined) scores[c.id] = intIn(src[c.id], 1, 5, 'Skor modul');
      });
      return { ...m, scores, note: String(raw.modules[k].note || '') };
    });
    const t = isObj(raw.thresholds) ? raw.thresholds : {};
    const thresholds = { high: Number(t.high), medium: Number(t.medium) };
    if (!thresholdsValid(thresholds)) Object.assign(thresholds, { high: 4.5, medium: 3.5 });
    const text = (v) => String(v === undefined || v === null ? '' : v);
    const listOf = (v) => (Array.isArray(v) ? v : []);
    const refTo = (list, id) => (list.some((x) => x.id === id) ? id : '');

    const critical = {};
    criteria.forEach((c) => {
      const v = isObj(raw.critical) ? raw.critical[c.id] : undefined;
      if (v !== undefined) critical[c.id] = intIn(v, 1, 5, 'Aturan kritis');
    });

    const f = isObj(raw.fmea) ? raw.fmea : {};
    const fmea = {
      comparisons: {},
      priorStrength: f.priorStrength === undefined ? DEFAULT_STRENGTH : intIn(f.priorStrength, 1, MAX_TESTS, 'Kekuatan perkiraan awal'),
      criticalSeverity: f.criticalSeverity === undefined ? 9
        : f.criticalSeverity === null ? null : intIn(f.criticalSeverity, 1, 10, 'Batas Severity')
    };
    pairsOf(FACTORS.length).forEach(([i, j]) => {
      const key = pairKey(FACTORS[i].id, FACTORS[j].id);
      const v = isObj(f.comparisons) ? f.comparisons[key] : undefined;
      if (v !== undefined) fmea.comparisons[key] = intIn(v, -MAX_STEP, MAX_STEP, 'Perbandingan');
    });
    fmea.items = items(listOf(f.items), 'cara gagal').map((x, k) => {
      const src = f.items[k];
      const item = { ...x, moduleId: refTo(modules, src.moduleId) };
      FACTORS.forEach(({ id, name }) => {
        if (src[id] !== undefined) item[id] = intIn(src[id], 1, 10, name);
      });
      ['tested', 'failed'].forEach((key) => {
        if (src[key] !== undefined) item[key] = intIn(src[key], 0, MAX_TESTS, 'Jumlah uji');
      });
      return item;
    });

    const designs = items(listOf(raw.designs), 'rancangan kombinasi').map((x, k) => {
      const src = raw.designs[k];
      const parameters = items(listOf(src.parameters), 'parameter').map((p, q) => ({ ...p, values: text(src.parameters[q].values) }));
      return {
        ...x, failureId: refTo(fmea.items, src.failureId), parameters,
        rules: items(listOf(src.rules), 'aturan mustahil').map(({ id }, q) => {
          const y = src.rules[q];
          return { id, a: refTo(parameters, y.a), aValue: text(y.aValue), b: refTo(parameters, y.b), bValue: text(y.bValue) };
        }),
        strong: parameters.map((p) => p.id).filter((id) => listOf(src.strong).includes(id))
      };
    });
    return { version: 2, title: text(raw.title), criteria, comparisons, critical, modules, thresholds, fmea, designs };
  }

  // ---------- Format dan ekspor ----------

  const num = (x, d = 3) => x.toFixed(d).replace('.', ',');
  /** Bilangan bulat tampil apa adanya; pecahan memakai dua desimal. */
  const flexNum = (x) => (Math.abs(x - Math.round(x)) < EPS ? Math.round(x) : num(x, 2));
  const percent = (x) => num(x * 100, 1) + '%';
  const stepLabel = (step) => (step >= 0 ? String(step + 1) : '1/' + (1 - step));
  const nameOf = (item) => item.name.trim() || '(tanpa nama)';

  function stabilityText(row, totalTrials) {
    const parts = TIER_ORDER.filter((t) => row.weightTierMoves[t])
      .map((t) => `${TIERS[t].label} di ${row.weightTierMoves[t]} dari ${totalTrials} percobaan`);
    return parts.length ? 'Bisa menjadi ' + parts.join(', ') : 'Tetap';
  }

  /** `designs` adalah rancangan kombinasi yang sudah disusun: { design, names, rows, coverage }. */
  function toMarkdown(state, a, fmea, designs, date) {
    const cell = (s) => String(s).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/</g, '&lt;').replace(/\s+/g, ' ').trim();
    const table = (head, rows) => [head, head.map(() => '---'), ...rows]
      .map((r) => '| ' + r.map(cell).join(' | ') + ' |').join('\n');
    const warnCr = (c, what) => `> **Penilaian ${what} belum konsisten** (CR ${num(c.cr)}, batas ${num(c.limit, 2)}). Tinjau ulang sebelum memakai hasilnya.`;
    const warnIncomplete = (list) => `> **Belum masuk peringkat** karena skornya belum lengkap: ${list.map((m) => cell(nameOf(m))).join(', ')}.`;
    const out = [`# Rencana uji: ${cell(state.title) || 'tanpa judul'}`, `Dibuat ${date}.`];

    if (a.ranking) {
      const c = a.consistency;
      const w = a.weightSensitivity;
      const s = a.scoreSensitivity;
      out.push('## Prioritas modul');
      if (!c.ok) out.push(warnCr(c, 'kriteria'));
      if (a.incomplete.length) out.push(warnIncomplete(a.incomplete));
      out.push(table(
        ['Peringkat', 'Modul', 'Skor', 'Prioritas', 'Kedalaman uji', 'Skenario', 'Kategori bila bobot bergeser'],
        a.ranking.map((r) => [r.rank, nameOf(r.module), num(r.score), tierText(state, r), TIERS[r.tier].depth,
          r.module.note || '-', stabilityText(r, w.total)])
      ));
      out.push(`Ambang: Tinggi ≥ ${num(state.thresholds.high, 2)}, Sedang ≥ ${num(state.thresholds.medium, 2)}.`);
      out.push('### Bobot kriteria', table(
        ['Kriteria', 'Eigenvector', 'Rata-rata geometrik', 'Aturan kritis'],
        state.criteria.map((x, i) => [nameOf(x), percent(a.weights[i]), percent(a.geometric[i]),
          state.critical[x.id] === undefined ? '-' : `Skor ≥ ${state.critical[x.id]} selalu Tinggi`])
      ));
      out.push(`CR = ${num(c.cr)} (batas ${num(c.limit, 2)}, Random Index Saaty 500 matriks acak).`);
      out.push('### Ketahanan keputusan', [
        `- Perbandingan kriteria digeser satu tingkat: urutan berbalik di ${w.orderChanges} dan kategori berubah di ${w.tierChanges} dari ${w.total} percobaan.`,
        `- Skor modul digeser satu angka: urutan berbalik di ${s.orderChanges} dan kategori berubah di ${s.tierChanges} dari ${s.total} percobaan.`,
        `- Eigenvector dan rata-rata geometrik: ${a.methodFlips.length || a.methodTierMoves.length ? 'hasilnya berbeda, periksa kembali.' : 'urutan dan kategorinya sama.'}`
      ].join('\n'));
    }

    if (fmea.ranking) {
      out.push('## Risiko (FMEA)');
      if (!fmea.consistency.ok) out.push(warnCr(fmea.consistency, 'Severity, Occurrence, dan Detection'));
      if (fmea.incomplete.length) out.push(warnIncomplete(fmea.incomplete));
      out.push(table(
        ['Peringkat', 'Cara gagal', 'Modul', 'S', 'O awal', 'Hasil uji', 'O dipakai', 'D', 'Skor berbobot', 'RPN', 'Peringkat RPN', 'Kritis', 'Kombinasi uji'],
        fmea.ranking.map((r) => [r.rank, nameOf(r.item), moduleName(state, r.item), r.item.s, r.item.o,
          r.evidence === 'ok' ? `${r.item.failed} gagal dari ${r.item.tested}` : '-', flexNum(r.occurrence), r.item.d,
          num(r.score, 2), flexNum(r.rpn), r.rpnRank, r.critical ? 'Ya' : '-', designNames(state, r.item) || 'Belum ada'])
      ));
      out.push(`Bobot: ${FACTORS.map((f, i) => `${f.name} ${percent(fmea.weights[i])}`).join(', ')}.`
        + (state.fmea.criticalSeverity === null ? '' : ` Severity ≥ ${state.fmea.criticalSeverity} selalu didahulukan.`));
      if (fmea.hasEvidence) {
        out.push(`O diperbarui dari hasil uji; perkiraan awal dianggap setara ${state.fmea.priorStrength} kali uji. `
          + (fmea.strengthMatters ? 'Urutan berubah bila angka itu dibagi dua atau dikali dua, jadi perlakukan dengan hati-hati.'
            : 'Urutan tetap sama bila angka itu dibagi dua atau dikali dua.'));
      }
      if (fmea.invalidEvidence.length) {
        out.push(`> **Hasil uji tidak dipakai** karena belum lengkap atau jumlah gagal melebihi jumlah uji: ${fmea.invalidEvidence.map((x) => cell(nameOf(x))).join(', ')}.`);
      }
    }

    if (designs.length) {
      out.push('## Kombinasi uji');
      designs.forEach(({ design, names, rows, coverage, ruleTexts, impliedTexts, unused }) => {
        const failure = state.fmea.items.find((x) => x.id === design.failureId);
        out.push(`### ${cell(nameOf(design))}`);
        if (failure) out.push(`Risiko yang diuji: ${cell(nameOf(failure))}.`);
        out.push(coverageText(rows.length, coverage));
        if (unused.length) out.push(`> **Tidak pernah diuji** karena aturan mustahil: ${unused.map(cell).join(', ')}.`);
        if (ruleTexts.length) out.push(`Kombinasi mustahil: ${ruleTexts.map(cell).join('; ')}.`);
        if (impliedTexts.length) out.push(`Ikut mustahil akibat gabungan aturan: ${impliedTexts.map(cell).join('; ')}.`);
        out.push(table(['No.', ...names], rows.map((r, k) => [k + 1, ...r])));
      });
    }
    return out.join('\n\n') + '\n';
  }

  function tierText(state, row) {
    return TIERS[row.tier].label + (row.criticalBy.length
      ? ` (kritis: ${row.criticalBy.map((c) => nameOf(state.criteria[c])).join(', ')})` : '');
  }
  function moduleName(state, item) {
    const m = state.modules.find((x) => x.id === item.moduleId);
    return m ? nameOf(m) : '-';
  }
  const designNames = (state, item) => state.designs.filter((d) => d.failureId === item.id).map(nameOf).join(', ');

  function coverageText(count, cov) {
    return `${count} test case dari ${cov.combinations.toLocaleString('id-ID')} kombinasi. `
      + `Mencakup ${cov.pairs.covered} dari ${cov.pairs.total} pasangan nilai`
      + (cov.triples.total ? ` dan ${cov.triples.covered} dari ${cov.triples.total} kombinasi tiga nilai pada parameter yang diperkuat.` : '.')
      + (cov.pairs.excluded ? ` ${cov.pairs.excluded} pasangan dilewati karena mustahil.` : '');
  }

  /** Titik koma dan koma desimal mengikuti Excel berbahasa Indonesia; BOM agar UTF-8 terbaca. */
  function csvTable(head, rows) {
    const cell = (v) => {
      if (typeof v === 'number') return v;
      let s = String(v);
      // Cegah teks pengguna dijalankan sebagai rumus oleh aplikasi spreadsheet.
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    return '\uFEFF' + [head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
  }

  function toCsv(state, a) {
    return csvTable(
      ['Peringkat', 'Modul', ...state.criteria.map(nameOf), 'Skor', 'Rata-rata biasa', 'Prioritas', 'Kedalaman uji', 'Skenario'],
      a.ranking.map((r) => [r.rank, nameOf(r.module), ...state.criteria.map((c) => r.module.scores[c.id]),
        num(r.score), num(r.average), tierText(state, r), TIERS[r.tier].depth, r.module.note])
    );
  }

  function fmeaToCsv(state, fmea) {
    return csvTable(
      ['Peringkat', 'Cara gagal', 'Modul', 'Severity', 'Occurrence awal', 'Kali diuji', 'Gagal', 'Occurrence dipakai', 'Detection', 'Skor berbobot', 'RPN', 'Peringkat RPN', 'Kritis', 'Kombinasi uji'],
      fmea.ranking.map((r) => [r.rank, nameOf(r.item), moduleName(state, r.item), r.item.s, r.item.o,
        r.evidence === 'ok' ? r.item.tested : '', r.evidence === 'ok' ? r.item.failed : '', flexNum(r.occurrence), r.item.d,
        num(r.score), flexNum(r.rpn), r.rpnRank, r.critical ? 'Ya' : 'Tidak', designNames(state, r.item)])
    );
  }

  // ---------- Contoh dari docs/riset-pcm.md ----------

  function makeState(title, criteriaNames, values, modules, extra) {
    const criteria = criteriaNames.map((name, i) => ({ id: 'c' + (i + 1), name }));
    const comparisons = {};
    pairsOf(criteria.length).forEach(([i, j], k) => {
      if (values[k] !== undefined) comparisons[pairKey(criteria[i].id, criteria[j].id)] = valueToNearestStep(values[k]);
    });
    return normalizeState({
      version: 2, title, criteria, comparisons,
      modules: modules.map(([name, scores, note], i) => ({
        id: 'm' + (i + 1), name,
        scores: Object.fromEntries(scores.map((s, k) => [criteria[k].id, s])),
        note: note || ''
      })),
      ...extra
    });
  }

  const samples = {
    wms: () => makeState('WMS manufaktur (data ilustrasi)',
      ['Akurasi stok', 'Operasi berhenti', 'Peluang gagal', 'Integrasi', 'Frekuensi pakai'],
      [2, 3, 3, 5, 2, 2, 4, 1, 3, 2],
      [
        ['Integrasi ERP', [5, 4, 5, 5, 4], 'Pesan ERP terkirim dua kali tidak menggandakan stok'],
        ['Picking', [5, 5, 4, 3, 5], 'Dua operator mengambil lot terakhir bersamaan'],
        ['Penerimaan barang', [5, 4, 3, 4, 4], 'Barang diterima kurang dari PO'],
        ['Packing dan pengiriman', [4, 5, 3, 4, 5], 'Lot dalam status karantina tidak bisa dikirim'],
        ['Stock opname', [5, 2, 3, 3, 2], 'Selisih opname butuh persetujuan'],
        ['Putaway', [4, 3, 3, 2, 4], 'Lokasi rak penuh ditolak'],
        ['Laporan', [1, 1, 2, 2, 2], 'Total laporan sama dengan stok sistem']
      ], {
        fmea: {
          comparisons: { 's|o': 2, 's|d': 1, 'o|d': -1 },
          items: [
            { id: 'f1', name: 'Pesan ERP diproses dua kali', moduleId: 'm1', s: 9, o: 4, d: 7 },
            { id: 'f2', name: 'Lot karantina ikut terkirim', moduleId: 'm4', s: 10, o: 2, d: 6 },
            { id: 'f3', name: 'Dua operator mengambil lot yang sama', moduleId: 'm2', s: 8, o: 5, d: 6 },
            { id: 'f4', name: 'Label salah cetak', moduleId: 'm4', s: 4, o: 8, d: 4 },
            { id: 'f5', name: 'Laporan terlambat', moduleId: 'm7', s: 3, o: 7, d: 6 }
          ]
        },
        designs: [{
          id: 'd1', name: 'Picking', failureId: 'f2', strong: ['p3', 'p4', 'p5'],
          parameters: [
            { id: 'p1', name: 'Metode', values: 'Per order, Batch, Wave' },
            { id: 'p2', name: 'Aturan lot', values: 'FIFO, FEFO, Manual' },
            { id: 'p3', name: 'Status stok', values: 'Tersedia, Karantina, Dipesan' },
            { id: 'p4', name: 'Jaringan', values: 'Stabil, Lambat, Putus' },
            { id: 'p5', name: 'Operator', values: 'Satu, Dua bersamaan' }
          ]
        }]
      }),
    web: () => makeState('Aplikasi toko online (data ilustrasi)',
      ['Dampak bisnis', 'Kemungkinan gagal', 'Perubahan kode', 'Frekuensi pakai'],
      [2, 3, 5, 2, 4, 2],
      [
        ['Checkout', [4, 5, 5, 3]],
        ['Login', [5, 3, 2, 5]],
        ['Pencarian', [2, 2, 3, 4]],
        ['Laporan', [1, 3, 4, 2]]
      ]),
    blank: () => makeState('', ['', '', ''], [], [['', []]])
  };

  return {
    EPS, MAX_STEP, MIN_CRITERIA, MAX_CRITERIA, TIERS, TIER_ORDER,
    stepToValue, valueToNearestStep, pairsOf, pairKey, buildMatrix, eigenWeights, geometricWeights,
    consistency, rankConflicts, tierOf, findFlips, thresholdsValid, analyze, normalizeState,
    num, percent, stepLabel, nameOf, stabilityText, moduleName, designNames, coverageText, FACTORS, analyzeFmea, MAX_TESTS, evidenceOf, updatedOccurrence, flexNum,
    toMarkdown, toCsv, fmeaToCsv, csvTable, makeState, samples
  };
});
