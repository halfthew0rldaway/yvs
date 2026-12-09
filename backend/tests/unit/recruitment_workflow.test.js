const assert = require("node:assert/strict");
const { test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");

const jwtSecret = "recruitment-workflow-test-secret";
process.env.JWT_SECRET = jwtSecret;

const jobs = [
    { id: 11, judul_posisi: "Teknisi Workshop", departemen: "Teknisi", status: "Aktif", is_public: true, iklan_template: "Catatan internal" },
    { id: 12, judul_posisi: "Draf", departemen: "Teknisi", status: "Draft", is_public: true },
    { id: 13, judul_posisi: "Internal", departemen: "Teknisi", status: "Aktif", is_public: false },
    { id: 14, judul_posisi: "Tutup", departemen: "Teknisi", status: "Ditutup", is_public: true },
    { id: 15, judul_posisi: "Kosong", departemen: "Teknisi", status: "Aktif", is_public: false }
];
const applicants = [
    { id: 31, job_posting_id: 11, nama_lengkap: "Kandidat Pertama", email: "first@example.test", nomor_telepon: "081234567801", status: "Diterima", user_id_hired: null },
    { id: 32, job_posting_id: 11, nama_lengkap: "Kandidat Kedua", email: "second@example.test", nomor_telepon: "081234567802", status: "Baru Masuk", user_id_hired: null }
];
const roles = [
    { id: 1, name: "HRD", slug: "hrd", permissions: [{ permission: { code: "recruitment.manage" } }] },
    { id: 2, name: "Teknisi", slug: "teknisi", permissions: [{ permission: { code: "attendance.self" } }] },
    { id: 3, name: "Owner", slug: "pimpinan", permissions: [{ permission: { code: "recruitment.view" } }] }
];
const users = [
    { id: 1, role: "pimpinan", is_super_admin: true, auth_version: 0 },
    { id: 2, role: "hrd", is_super_admin: false, auth_version: 0 },
    { id: 3, role: "pimpinan", is_super_admin: false, auth_version: 0 }
];
let state;

function reset() {
    state = structuredClone({
        jobPosting: jobs, applicant: applicants, role: roles, user: users,
        userRole: [{ user_id: 2, role_id: 1 }, { user_id: 3, role_id: 3 }],
        activityLog: [], nextId: 100, rejectRoleGrant: false, rejectJobList: false
    });
}

function matches(row, where = {}) {
    if (!row) return false;
    return Object.entries(where).every(([key, value]) => {
        if (value === undefined) return true;
        if (key === "OR") return value.some(condition => matches(row, condition));
        if (key === "AND") return value.every(condition => matches(row, condition));
        if (value && typeof value === "object") {
            if ("not" in value && (row[key] ?? null) === value.not) return false;
            if ("gte" in value && !(row[key] >= value.gte)) return false;
            if ("not" in value || "gte" in value) return true;
            if ("contains" in value) return String(row[key] || "").toLowerCase().includes(String(value.contains).toLowerCase());
            if ("in" in value) return value.in.includes(row[key]);
            if ("none" in value && key === "pelamar") {
                return !state.applicant.some(candidate => candidate.job_posting_id === row.id && matches(candidate, value.none));
            }
        }
        return row[key] === value;
    });
}

function formatRow(model, row, { select, include } = {}) {
    if (!row) return null;
    if (select) {
        const result = Object.fromEntries(Object.keys(select).filter(key => select[key] && key in row).map(key => [key, row[key]]));
        if (model === "applicant" && select.job_posting) {
            result.job_posting = formatRow("jobPosting", state.jobPosting.find(job => job.id === row.job_posting_id), select.job_posting);
        }
        if (model === "user" && select.user_roles) {
            result.user_roles = state.userRole.filter(link => link.user_id === row.id)
                .map(link => ({ role: state.role.find(role => role.id === link.role_id) }));
        }
        return result;
    }
    const result = { ...row };
    if (model === "jobPosting" && include?._count) {
        result._count = { pelamar: state.applicant.filter(candidate => candidate.job_posting_id === row.id).length };
    }
    if (model === "applicant") {
        if (include?.job_posting) result.job_posting = state.jobPosting.find(job => job.id === row.job_posting_id);
        if (include?.user_hired) result.user_hired = formatRow("user", state.user.find(user => user.id === row.user_id_hired), include.user_hired);
    }
    return result;
}

function addRow(model, data) {
    if (model === "userRole" && state.rejectRoleGrant) throw new Error("Role assignment unavailable");
    const { user_roles: nestedRoles, ...fields } = data;
    const row = { id: state.nextId++, ...fields };
    state[model].push(row);
    if (model === "user") {
        const assignments = nestedRoles?.create || nestedRoles?.createMany?.data || [];
        for (const assignment of Array.isArray(assignments) ? assignments : [assignments]) {
            addRow("userRole", { user_id: row.id, role_id: assignment.role_id ?? assignment.role?.connect?.id });
        }
    }
    return row;
}

function makeModel(model) {
    const find = ({ where } = {}) => state[model].find(row => matches(row, where));
    const findOne = async args => formatRow(model, find(args), args);
    const remove = row => {
        state[model] = state[model].filter(item => item.id !== row.id);
        if (model === "jobPosting") state.applicant = state.applicant.filter(item => item.job_posting_id !== row.id);
    };
    return {
        findFirst: findOne,
        findUnique: findOne,
        findMany: async (args = {}) => {
            if (model === "jobPosting" && state.rejectJobList) throw new Error("Database unavailable");
            const rows = state[model].filter(row => matches(row, args.where));
            const order = Array.isArray(args.orderBy) ? args.orderBy : [args.orderBy || {}];
            rows.sort((left, right) => {
                for (const criteria of order) {
                    for (const [field, direction] of Object.entries(criteria)) {
                        if (left[field] < right[field]) return direction === "asc" ? -1 : 1;
                        if (left[field] > right[field]) return direction === "asc" ? 1 : -1;
                    }
                }
                return 0;
            });
            const start = args.skip || 0;
            return rows.slice(start, args.take === undefined ? undefined : start + args.take).map(row => formatRow(model, row, args));
        },
        groupBy: async ({ by: [field] }) => {
            const groups = new Map();
            for (const row of state[model]) groups.set(row[field], (groups.get(row[field]) || 0) + 1);
            return [...groups].map(([value, count]) => ({ [field]: value, _count: { id: count } }));
        },
        count: async args => state[model].filter(row => matches(row, args?.where)).length,
        create: async args => formatRow(model, addRow(model, args.data), args),
        createMany: async ({ data }) => {
            const rows = Array.isArray(data) ? data : [data];
            for (const row of rows) addRow(model, row);
            return { count: rows.length };
        },
        update: async args => formatRow(model, Object.assign(find(args), args.data), args),
        updateMany: async ({ where, data }) => {
            const records = state[model].filter(row => matches(row, where));
            for (const record of records) Object.assign(record, data);
            return { count: records.length };
        },
        delete: async args => {
            const row = find(args);
            if (!row) throw Object.assign(new Error("Record not found"), { code: "P2025" });
            remove(row);
            return row;
        },
        deleteMany: async ({ where }) => {
            const rows = state[model].filter(row => matches(row, where));
            for (const row of rows) remove(row);
            return { count: rows.length };
        }
    };
}

reset();
const prisma = Object.fromEntries(Object.keys(state).filter(key => Array.isArray(state[key])).map(key => [key, makeModel(key)]));
prisma.$transaction = async operation => {
    const previous = structuredClone(state);
    try {
        return await operation(prisma);
    } catch (error) {
        state = previous;
        throw error;
    }
};

const databasePath = require.resolve("../../src/config/database");
require.cache[databasePath] = { id: databasePath, filename: databasePath, loaded: true, exports: prisma };
const router = require("../../src/routes/recruitment.routes");

function request(method, url, { user, body = {} } = {}) {
    const headers = user ? { authorization: `Bearer ${jwt.sign({ id: user, auth_version: 0, privateStagingSession: true }, jwtSecret)}` } : {};
    const req = {
        app: express(), url, method, headers, body, query: Object.fromEntries(new URL(url, "http://localhost").searchParams), ip: "127.0.0.1",
        get(name) { return this.headers[name.toLowerCase()]; }
    };
    return new Promise((resolve, reject) => {
        const headers = {};
        const res = {
            statusCode: 200,
            headersSent: false,
            setHeader(name, value) { headers[name.toLowerCase()] = value; return this; },
            getHeader(name) { return headers[name.toLowerCase()]; },
            set(name, value) { return this.setHeader(name, value); },
            status(code) { this.statusCode = code; return this; },
            json(response) { resolve({ status: this.statusCode, headers, body: response }); return this; },
            send(response) { return this.json(response); },
            on() { return this; }
        };
        router.handle(req, res, error => {
            if (error) reject(error);
            else resolve({ status: 404 });
        });
    });
}

const publicJob = "/public/jobs/11";
const application = { nama_lengkap: "Pelamar Contoh", email: "pelamar@example.test", nomor_telepon: "081234567890" };
const credentials = { username: "kandidat.pertama", email: "first@example.test", password: "initial-password-for-test", role_id: 2 };

test("public recruitment lists only explicitly published active vacancies without internal data", async () => {
    reset();
    const active = await request("GET", publicJob);
    assert.equal(active.status, 200);
    assert.equal(active.body.data.judul_posisi, "Teknisi Workshop");
    assert.equal(active.headers["cache-control"], "no-store");
    assert.equal("iklan_template" in active.body.data, false);
    assert.equal("pelamar" in active.body.data, false);
    for (const id of [12, 13, 14, 404]) {
        assert.equal((await request("GET", `/public/jobs/${id}`)).status, 404);
    }
    assert.equal((await request("GET", "/applicants")).status, 401);
    assert.equal((await request("POST", "/public/jobs/13/applications", { body: application })).status, 404);
});

test("public application validates input, stays in Baru Masuk, and rejects a repeat application", async () => {
    reset();
    const invalid = await request("POST", publicJob + "/applications", { body: { ...application, nomor_telepon: "12" } });
    assert.equal(invalid.status, 400);
    assert.equal(state.applicant.length, 2);
    const created = await request("POST", publicJob + "/applications", {
        body: { ...application, status: "Diterima", sumber_lamaran: "Walk-in", job_posting_id: 13 }
    });
    assert.equal(created.status, 201);
    const saved = state.applicant.find(row => row.email === application.email);
    assert.equal(saved.sumber_lamaran, "Website");
    assert.equal(saved.status, "Baru Masuk");
    assert.equal(saved.job_posting_id, 11);
    const again = await request("POST", publicJob + "/applications", { body: { ...application, nomor_telepon: "+62 812 3456 7890" } });
    assert.equal(again.status, 409);
    assert.equal(state.applicant.length, 3);
});

test("HR can remove an empty vacancy but cannot erase applicants by deleting an occupied vacancy", async () => {
    reset();
    assert.equal((await request("GET", "/jobs", { user: 3 })).status, 200);
    assert.equal((await request("DELETE", "/jobs/15", { user: 3 })).status, 403);
    const occupied = await request("DELETE", "/jobs/11", { user: 2 });
    assert.equal(occupied.status, 409);
    assert.equal(state.applicant.length, 2);
    assert.equal(state.jobPosting.some(row => row.id === 11), true);
    const empty = await request("DELETE", "/jobs/15", { user: 2 });
    assert.equal(empty.status, 200);
    assert.equal(state.jobPosting.some(row => row.id === 15), false);
});

test("posting, public intake and closure use the same job record, and database errors stay visible", async () => {
    reset();
    const draft = await request("POST", "/jobs", { user: 2, body: { judul_posisi: "Teknisi Baru", departemen: "Teknisi" } });
    assert.equal(draft.status, 201);
    assert.equal(draft.body.data.status, "Draft");
    const job = `/jobs/${draft.body.data.id}`;
    assert.equal((await request("PUT", job, { user: 2, body: { status: "Aktif", is_public: true } })).status, 200);
    assert.equal((await request("GET", "/public" + job)).status, 200);
    assert.equal((await request("POST", "/public" + job + "/applications", { body: application })).status, 201);
    assert.equal((await request("PUT", job, { user: 2, body: { status: "Ditutup" } })).status, 200);
    assert.equal((await request("GET", "/public" + job)).status, 404);
    const withApplicant = await request("GET", job, { user: 2 });
    assert.equal(withApplicant.body.data._count.pelamar, 1);
    state.rejectJobList = true;
    const unavailable = await request("GET", "/jobs", { user: 2 });
    assert.equal(unavailable.status, 500);
    assert.equal(unavailable.body.success, false);
});

test("overview derives intake and interview info from actual applicant records", async () => {
    reset();
    const upcoming = new Date(Date.now() + 86400000).toISOString();
    const configured = await request("POST", "/applicants/32/evaluate", {
        user: 2, body: { status: "Wawancara / Trial", interview_at: upcoming, interview_location: "Workshop" }
    });
    assert.equal(configured.status, 200);
    assert.equal((await request("POST", publicJob + "/applications", { body: application })).status, 201);
    const response = await request("GET", "/stats", { user: 3 });
    assert.equal(response.status, 200);
    assert.equal(response.body.data.total_pelamar, 3);
    assert.equal(response.body.data.baru_masuk, 1);
    assert.equal(response.body.data.trial_wawancara, 1);
    assert.equal(response.body.data.onboarded, 0);
    assert.deepEqual(response.body.data.interviews.map(record => [record.id, record.job_posting.judul_posisi]), [[32, "Teknisi Workshop"]]);
    assert.ok(response.body.data.sumber_stats.some(record => record.sumber === "Website" && record.total === 1));
});

test("HR can review and accept a candidate while only a Super Admin can provision the staff role", async () => {
    reset();
    const hirePath = "/applicants/32/hire";
    assert.equal((await request("POST", hirePath, { user: 1, body: credentials })).status, 409);
    for (const [route, body] of [
        ["/applicants/32/evaluate", { status: "Screening" }],
        ["/applicants/32/evaluate", { status: "Tes Logika & Teknis" }],
        ["/applicants/32/evaluate", { status: "Wawancara / Trial", skor_logika: 78, interview_at: "2026-12-10T02:30:00.000Z", interview_location: "Workshop" }],
        ["/applicants/32/evaluate", { status: "Diterima" }]
    ]) {
        assert.equal((await request("POST", route, { user: 2, body })).status, 200);
    }
    const candidate = state.applicant.find(row => row.id === 32);
    assert.equal(candidate.status, "Diterima");
    assert.equal(candidate.skor_logika, 78);
    assert.equal(candidate.interview_location, "Workshop");
    assert.equal((await request("POST", hirePath, { user: 2, body: credentials })).status, 403);
    assert.equal((await request("POST", hirePath, { user: 1, body: { ...credentials, password: "short" } })).status, 400);
    assert.ok([400, 404].includes((await request("POST", hirePath, { user: 1, body: { ...credentials, role_id: 999 } })).status));
    const result = await request("POST", hirePath, { user: 1, body: credentials });
    assert.equal(result.status, 201);
    const hired = state.applicant.find(row => row.id === 32);
    const newUser = state.user.find(row => row.id === hired.user_id_hired);
    assert.ok(newUser);
    assert.equal(await bcrypt.compare(credentials.password, newUser.password), true);
    assert.ok(state.userRole.some(link => link.user_id === newUser.id && link.role_id === 2));
    assert.equal("password" in result.body.data.staff_user, false);
    assert.equal((await request("POST", hirePath, {
        user: 1, body: { ...credentials, username: "new-username", email: "new@example.test" }
    })).status, 409);
    assert.equal(state.user.length, 4);
});

test("a failed role grant rolls back a hire and a hired candidate cannot be regressed or deleted", async () => {
    reset();
    const hirePath = "/applicants/31/hire";
    state.rejectRoleGrant = true;
    const failure = await request("POST", hirePath, { user: 1, body: credentials });
    assert.equal(failure.status, 500);
    assert.equal(state.user.length, 3);
    assert.equal(state.applicant.find(row => row.id === 31).user_id_hired, null);
    state.rejectRoleGrant = false;
    assert.equal((await request("POST", hirePath, { user: 1, body: credentials })).status, 201);

    for (const [method, route, body] of [
        ["PUT", "/applicants/31", { status: "Screening" }],
        ["POST", "/applicants/31/evaluate", { status: "Ditolak" }],
        ["DELETE", "/applicants/31", {}]
    ]) {
        assert.equal((await request(method, route, { user: 2, body })).status, 409);
    }
    assert.equal(state.applicant.find(row => row.id === 31).status, "Diterima");
    assert.equal(state.user.length, 4);
});
