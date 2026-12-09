#!/usr/bin/env node
/**
 * Legacy Excel Stock Migration & Normalization Script
 *
 * Modes:
 *   1. Extract & normalize locally from migrationfromoldmethod/stock/*.xlsx:
 *      node backend/scripts/migrate-stock-legacy.js --export-json=migrationfromoldmethod/stock-normalized.json
 *
 *   2. Dry-run against DB (inside container or locally):
 *      node scripts/migrate-stock-legacy.js --json=/tmp/stock-normalized.json --dry-run
 *
 *   3. Apply to DB (optionally replacing dummy seed stock):
 *      node scripts/migrate-stock-legacy.js --json=/tmp/stock-normalized.json --apply --replace-dummy
 */

const fs = require("fs");
const path = require("path");

const USD_TO_IDR = 16000;
const MARKUP_RATE = 1.25; // +25% rounded to nearest Rp 1.000

const SHEET_METADATA = {
    "(A)ADAPTOR": { kategori: "Laptop", sub_kategori: "Adaptor" },
    "(B)BAG": { kategori: "Aksesoris", sub_kategori: "Tas & Softcase" },
    "(C)BATERAI": { kategori: "Laptop", sub_kategori: "Baterai" },
    "(D)BLUETOOTH": { kategori: "Aksesoris", sub_kategori: "Bluetooth" },
    "(E)CARD READER": { kategori: "Aksesoris", sub_kategori: "Card Reader" },
    "(F) CASING": { kategori: "Desktop", sub_kategori: "Casing" },
    "(G) CD&BOX CD": { kategori: "Aksesoris", sub_kategori: "CD & Box CD" },
    "(H) HARD DISKSSD": { kategori: "Laptop, Desktop", sub_kategori: "Harddisk & SSD" },
    "(J) FAN": { kategori: "Laptop, Desktop", sub_kategori: "Fan & Cooling" },
    "(K) FLASH DISK": { kategori: "Aksesoris", sub_kategori: "Flashdisk" },
    "(M) HEADPHONE": { kategori: "Aksesoris", sub_kategori: "Headphone & Headset" },
    "(N) MODEM & JARINGAN": { kategori: "Aksesoris", sub_kategori: "Modem & Jaringan" },
    "(O) JOYPAD": { kategori: "Aksesoris", sub_kategori: "Joypad & Gaming" },
    "(P) KABEL": { kategori: "Aksesoris", sub_kategori: "Kabel" },
    "(Q) KEYBOARD": { kategori: "Aksesoris", sub_kategori: "Keyboard" },
    "(R) KONVERTER": { kategori: "Aksesoris", sub_kategori: "Konverter & Adapter" },
    "(S) MEJA": { kategori: "Aksesoris", sub_kategori: "Meja & Stand" },
    "(T) MEMORY": { kategori: "Laptop, Desktop", sub_kategori: "Memory / RAM" },
    "(V) MONITOR": { kategori: "Desktop", sub_kategori: "Monitor" },
    "(W) MOTHERBOARD": { kategori: "Desktop", sub_kategori: "Motherboard" },
    "(X) MOUSE": { kategori: "Aksesoris", sub_kategori: "Mouse" },
    "(Y) MOUSEPAD": { kategori: "Aksesoris", sub_kategori: "Mousepad" },
    "(Z) NOTEBOOK": { kategori: "Laptop", sub_kategori: "Notebook & Unit" },
    "(AA) OPTICAL DRIVE": { kategori: "Laptop, Desktop", sub_kategori: "Optical Drive" },
    "(AB) PERDANA": { kategori: "Aksesoris", sub_kategori: "Kartu Perdana" },
    "(AD) PITA&TINTA": { kategori: "Printer", sub_kategori: "Tinta & Pita" },
    "(AE) POWERSUPPLY": { kategori: "Desktop", sub_kategori: "Power Supply" },
    "(AF)PRINTER&SCANNER": { kategori: "Printer", sub_kategori: "Printer & Scanner" },
    "(AG) PROCESSOR": { kategori: "Desktop", sub_kategori: "Processor" },
    "(AH) SPEAKER": { kategori: "Aksesoris", sub_kategori: "Speaker" },
    "(AI) STABILIZER": { kategori: "Umum", sub_kategori: "Stabilizer" },
    "(AJ) TONER": { kategori: "Printer", sub_kategori: "Toner" },
    "(AK) TV TUNER": { kategori: "Aksesoris", sub_kategori: "TV Tuner" },
    "(AL) UPS": { kategori: "Umum", sub_kategori: "UPS" },
    "(AM) USB HUB&USB CARD": { kategori: "Aksesoris", sub_kategori: "USB Hub & Card" },
    "(AN) KEYBOARD PROTECTOR": { kategori: "Aksesoris", sub_kategori: "Keyboard Protector" },
    "(AO) VGA": { kategori: "Desktop", sub_kategori: "VGA / GPU" },
    "(AP) ASSESORIS": { kategori: "Aksesoris", sub_kategori: "Aksesoris Lain" },
    "(AQ) WEBCAM": { kategori: "Aksesoris", sub_kategori: "Webcam" },
    "(AR) SOUNDCARD": { kategori: "Aksesoris", sub_kategori: "Soundcard" },
    "(AS) SOFTWARE": { kategori: "Umum", sub_kategori: "Software & Lisensi" },
    "(AU) PC BUILTUP": { kategori: "Desktop", sub_kategori: "PC Built-Up" },
    "(AV) SPAREPART": { kategori: "Laptop, Desktop", sub_kategori: "Sparepart Komponen" },
    "(AX)MULTIMEDIA RECORDER": { kategori: "Aksesoris", sub_kategori: "Multimedia" },
    "(AY) STEKER": { kategori: "Aksesoris", sub_kategori: "Steker & Kelistrikan" },
    "(AZ) PHONE&TABLET": { kategori: "Aksesoris", sub_kategori: "Phone & Tablet" },
    "(BA) CCTV": { kategori: "Umum", sub_kategori: "CCTV & Keamanan" },
    "(PP)PROJET PRINTER": { kategori: "Printer", sub_kategori: "Printer Sparepart" },
    "(PSP) PRINTER SPAREPART": { kategori: "Printer", sub_kategori: "Printer Sparepart" },
};

