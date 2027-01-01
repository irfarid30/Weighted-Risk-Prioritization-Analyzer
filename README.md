# Weighted Risk Prioritization Analyzer

Tool browser untuk menentukan apa yang diuji lebih dulu, dan memeriksa apakah keputusan itu tahan bila penilaiannya sedikit berubah. Tidak butuh instalasi, server, atau internet.

Kalkulator skor risiko biasa hanya memberi urutan. Tool ini juga menunjukkan penilaian mana yang bertentangan, modul mana yang mudah berpindah prioritas, dan risiko kritis mana yang belum punya test case.

![Peringkat modul pada contoh WMS, dengan jumlah percobaan yang mengubah urutan dan kategori](docs/prioritas-modul.png)

Pada contoh ini, urutan modul tidak berubah di 20 percobaan pergeseran bobot, tetapi Stock opname turun kategori di 9 di antaranya. Semua data contoh adalah ilustrasi.

## Mulai

1. Unduh repo ini (**Code → Download ZIP**), lalu ekstrak.
2. Buka `index.html` di browser.
3. Contoh WMS manufaktur langsung terisi. Untuk data sendiri, pilih **Mulai dari → Proyek kosong**.

Data tersimpan otomatis, tetapi hanya di browser itu. Pakai **Simpan file** untuk membuat cadangan atau membagikannya.

## Fitur

### Prioritas modul

- Membobot kriteria risiko dengan Pairwise Comparison Matrix (metode AHP) dan memeriksa konsistensinya.
- Menunjuk perbandingan yang paling bertentangan dengan penilaian lain.
- Mengelompokkan modul ke prioritas Tinggi, Sedang, atau Rendah dengan ambang yang bisa diubah.
- Menggeser setiap bobot dan skor satu tingkat, lalu melaporkan perubahan urutan dan kategori.
- Aturan kritis (opsional): modul selalu masuk prioritas Tinggi bila skornya di satu kriteria mencapai batas.

### Risiko (FMEA)

- Mengurutkan cara gagal dengan Severity, Occurrence, dan Detection yang berbobot, berdampingan dengan RPN klasik.
- Selalu mendahulukan Severity 9 ke atas (batasnya bisa diubah).
- Memperbarui Occurrence dari jumlah uji dan jumlah gagal (Bayesian).
- Memperingatkan risiko kritis yang belum punya kombinasi uji.

![Peringkat risiko FMEA, dengan skor berbobot di samping RPN](docs/peringkat-risiko.png)

### Kombinasi uji

- Menyusun test case pairwise: setiap pasangan nilai muncul minimal sekali.
- Menguji parameter pilihan sampai kombinasi tiga.
- Mengecualikan pasangan nilai yang mustahil, termasuk yang mustahil akibat gabungan beberapa aturan.

Contoh bawaannya punya 162 kombinasi. Pairwise cukup 11 test case, atau 18 bila tiga parameter diperkuat.

### Ekspor

Rencana uji lengkap dalam Markdown, dan tiap bagian dalam CSV dengan format Excel berbahasa Indonesia (pemisah titik koma, desimal koma).

## Keterbatasan

- Occurrence dibaca sebagai peluang gagal (O = 4 berarti sekitar 40%). Pakai hasilnya untuk mengurutkan risiko, bukan sebagai peluang gagal di produksi.
- Satu aturan mustahil hanya memuat dua nilai.
- Jumlah test case ringkas, tetapi tidak dijamin paling sedikit.
- Satu proyek menampung penilaian satu orang; penggabungan penilaian tim belum tersedia.

## Pengembangan

HTML, CSS, dan JavaScript murni, tanpa dependensi dan tanpa proses build.

| File | Isi |
| --- | --- |
| `js/core.js` | Bobot, konsistensi, prioritas, FMEA, pembaruan Bayesian, dan ekspor |
| `js/combos.js` | Penyusun kombinasi uji |
| `js/app.js` | Tampilan |
| `tests/tests.js` | Test hitungan, dengan angka acuan dari dokumen riset |

Untuk menjalankan test, buka `tests/index.html` di browser. Bila Node terpasang:

```sh
node tests/tests.js
```

## Dasar metode

Rumus, contoh hitungan, kelemahan metode, dan sumber pustakanya ada di [Riset Pairwise Comparison Matrix](docs/riset-pcm.md).
