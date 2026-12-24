// Preset Jabatan Standar KEOS YVS Computer
export const JOB_PRESETS = [
    {
        id: "teknisi_software",
        label: "Teknisi Software & OS",
        icon: "Laptop",
        departemen: "Teknisi",
        tipe_kerja: "Full Time",
        lokasi: "Workshop Utama",
        gaji_min: 2500000,
        gaji_max: 3800000,
        deskripsi: `• Melakukan instalasi clean OS (Windows 10/11, Linux, macOS) dengan partisi GPT/MBR yang rapi.
• Melakukan backup data pelanggan secara aman dan terverifikasi sebelum tindakan instalasi.
• Mengatasi crash software, bluescreen (BSOD), driver conflict, serta infeksi malware/virus.
• Melakukan optimasi startup, debloating, dan setting performa laptop/PC kerja & gaming.
• Wajib menjalankan Standar 8-Point Quality Control (QC) YVS Computer sebelum unit diserahkan.`,
        kualifikasi: `• Pendidikan minimal SMK TKJ / Rekayasa Perangkat Lunak / Otodidak Berpengalaman.
• Memiliki troubleshooting mindset yang logis dan teliti (bukan sekadar coba-coba).
• Menjunjung tinggi integritas kerahasiaan data pribadi pelanggan (Zero Data Breach).
• Mampu bekerja sesuai SOP kerja dan ramah berkoordinasi dengan frontliner & customer.
• Nilai tambah jika memahami flashing BIOS dan konfigurasi software mikrokontroler.`,
    },
    {
        id: "teknisi_hardware",
        label: "Teknisi Hardware & Motherboard",
        icon: "Cpu",
        departemen: "Teknisi",
        tipe_kerja: "Full Time",
        lokasi: "Workshop Utama",
        gaji_min: 3000000,
        gaji_max: 5000000,
        deskripsi: `• Melakukan diagnosa motherboard level komponen (short circuit, VCore, 3V/5V power rail, IC charging).
• Membaca dan menganalisis skematik & boardview laptop/PC desktop.
• Melakukan penyolderan mikro (micro-soldering), reballing chipset, penggantian port I/O, USB-C, dan socket.
• Melakukan deep cleaning sistem pendingin & repasting pasta thermal dengan takaran dan teknik presisi.
• Memperbaiki kerusakan engsel casing laptop patah dengan metode penguatan baut tanam rapi.`,
        kualifikasi: `• Pendidikan minimal SMK Elektronika / Otodidak dengan jam terbang servis motherboard minimal 1 tahun.
• Terampil menggunakan multitester digital, power supply DC variabel, solder station, dan hot air blower.
• Memahami prinsip proteksi muatan elektrostatik (ESD) dan keselamatan kerja bengkel komputer.
• Teliti, sabar, rapi dalam penataan baut & komponen kecil milik pelanggan.
• Memiliki kemauan belajar tinggi pada teknologi motherboard laptop seri terbaru.`,
    },
    {
        id: "frontdesk_cs",
        label: "Frontdesk & Service Advisor (CS)",
        icon: "Headphones",
        departemen: "Frontliner",
        tipe_kerja: "Full Time",
        lokasi: "Workshop Utama",
        gaji_min: 2300000,
        gaji_max: 3500000,
        deskripsi: `• Menyambut pelanggan datang dengan standar 3S (Senyum, Salam, Sapa) dan profesional.
• Mendengarkan keluhan kerusakan pelanggan secara aktif (Active Listening) dan memetakan cacat fisik di Defect Map.
• Menerbitkan bukti tanda terima servis resmi (BPBS) dan menjelaskan estimasi waktu & biaya diagnosa secara transparan.
• Memberikan update progres pengerjaan servis kepada pelanggan melalui WhatsApp CRM YVS Computer.
• Melayani serah terima unit selesai, mengarahkan tanda tangan digital, dan memproses kasir/invoice.`,
        kualifikasi: `• Pria / Wanita, usia maksimal 28 tahun.
• Berpenampilan rapi, bersih, dan mematuhi SOP Grooming perusahaan.
• Komunikasi ramah, empati tinggi, serta mampu menjelaskan bahasa teknis komputer secara sederhana kepada pelanggan awam.
• Jujur, teliti dalam pencatatan transaksi kas, dan terbiasa mengoperasikan komputer/web app.
• Pengalaman di bidang Customer Service, Kasir, atau Hospitality menjadi nilai tambah utama.`,
    },
    {
        id: "admin_operasional",
        label: "Admin Kasir & Stok Inventaris",
        icon: "Layers",
        departemen: "Operasional",
        tipe_kerja: "Full Time",
        lokasi: "Workshop Utama",
        gaji_min: 2200000,
        gaji_max: 3300000,
        deskripsi: `• Bertanggung jawab atas pencatatan stok sparepart masuk dan keluar di workshop (metode FIFO).
• Melakukan stock opname berkala dan mengontrol batas minimum pemesanan ulang (Reorder Point).
• Mengelola klaim retur suku cadang cacat ke distributor (Supplier RMA Management).
• Mencatat pembukuan kas harian, rekonsiliasi pembayaran QRIS/Transfer, dan pelaporan keuangan berkala.
• Menjaga ketersediaan perlengkapan administrasi dan nota workshop.`,
        kualifikasi: `• Pendidikan minimal SMK Akuntansi / Administrasi Perkantoran / SMA / D3.
• Teliti terhadap angka, rapi dalam pengarsipan nota dan faktur belanja toko.
• Menguasai pengoperasian dasar Microsoft Excel / Google Sheets dan aplikasi kasir POS.
• Disiplin, berintegritas tinggi, dan tidak mudah ceroboh dalam penghitungan uang kas.`,
    },
    {
        id: "magang_junior",
        label: "Teknisi Magang / Junior Apprentice",
        icon: "Sparkles",
        departemen: "Teknisi",
        tipe_kerja: "Magang",
        lokasi: "Workshop Utama",
        gaji_min: 1000000,
        gaji_max: 1800000,
        deskripsi: `• Mengikuti program pelatihan intensif Standar Operasional KEOS (Grooming, QC 8 Titik, K3 ESD).
• Mendampingi teknisi senior dalam proses bongkar-pasang laptop dan PC desktop.
• Membantu proses deep cleaning fan, casing, keyboard, dan penggantian pasta thermal.
• Membantu proses instalasi sistem operasi dan pengujian perangkat pasca servis.`,
        kualifikasi: `• Terbuka untuk siswa/mahasiswa aktif SMK TKJ / Elektronika atau Fresh Graduate yang ingin belajar serius.
• Memiliki antusiasme tinggi terhadap dunia hardware & komputer.
• Rajin, jujur, mau dibimbing, dan memiliki rasa ingin tahu yang besar.
• Uang saku bulanan + sertifikat magang resmi + kesempatan diangkat menjadi staf tetap.`,
    }
];

