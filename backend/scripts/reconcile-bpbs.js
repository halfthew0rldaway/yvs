const { normalizeName, normalizePhone, normalizeSerialNumber } = require("../src/utils/normalize");

const IMPORT_NOTE = "Migrasi historis BPBS";
const sameTime = (a, b) => (a?.getTime() ?? null) === (b?.getTime() ?? null);
const byId = rows => new Map(rows.map(row => [row.id, row]));

async function reconcileBpbs(client, source, apply) {
    const customers = await client.customer.findMany({
        select: { id: true, nama: true, nomor_telepon: true, catatan_khusus: true }
    });
    const devices = await client.perangkat.findMany({
        select: { id: true, customer_id: true, jenis_perangkat: true, merek: true, model: true, serial_number: true }
    });
    const tickets = await client.tiketServis.findMany({
        select: {
            id: true, nomor_tiket: true, perangkat_id: true, created_at: true,
            completed_at: true, tgl_diambil: true, status: true, keluhan: true,
            kelengkapan: true, parent_tiket_id: true,
            invoice: { select: { id: true } },
            diagnosis: { select: { id: true, masalah: true, solusi: true, created_at: true } },
            _count: { select: {
                customer_registrations: true, child_claims: true, log_perbaikan: true,
                penggunaan_sparepart: true, peminjaman_loaner: true, supplier_rma: true
            } }
        }
    });
    const customersById = byId(customers);
    const devicesById = byId(devices);
    const ticketsByNumber = new Map(tickets.map(ticket => [ticket.nomor_tiket, ticket]));
    const sourceByNumber = new Map(source.map(record => [record.bpbs, record]));
    const receiptGroups = new Map();
    for (const record of source) {
        const base = record.bpbs.split("-")[0];
        if (!receiptGroups.has(base)) receiptGroups.set(base, []);
        receiptGroups.get(base).push(record);
    }
    const linkedByCustomer = new Map();
    for (const ticket of tickets) {
        const owner = devicesById.get(ticket.perangkat_id)?.customer_id;
        if (!linkedByCustomer.has(owner)) linkedByCustomer.set(owner, []);
        linkedByCustomer.get(owner).push(ticket.nomor_tiket);
    }

    const report = {
        sourceTickets: source.length, matchedTickets: 0, missingTickets: 0,
        customerDifferences: 0, phoneDifferences: 0, serialDifferences: 0,
        dateDifferences: 0, unresolvedDates: 0, complaintDifferences: 0,
        statusDifferences: 0, diagnosisDifferences: 0,
        customerPhonesToUpdate: 0, ticketsToUpdate: 0, devicesToCreate: 0,
        review: []
    };
    const addReview = (bpbs, reason) => report.review.push({ bpbs, reason });
    const phoneChanges = new Map();
    const phoneTargets = new Map();
    for (const customer of customers) {
        const linked = linkedByCustomer.get(customer.id) || [];
        const records = linked.map(number => sourceByNumber.get(number));
        const desired = records[0]?.phone;
        if (customer.catatan_khusus !== IMPORT_NOTE || !desired || desired === customer.nomor_telepon
            || !/^0\d{8,13}$/.test(desired)
            || records.some(record => record?.phone !== desired || normalizeName(record.nama) !== customer.nama)) continue;
        if (customers.some(other => other.id !== customer.id && normalizePhone(other.nomor_telepon) === desired)) continue;
        phoneChanges.set(customer.id, desired);
        phoneTargets.set(desired, (phoneTargets.get(desired) || 0) + 1);
    }
    for (const [id, phone] of phoneChanges) {
        if (phoneTargets.get(phone) !== 1) {
            phoneChanges.delete(id);
            continue;
        }
        report.customerPhonesToUpdate++;
        if (apply) await client.customer.update({ where: { id }, data: { nomor_telepon: phone } });
    }

    const newDevices = new Map();
    for (const record of source) {
        const ticket = ticketsByNumber.get(record.bpbs);
        if (!ticket) {
            report.missingTickets++;
            addReview(record.bpbs, "Tiket belum diimpor");
            continue;
        }
        report.matchedTickets++;
        const device = devicesById.get(ticket.perangkat_id);
        const customer = customersById.get(device?.customer_id);
        if (!customer) {
            addReview(record.bpbs, "Relasi pelanggan atau perangkat tidak ditemukan");
            continue;
        }
        const sameOwner = normalizeName(record.nama) === customer.nama;
        const samePhone = record.phone === customer.nomor_telepon;
        const verifiedOwner = sameOwner && (samePhone || phoneChanges.get(customer.id) === record.phone);
        if (!sameOwner) {
            report.customerDifferences++;
            addReview(record.bpbs, "Nama pelanggan berbeda");
        }
        if (!samePhone) {
            report.phoneDifferences++;
            if (phoneChanges.get(customer.id) !== record.phone) addReview(record.bpbs, "Nomor telepon perlu dikonfirmasi");
        }

        const differsSerial = Boolean(record.serialNumber && record.serialNumber !== device.serial_number);
        const differsComplaint = record.keluhan !== ticket.keluhan;
        const differsDate = !sameTime(record.tglMasuk, ticket.created_at)
            || !sameTime(record.completion, ticket.completed_at)
            || !sameTime(record.pickup, ticket.tgl_diambil);
        if (differsSerial) report.serialDifferences++;
        if (differsComplaint) report.complaintDifferences++;
        if (differsDate) report.dateDifferences++;
        if (record.status !== ticket.status) {
            report.statusDifferences++;
            addReview(record.bpbs, "Status servis berbeda");
        }
        const expectedSolution = record.solusi && record.solusi.toUpperCase() !== "CANCEL" ? record.solusi : null;
        if (expectedSolution !== (ticket.diagnosis?.solusi ?? null)
            || (ticket.diagnosis && record.keluhan !== ticket.diagnosis.masalah)) {
            report.diagnosisDifferences++;
            if (!differsComplaint || expectedSolution !== (ticket.diagnosis?.solusi ?? null)) {
                addReview(record.bpbs, "Diagnosis berbeda");
            }
        }

        const activeHistory = ticket.invoice || ticket.parent_tiket_id || Object.values(ticket._count).some(count => count > 0);
        const intakeMatches = sameTime(record.tglMasuk, ticket.created_at);
        const historicalTicket = customer.catatan_khusus === IMPORT_NOTE && intakeMatches
            && record.status === ticket.status && !activeHistory;
        const stable = historicalTicket && verifiedOwner;
        const sameAccessories = (record.perlengkapan || null) === ticket.kelengkapan;
        // Recognize the old merged receipt only with matching source evidence from both units.
        const group = receiptGroups.get(record.bpbs.split("-")[0]);
        const sibling = group.find(other => other !== record
            && other.serialNumber === device.serial_number
            && other.perlengkapan === ticket.kelengkapan
            && normalizeName(other.nama) === customer.nama
            && sameTime(other.tglMasuk, ticket.created_at)
            && other.status === ticket.status);
        const collapsed = differsSerial && sibling
            && (ticket.keluhan === record.keluhan || ticket.keluhan === sibling.keluhan)
            && expectedSolution === (ticket.diagnosis?.solusi ?? null)
            && (!ticket.diagnosis || ticket.diagnosis.masalah === ticket.keluhan);
        const changes = {};
        if (differsSerial && stable && (!differsComplaint || collapsed)) {
            const identicalSerial = devices.filter(unit => unit.customer_id === customer.id
                && normalizeSerialNumber(unit.serial_number) === record.serialNumber);
            const serialIsSpecific = /^[A-Z0-9][A-Z0-9-]{3,99}$/.test(record.serialNumber);
            if (identicalSerial.length === 1) {
                changes.perangkat_id = identicalSerial[0].id;
            } else if (!identicalSerial.length && serialIsSpecific && (sameAccessories || collapsed)) {
                const key = JSON.stringify([customer.id, record.serialNumber]);
                if (!newDevices.has(key)) {
                    report.devicesToCreate++;
                    const data = { customer_id: customer.id, ...record.device, serial_number: record.serialNumber };
                    newDevices.set(key, apply ? await client.perangkat.create({ data }) : { id: -1 });
                }
                changes.perangkat_id = newDevices.get(key).id;
            }
            if (collapsed && changes.perangkat_id) {
                changes.keluhan = record.keluhan;
                changes.kelengkapan = record.perlengkapan || null;
            }
        }
        if (differsSerial && !changes.perangkat_id) addReview(record.bpbs, "Serial perangkat perlu dikonfirmasi");
        if (differsComplaint && changes.keluhan === undefined) addReview(record.bpbs, "Keluhan servis berbeda");

        const legacyCompletion = record.tglKeluar || record.tglMasuk;
        if (differsDate && historicalTicket && sameAccessories && !differsComplaint && record.completion
            && ticket.completed_at && ticket.completed_at < ticket.created_at
            && sameTime(ticket.completed_at, legacyCompletion)
            && (ticket.status !== "diambil" || sameTime(ticket.tgl_diambil, legacyCompletion))) {
            changes.completed_at = record.completion;
            changes.tgl_diambil = record.pickup;
        }
        if (differsDate && changes.completed_at === undefined) {
            report.unresolvedDates++;
            addReview(record.bpbs, "Tanggal servis perlu dikonfirmasi");
        }
        if (!Object.keys(changes).length) continue;
        report.ticketsToUpdate++;
        if (apply) {
            await client.tiketServis.update({ where: { id: ticket.id }, data: changes });
            const diagnosisChanges = {};
            if (changes.keluhan !== undefined && ticket.diagnosis?.masalah === ticket.keluhan) {
                diagnosisChanges.masalah = changes.keluhan;
            }
            if (changes.completed_at && ticket.diagnosis && sameTime(ticket.diagnosis.created_at, ticket.completed_at)) {
                diagnosisChanges.created_at = changes.completed_at;
            }
            if (Object.keys(diagnosisChanges).length) {
                await client.diagnosis.update({ where: { id: ticket.diagnosis.id }, data: diagnosisChanges });
            }
        }
    }
    return report;
}

module.exports = { reconcileBpbs, IMPORT_NOTE };
