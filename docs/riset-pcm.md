# Riset Pairwise Comparison Matrix

2 Jan 2027 · @Irfan Farid

Pairwise Comparison Matrix (PCM) mengubah penilaian “A lebih penting daripada B” menjadi bobot angka, sekaligus mengukur apakah penilaian itu konsisten.

## Konsep dan skala

PCM adalah tabel n × n yang membandingkan setiap elemen dengan setiap elemen lain, dua per dua. Metode ini menjadi inti Analytic Hierarchy Process (AHP) dari Thomas Saaty.

PCM berbeda dari *pairwise testing* (all-pairs). Pairwise testing memilih kombinasi parameter untuk test case, sedangkan PCM menentukan bobot dan prioritas.

Sel a\_ij menyatakan seberapa penting elemen baris i dibanding elemen kolom j, dengan [skala dasar Saaty](https://is.muni.cz/el/sci/jaro2020/Z8113/um/saatyAHP.pdf?lang=cs):

| Nilai | Arti |
| --- | --- |
| 1 | Sama penting |
| 3 | Sedikit lebih penting |
| 5 | Jelas lebih penting |
| 7 | Sangat lebih penting |
| 9 | Mutlak lebih penting |
| 2, 4, 6, 8 | Nilai antara |

Diagonal selalu 1, dan sel cerminnya adalah kebalikannya: bila a\_12 = 3, maka a\_21 = 1/3. Karena itu cukup mengisi n(n − 1)/2 perbandingan, misalnya 6 untuk 4 kriteria.

## Rumus

Perhitungannya dua tahap: turunkan bobot dari matriks, lalu periksa konsistensinya.

### Bobot prioritas

Saaty memakai eigenvector utama dari matriks A, dinormalkan agar jumlahnya 1:

```math
A\,w = \lambda_{\max}\,w, \qquad \sum_{i=1}^{n} w_i = 1
```

Alternatif yang lebih mudah diprogram adalah rata-rata geometrik tiap baris:

```math
w_i = \frac{\left(\prod_{j=1}^{n} a_{ij}\right)^{1/n}}{\sum_{k=1}^{n}\left(\prod_{j=1}^{n} a_{kj}\right)^{1/n}}
```

Cara manual yang umum di spreadsheet adalah membagi setiap sel dengan jumlah kolomnya, lalu merata-ratakan tiap baris. [Saaty](https://is.muni.cz/el/sci/jaro2020/Z8113/um/saatyAHP.pdf?lang=cs) menganggap dua cara terakhir hanya pendekatan dan menganjurkan eigenvector untuk keputusan penting.

### Rasio konsistensi

Penilaian konsisten sempurna bila a\_ij × a\_jk = a\_ik, dan saat itu λ\_max = n. Penyimpangannya diukur dengan Consistency Index (CI) dan Consistency Ratio (CR):

```math
CI = \frac{\lambda_{\max} - n}{n - 1}, \qquad CR = \frac{CI}{RI}
```

RI (Random Index) adalah rata-rata CI dari matriks acak berukuran sama:

| n | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [RI, 500 matriks acak](https://is.muni.cz/el/sci/jaro2020/Z8113/um/saatyAHP.pdf?lang=cs) | 0,58 | 0,90 | 1,12 | 1,24 | 1,32 | 1,41 | 1,45 | 1,49 |
| [RI, 50.000 matriks acak](https://www2.math.upenn.edu/~kazdan/210/LectureNotes/Saaty/Monthm1-JLK.pdf) | 0,52 | 0,89 | 1,11 | 1,25 | 1,35 | 1,40 | 1,45 | 1,49 |

Batas umumnya CR < 0,10; untuk n = 3, [Saaty menyarankan < 0,05](https://www2.math.upenn.edu/~kazdan/210/LectureNotes/Saaty/Monthm1-JLK.pdf). Bila lewat batas, tinjau ulang penilaiannya. Tabel RI berbeda antarsumber, jadi sebutkan versi yang dipakai.

## Contoh: bobot risiko untuk prioritas uji

Dampak bisnis mendapat bobot terbesar, 47,7%, dan penilaiannya konsisten (CR = 0,008). Semua angka di bagian ini adalah data contoh.

| Kriteria | Dampak | Kemungkinan gagal | Perubahan kode | Frekuensi pakai | Bobot (eigenvector) |
| --- | --- | --- | --- | --- | --- |
| Dampak bisnis | 1 | 2 | 3 | 5 | 47,7% |
| Kemungkinan gagal | 1/2 | 1 | 2 | 4 | 28,8% |
| Perubahan kode | 1/3 | 1/2 | 1 | 2 | 15,4% |
| Frekuensi pakai | 1/5 | 1/4 | 1/2 | 1 | 8,1% |

1. Hitung λ\_max = 4,0211.
2. CI = (4,0211 − 4) / 3 = 0,0070.
3. CR = 0,0070 / 0,90 = 0,008, jauh di bawah 0,10.

Rata-rata geometrik memberi hasil hampir sama: 47,6%, 28,8%, 15,5%, dan 8,1%.

Bobot itu lalu dikalikan dengan skor tiap fitur (1–5) dan dijumlahkan:

| Fitur | Dampak | Kemungkinan gagal | Perubahan kode | Frekuensi pakai | Skor berbobot | Rata-rata biasa |
| --- | --- | --- | --- | --- | --- | --- |
| Checkout | 4 | 5 | 5 | 3 | 4,36 | 4,25 |
| Login | 5 | 3 | 2 | 5 | 3,96 | 3,75 |
| Pencarian | 2 | 2 | 3 | 4 | 2,32 | 2,75 |
| Laporan | 1 | 3 | 4 | 2 | 2,12 | 2,50 |

Checkout diuji lebih dulu. Urutannya sama dengan rata-rata biasa, tetapi jarak antara fitur berisiko tinggi dan rendah menjadi lebih tegas.

Sebagai pembanding, penilaian melingkar (A > B, B > C, C > A, masing-masing 3) menghasilkan CR = 1,15. Bobotnya tampak wajar, 33,3% untuk ketiganya, padahal penilaiannya bertentangan. Inilah alasan CR wajib ditampilkan.

## Keterbatasan

PCM cocok untuk sedikit kriteria, dan CR yang rendah tidak menjamin peringkatnya benar.

- **Jumlah perbandingan cepat membengkak.** 200 item butuh [19.900 perbandingan](https://www.engr.uvic.ca/~seng321/lectures/L12-13-PracticalSupport-REJ97.pdf). Saaty menyarankan jumlah elemen tetap kecil, di bawah 10.
- **Eigenvector dapat membalik intensitas.** [Bana e Costa dan Vansnick](https://www2.math.upenn.edu/~kazdan/210/LectureNotes/Saaty/Saaty-Bana..pdf) menunjukkan kasus ketika penilaian yang lebih kuat justru mendapat rasio bobot lebih kecil.
- **Peringkat dapat berubah saat skala diperkuat.** [Mazurek dan Calvo](https://arxiv.org/html/2512.11622v1) menemukan ini pada matriks dengan CR 0,0796, yang lolos batas 0,10. Rata-rata geometrik terbukti kebal terhadap jenis pembalikan ini.
- **Skala 1–9 membatasi.** [Asadabadi dkk.](https://opus.lib.uts.edu.au/bitstream/10453/135592/1/23311916.2019.1623153.pdf) menilai skala itu memaksa inkonsistensi, dan penilai bisa tergoda mengubah angka hanya agar CR turun.

Para ahli belum sepakat soal metode bobot: Saaty membela eigenvector, sedangkan kritik di atas mendukung alternatifnya. Menghitung keduanya dan membandingkan peringkatnya adalah pemeriksaan yang murah.

## Penerapan di QA dan portofolio

Penggunaan paling masuk akal di QA adalah membobot kriteria risiko, bukan membandingkan setiap test case satu per satu.

| Studi | Penerapan | Hasil |
| --- | --- | --- |
| [Yoo dkk., 2009](https://coinse.github.io/publications/pdfs/Yoo2009cr.pdf) | Penguji membandingkan kelompok test case, bukan tiap test case | Mengungguli prioritas berbasis statement coverage pada 9 dari 16 kasus, dengan simulasi penguji ideal |
| [Tahvili dkk., 2015](https://www.es.mdh.se/pdf_publications/4014.pdf) | Fuzzy AHP untuk membobot kriteria test case | Peluang menemukan defect berbobot terbesar, 0,36; datanya contoh hipotetis, bukan uji industri |
| [Karlsson dkk., 1997](https://www.engr.uvic.ca/~seng321/lectures/L12-13-PracticalSupport-REJ97.pdf) | Prioritas 23 requirement di Ericsson | Perbandingan turun dari 253 menjadi 60 per kriteria dengan aturan berhenti |

Untuk portofolio, nilai tambah PCM ada pada analisis keputusannya, bukan pada kalkulator skor risiko dasar. Usulan berikut adalah gagasan penulis berdasarkan temuan di atas, diurutkan dari yang paling disarankan:

1. **Pemeriksa keputusan prioritas.** Tool menunjukkan pasangan penilaian yang paling bertentangan, membandingkan hasil eigenvector dan rata-rata geometrik, lalu menguji apakah peringkat berubah bila satu penilaian digeser.
2. **Konsensus tim.** QA, developer, dan product owner mengisi matriks masing-masing. Tool menggabungkannya dengan rata-rata geometrik dan menyorot kriteria yang paling diperdebatkan.
3. **Eksperimen prioritas regression test.** Script mengelompokkan test case, memakai PCM untuk mengurutkan kelompoknya, lalu membandingkan kecepatan menemukan defect dengan urutan berbasis coverage, mengikuti gagasan Yoo dkk.

Contoh di dokumen ini dapat menjadi data uji otomatis: matriks konsisten (CR 0,008) dan matriks melingkar (CR 1,15).

## Contoh penerapan: WMS di manufaktur

Dalam contoh ini, Integrasi ERP dan Picking diuji paling dulu dan paling dalam. Semua penilaian dan skor adalah data ilustrasi; modulnya mengacu pada [cakupan umum WMS](https://www.sap.com/resources/what-is-a-warehouse-management-system-wms).

### Langkah 1: bandingkan kriteria

QA, kepala gudang, dan developer mengisi 10 perbandingan untuk 5 kriteria:

| Kriteria | Akurasi stok | Operasi berhenti | Peluang gagal | Integrasi | Frekuensi | Bobot |
| --- | --- | --- | --- | --- | --- | --- |
| Akurasi stok | 1 | 2 | 3 | 3 | 5 | 40,8% |
| Operasi berhenti | 1/2 | 1 | 2 | 2 | 4 | 25,1% |
| Peluang gagal | 1/3 | 1/2 | 1 | 1 | 3 | 14,5% |
| Integrasi | 1/3 | 1/2 | 1 | 1 | 2 | 13,2% |
| Frekuensi pakai | 1/5 | 1/4 | 1/3 | 1/2 | 1 | 6,4% |

Hasilnya λ\_max = 5,044 dan CR = 0,010, sehingga penilaian dapat dipakai.

### Langkah 2: beri skor modul dan urutkan

Setiap modul diberi skor risiko 1–5 per kriteria, lalu dikalikan bobot:

| Modul | Stok | Berhenti | Gagal | Integrasi | Frekuensi | Skor berbobot | Rata-rata biasa |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Integrasi ERP | 5 | 4 | 5 | 5 | 4 | 4,69 | 4,60 |
| Picking | 5 | 5 | 4 | 3 | 5 | 4,59 | 4,40 |
| Penerimaan barang | 5 | 4 | 3 | 4 | 4 | 4,26 | 4,00 |
| Packing dan pengiriman | 4 | 5 | 3 | 4 | 5 | 4,17 | 4,20 |
| Stock opname | 5 | 2 | 3 | 3 | 2 | 3,50 | 3,00 |
| Putaway | 4 | 3 | 3 | 2 | 4 | 3,34 | 3,20 |
| Laporan | 1 | 1 | 2 | 2 | 2 | 1,34 | 1,60 |

Pembobotan mengubah keputusan di dua tempat. Penerimaan barang naik di atas Packing, dan Stock opname naik di atas Putaway, karena keduanya lebih berpengaruh pada akurasi stok.

### Langkah 3: ubah peringkat menjadi rencana uji

| Prioritas | Modul | Kedalaman uji | Contoh skenario |
| --- | --- | --- | --- |
| Tinggi (≥ 4,5) | Integrasi ERP, Picking | Otomatis di setiap build, termasuk skenario gagal | Pesan ERP terkirim dua kali tidak menggandakan stok; dua operator mengambil lot terakhir bersamaan |
| Sedang (3,5–4,49) | Penerimaan, Packing, Stock opname | Regression di setiap rilis | Barang diterima kurang dari PO; lot dalam status karantina tidak bisa dikirim; selisih opname butuh persetujuan |
| Rendah (< 3,5) | Putaway, Laporan | Smoke test dan uji saat modul berubah | Lokasi rak penuh ditolak; total laporan sama dengan stok sistem |

Ambang 4,5 dan 3,5 adalah pilihan contoh dan perlu disepakati tim. Stock opname berada tepat di batas (3,502), jadi perubahan kecil dapat memindahkannya.

### Langkah 4: uji ketahanan keputusan

- **Sensitivitas:** setiap penilaian digeser satu tingkat ke atas dan ke bawah, total 20 percobaan. Urutan modul tidak berubah sama sekali. Namun, di 9 percobaan Stock opname turun dari prioritas Sedang ke Rendah, sehingga kedalaman ujinya ikut berubah.
- **Skor modul:** setiap skor digeser satu angka, total 58 percobaan. Urutan berbalik di 18 percobaan, jadi hasilnya lebih peka terhadap skor modul daripada terhadap bobot.
- **Salah input:** bila “Akurasi stok vs Frekuensi” terbalik dari 5 menjadi 1/5, CR melonjak ke 0,48. Tool dapat menunjuk sel itu sebagai yang paling menyimpang dan meminta tim meninjaunya.

### Bentuk tool

Alurnya: isi perbandingan, periksa CR, beri skor modul, lihat peringkat dan sensitivitasnya, lalu ekspor rencana uji. Semua perhitungannya ringan dan dapat berjalan di browser tanpa server. Skor peluang gagal sebaiknya diambil dari riwayat defect, bukan perkiraan.

## Kombinasi yang disarankan: PCM + FMEA + pairwise testing

Ketiganya saling mengisi: PCM menentukan bobot, FMEA menemukan dan menilai risiko, lalu pairwise testing menyusun test case untuk risiko teratas. Merangkai ketiganya adalah gagasan penulis; yang didukung studi adalah tiap bagiannya.

1. **FMEA (Failure Mode and Effects Analysis)** mendaftar cara modul bisa gagal, lalu memberi skor 1–10 untuk Severity (S), Occurrence (O), dan Detection (D). Skor D tinggi berarti sulit terdeteksi.
2. **PCM** membobot S, O, dan D. FMEA klasik memakai RPN = S × O × D, yang [menganggap ketiganya sama penting](https://www.mdpi.com/1999-4893/17/12/585).
3. **Pairwise testing** memilih kombinasi uji yang mencakup semua pasangan nilai parameter. Menurut [NIST](https://csrc.nist.gov/projects/automated-combinatorial-testing-for-software/combinatorial-methods-in-testing/interactions-involved-in-software-failures), sebagian besar kegagalan dipicu oleh satu atau dua parameter.

### Contoh pada WMS

Penilaian ilustrasi S : O = 3, S : D = 2, dan D : O = 2 menghasilkan bobot S 54,0%, O 16,3%, dan D 29,7% (CR sekitar 0,01).

| Cara gagal | S | O | D | RPN | Peringkat RPN | Skor berbobot PCM | Peringkat PCM |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Pesan ERP diproses dua kali | 9 | 4 | 7 | 252 | 1 | 7,59 | 1 |
| Lot karantina ikut terkirim | 10 | 2 | 6 | 120 | 5 | 7,50 | 2 |
| Dua operator mengambil lot yang sama | 8 | 5 | 6 | 240 | 2 | 6,92 | 3 |
| Label salah cetak | 4 | 8 | 4 | 128 | 3 | 4,65 | 4 |
| Laporan terlambat | 3 | 7 | 6 | 126 | 4 | 4,54 | 5 |

Lot karantina yang ikut terkirim berada di posisi terakhir menurut RPN, padahal dampaknya paling parah. Dengan bobot PCM, risikonya naik ke posisi kedua.

Untuk menguji Picking, ada lima parameter: metode (3 nilai), aturan lot (3), status stok (3), jaringan (3), dan jumlah operator (2). Semua kombinasinya 162, sedangkan pairwise cukup 11 test case untuk mencakup seluruh 78 pasangan nilai. Risiko kritis tetap perlu skenario khusus atau cakupan 3 parameter, karena pairwise tidak menjamin kegagalan yang dipicu tiga parameter atau lebih.

### Pasangan lain

| Kombinasi | Pakai bila | Catatan |
| --- | --- | --- |
| PCM + TOPSIS | Banyak test case harus diurutkan berdasarkan biaya, coverage, dan risiko | [Studi 2024](https://research.birmingham.ac.uk/en/publications/optimizing-regression-testing-with-ahp-topsis-metric-system-for-e/) melaporkan beban regression testing berkurang |
| PCM + rata-rata geometrik kelompok | Beberapa pihak harus sepakat soal prioritas | Mudah ditambahkan pada kombinasi utama |
| PCM + riwayat defect | Data bug sudah cukup banyak | Skor O dan D diambil dari data, bukan perkiraan |

Bila prosesnya harus sesederhana mungkin, PCM bisa jadi berlebihan. [Anes dan Abreu](https://www.mdpi.com/1999-4893/17/12/585) memilih pembobotan berbasis urutan (ROC) karena menilai AHP menambah kerumitan tanpa perbaikan yang sepadan.

## Versi lebih kuat: siklus risiko yang belajar dari hasil uji

PCM + FMEA + pairwise testing berhenti setelah test case dibuat. Tiga tambahan membuatnya menjadi siklus: kekuatan uji mengikuti risiko, skor risiko belajar dari data, dan mutu uji dibuktikan. Rangkaian lengkap ini adalah gagasan penulis dan belum ditemukan studinya sebagai satu kesatuan.

| Tambahan | Kelemahan yang ditutup | Dukungan studi |
| --- | --- | --- |
| Variable-strength testing | Pairwise menguji semua parameter dengan kedalaman sama | [Cohen](https://www.site.uottawa.ca/~lucia/CA06/TalkCohen.pdf): bagian yang kegagalannya lebih mahal atau saling terkait layak diuji lebih kuat |
| Pembaruan Bayesian | Skor peluang gagal hanya perkiraan | [Mirarab dan Tahvildari, 2007](https://link.springer.com/doi/10.1007/978-3-540-71289-3_22): prioritas berbasis Bayesian Network mempercepat penemuan defect bila data defect cukup |
| Mutation testing | Tidak ada bukti bahwa test case mampu menangkap bug | [Just dkk., 2014](https://homes.cs.washington.edu/~mernst/pubs/mutation-effectiveness-fse2014-abstract.html): deteksi mutant berkorelasi dengan deteksi bug nyata, pada 357 bug dari 5 aplikasi |

Alurnya berulang di setiap rilis:

1. FMEA mendaftar risiko dan PCM membobotnya.
2. Risiko teratas menentukan parameter mana yang diuji sampai kombinasi tiga.
3. Mutation testing menyisipkan bug buatan dan mengukur berapa yang tertangkap.
4. Hasil uji memperbarui skor peluang gagal, lalu peringkat dihitung ulang.

### Bukti pada contoh WMS

Risiko yang dicari: lot karantina diambil saat jaringan putus oleh dua operator bersamaan. Bug ini hanya muncul bila ketiga kondisi terjadi sekaligus.

| Strategi | Test case | Kombinasi status stok × jaringan × operator tercakup | Menangkap bug ini |
| --- | --- | --- | --- |
| Pairwise biasa | 11 | 11 dari 18 | Tidak |
| Variable-strength | 18 | 18 dari 18 | Ya |
| Semua kombinasi tiga parameter | 33 | 18 dari 18 | Ya |
| Semua kombinasi | 162 | 18 dari 18 | Ya |

Rangkaian pairwise lain dengan ukuran serupa bisa saja menangkapnya karena kebetulan, tetapi tidak menjaminnya.

Pembaruan Bayesian juga mengubah peringkat. Misalkan skor O awal dianggap setara 10 kali uji, lalu datang hasil ilustrasi 30 kali uji:

| Risiko | O awal | Gagal dari 30 uji | O baru | Skor awal | Skor baru |
| --- | --- | --- | --- | --- | --- |
| Lot karantina ikut terkirim | 2 | 4 | 1,50 | 7,50 | 7,42 |
| Pesan ERP diproses dua kali | 4 | 1 | 1,25 | 7,59 | 7,14 |
| Dua operator mengambil lot yang sama | 5 | 9 | 3,50 | 6,92 | 6,67 |

Lot karantina naik ke posisi pertama karena integrasi ERP ternyata lebih stabil daripada perkiraan. Rumusnya: O baru = 10 × (O awal + jumlah gagal) / (10 + jumlah uji).

Rumus ini membaca O sebagai peluang gagal (O = 4 berarti 40%), dan hasilnya bisa turun di bawah 1. Tool membatasinya di skala 1–10. Tingkat gagal saat uji juga belum tentu sama dengan di produksi, jadi pakai hasilnya untuk mengurutkan risiko, bukan sebagai peluang sebenarnya.

### Batasnya

Versi ini butuh riwayat hasil uji dan akses ke kode untuk mutation testing. Tanpa keduanya, PCM + FMEA + variable-strength testing sudah menjadi peningkatan terbesar dengan usaha terkecil.

## Sumber

- [R. W. Saaty, The Analytic Hierarchy Process: What It Is and How It Is Used, 1987](https://is.muni.cz/el/sci/jaro2020/Z8113/um/saatyAHP.pdf?lang=cs)
- [T. L. Saaty, Hard Mathematics Applied to Soft Decisions](https://www2.math.upenn.edu/~kazdan/210/LectureNotes/Saaty/Monthm1-JLK.pdf)
- [Bana e Costa dan Vansnick, A critical analysis of the eigenvalue method used to derive priorities in AHP](https://www2.math.upenn.edu/~kazdan/210/LectureNotes/Saaty/Saaty-Bana..pdf)
- [Mazurek dan Calvo, On Intensity of Preference Rank Reversal in the AHP](https://arxiv.org/html/2512.11622v1)
- [Asadabadi, Chang, dan Saberi, Are MCDM methods useful?, 2019](https://opus.lib.uts.edu.au/bitstream/10453/135592/1/23311916.2019.1623153.pdf)
- [Yoo dkk., Clustering Test Cases to Achieve Effective & Scalable Prioritisation, 2009](https://coinse.github.io/publications/pdfs/Yoo2009cr.pdf)
- [Tahvili dkk., Multi-Criteria Test Case Prioritization Using Fuzzy AHP, 2015](https://www.es.mdh.se/pdf_publications/4014.pdf)
- [Karlsson, Olsson, dan Ryan, Improved Practical Support for Large-scale Requirements Prioritising, 1997](https://www.engr.uvic.ca/~seng321/lectures/L12-13-PracticalSupport-REJ97.pdf)
- [SAP, What is a warehouse management system (WMS)?](https://www.sap.com/resources/what-is-a-warehouse-management-system-wms)
- [Anes dan Abreu, A Hybrid FMEA-ROC-CoCoSo Approach, 2024](https://www.mdpi.com/1999-4893/17/12/585)
- [NIST, Interactions Involved in Software Failures](https://csrc.nist.gov/projects/automated-combinatorial-testing-for-software/combinatorial-methods-in-testing/interactions-involved-in-software-failures)
- [Optimizing regression testing with AHP-TOPSIS metric system, 2024 (abstrak)](https://research.birmingham.ac.uk/en/publications/optimizing-regression-testing-with-ahp-topsis-metric-system-for-e/)
- [M. Cohen, Variable Strength Covering Arrays: Applications and Challenges](https://www.site.uottawa.ca/~lucia/CA06/TalkCohen.pdf)
- [Mirarab dan Tahvildari, A Prioritization Approach for Software Test Cases Based on Bayesian Networks, 2007 (abstrak)](https://link.springer.com/doi/10.1007/978-3-540-71289-3_22)
- [Just dkk., Are mutants a valid substitute for real faults in software testing?, 2014 (abstrak)](https://homes.cs.washington.edu/~mernst/pubs/mutation-effectiveness-fse2014-abstract.html)