// Ordered brand matchers (more specific phrases first)
const BRAND_PATTERNS = [
    [/\b(western\s*digital|wd\s*(blue|green|black|red|purple|elements|my\s*passport)?)\b/i, "Western Digital"],
    [/\b(tp[\s-]?link|tplink)\b/i, "TP-Link"],
    [/\b(d[\s-]?link|dlink)\b/i, "D-Link"],
    [/\b(v[\s-]?gen|vgen)\b/i, "V-Gen"],
    [/\b(cooler\s*master)\b/i, "Cooler Master"],
    [/\b(fuji\s*xerox)\b/i, "Fuji Xerox"],
    [/\b(power\s*up|powerup)\b/i, "Power Up"],
    [/\b(digital\s*alliance)\b/i, "Digital Alliance"],
    [/\b(be\s*quiet!?)\b/i, "be quiet!"],
    [/\b(sk\s*hynix|hynix)\b/i, "SK Hynix"],
    [/\b(lite[\s-]?on|liteon)\b/i, "Lite-On"],
    [/\b(m[\s-]?tech|mtech)\b/i, "M-Tech"],
    [/\b(v[\s-]?tech|vtech)\b/i, "V-Tech"],
    [/\b(k[\s-]?one)\b/i, "K-One"],
    [/\b(cube\s*gaming)\b/i, "Cube Gaming"],
    [/\b(asus|rog|tuf)\b/i, "ASUS"],
    [/\b(acer|predator|nitro)\b/i, "Acer"],
    [/\b(lenovo|thinkpad|ideapad|legion|yoga)\b/i, "Lenovo"],
    [/\b(hewlett[\s-]?packard|compaq|\bhp\b)\b/i, "HP"],
    [/\b(dell|inspiron|latitude|vostro|alienware)\b/i, "Dell"],
    [/\b(toshiba|dynabook)\b/i, "Toshiba"],
    [/\b(apple|macbook|imac|iphone|ipad)\b/i, "Apple"],
    [/\b(samsung)\b/i, "Samsung"],
    [/\b(msi)\b/i, "MSI"],
    [/\b(gigabyte|aorus)\b/i, "Gigabyte"],
    [/\b(asrock)\b/i, "ASRock"],
    [/\b(biostar)\b/i, "Biostar"],
    [/\b(ecs)\b/i, "ECS"],
    [/\b(intel)\b/i, "Intel"],
    [/\b(amd|ryzen|athlon|radeon)\b/i, "AMD"],
    [/\b(nvidia|geforce)\b/i, "NVIDIA"],
    [/\b(zotac)\b/i, "ZOTAC"],
    [/\b(colorful)\b/i, "Colorful"],
    [/\b(galax)\b/i, "GALAX"],
    [/\b(inno3d)\b/i, "Inno3D"],
    [/\b(palit)\b/i, "Palit"],
    [/\b(sapphire)\b/i, "Sapphire"],
    [/\b(kingston)\b/i, "Kingston"],
    [/\b(corsair)\b/i, "Corsair"],
    [/\b(sandisk)\b/i, "SanDisk"],
    [/\b(seagate)\b/i, "Seagate"],
    [/\b(crucial)\b/i, "Crucial"],
    [/\b(adata)\b/i, "ADATA"],
    [/\b(teamgroup|team\s*elite|team\s*group)\b/i, "TeamGroup"],
    [/\b(lexar)\b/i, "Lexar"],
    [/\b(transcend)\b/i, "Transcend"],
    [/\b(patriot)\b/i, "Patriot"],
    [/\b(apacer)\b/i, "Apacer"],
    [/\b(kioxia)\b/i, "Kioxia"],
    [/\b(micron)\b/i, "Micron"],
    [/\b(klevv)\b/i, "KLEVV"],
    [/\b(netac)\b/i, "Netac"],
    [/\b(midasforce)\b/i, "Midasforce"],
    [/\b(canon)\b/i, "Canon"],
    [/\b(epson)\b/i, "Epson"],
    [/\b(brother)\b/i, "Brother"],
    [/\b(xerox)\b/i, "Xerox"],
    [/\b(blueprint)\b/i, "Blueprint"],
    [/\b(dataprint)\b/i, "DataPrint"],
    [/\b(logitech)\b/i, "Logitech"],
    [/\b(razer)\b/i, "Razer"],
    [/\b(steelseries)\b/i, "SteelSeries"],
    [/\b(fantech)\b/i, "Fantech"],
    [/\b(robot)\b/i, "Robot"],
    [/\b(rexus)\b/i, "Rexus"],
    [/\b(nyk)\b/i, "NYK"],
    [/\b(votre)\b/i, "Votre"],
    [/\b(alcatroz)\b/i, "Alcatroz"],
    [/\b(armaggeddon)\b/i, "Armaggeddon"],
    [/\b(sonicgear)\b/i, "SonicGear"],
    [/\b(powerlogic)\b/i, "Powerlogic"],
    [/\b(tenda)\b/i, "Tenda"],
    [/\b(mercusys)\b/i, "Mercusys"],
    [/\b(mikrotik)\b/i, "MikroTik"],
    [/\b(ubiquiti)\b/i, "Ubiquiti"],
    [/\b(cisco)\b/i, "Cisco"],
    [/\b(linksys)\b/i, "Linksys"],
    [/\b(huawei)\b/i, "Huawei"],
    [/\b(zte)\b/i, "ZTE"],
    [/\b(prolink)\b/i, "Prolink"],
    [/\b(ica)\b/i, "ICA"],
    [/\b(apc)\b/i, "APC"],
    [/\b(simbadda)\b/i, "Simbadda"],
    [/\b(eyota)\b/i, "Eyota"],
    [/\b(bulls)\b/i, "Bulls"],
    [/\b(spc)\b/i, "SPC"],
    [/\b(aoc)\b/i, "AOC"],
    [/\b(benq)\b/i, "BenQ"],
    [/\b(viewsonic)\b/i, "ViewSonic"],
    [/\b(philips)\b/i, "Philips"],
    [/\b(xiaomi|redmi)\b/i, "Xiaomi"],
    [/\b(advance)\b/i, "Advance"],
    [/\b(genius)\b/i, "Genius"],
    [/\b(mediatech)\b/i, "Mediatech"],
    [/\b(orico)\b/i, "Orico"],
    [/\b(vention)\b/i, "Vention"],
    [/\b(ugreen)\b/i, "Ugreen"],
    [/\b(baseus)\b/i, "Baseus"],
    [/\b(anker)\b/i, "Anker"],
    [/\b(deepcool)\b/i, "DeepCool"],
    [/\b(thermaltake)\b/i, "Thermaltake"],
    [/\b(seasonic)\b/i, "Seasonic"],
    [/\b(aerocool)\b/i, "Aerocool"],
    [/\b(nzxt)\b/i, "NZXT"],
    [/\b(sony)\b/i, "Sony"],
    [/\b(panasonic)\b/i, "Panasonic"],
    [/\b(energizer)\b/i, "Energizer"],
    [/\b(maxell)\b/i, "Maxell"],
    [/\b(mikuso)\b/i, "Mikuso"],
    [/\b(kisonli)\b/i, "Kisonli"],
    [/\b(venomrx)\b/i, "VenomRX"],
    [/\b(dazumba)\b/i, "Dazumba"],
    [/\b(enlight)\b/i, "Enlight"],
    [/\b(varro)\b/i, "Varro"],
    [/\b(lg)\b/i, "LG"],
    [/\b(axioo)\b/i, "Axioo"],
    [/\b(zyrex)\b/i, "Zyrex"],
    [/\b(advan)\b/i, "Advan"],
    [/\b(fujitsu)\b/i, "Fujitsu"],
    [/\b(microsoft)\b/i, "Microsoft"],
    [/\b(verbatim)\b/i, "Verbatim"],
    [/\b(gt[\s-]?pro|gtpro)\b/i, "GT-Pro"],
    [/\b(hikvision)\b/i, "Hikvision"],
    [/\b(dahua)\b/i, "Dahua"],
    [/\b(ezviz)\b/i, "EZVIZ"],
    [/\b(bardi)\b/i, "Bardi"],
];

