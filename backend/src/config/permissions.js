/**
 * Code-owned permission catalogue. Super Admins compose roles from these
 * capabilities; they cannot create typo-prone permission strings in the UI.
 */
const PERMISSIONS = [
    ["dashboard.view", "dashboard", "view", "Melihat dashboard"],
    ["dashboard.report", "dashboard", "report", "Melihat dashboard bisnis dan laporan"],
    ["customers.view", "customers", "view", "Melihat pelanggan"],
    ["customers.manage", "customers", "manage", "Mengelola pelanggan"],
    ["devices.view", "devices", "view", "Melihat perangkat"],
    ["devices.manage", "devices", "manage", "Mengelola perangkat"],
    ["tickets.view", "tickets", "view", "Melihat tiket servis"],
    ["tickets.view_all", "tickets", "view_all", "Melihat semua tiket servis"],
    ["tickets.intake", "tickets", "intake", "Membuat dan mengubah intake tiket"],
    ["tickets.assign", "tickets", "assign", "Menetapkan / membagi tiket ke teknisi"],
    ["tickets.claim", "tickets", "claim", "Mengambil tiket dari antrean (claim mandiri)"],
    ["tickets.diagnosis", "tickets", "diagnosis", "Melakukan diagnosis tiket"],
    ["tickets.repair", "tickets", "repair", "Mencatat pengerjaan servis"],
    ["tickets.qc", "tickets", "qc", "Menyelesaikan QC tiket"],
    ["tickets.approval", "tickets", "approval", "Mengelola persetujuan pelanggan"],
    ["tickets.handover", "tickets", "handover", "Menyerahkan perangkat"],
    ["tickets.cancel", "tickets", "cancel", "Membatalkan atau memulihkan tiket"],
    ["inventory.view", "inventory", "view", "Melihat daftar & stok sparepart"],
    ["inventory.manage", "inventory", "manage", "Mengelola master sparepart & restock"],
    ["inventory.use", "inventory", "use", "Menggunakan sparepart pada tiket"],
    ["invoices.view", "invoices", "view", "Melihat invoice"],
    ["invoices.manage", "invoices", "manage", "Membuat dan mengubah invoice"],
    ["invoices.report", "invoices", "report", "Melihat laporan invoice"],
    ["suppliers.view", "suppliers", "view", "Melihat supplier dan RMA"],
    ["suppliers.manage", "suppliers", "manage", "Mengelola supplier dan RMA"],
    ["loaners.view", "loaners", "view", "Melihat perangkat pinjaman"],
    ["loaners.manage", "loaners", "manage", "Mengelola perangkat pinjaman"],
    ["sop.view", "sop", "view", "Melihat dokumen SOP operasional"],
    ["sop.manage", "sop", "manage", "Membuat, mengubah, dan menghapus dokumen SOP"],
    ["wiki.view", "wiki", "view", "Melihat pustaka Repair Wiki"],
    ["wiki.contribute", "wiki", "contribute", "Mengusulkan draft artikel Repair Wiki untuk ditinjau"],
    ["wiki.manage", "wiki", "manage", "Mengelola dan menyetujui pustaka Repair Wiki"],
    ["attendance.self", "attendance", "self", "Absen, cek kehadiran & riwayat pribadi"],
    ["attendance.exempt", "attendance", "exempt", "Dikecualikan dari kewajiban presensi"],
    ["attendance.review", "attendance", "review", "Meninjau presensi & pengajuan cuti semua staf"],
    ["attendance.adjust", "attendance", "adjust", "Mengoreksi data presensi staf"],
    ["attendance.policy", "attendance", "policy", "Mengubah kebijakan presensi"],
    ["recruitment.view", "recruitment", "view", "Melihat rekrutmen"],
    ["recruitment.manage", "recruitment", "manage", "Mengelola rekrutmen"],
    ["audit.view", "audit", "view", "Melihat audit log"],
    ["crm.view", "crm", "view", "Melihat CRM dan retensi"],
    ["marketing.view", "marketing", "view", "Melihat promosi, kampanye, dan daftar outreach"],
    ["marketing.manage", "marketing", "manage", "Membuat dan mengelola promosi serta catatan kampanye"],
    ["marketing.report", "marketing", "report", "Melihat laporan performa dan hasil promosi"],
    ["users.view", "users", "view", "Melihat pengguna"],
    ["users.manage", "users", "manage", "Mengelola pengguna"],
    ["roles.manage", "roles", "manage", "Mengelola peran dan hak akses"],
    ["system.database", "system", "database", "Melihat statistik dan mengekspor database"],
    ["system.database_maintain", "system", "database_maintain", "Menormalisasi data dan membersihkan log lama"],
    ["system.settings", "system", "settings", "Mengubah pengaturan sistem"],
];