// Generate copy-ready text formatted for WhatsApp, Glints, Jobstreet, or Social Media
export function formatJobSalary(min, max) {
    const formatCurrency = (value) => new Intl.NumberFormat("id-ID", {
        style: "currency", currency: "IDR", maximumFractionDigits: 0
    }).format(value);

    if (min > 0 && max > min) return `${formatCurrency(min)} – ${formatCurrency(max)}`;
    if (min > 0 && max === min) return formatCurrency(min);
    if (min > 0) return `Mulai ${formatCurrency(min)}`;
    if (max > 0) return `Hingga ${formatCurrency(max)}`;
    return "";
}

export function recruitmentContact(value) {
    const digits = String(value || "").replace(/\D/g, "");
    // This placeholder was previously saved by the job editor as if it were a real contact.
    if (!digits || ["081234567890", "6281234567890", "81234567890"].includes(digits)) return "";
    const international = digits.startsWith("0") ? `62${digits.slice(1)}` : digits.startsWith("8") ? `62${digits}` : digits;
    return /^\d{8,15}$/.test(international) ? international : "";
}

export function generateBroadcastText(job, applicationUrl = "") {
    const salary = formatJobSalary(job.gaji_min, job.gaji_max);
    const contact = recruitmentContact(job.nomor_kontak);
    const whatsappMessage = encodeURIComponent(`Halo, saya ingin melamar posisi ${job.judul_posisi}.`);
    const sections = [
        `*LOWONGAN KERJA: ${job.judul_posisi.toUpperCase()}*
• Perusahaan: KomputerAwet / Yangversa Computer
• Lokasi: ${job.lokasi || "Workshop Utama"} (${job.tipe_kerja || "Full Time"})
• Departemen: ${job.departemen || "Teknisi"}${salary ? `
• Gaji: ${salary} / bulan` : ""}`,
        job.deskripsi && `*TANGGUNG JAWAB*
${job.deskripsi}`,
        job.kualifikasi && `*KUALIFIKASI*
${job.kualifikasi}`,
        (applicationUrl || contact) && [
            "*CARA MELAMAR*",
            applicationUrl && `Formulir lamaran: ${applicationUrl}`,
            contact && `WhatsApp rekrutmen: https://wa.me/${contact}?text=${whatsappMessage}`
        ].filter(Boolean).join("\n")
    ];
    return sections.filter(Boolean).join("\n\n");
}