const SUPPLIER_ALIAS_MAP = {
    "HENDRY": "Hendry",
    "HENRY": "Hendry",
    "HENDRI": "Hendry",
    "ALPHATINTA": "Alpha Tinta",
    "ALPHA TINTA": "Alpha Tinta",
    "ALPATINTA": "Alpha Tinta",
    "ALPA TINTA": "Alpha Tinta",
    "CV HALIM INTI BENUA": "CV Halim Inti Benua",
    "HALIM INTI BENUA": "CV Halim Inti Benua",
    "HIB": "CV Halim Inti Benua",
    "SUMBER MAKMUR ELEKTRINDO": "Sumber Makmur Elektrindo (SME)",
    "SME": "Sumber Makmur Elektrindo (SME)",
    "LONGMEN (SAMI)": "Longmen (Sami)",
    "LONGMEN": "Longmen (Sami)",
    "SAMI": "Longmen (Sami)",
    "IMB JAKARTA": "IMB Jakarta",
    "IMB": "IMB Jakarta",
    "DIGITAL TECHNOLOGY": "Digital Technology",
    "DIGITAL TECH": "Digital Technology",
    "ASIATECH": "AsiaTech",
    "ASIA TECH": "AsiaTech",
    "ASIARAYA": "Asia Raya",
    "ASIA RAYA": "Asia Raya",
    "UTAMA ELECTRIC": "Utama Electric",
    "UTAMA ELEKTRIK": "Utama Electric",
    "GLOBAL DISTRIBUSI INDONESIA": "Global Distribusi Indonesia",
    "GDI": "Global Distribusi Indonesia",
    "GUNUNG RAYA": "Gunung Raya",
    "BAKERSFIELD COMPUTER": "Bakersfield Computer",
    "BAKERSFIELD": "Bakersfield Computer",
    "SAGA COMP(HMD)": "HMD / Saga Comp",
    "SAGA COMP": "HMD / Saga Comp",
    "HMD": "HMD / Saga Comp",
    "J&L": "J&L",
    "LOGIDATA": "Logidata",
    "TRICOM": "Tricom",
    "NICHO": "Nicho",
    "PROLINK": "Prolink",
    "HMC": "HMC",
    "BENGKEL NOTEBOOK": "Bengkel Notebook",
    "DG": "DG",
    "LY COM": "LY Com",
    "3 POWER": "3 Power",
};