const TEKNISI_BASE_PERMISSIONS = [
    "dashboard.view", "customers.view", "devices.view", "tickets.view", "tickets.claim",
    "tickets.diagnosis", "tickets.repair", "tickets.qc", "inventory.view", "inventory.use",
    "sop.view", "wiki.view", "wiki.contribute", "attendance.self", "loaners.view"
];

const FRONTMAN_BASE_PERMISSIONS = [
    "dashboard.view", "customers.view", "customers.manage", "devices.view", "devices.manage",
    "tickets.view", "tickets.view_all", "tickets.intake", "tickets.approval", "tickets.handover",
    "invoices.view", "invoices.manage", "loaners.view", "loaners.manage", "sop.view", "attendance.self"
];

// Reserved for Super Admin; never offered in the assignable role catalog.
const RESERVED_ROLE_PERMISSIONS = ["roles.manage", "users.view", "users.manage", "system.settings"];

const ADMIN_EXCLUDED_PERMISSIONS = new Set([
    ...RESERVED_ROLE_PERMISSIONS,
    "attendance.review",
    "attendance.adjust",
    "attendance.policy",
    "attendance.exempt",
    "recruitment.view",
    "recruitment.manage"
]);

const DEFAULT_ROLE_PERMISSIONS = {
    admin: PERMISSIONS.map(([code]) => code).filter(code => !ADMIN_EXCLUDED_PERMISSIONS.has(code)),
    pimpinan: ["dashboard.view", "dashboard.report", "customers.view", "devices.view", "tickets.view", "tickets.view_all", "inventory.view", "invoices.view", "invoices.report", "suppliers.view", "loaners.view", "sop.view", "wiki.view", "attendance.self", "attendance.exempt", "attendance.review", "recruitment.view", "audit.view", "crm.view", "marketing.view", "marketing.report", "users.view"],
    frontman: FRONTMAN_BASE_PERMISSIONS,
    teknisi: TEKNISI_BASE_PERMISSIONS,
    "kepala-teknisi": [
        ...new Set([
            ...TEKNISI_BASE_PERMISSIONS,
            "tickets.view_all", "tickets.assign",
            "sop.manage", "wiki.manage"
        ])
    ],
    "kepala-frontliner": [
        ...new Set([
            ...FRONTMAN_BASE_PERMISSIONS,
            "tickets.assign", "tickets.cancel", "invoices.report",
            "crm.view", "marketing.view", "marketing.manage",
            "sop.manage"
        ])
    ]
};

const DEFAULT_ROLE_METADATA = {
    admin: { name: "Admin", description: "Administrator operasional workshop (SOP, Wiki, inventaris, invoice) tanpa akses HRD presensi, rekrutmen, atau peran.", icon: "shield", is_system: true },
    pimpinan: { name: "Pimpinan", description: "Owner dan manajemen eksekutif untuk laporan, audit, dan pengawasan.", icon: "briefcase", is_system: true },
    frontman: { name: "Frontman", description: "Frontliner / CS untuk penerimaan unit, approval, kasir, dan serah terima.", icon: "headset", is_system: true },
    teknisi: { name: "Teknisi", description: "Teknisi lapangan untuk diagnosis, perbaikan, penggunaan part, dan QC.", icon: "wrench", is_system: true },
    "kepala-teknisi": { name: "Kepala Teknisi", description: "Koordinator teknisi untuk distribusi tiket, SOP, dan Repair Wiki (tanpa CRUD inventaris/customer).", icon: "wrench", is_system: false },
    "kepala-frontliner": { name: "Kepala Frontliner", description: "Koordinator CS/Frontliner dengan hak kelola SOP, distribusi tiket, CRM, dan promosi.", icon: "headset", is_system: false }
};

const VIEW_IMPLICATIONS = {
    dashboard: "dashboard.view",
    customers: "customers.view", devices: "devices.view", tickets: "tickets.view",
    inventory: "inventory.view", invoices: "invoices.view", suppliers: "suppliers.view",
    loaners: "loaners.view", sop: "sop.view", wiki: "wiki.view", recruitment: "recruitment.view",
    marketing: "marketing.view"
};
// Forms need read access to their linked records. These are derived grants,
// removed as soon as the corresponding action permission is revoked.
const FORM_DEPENDENCIES = {
    "devices.manage": ["customers.view"],
    "tickets.intake": ["customers.view", "devices.view"],
    "invoices.manage": ["tickets.view"],
    "suppliers.manage": ["inventory.view", "tickets.view"],
    "loaners.manage": ["tickets.view"],
    "system.database_maintain": ["system.database"]
};

function expandPermissions(codes = []) {
    const expanded = new Set(codes);
    for (const code of codes) {
        const module = typeof code === "string" ? code.split(".")[0] : "";
        if (VIEW_IMPLICATIONS[module]) expanded.add(VIEW_IMPLICATIONS[module]);
        for (const dependency of FORM_DEPENDENCIES[code] || []) expanded.add(dependency);
    }
    return [...expanded];
}

