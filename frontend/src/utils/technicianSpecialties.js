export const TECHNICIAN_SPECIALTIES = [
    {
        key: "Hardware",
        label: "Hardware",
        description: "Laptop, Desktop PC, motherboard, PSU, layar, engsel",
        badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
    },
    {
        key: "Software",
        label: "Software",
        description: "Install OS, driver, troubleshooting aplikasi, recovery data",
        badgeClass: "bg-violet-50 text-violet-700 border-violet-200",
    },
    {
        key: "Printer",
        label: "Printer",
        description: "Printer inkjet/laser, scanner, infus, printhead, kertas",
        badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    },
];

const SPECIALTY_MAP = Object.fromEntries(TECHNICIAN_SPECIALTIES.map((item) => [item.key, item]));

export function getSpecialtyMeta(key) {
    return SPECIALTY_MAP[key] || {
        key,
        label: key,
        description: "",
        badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    };
}

export function normalizeSpecialties(input) {
    if (!input) return [];
    let list = [];
    if (Array.isArray(input)) list = input;
    else if (typeof input === "string") {
        const trimmed = input.trim();
        if (!trimmed) return [];
        if (trimmed.startsWith("[")) {
            try {
                const parsed = JSON.parse(trimmed);
                list = Array.isArray(parsed) ? parsed : [trimmed];
            } catch {
                list = trimmed.split(",");
            }
        } else {
            list = trimmed.split(",");
        }
    }
    const normalized = new Set();
    for (const raw of list) {
        const clean = String(raw || "").trim().toLowerCase();
        if (clean === "hardware" || clean === "hw") normalized.add("Hardware");
        if (clean === "software" || clean === "sw") normalized.add("Software");
        if (clean === "printer" || clean === "scanner") normalized.add("Printer");
    }
    return TECHNICIAN_SPECIALTIES.map((item) => item.key).filter((key) => normalized.has(key));
}

const PRINTER_KEYWORDS = [
    "printer", "scanner", "tinta", "cartridge", "nozzle", "printhead", "head buntu",
    "infus", "paper jam", "kertas macet", "toner", "epson", "canon", "brother", "cetak"
];
const SOFTWARE_KEYWORDS = [
    "install", "instal", "windows", "macos", "linux", "ubuntu", "os ", "sistem operasi",
    "bootloop", "blue screen", "bsod", "virus", "malware", "driver", "lemot", "lambat",
    "aplikasi", "office", "software", "bios", "firmware", "recovery data", "data recovery",
    "partisi", "format", "bitlocker", "login windows", "hang"
];
const HARDWARE_KEYWORDS = [
    "mati total", "matot", "layar", "lcd", "led", "engsel", "casing", "baterai", "battery",
    "charger", "adaptor", "keyboard", "touchpad", "fan", "kipas", "overheat", "panas",
    "pasta", "thermal", "motherboard", "mainboard", "ic ", "short", "konslet", "air",
    "tumpah", "ram", "ssd", "hdd", "harddisk", "port", "usb", "hdmi", "speaker",
    "psu", "power supply", "vga", "gpu", "rakit", "dvr", "nvr", "cctv", "konsol", "stik"
];

export function inferRecommendedSpecialties({ jenis_perangkat, keluhan } = {}) {
    const device = String(jenis_perangkat || "").trim().toLowerCase();
    const text = ` ${String(keluhan || "").trim().toLowerCase()} `;
    const matched = new Set();

    if (device.includes("printer") || device.includes("scanner") || PRINTER_KEYWORDS.some((kw) => text.includes(kw))) {
        matched.add("Printer");
    }
    if (SOFTWARE_KEYWORDS.some((kw) => text.includes(kw))) {
        matched.add("Software");
    }
    const isHardwareDevice = ["laptop", "desktop pc", "pc", "smartphone", "tablet", "penyimpanan", "aksesoris", "konsol", "console", "dvr", "nvr", "cctv"]
        .some((item) => device.includes(item));
    if (HARDWARE_KEYWORDS.some((kw) => text.includes(kw)) || (isHardwareDevice && !matched.has("Software") && !matched.has("Printer"))) {
        matched.add("Hardware");
    }

    return TECHNICIAN_SPECIALTIES.map((item) => item.key).filter((key) => matched.has(key));
}

export function sortTechniciansForTicket(teknisiList = [], ticketContext = {}) {
    const recommended = Array.isArray(ticketContext.recommended_specialties) && ticketContext.recommended_specialties.length
        ? normalizeSpecialties(ticketContext.recommended_specialties)
        : inferRecommendedSpecialties(ticketContext);

    const enriched = (Array.isArray(teknisiList) ? teknisiList : []).map((t) => {
        const specs = normalizeSpecialties(t.spesialisasi);
        const matchCount = recommended.filter((r) => specs.includes(r)).length;
        return {
            ...t,
            spesialisasi: specs,
            isRecommended: matchCount > 0,
            matchCount,
        };
    });

    enriched.sort((a, b) => {
        if (b.matchCount !== a.matchCount) return b.matchCount - a.matchCount;
        const loadA = Number(a.active_tickets_count ?? 0);
        const loadB = Number(b.active_tickets_count ?? 0);
        if (loadA !== loadB) return loadA - loadB;
        return String(a.nama || "").localeCompare(String(b.nama || ""), "id-ID");
    });

    return { recommended, sorted: enriched };
}

export function formatTechnicianOptionLabel(teknisi) {
    const specs = normalizeSpecialties(teknisi?.spesialisasi);
    const load = Number.isFinite(Number(teknisi?.active_tickets_count)) ? `${teknisi.active_tickets_count} aktif` : "";
    const meta = [specs.join("/"), load].filter(Boolean).join(" • ");
    const prefix = teknisi?.isRecommended ? "★ " : "";
    return meta ? `${prefix}${teknisi.nama} (${meta})` : `${prefix}${teknisi.nama}`;
}
