/**
 * Canonical technician skill tags and smart ticket-specialty recommendation helpers.
 * Specializations represent technical domains (Hardware, Software, Printer), kept separate
 * from RBAC permissions so technicians remain flexible across hybrid repairs.
 */

const TECHNICIAN_SPECIALTIES = [
    {
        key: "Hardware",
        label: "Hardware",
        description: "Laptop, Desktop PC, motherboard, PSU, layar, engsel, komponen fisik"
    },
    {
        key: "Software",
        label: "Software",
        description: "Install OS, driver, troubleshooting aplikasi, virus, data recovery, BIOS"
    },
    {
        key: "Printer",
        label: "Printer",
        description: "Printer inkjet/laser, scanner, infus tinta, printhead, mekanik kertas"
    }
];

const SPECIALTY_ALIAS_MAP = {
    hardware: "Hardware",
    hw: "Hardware",
    laptop: "Hardware",
    pc: "Hardware",
    motherboard: "Hardware",
    software: "Software",
    sw: "Software",
    os: "Software",
    printer: "Printer",
    scanner: "Printer",
    peripheral: "Printer"
};

const CANONICAL_KEYS = TECHNICIAN_SPECIALTIES.map((item) => item.key);

/**
 * Normalize loose specialization inputs into a deduplicated canonical array.
 * Unknown items are dropped.
 */
function normalizeSpecialties(input) {
    if (!input) return [];
    let rawList = [];
    if (Array.isArray(input)) {
        rawList = input;
    } else if (typeof input === "string") {
        const trimmed = input.trim();
        if (!trimmed) return [];
        if (trimmed.startsWith("[")) {
            try {
                const parsed = JSON.parse(trimmed);
                rawList = Array.isArray(parsed) ? parsed : [trimmed];
            } catch {
                rawList = trimmed.split(",");
            }
        } else {
            rawList = trimmed.split(",");
        }
    } else {
        return [];
    }

    const found = new Set();
    for (const item of rawList) {
        if (typeof item !== "string") continue;
        const canonical = SPECIALTY_ALIAS_MAP[item.trim().toLowerCase()];
        if (canonical) found.add(canonical);
    }
    return CANONICAL_KEYS.filter((key) => found.has(key));
}

/**
 * Strictly parse & validate user-submitted specialization input.
 * Distinguishes valid empty array from unrecognized/malformed specialization strings.
 */
function parseSpecialtiesInput(input) {
    if (input === undefined) return { provided: false, value: undefined };
    if (input === null || input === "") return { provided: true, value: [] };
    if (!Array.isArray(input) && typeof input !== "string") {
        return { provided: true, error: "Spesialisasi harus berupa daftar keahlian yang valid" };
    }

    const rawItems = Array.isArray(input)
        ? input
        : input.trim().startsWith("[")
            ? (() => {
                try {
                    const parsed = JSON.parse(input);
                    return Array.isArray(parsed) ? parsed : null;
                } catch {
                    return null;
                }
            })()
            : input.split(",");

    if (!Array.isArray(rawItems)) {
        return { provided: true, error: "Format spesialisasi tidak valid" };
    }

    const invalid = [];
    const found = new Set();
    for (const item of rawItems) {
        const token = String(item || "").trim();
        if (!token) continue;
        const canonical = SPECIALTY_ALIAS_MAP[token.toLowerCase()];
        if (!canonical) invalid.push(token);
        else found.add(canonical);
    }

    if (invalid.length) {
        return {
            provided: true,
            error: `Spesialisasi tidak dikenal: ${invalid.join(", ")}. Pilih Hardware, Software, atau Printer.`
        };
    }

    return { provided: true, value: CANONICAL_KEYS.filter((key) => found.has(key)) };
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
    "tumpah", "ram", "ssd", "hdd", "harddisk", "port", "usb", "hdmi", "speaker", "engsel",
    "psu", "power supply", "vga", "gpu", "rakit", "dvr", "nvr", "cctv", "hdmi", "konsol", "stik"
];

/**
 * Infer recommended technician specialties from device type and complaint text.
 * Returns canonical specialty array (may contain multiple for hybrid issues).
 */
function inferRecommendedSpecialties({ jenis_perangkat, keluhan } = {}) {
    const device = String(jenis_perangkat || "").trim().toLowerCase();
    const text = ` ${String(keluhan || "").trim().toLowerCase()} `;
    const recommended = new Set();

    if (device.includes("printer") || device.includes("scanner") || PRINTER_KEYWORDS.some((kw) => text.includes(kw))) {
        recommended.add("Printer");
    }

    if (SOFTWARE_KEYWORDS.some((kw) => text.includes(kw))) {
        recommended.add("Software");
    }

    const isHardwareDevice = ["laptop", "desktop pc", "pc", "smartphone", "tablet", "penyimpanan", "aksesoris", "konsol", "console", "dvr", "nvr", "cctv"]
        .some((item) => device.includes(item));
    if (HARDWARE_KEYWORDS.some((kw) => text.includes(kw)) || (isHardwareDevice && !recommended.has("Software") && !recommended.has("Printer"))) {
        recommended.add("Hardware");
    }

    return CANONICAL_KEYS.filter((key) => recommended.has(key));
}

function hasMatchingSpecialty(userSpecialties, recommendedSpecialties) {
    const userSet = new Set(normalizeSpecialties(userSpecialties));
    const rec = normalizeSpecialties(recommendedSpecialties);
    if (!rec.length) return false;
    return rec.some((item) => userSet.has(item));
}

module.exports = {
    TECHNICIAN_SPECIALTIES,
    CANONICAL_KEYS,
    normalizeSpecialties,
    parseSpecialtiesInput,
    inferRecommendedSpecialties,
    hasMatchingSpecialty
};