// High-impact capabilities that deserve an explicit review before granting.
const SENSITIVE_PERMISSIONS = {
    "tickets.cancel": "Membatalkan tiket dapat mengembalikan stok sparepart dan menghentikan proses servis.",
    "tickets.view_all": "Membuka seluruh antrean tiket termasuk data pelanggan milik teknisi lain.",
    "invoices.manage": "Mengubah nominal tagihan, diskon, dan pembayaran pelanggan.",
    "invoices.report": "Membuka laporan omzet dan keuangan toko.",
    "dashboard.report": "Membuka KPI bisnis dan pendapatan.",
    "inventory.manage": "Mengubah harga beli/jual dan stok sparepart (HPP).",
    "attendance.adjust": "Mengoreksi data presensi karyawan.",
    "attendance.policy": "Mengubah aturan jam kerja dan geofence presensi.",
    "attendance.exempt": "Membebaskan pengguna dari kewajiban presensi.",
    "audit.view": "Membuka log audit seluruh aktivitas staf.",
    "marketing.manage": "Membuat promo diskon yang langsung memengaruhi invoice.",
    "system.database": "Mengekspor seluruh database (data pribadi pelanggan).",
    "system.database_maintain": "Menormalisasi data massal dan menghapus log lama."
};

// Templates beyond the seeded roles, offered only as editor starting points.
const EXTRA_ROLE_TEMPLATES = {
    logistik: {
        name: "Staf Logistik / Gudang",
        description: "Mengelola stok sparepart, restock, supplier, dan klaim RMA.",
        permissions: ["dashboard.view", "inventory.view", "inventory.manage", "inventory.use", "suppliers.view", "suppliers.manage", "tickets.view", "sop.view", "attendance.self"]
    },
    marketing: {
        name: "Staf Marketing / CRM",
        description: "Mengelola promosi, kampanye, dan follow-up retensi pelanggan.",
        permissions: ["dashboard.view", "customers.view", "crm.view", "marketing.view", "marketing.manage", "marketing.report", "sop.view", "attendance.self"]
    },
    hrd: {
        name: "HRD / Personalia",
        description: "Meninjau presensi, cuti, dan proses rekrutmen.",
        permissions: ["dashboard.view", "attendance.self", "attendance.review", "attendance.adjust", "recruitment.view", "recruitment.manage", "sop.view"]
    }
};

// Name keywords used only to suggest (never auto-apply) a template.
const TEMPLATE_KEYWORDS = {
    "kepala-teknisi": ["kepala teknisi", "lead teknisi", "koordinator teknisi", "supervisor teknisi", "senior teknisi", "head teknisi"],
    "kepala-frontliner": ["kepala frontliner", "kepala cs", "lead cs", "supervisor cs", "koordinator cs", "kepala frontman", "head cs"],
    teknisi: ["teknisi", "technician", "mekanik", "servis"],
    frontman: ["frontman", "frontliner", "front desk", "cs", "customer service", "kasir", "service advisor"],
    pimpinan: ["pimpinan", "owner", "manajer", "manager", "direktur", "gm"],
    admin: ["admin", "administrator", "operasional"],
    logistik: ["logistik", "gudang", "sparepart", "inventory", "purchasing"],
    marketing: ["marketing", "crm", "promosi", "sosmed"],
    hrd: ["hrd", "hr", "personalia", "rekrutmen"]
};

function assignableCodes() {
    const reserved = new Set(RESERVED_ROLE_PERMISSIONS);
    return new Set(PERMISSIONS.map(([code]) => code).filter(code => !reserved.has(code)));
}

/** Presets exposed to the role editor, filtered to assignable, known codes. */
function buildRolePresets() {
    const allowed = assignableCodes();
    const clean = codes => [...new Set(codes)].filter(code => allowed.has(code));
    const seeded = Object.entries(DEFAULT_ROLE_PERMISSIONS).map(([key, codes]) => ({
        key,
        name: DEFAULT_ROLE_METADATA[key]?.name || key,
        description: DEFAULT_ROLE_METADATA[key]?.description || "",
        source: "default",
        keywords: TEMPLATE_KEYWORDS[key] || [],
        permissions: clean(codes)
    }));
    const extras = Object.entries(EXTRA_ROLE_TEMPLATES).map(([key, template]) => ({
        key,
        name: template.name,
        description: template.description,
        source: "template",
        keywords: TEMPLATE_KEYWORDS[key] || [],
        permissions: clean(template.permissions)
    }));
    return [...seeded, ...extras];
}

module.exports = {
    PERMISSIONS,
    DEFAULT_ROLE_PERMISSIONS,
    DEFAULT_ROLE_METADATA,
    VIEW_IMPLICATIONS,
    FORM_DEPENDENCIES,
    RESERVED_ROLE_PERMISSIONS,
    SENSITIVE_PERMISSIONS,
    buildRolePresets,
    expandPermissions
};