const INVALID_SUPPLIERS = new Set([
    "", "-", "--", "0", "PUSAT", "BCP", "BSQ", "CIBUBUR", "KARAWACI",
    "ADA", "LAKU", "RUSAK", "RETUR", "BAIK", "ERROR", "N/A", "NONE", "NULL"
]);

function extractBrand(name) {
    for (const [regex, brand] of BRAND_PATTERNS) {
        if (regex.test(name)) return brand;
    }
    return "Lainnya";
}

function normalizeLocation(raw) {
    const s = String(raw || "").trim().toUpperCase().replace(/\s+/g, " ");
    if (!s || /^\d+(\.\d+)?$/.test(s) || s.includes("#")) return "PUSAT";
    if (s.startsWith("PUSAT") || s === "PUSAR" || s === "PU") return "PUSAT";
    if (s.startsWith("BCP") || s.startsWith("PBCP") || s.includes(" BCP")) return "BCP";
    if (s.startsWith("CIBUBUR") || s.includes("CIBUBUR")) return "CIBUBUR";
    if (s.startsWith("BSQ") || s.startsWith("BESQI") || s.includes(" BSQ")) return "BSQ";
    if (s.startsWith("KARAWACI") || s.includes("KARAWACI")) return "KARAWACI";
    if (s.startsWith("KOTWIS") || s.startsWith("KOWIS") || s.includes("KOTA WISATA")) return "KOTWIS";
    if (s === "MM" || s.startsWith("MM ") || s.includes("METROPOLITAN")) return "MM";
    // Any non-branch note (e.g. defect note, customer name, claim note) falls back cleanly to PUSAT
    return "PUSAT";
}

function canonicalizeSupplier(raw) {
    const cleaned = String(raw || "").trim().replace(/\s+/g, " ");
    if (!cleaned) return null;
    const upper = cleaned.toUpperCase();
    if (INVALID_SUPPLIERS.has(upper)) return null;
    if (/^\d+(\.\d+)?$/.test(upper) || upper.includes("#")) return null;
    if (upper.length < 2 || upper.length > 100) return null;
    if (SUPPLIER_ALIAS_MAP[upper]) return SUPPLIER_ALIAS_MAP[upper];
    // Title-case nicely while preserving short acronyms
    const acronyms = new Set(["PT", "CV", "UD", "TBK", "IT", "PC", "J&L", "DG", "HMD", "HMC", "SME", "GDI", "IMB", "LED", "LCD", "COM", "NET"]);
    return cleaned
        .split(" ")
        .map(w => {
            const wu = w.toUpperCase();
            if (acronyms.has(wu)) return wu;
            if (w.length <= 2 && /^[A-Z0-9&]+$/i.test(w)) return wu;
            return w[0].toUpperCase() + w.slice(1).toLowerCase();
        })
        .join(" ");
}