// Master Sumber / Saluran Rekrutmen Pelamar
export const RECRUITMENT_SOURCES = [
    { id: "Google Form", label: "Google Form (KomputerAwet)", short: "Google Form", color: "bg-violet-50 text-violet-700 border-violet-200" },
    { id: "Walk-in", label: "Walk-in / Datang Langsung", short: "Walk-in", color: "bg-amber-50 text-amber-700 border-amber-200" },
    { id: "Instagram", label: "Instagram (@komputerawet)", short: "Instagram", color: "bg-pink-50 text-pink-700 border-pink-200" },
    { id: "Facebook", label: "Facebook", short: "Facebook", color: "bg-blue-50 text-blue-700 border-blue-200" },
    { id: "JobStreet", label: "JobStreet", short: "JobStreet", color: "bg-blue-50 text-blue-700 border-blue-200" },
    { id: "LinkedIn", label: "LinkedIn", short: "LinkedIn", color: "bg-sky-50 text-sky-700 border-sky-200" },
    { id: "Glints", label: "Glints", short: "Glints", color: "bg-rose-50 text-rose-700 border-rose-200" },
    { id: "KitaLulus", label: "KitaLulus", short: "KitaLulus", color: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    { id: "WhatsApp", label: "WhatsApp / Chat CS", short: "WhatsApp", color: "bg-teal-50 text-teal-700 border-teal-200" },
    { id: "Sekolah", label: "Sekolah / BKK SMK", short: "Sekolah", color: "bg-cyan-50 text-cyan-700 border-cyan-200" },
    { id: "Rekomendasi", label: "Rekomendasi / Referral", short: "Referral", color: "bg-purple-50 text-purple-700 border-purple-200" },
    { id: "Website", label: "Website Resmi", short: "Website", color: "bg-indigo-50 text-indigo-700 border-indigo-200" },
    { id: "Lainnya", label: "Lainnya / Sumber Lain", short: "Lainnya", color: "bg-slate-100 text-slate-700 border-slate-200" },
];

export const RECOMMENDATION_STYLES = {
    "Sangat Direkomendasikan": "bg-emerald-100 text-emerald-800 border-emerald-300",
    "Direkomendasikan": "bg-blue-50 text-blue-700 border-blue-200",
    "Ditahan": "bg-amber-50 text-amber-800 border-amber-200",
    "Tidak Direkomendasikan": "bg-rose-50 text-rose-700 border-rose-200",
};

export function computeWeightedScorePreview({
    skor_penyaringan = 0,
    skor_wawancara = 0,
    skor_logika = 0,
    skor_teknis = 0,
    skor_praktik = 0,
    status_referensi = "Menunggu",
    status_uji_coba = "Menunggu",
}) {
    const p = Math.max(0, Math.min(100, Number(skor_penyaringan) || 0));
    const w = Math.max(0, Math.min(100, Number(skor_wawancara) || 0));
    const l = Math.max(0, Math.min(100, Number(skor_logika) || 0));
    const t = Math.max(0, Math.min(100, Number(skor_teknis) || 0));
    const pr = Math.max(0, Math.min(100, Number(skor_praktik) || 0));
    const nilai_akhir = Math.round((p * 0.1 + w * 0.2 + l * 0.15 + t * 0.2 + pr * 0.35) * 10) / 10;

    const failed = [];
    const pending = [];
    const hasAny = p > 0 || w > 0 || l > 0 || t > 0 || pr > 0;
    const allScored = p > 0 && w > 0 && l > 0 && t > 0 && pr > 0;

    if (l > 0 && l < 60) failed.push(`Logika ${l} < min 60`);
    else if (l === 0) pending.push("Logika belum dinilai");
    if (t > 0 && t < 60) failed.push(`Teknis ${t} < min 60`);
    else if (t === 0) pending.push("Teknis belum dinilai");
    if (pr > 0 && pr < 70) failed.push(`Praktik ${pr} < min 70`);
    else if (pr === 0) pending.push("Praktik belum dinilai");
    if (p === 0) pending.push("Penyaringan belum dinilai");
    if (w === 0) pending.push("Wawancara belum dinilai");

    if (status_referensi === "Bermasalah") failed.push("Referensi bermasalah");
    else if (status_referensi !== "Terverifikasi") pending.push(`Referensi: ${status_referensi}`);
    if (status_uji_coba === "Tidak Lulus") failed.push("Uji coba tidak lulus");
    else if (status_uji_coba !== "Lulus") pending.push(`Uji coba: ${status_uji_coba}`);
    if (allScored && nilai_akhir < 70) failed.push(`Nilai Akhir ${nilai_akhir} < min 70`);

    let rekomendasi = "Ditahan";
    if (failed.length > 0) rekomendasi = "Tidak Direkomendasikan";
    else if (!hasAny || pending.length > 0) rekomendasi = "Ditahan";
    else if (nilai_akhir >= 85) rekomendasi = "Sangat Direkomendasikan";
    else if (nilai_akhir >= 70) rekomendasi = "Direkomendasikan";
    else rekomendasi = "Tidak Direkomendasikan";

    return { nilai_akhir, rekomendasi, failed, pending };
}