function normalizeDisplayName(raw) {
    let s = String(raw || "").trim().replace(/\s+/g, " ");
    // Normalize common unit formatting
    s = s.replace(/(\d+),(\d+)\s*(v|a|w|gb|tb|mb|ghz|mhz|m|cm|mm|inc|inch|")\b/gi, "$1.$2$3");
    s = s.replace(/(\d+(?:\.\d+)?)\s+(v|a|w|gb|tb|mb|mah|rpm|hz|mhz|ghz)\b/gi, (_, n, u) => `${n}${u.toUpperCase()}`);
    s = s.replace(/\s*,\s*/g, " ");
    s = s.replace(/\s+/g, " ").trim();
    if (s.length > 180) s = s.slice(0, 180).trim();
    return s;
}

function buildDedupKey(displayName) {
    return displayName
        .toLowerCase()
        .replace(/[^a-z0-9.]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function parseExcelDate(val) {
    if (val === "" || val === null || val === undefined) return null;
    if (typeof val === "number" && val > 35000 && val < 55000) {
        const d = new Date(Math.round((val - 25569) * 86400 * 1000));
        const y = d.getUTCFullYear();
        if (y >= 2005 && y <= 2027) return d;
    }
    const s = String(val).trim();
    const m = s.match(/(20\d{2})/);
    if (m) {
        const y = Number(m[1]);
        if (y >= 2005 && y <= 2027) return new Date(Date.UTC(y, 0, 1));
    }
    return null;
}

function parsePriceNumber(val) {
    if (val === "" || val === null || val === undefined) return 0;
    if (typeof val === "number") return Number.isFinite(val) && val > 0 ? val : 0;
    const cleaned = String(val).replace(/rp\.?/gi, "").replace(/[,\s]/g, "").trim();
    // Handle Indonesian thousand dots like 55.000
    if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
        return Number(cleaned.replace(/\./g, "")) || 0;
    }
    const n = Number(cleaned);
    return Number.isFinite(n) && n > 0 ? n : 0;
}

function computeSellingPrice(hpp) {
    if (!hpp || hpp <= 0) return 0;
    const raw = hpp * MARKUP_RATE;
    return Math.max(1000, Math.round(raw / 1000) * 1000);
}

function detectSheetColumns(rows) {
    const hdr = (rows[0] || []).map(c => String(c || "").trim().toUpperCase());

    // Detect status column by scanning ADA/LAKU frequencies
    const stCounts = {};
    for (let i = 1; i < Math.min(300, rows.length); i++) {
        const r = rows[i] || [];
        for (let c = 3; c < Math.min(16, r.length); c++) {
            const v = String(r[c] || "").trim().toUpperCase();
            if (v === "ADA" || v === "LAKU") stCounts[c] = (stCounts[c] || 0) + 1;
        }
    }
    const bestSt = Object.entries(stCounts).sort((a, b) => b[1] - a[1])[0];
    let stCol = bestSt ? Number(bestSt[0]) : hdr.findIndex(h => h.includes("LAKU/ADA") || h === "STATUS");
    if (stCol < 0) stCol = 7;

    let nameCol = hdr.findIndex(h => h.includes("NAMA"));
    if (nameCol < 0) nameCol = 1;

    let tglCol = hdr.findIndex(h => h.includes("TGL MASUK") || h.includes("TANGGAL MASUK"));
    if (tglCol < 0) tglCol = 2;

    let supCol = hdr.findIndex(h => h.includes("SUPLIER") || h.includes("SUPPLIER"));

    let rpCol = hdr.findIndex(h => h.includes("MODAL RP") || h.includes("MODAL (RP)") || h === "MODAL");
    if (rpCol < 0) rpCol = 5;

    let usdCol = hdr.findIndex(h => h.includes("MODAL $") || h.includes("MODAL$"));

    let posLakuCol = hdr.findIndex(h => h.includes("POSISI LAKU") || h.includes("POSIS LAKU") || h.includes("POSISI SEKARANG"));
    if (posLakuCol < 0) posLakuCol = stCol + 1;

    let posAwalCol = hdr.findIndex(h => h.includes("POSISI AWAL") || h === "POSISI");
    if (posAwalCol < 0) posAwalCol = 6;

    return { nameCol, tglCol, supCol, rpCol, usdCol, stCol, posLakuCol, posAwalCol };
}

function exportJsonFromExcel(stockDir, outPath) {
    const XLSX = require(path.resolve(__dirname, "../../frontend/node_modules/xlsx"));
    const files = fs.readdirSync(stockDir).filter(f => f.endsWith(".xlsx")).sort();

    const skuMap = new Map();
    const stats = {
        filesProcessed: files.length,
        sheetsProcessed: 0,
        sheetsSkipped: [],
        totalAdaUnits: 0,
        usdConvertedUnits: 0,
        zeroPriceUnits: 0,
        byLocation: {},
        byYearBucket: { "2024-2026": 0, "2020-2023": 0, "<2020": 0, "no_year": 0 },
    };

    for (const file of files) {
        const wb = XLSX.readFile(path.join(stockDir, file), { cellStyles: false });
        for (const sheetName of wb.SheetNames) {
            const meta = SHEET_METADATA[sheetName];
            if (!meta) {
                stats.sheetsSkipped.push(sheetName);
                continue;
            }
            const ws = wb.Sheets[sheetName];
            const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
            if (rows.length < 2) continue;

            stats.sheetsProcessed++;
            const cols = detectSheetColumns(rows);

            for (let i = 1; i < rows.length; i++) {
                const r = rows[i];
                if (!r) continue;
                const rawName = String(r[cols.nameCol] || "").trim();
                if (!rawName || rawName.toUpperCase().includes("NAMA BARANG") || rawName.toUpperCase() === "CABANG") continue;

                const status = String(r[cols.stCol] || "").trim().toUpperCase();
                if (status !== "ADA") continue;

                const displayName = normalizeDisplayName(rawName);
                const dedupName = buildDedupKey(displayName);
                if (!dedupName) continue;

                const rawPos = String(r[cols.posLakuCol] || "").trim() || String(r[cols.posAwalCol] || "").trim();
                const lokasi = normalizeLocation(rawPos);

                const dt = parseExcelDate(r[cols.tglCol]);
                const year = dt ? dt.getUTCFullYear() : null;
                const ts = dt ? dt.getTime() : 0;

                let hpp = parsePriceNumber(r[cols.rpCol]);
                let fromUsd = false;
                if (hpp === 0 && cols.usdCol >= 0) {
                    const usd = parsePriceNumber(r[cols.usdCol]);
                    if (usd > 0 && usd < 50000) {
                        hpp = Math.round((usd * USD_TO_IDR) / 1000) * 1000;
                        fromUsd = true;
                    }
                }
                // Guard against absurd/corrupted price cells (e.g., phone number or Excel serial typed into price)
                if (hpp > 200000000) hpp = 0;

                const supplier = cols.supCol >= 0 ? canonicalizeSupplier(r[cols.supCol]) : null;
                const brand = extractBrand(displayName);

                stats.totalAdaUnits++;
                if (fromUsd) stats.usdConvertedUnits++;
                if (hpp === 0) stats.zeroPriceUnits++;
                stats.byLocation[lokasi] = (stats.byLocation[lokasi] || 0) + 1;
                if (!year) stats.byYearBucket.no_year++;
                else if (year >= 2024) stats.byYearBucket["2024-2026"]++;
                else if (year >= 2020) stats.byYearBucket["2020-2023"]++;
                else stats.byYearBucket["<2020"]++;

                const skuKey = `${meta.sub_kategori}::${dedupName}::${lokasi}`;
                let entry = skuMap.get(skuKey);
                if (!entry) {
                    entry = {
                        nama: displayName,
                        brand,
                        kategori: meta.kategori,
                        sub_kategori: meta.sub_kategori,
                        lokasi_rak: lokasi,
                        stok: 0,
                        harga_beli: 0,
                        harga: 0,
                        supplier_nama: null,
                        tahun_masuk_terakhir: null,
                        latest_ts: -1,
                        latest_price_ts: -1,
                    };
                    skuMap.set(skuKey, entry);
                }

                entry.stok += 1;

                // Prefer newer entry's name/supplier/year
                if (ts >= entry.latest_ts) {
                    entry.latest_ts = ts;
                    if (displayName.length >= entry.nama.length * 0.7) {
                        entry.nama = displayName;
                    }
                    if (supplier) entry.supplier_nama = supplier;
                    if (year && (!entry.tahun_masuk_terakhir || year > entry.tahun_masuk_terakhir)) {
                        entry.tahun_masuk_terakhir = year;
                    }
                } else {
                    if (!entry.supplier_nama && supplier) entry.supplier_nama = supplier;
                    if (year && (!entry.tahun_masuk_terakhir || year > entry.tahun_masuk_terakhir)) {
                        entry.tahun_masuk_terakhir = year;
                    }
                }

                // Prefer latest valid HPP
                if (hpp > 0 && (ts >= entry.latest_price_ts || entry.harga_beli === 0)) {
                    entry.harga_beli = Math.round(hpp);
                    entry.latest_price_ts = ts;
                }
            }
        }
    }

    const items = [];
    const brandsSet = new Set(["Lainnya"]);
    const suppliersSet = new Set();
    let totalHppValue = 0;
    let totalSellValue = 0;
    let zeroPriceSkus = 0;

    for (const entry of skuMap.values()) {
        entry.harga = computeSellingPrice(entry.harga_beli);
        brandsSet.add(entry.brand);
        if (entry.supplier_nama) suppliersSet.add(entry.supplier_nama);
        totalHppValue += entry.harga_beli * entry.stok;
        totalSellValue += entry.harga * entry.stok;
        if (entry.harga_beli === 0) zeroPriceSkus++;

        items.push({
            nama: entry.nama,
            brand: entry.brand,
            kategori: entry.kategori,
            sub_kategori: entry.sub_kategori,
            lokasi_rak: entry.lokasi_rak,
            tahun_masuk_terakhir: entry.tahun_masuk_terakhir,
            stok: entry.stok,
            harga_beli: entry.harga_beli,
            harga: entry.harga,
            supplier_nama: entry.supplier_nama,
        });
    }

    items.sort((a, b) => a.nama.localeCompare(b.nama));

    const payload = {
        generated_at: new Date().toISOString(),
        config: { usd_to_idr: USD_TO_IDR, markup_rate: MARKUP_RATE },
        summary: {
            ...stats,
            totalSkus: items.length,
            uniqueBrands: brandsSet.size,
            uniqueSuppliers: suppliersSet.size,
            zeroPriceSkus,
            totalHppValue,
            totalSellValue,
        },
        brands: Array.from(brandsSet).sort(),
        suppliers: Array.from(suppliersSet).sort(),
        items,
    };

    fs.writeFileSync(outPath, JSON.stringify(payload, null, 2));
    console.log("=== EXPORT SUMMARY ===");
    console.log(JSON.stringify(payload.summary, null, 2));
    console.log("Written to:", outPath);
}

async function applyToDatabase(jsonPath, { apply, replaceDummy }) {
    const { PrismaClient } = require("@prisma/client");
    const prisma = new PrismaClient();

    try {
        const raw = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
        const { brands, suppliers, items, summary } = raw;

        const [curSp, curSup, curBrand, curUsage, curRestock, curRma] = await Promise.all([
            prisma.sparepart.count(),
            prisma.supplier.count(),
            prisma.brand.count(),
            prisma.penggunaanSparepart.count(),
            prisma.restockLog.count(),
            prisma.supplierRma.count(),
        ]);

        console.log("=== CURRENT DB STATE ===");
        console.log({ curSp, curSup, curBrand, curUsage, curRestock, curRma });
        console.log("=== INCOMING NORMALIZED STOCK ===");
        console.log({
            totalSkus: items.length,
            totalUnits: summary.totalAdaUnits,
            uniqueBrands: brands.length,
            uniqueSuppliers: suppliers.length,
            totalHppValue: summary.totalHppValue,
            totalSellValue: summary.totalSellValue,
        });

        if (!apply) {
            console.log("[DRY-RUN] No changes written. Re-run with --apply to execute.");
            return;
        }

        // Ensure new columns exist on MySQL 8
        for (const tbl of ["Sparepart", "sparepart"]) {
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN sub_kategori VARCHAR(80) NULL;`).catch(() => {});
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN lokasi_rak VARCHAR(80) NULL DEFAULT 'PUSAT';`).catch(() => {});
            await prisma.$executeRawUnsafe(`ALTER TABLE ${tbl} ADD COLUMN tahun_masuk_terakhir INT NULL;`).catch(() => {});
        }

        if (replaceDummy) {
            if (curUsage > 0) {
                throw new Error(`Refusing --replace-dummy because PenggunaanSparepart has ${curUsage} ticket references!`);
            }
            console.log("[CLEANUP] Removing dummy SupplierRma, RestockLog, Sparepart, and Supplier records...");
            await prisma.supplierRma.deleteMany({});
            await prisma.restockLog.deleteMany({});
            await prisma.sparepart.deleteMany({});
            await prisma.supplier.deleteMany({});
            console.log("[CLEANUP] Dummy stock data cleared.");
        }

        // 1. Upsert Brands
        console.log(`[1/4] Syncing ${brands.length} brands...`);
        const existingBrands = await prisma.brand.findMany();
        const brandMap = new Map(existingBrands.map(b => [b.nama.toLowerCase(), b.id]));
        const newBrands = brands.filter(b => !brandMap.has(b.toLowerCase()));
        if (newBrands.length > 0) {
            await prisma.brand.createMany({
                data: newBrands.map(nama => ({ nama })),
                skipDuplicates: true,
            });
            const refreshed = await prisma.brand.findMany();
            refreshed.forEach(b => brandMap.set(b.nama.toLowerCase(), b.id));
        }
        console.log(`      Total brands in DB: ${brandMap.size}`);

        // 2. Upsert Suppliers
        console.log(`[2/4] Syncing ${suppliers.length} canonical suppliers...`);
        const existingSups = await prisma.supplier.findMany();
        const supMap = new Map(existingSups.map(s => [s.nama.toLowerCase(), s.id]));
        const newSups = suppliers.filter(s => !supMap.has(s.toLowerCase()));
        const CHUNK = 200;
        for (let i = 0; i < newSups.length; i += CHUNK) {
            await prisma.supplier.createMany({
                data: newSups.slice(i, i + CHUNK).map(nama => ({
                    nama,
                    kategori: "Supplier Komponen",
                    catatan: "Migrasi otomatis dari data stok Excel YVS",
                    is_active: true,
                })),
            });
        }
        const refreshedSups = await prisma.supplier.findMany();
        refreshedSups.forEach(s => supMap.set(s.nama.toLowerCase(), s.id));
        console.log(`      Total suppliers in DB: ${supMap.size}`);

        // 3. Insert Spareparts in chunks
        console.log(`[3/4] Inserting ${items.length} normalized sparepart SKUs...`);
        const lainnyaBrandId = brandMap.get("lainnya") || Array.from(brandMap.values())[0];
        const spRows = items.map(it => ({
            brand_id: brandMap.get(it.brand.toLowerCase()) || lainnyaBrandId,
            supplier_id: it.supplier_nama ? (supMap.get(it.supplier_nama.toLowerCase()) || null) : null,
            kategori: it.kategori,
            sub_kategori: it.sub_kategori,
            lokasi_rak: it.lokasi_rak || "PUSAT",
            tahun_masuk_terakhir: it.tahun_masuk_terakhir || null,
            nama: it.nama,
            stok: it.stok,
            harga_beli: it.harga_beli,
            harga: it.harga,
            has_garansi_distri: false,
            distributor_nama: it.supplier_nama || null,
        }));

        for (let i = 0; i < spRows.length; i += CHUNK) {
            await prisma.sparepart.createMany({
                data: spRows.slice(i, i + CHUNK),
            });
        }

        // 4. Create initial RestockLog entries for audit trail
        console.log(`[4/4] Creating initial RestockLog audit entries...`);
        const insertedSp = await prisma.sparepart.findMany({
            select: { id: true, stok: true, harga_beli: true, distributor_nama: true, sub_kategori: true, lokasi_rak: true, tahun_masuk_terakhir: true },
        });
        const restockRows = insertedSp.map(s => ({
            sparepart_id: s.id,
            supplier_nama: s.distributor_nama || "Migrasi Stok Gudang",
            jumlah_masuk: s.stok,
            harga_beli_pcs: s.harga_beli || 0,
            nomor_faktur: `MIG-${s.lokasi_rak || "PUSAT"}-${s.id}`,
            tanggal_beli: s.tahun_masuk_terakhir ? new Date(Date.UTC(s.tahun_masuk_terakhir, 0, 1)) : new Date(),
            catatan: `Migrasi saldo awal stok Excel (${s.sub_kategori || "Umum"} · ${s.lokasi_rak || "PUSAT"})`,
            user_nama: "Sistem Migrasi",
        }));

        for (let i = 0; i < restockRows.length; i += CHUNK) {
            await prisma.restockLog.createMany({
                data: restockRows.slice(i, i + CHUNK),
            });
        }

        const [finalSp, finalSup, finalBrand, finalRestock] = await Promise.all([
            prisma.sparepart.count(),
            prisma.supplier.count(),
            prisma.brand.count(),
            prisma.restockLog.count(),
        ]);
        console.log("=== MIGRATION COMPLETE ===");
        console.log({ finalSp, finalSup, finalBrand, finalRestock });
    } finally {
        await prisma.$disconnect();
    }
}

async function main() {
    const args = process.argv.slice(2);
    const exportArg = args.find(a => a.startsWith("--export-json="));
    const jsonArg = args.find(a => a.startsWith("--json="));
    const apply = args.includes("--apply");
    const replaceDummy = args.includes("--replace-dummy");

    if (exportArg) {
        const outPath = exportArg.split("=")[1];
        const stockDir = path.resolve(__dirname, "../../migrationfromoldmethod/stock");
        exportJsonFromExcel(stockDir, outPath);
        return;
    }

    if (jsonArg) {
        const jsonPath = jsonArg.split("=")[1];
        await applyToDatabase(jsonPath, { apply, replaceDummy });
        return;
    }

    console.error("Usage:");
    console.error("  node backend/scripts/migrate-stock-legacy.js --export-json=migrationfromoldmethod/stock-normalized.json");
    console.error("  node scripts/migrate-stock-legacy.js --json=/tmp/stock-normalized.json --dry-run");
    console.error("  node scripts/migrate-stock-legacy.js --json=/tmp/stock-normalized.json --apply --replace-dummy");
    process.exit(1);
}

main().catch(err => {
    console.error("Migration error:", err);
    process.exit(1);
});
