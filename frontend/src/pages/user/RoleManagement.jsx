import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, BriefcaseBusiness, Check, ClipboardCheck, Copy, Crown, Headset, Link2, Package, Plus, RotateCcw, Search, ShieldCheck, Sparkles, Trash2, UserRoundCheck, Users, Wrench, X } from "lucide-react";
import toast from "react-hot-toast";
import api from "../../services/api";
import PageHeader from "../../components/common/PageHeader";
import ConfirmModal from "../../components/ConfirmModal";

const emptyForm = () => ({ name: "", description: "", icon: undefined, permissionCodes: [] });
const asArray = value => Array.isArray(value) ? value : [];
const permissionCodes = role => asArray(role?.permissions).map(item => item?.code).filter(Boolean);
const sameCodes = (a, b) => a.length === b.length && a.every(code => b.includes(code));
const ICON_OPTIONS = [{ key: "shield", Icon: ShieldCheck }, { key: "briefcase", Icon: BriefcaseBusiness }, { key: "headset", Icon: Headset }, { key: "wrench", Icon: Wrench }, { key: "clipboard", Icon: ClipboardCheck }, { key: "package", Icon: Package }];
const MODULE_LABELS = {
    dashboard: "Dashboard & Laporan",
    customers: "Pelanggan",
    devices: "Perangkat",
    tickets: "Tiket Servis",
    inventory: "Inventaris & Sparepart",
    invoices: "Invoice & Keuangan",
    suppliers: "Supplier & RMA",
    loaners: "Unit Pinjaman (Loaner)",
    sop: "SOP Operasional",
    wiki: "Repair Wiki (Knowledge Teknis)",
    attendance: "Presensi & Cuti",
    recruitment: "Rekrutmen",
    audit: "Log Audit",
    crm: "CRM & Retensi",
    marketing: "Promosi & Kampanye",
    users: "Pengguna",
    roles: "Peran & Akses",
    system: "Database & Pengaturan"
};

function RoleIcon({ role }) {
    const props = { className: "h-[18px] w-[18px]" };
    if (role.slug === "admin") return <ShieldCheck {...props} />;
    if (role.slug === "pimpinan") return <Crown {...props} />;
    if (role.slug === "frontman") return <UserRoundCheck {...props} />;
    if (role.slug === "teknisi") return <Wrench {...props} />;
    const Icon = ICON_OPTIONS.find(option => option.key === role.icon)?.Icon || ShieldCheck;
    return <Icon {...props} />;
}

export default function RoleManagement() {
    const [roles, setRoles] = useState([]);
    const [catalog, setCatalog] = useState([]);
    const [presets, setPresets] = useState([]);
    const [viewImplications, setViewImplications] = useState({});
    const [formDependencies, setFormDependencies] = useState({});
    const [selectedPresetKey, setSelectedPresetKey] = useState("");
    const [filterMode, setFilterMode] = useState("all"); // "all" | "recommended" | "selected"
    const [form, setForm] = useState(emptyForm);
    const [original, setOriginal] = useState(emptyForm);
    const [editing, setEditing] = useState(null);
    const [open, setOpen] = useState(false);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");
    const [saving, setSaving] = useState(false);
    const [search, setSearch] = useState("");
    const [confirmation, setConfirmation] = useState(null);

    const load = async () => {
        try {
            setLoadError("");
            const [rolesResponse, catalogResponse, presetsResponse] = await Promise.all([
                api.get("/roles", { skipCache: true }),
                api.get("/roles/permissions", { skipCache: true }),
                api.get("/roles/presets", { skipCache: true }).catch(() => ({ data: null }))
            ]);
            if (!Array.isArray(rolesResponse.data) || !Array.isArray(catalogResponse.data) || !catalogResponse.data.length) {
                throw new Error("Data peran atau daftar izin tidak tersedia. Coba muat ulang.");
            }
            setRoles(rolesResponse.data);
            setCatalog(catalogResponse.data.filter(item => item?.code && item?.module));
            if (presetsResponse?.data) {
                setPresets(asArray(presetsResponse.data.presets));
                setViewImplications(presetsResponse.data.view_implications || {});
                setFormDependencies(presetsResponse.data.form_dependencies || {});
            }
        } catch (error) {
            setLoadError(error.response?.data?.message || error.message || "Gagal memuat hak akses");
        } finally {
            setLoading(false);
        }
    };
    useEffect(() => { load(); }, []);

    const labelByCode = useMemo(() => Object.fromEntries(catalog.map(item => [item.code, item.label])), [catalog]);
    const presetByKey = useMemo(() => Object.fromEntries(presets.map(p => [p.key, p])), [presets]);
    const mismatchedPresetRoles = useMemo(() => roles.filter(role => {
        const preset = presetByKey[role.slug];
        return preset && !sameCodes(permissionCodes(role), preset.permissions);
    }), [roles, presetByKey]);

    const applyPresetToRoleOneClick = async (targetRoles) => {
        setSaving(true);
        try {
            await Promise.all(targetRoles.map(role => {
                const preset = presetByKey[role.slug];
                if (!preset) return Promise.resolve();
                return api.put(`/roles/${role.id}`, {
                    name: role.name,
                    description: role.description || preset.description || "",
                    icon: role.icon || "shield",
                    permissionCodes: [...new Set(preset.permissions)]
                });
            }));
            toast.success(targetRoles.length > 1 ? `${targetRoles.length} peran berhasil dirapikan sesuai rekomendasi` : `Peran “${targetRoles[0].name}” disesuaikan ke rekomendasi`);
            setConfirmation(null);
            await load();
        } catch (error) {
            toast.error(error.response?.data?.message || "Gagal menyinkronkan peran");
        } finally {
            setSaving(false);
        }
    };

    const activePreset = useMemo(() => presets.find(p => p.key === selectedPresetKey) || null, [presets, selectedPresetKey]);
    const presetCodeSet = useMemo(() => new Set(activePreset?.permissions || []), [activePreset]);

    // Suggest a matching template based on role name while creating/editing without forcing it
    const nameSuggestedPreset = useMemo(() => {
        const clean = form.name.trim().toLowerCase();
        if (!clean || !presets.length) return null;
        let best = null;
        let bestLen = 0;
        for (const preset of presets) {
            for (const kw of preset.keywords || []) {
                if (clean.includes(kw) && kw.length > bestLen) {
                    best = preset;
                    bestLen = kw.length;
                }
            }
        }
        return best && best.key !== selectedPresetKey ? best : null;
    }, [form.name, presets, selectedPresetKey]);

    // Compute permissions automatically implied by selected action permissions
    const derivedReasons = useMemo(() => {
        const reasons = {};
        const selectedSet = new Set(form.permissionCodes);
        const addReason = (target, source) => {
            if (!target || target === source) return;
            (reasons[target] ||= []).push(labelByCode[source] || source);
        };
        for (const code of form.permissionCodes) {
            const mod = code.split(".")[0];
            if (viewImplications[mod] && viewImplications[mod] !== code) addReason(viewImplications[mod], code);
            for (const dep of formDependencies[code] || []) addReason(dep, code);
        }
        // Keep only codes not explicitly checked, or track all for display clarity
        const autoOnly = {};
        for (const [target, sources] of Object.entries(reasons)) {
            if (!selectedSet.has(target)) autoOnly[target] = [...new Set(sources)];
        }
        return autoOnly;
    }, [form.permissionCodes, viewImplications, formDependencies, labelByCode]);

    const effectiveCount = form.permissionCodes.length + Object.keys(derivedReasons).length;

    const presetStats = useMemo(() => {
        if (!activePreset) return null;
        const selected = new Set([...form.permissionCodes, ...Object.keys(derivedReasons)]);
        const recommended = activePreset.permissions || [];
        const matched = recommended.filter(code => selected.has(code)).length;
        const missing = recommended.filter(code => !selected.has(code)).length;
        const extraCodes = form.permissionCodes.filter(code => !presetCodeSet.has(code));
        const extraSensitive = extraCodes.filter(code => {
            const item = catalog.find(c => c.code === code);
            return item?.sensitive;
        });
        return { matched, total: recommended.length, missing, extraCodes, extraSensitive };
    }, [activePreset, form.permissionCodes, derivedReasons, catalog, presetCodeSet]);

    const groups = useMemo(() => {
        const query = search.trim().toLowerCase();
        return catalog.filter(item => {
            if (query && !`${item.module} ${MODULE_LABELS[item.module] || ""} ${item.label} ${item.code}`.toLowerCase().includes(query)) return false;
            if (filterMode === "recommended" && activePreset && !presetCodeSet.has(item.code)) return false;
            if (filterMode === "selected" && !form.permissionCodes.includes(item.code) && !derivedReasons[item.code]) return false;
            if (filterMode === "extra" && (!activePreset || !form.permissionCodes.includes(item.code) || presetCodeSet.has(item.code))) return false;
            return true;
        }).reduce((result, item) => { (result[item.module] ||= []).push(item); return result; }, {});
    }, [catalog, search, filterMode, activePreset, presetCodeSet, form.permissionCodes, derivedReasons]);

    const dirty = form.name !== original.name || form.description !== original.description || form.icon !== original.icon || !sameCodes(form.permissionCodes, original.permissionCodes);
    const finishClose = () => { setOpen(false); setEditing(null); setForm(emptyForm()); setOriginal(emptyForm()); setSelectedPresetKey(""); setFilterMode("all"); setSearch(""); setConfirmation(null); };
    const close = () => dirty ? setConfirmation({ action: "discard" }) : finishClose();
    const begin = role => {
        const next = role ? { name: role.name || "", description: role.description || "", icon: role.icon || "shield", permissionCodes: permissionCodes(role) } : emptyForm();
        setEditing(role || null);
        setForm(next);
        setOriginal({ ...next, permissionCodes: [...next.permissionCodes] });
        setSelectedPresetKey(role && presets.some(p => p.key === role.slug) ? role.slug : "");
        setFilterMode("all");
        setSearch("");
        setOpen(true);
    };
    const duplicateRole = role => {
        const next = {
            name: `${role.name} (Salinan)`,
            description: role.description || "",
            icon: role.icon || "shield",
            permissionCodes: permissionCodes(role)
        };
        setEditing(null);
        setForm(next);
        setOriginal({ ...next, permissionCodes: [...next.permissionCodes] });
        setSelectedPresetKey(presets.some(p => p.key === role.slug) ? role.slug : "");
        setFilterMode("all");
        setSearch("");
        setOpen(true);
    };
    const applyPreset = (preset, mode = "replace") => {
        if (!preset) return;
        setSelectedPresetKey(preset.key);
        setForm(current => ({
            ...current,
            description: !editing && !current.description.trim() && preset.description ? preset.description : current.description,
            permissionCodes: mode === "merge"
                ? [...new Set([...current.permissionCodes, ...preset.permissions])]
                : [...preset.permissions]
        }));
        toast.success(mode === "merge" ? `Izin template “${preset.name}” digabungkan` : `Pre-checklist “${preset.name}” diterapkan`);
    };
    const toggle = code => setForm(current => ({ ...current, permissionCodes: current.permissionCodes.includes(code) ? current.permissionCodes.filter(value => value !== code) : [...current.permissionCodes, code] }));
    const toggleGroup = (items, enable) => setForm(current => {
        const codes = items.map(item => item.code);
        return { ...current, permissionCodes: enable ? [...new Set([...current.permissionCodes, ...codes])] : current.permissionCodes.filter(code => !codes.includes(code)) };
    });
    const saveRequest = event => {
        event.preventDefault();
        if (!catalog.length) return toast.error("Daftar izin belum tersedia. Muat ulang sebelum menyimpan.");
        if (!form.name.trim()) return toast.error("Nama peran wajib diisi");
        setConfirmation({ action: "save", step: 1 });
    };
    const save = async () => {
        setSaving(true);
        try {
            const payload = { ...form, name: form.name.trim(), description: form.description.trim(), permissionCodes: [...new Set(form.permissionCodes)] };
            if (editing) await api.put(`/roles/${editing.id}`, payload);
            else await api.post("/roles", payload);
            toast.success("Peran berhasil disimpan");
            finishClose();
            await load();
        } catch (error) {
            toast.error(error.response?.data?.message || "Gagal menyimpan peran");
        } finally { setSaving(false); }
    };
    const remove = async role => {
        setSaving(true);
        try { await api.delete(`/roles/${role.id}`); toast.success("Peran dihapus"); setConfirmation(null); await load(); }
        catch (error) { toast.error(error.response?.data?.message || "Peran tidak dapat dihapus"); }
        finally { setSaving(false); }
    };

    if (loading) return <div className="p-4 text-sm text-slate-500">Memuat pengaturan akses…</div>;
    if (loadError) return <div className="mx-auto max-w-xl rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-slate-800"><p>{loadError}</p><button type="button" className="btn-secondary mt-4" onClick={() => { setLoading(true); load(); }}>Coba lagi</button></div>;
    return <div className="mx-auto max-w-7xl space-y-4 p-3 sm:p-6">
        <PageHeader
            icon={ShieldCheck}
            title="Peran & Hak Akses"
            subtitle="Kelola peran dan izin akses tim secara modular (misal membedakan Staff vs Kepala Divisi untuk kelola SOP & distribusi tiket)"
            actions={(
                <button
                    type="button"
                    onClick={() => begin()}
                    className="h-9 inline-flex items-center justify-center gap-1.5 px-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs transition-colors cursor-pointer whitespace-nowrap"
                >
                    <Plus className="h-4 w-4 shrink-0" />
                    <span>Tambah Peran</span>
                </button>
            )}
        />
        {mismatchedPresetRoles.length > 0 && <section className="rounded-2xl border border-amber-200 bg-amber-50/90 p-4 shadow-2xs flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-start gap-3 min-w-0"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700"><Sparkles className="h-4 w-4" /></span><div className="min-w-0"><h2 className="text-xs sm:text-sm font-bold text-amber-950">One-Click Sinkronisasi Rekomendasi ({mismatchedPresetRoles.length} Peran)</h2><p className="mt-0.5 text-xs text-amber-800 break-words">Peran bawaan berikut berbeda dari standar rekomendasi terbaru: <strong className="font-semibold">{mismatchedPresetRoles.map(r => r.name).join(", ")}</strong>.</p></div></div><button type="button" onClick={() => setConfirmation({ action: "sync-presets", roles: mismatchedPresetRoles })} className="btn-primary shrink-0 w-full sm:w-auto bg-amber-600 hover:bg-amber-700 border-amber-600">Rapikan Semua ({mismatchedPresetRoles.length})</button></section>}
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{roles.map(role => { const matchedPreset = presetByKey[role.slug]; const needsPresetSync = matchedPreset && !sameCodes(permissionCodes(role), matchedPreset.permissions); return <article key={role.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs min-w-0"><div className="flex items-start justify-between gap-3"><div className="flex gap-3 min-w-0"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-blue-100 bg-blue-50 text-blue-600"><RoleIcon role={role} /></span><div className="min-w-0"><h2 className="text-sm font-bold text-slate-800 break-words">{role.name}</h2><div className="mt-0.5 flex flex-wrap items-center gap-1.5">{role.is_system && <span className="text-2xs font-semibold tracking-wide text-slate-400">PERAN BAWAAN</span>}{needsPresetSync && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-2xs font-semibold text-amber-800">Perlu dirapikan</span>}</div></div></div>{!role.is_system && <button type="button" onClick={() => setConfirmation({ action: "delete", step: 1, role })} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 shrink-0" aria-label={`Hapus ${role.name}`}><Trash2 className="h-4 w-4" /></button>}</div><p className="mt-3 min-h-9 text-xs text-slate-500 break-words">{role.description || "Peran akses operasional."}</p><div className="mt-4 flex flex-wrap items-center gap-y-2 border-t border-slate-100 pt-3 text-xs text-slate-500"><span className="inline-flex items-center gap-1.5"><Users className="h-3.5 w-3.5" /> {role._count?.users || 0} user</span><span className="ml-3">{permissionCodes(role).length} izin</span><div className="ml-auto flex flex-wrap items-center gap-1 shrink-0">{needsPresetSync && <button type="button" onClick={() => setConfirmation({ action: "sync-presets", roles: [role] })} className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200 px-2 py-1 text-amber-800 font-semibold hover:bg-amber-100 cursor-pointer" title={`Sesuaikan ${role.name} ke template rekomendasi`}><RotateCcw className="h-3 w-3" /> Sesuaikan</button>}<button type="button" onClick={() => duplicateRole(role)} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100 cursor-pointer" title={`Duplikat peran ${role.name}`}><Copy className="h-3.5 w-3.5" /> Duplikat</button><button type="button" onClick={() => begin(role)} className="rounded-md px-2 py-1 font-semibold text-blue-600 hover:bg-blue-50 cursor-pointer">Atur</button></div></div></article>; })}</section>
        {open && createPortal(<div className="modal-shell z-[100] bg-slate-900/50"><form onSubmit={saveRequest} className="modal-panel h-[88dvh] max-h-[88dvh] max-w-5xl"><header className="modal-header flex items-center justify-between"><div><h2 className="font-bold text-slate-800">{editing ? `Atur ${editing.name}` : "Buat Peran Baru"}</h2><p className="text-xs text-slate-500">Atur informasi peran, template pre-checklist, dan izin aksesnya.</p></div><button type="button" onClick={close} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Tutup"><X className="h-4 w-4" /></button></header><div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:grid lg:grid-cols-[300px_minmax(0,1fr)]"><aside className="max-h-[42%] shrink-0 overflow-y-auto lg:max-h-none lg:shrink border-b border-slate-200 bg-slate-50 p-4 custom-scrollbar lg:border-b-0 lg:border-r sm:p-5"><h3 className="text-sm font-bold text-slate-800">Informasi Peran</h3><label className="mt-4 block text-xs font-semibold text-slate-700">Nama Peran<input required maxLength="80" value={form.name} onChange={event => setForm(current => ({ ...current, name: event.target.value }))} className="input-base mt-1.5 w-full" placeholder="Mis. Kepala Teknisi" /></label>{nameSuggestedPreset && <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-2 text-2xs text-indigo-800"><span className="inline-flex items-center gap-1.5 min-w-0"><Sparkles className="h-3.5 w-3.5 shrink-0 text-indigo-600" /><span className="truncate">Saran: <strong>{nameSuggestedPreset.name}</strong></span></span><button type="button" onClick={() => applyPreset(nameSuggestedPreset, form.permissionCodes.length ? "merge" : "replace")} className="shrink-0 rounded-md bg-indigo-600 px-2 py-1 font-semibold text-white hover:bg-indigo-700 cursor-pointer">Pakai</button></div>}<label className="mt-3 block text-xs font-semibold text-slate-700">Deskripsi<input maxLength="255" value={form.description} onChange={event => setForm(current => ({ ...current, description: event.target.value }))} className="input-base mt-1.5 w-full" /></label>{presets.length > 0 && <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3 space-y-2"><div className="flex items-center justify-between gap-2"><span className="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5 text-blue-600" /> Template Rekomendasi</span></div><select value={selectedPresetKey} onChange={event => setSelectedPresetKey(event.target.value)} className="input-base w-full text-xs"><option value="">-- Pilih template acuan --</option>{presets.map(preset => <option key={preset.key} value={preset.key}>{preset.name} ({preset.permissions.length} izin)</option>)}</select>{activePreset && <div className="flex flex-wrap gap-1.5 pt-1"><button type="button" onClick={() => applyPreset(activePreset, "replace")} className="flex-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-2xs font-semibold text-white hover:bg-blue-700 cursor-pointer">Terapkan</button><button type="button" onClick={() => applyPreset(activePreset, "merge")} className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-2xs font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer">+ Gabung</button>{editing && editing.slug === activePreset.key && !sameCodes(form.permissionCodes, activePreset.permissions) && <button type="button" onClick={() => applyPreset(activePreset, "replace")} title="Kembalikan ke rekomendasi bawaan" className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"><RotateCcw className="h-3.5 w-3.5" /></button>}</div>}</div>}<div className="mt-4 space-y-2 rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs text-blue-900"><p><strong>{form.permissionCodes.length}</strong> izin dipilih{Object.keys(derivedReasons).length > 0 && <span className="text-blue-700"> (+{Object.keys(derivedReasons).length} turunan otomatis = {effectiveCount} efektif)</span>}</p>{presetStats && <p className="text-2xs text-blue-800 border-t border-blue-200/70 pt-2">Kesesuaian <strong>{activePreset.name}</strong>: <strong>{presetStats.matched}/{presetStats.total}</strong> rekomendasi aktif{presetStats.missing > 0 ? ` • ${presetStats.missing} belum dicentang` : " • Lengkap"}</p>}{presetStats?.extraCodes?.length > 0 && <div className="text-2xs text-amber-900 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-2 space-y-1.5"><p className="flex items-start gap-1.5"><AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600" /><span><strong>{presetStats.extraCodes.length}</strong> izin aktif di luar rekomendasi {activePreset.name}{presetStats.extraSensitive.length > 0 ? ` (${presetStats.extraSensitive.length} sensitif)` : ""}.</span></p><button type="button" onClick={() => applyPreset(activePreset, "replace")} className="w-full rounded bg-amber-600 px-2 py-1 text-2xs font-semibold text-white hover:bg-amber-700 cursor-pointer">Rapikan sesuai rekomendasi</button></div>}</div></aside><section className="min-h-0 flex-1 overflow-y-auto p-4 custom-scrollbar sm:p-5"><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><h3 className="text-sm font-bold text-slate-800">Konfigurasi Izin</h3><p className="text-xs text-slate-500">Izin bertanda <span className="font-semibold text-emerald-700">Disarankan</span> sesuai template; izin lihat aktif otomatis bila fitur membutuhkannya.</p></div><label className="relative sm:w-56 shrink-0"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={search} onChange={event => setSearch(event.target.value)} className="input-base w-full pl-9" placeholder="Cari izin…" /></label></div><div className="mt-3 flex flex-wrap items-center gap-1.5">{[{ id: "all", label: "Semua Izin" }, ...(activePreset ? [{ id: "recommended", label: `Rekomendasi (${activePreset.permissions.length})` }] : []), { id: "selected", label: `Aktif (${effectiveCount})` }, ...(activePreset && presetStats?.extraCodes?.length ? [{ id: "extra", label: `Di luar rekomendasi (${presetStats.extraCodes.length})` }] : [])].map(tab => <button key={tab.id} type="button" onClick={() => setFilterMode(tab.id)} className={`rounded-lg px-2.5 py-1 text-2xs font-semibold border transition-colors cursor-pointer ${filterMode === tab.id ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}>{tab.label}</button>)}</div><div className="mt-4">{Object.entries(groups).map(([module, items]) => { const selected = items.filter(item => form.permissionCodes.includes(item.code) || derivedReasons[item.code]); const all = items.length > 0 && items.every(item => form.permissionCodes.includes(item.code)); return <section key={module} className="border-b border-slate-100 py-4 first:pt-0 last:border-0"><div className="flex items-center justify-between gap-3"><div><h4 className="text-sm font-semibold text-slate-800">{MODULE_LABELS[module] || module}</h4><p className="text-xs text-slate-500">{selected.length} dari {items.length} izin</p></div><button type="button" onClick={() => toggleGroup(items, !all)} className="text-xs font-semibold text-blue-600 cursor-pointer">{all ? "Batalkan semua" : "Pilih semua"}</button></div><div className="mt-3 grid gap-2 sm:grid-cols-2">{items.map(item => { const checked = form.permissionCodes.includes(item.code); const derivedFrom = derivedReasons[item.code]; const isRecommended = activePreset && presetCodeSet.has(item.code); return <label key={item.code} title={item.risk_note || (derivedFrom ? `Otomatis aktif karena membutuhkan izin ini untuk: ${derivedFrom.join(", ")}` : undefined)} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-xs transition-colors ${checked ? "border-blue-200 bg-blue-50 text-blue-900" : derivedFrom ? "border-indigo-200 bg-indigo-50/70 text-indigo-900" : isRecommended ? "border-emerald-200 bg-emerald-50/40 text-slate-700 hover:bg-emerald-50/70" : "border-transparent bg-slate-50 text-slate-600 hover:bg-slate-100"}`}><input className="h-4 w-4 shrink-0 cursor-pointer accent-blue-600" type="checkbox" checked={checked || Boolean(derivedFrom)} onChange={() => toggle(item.code)} /><div className="flex-1 min-w-0"><span className="block">{item.label}</span><div className="flex flex-wrap items-center gap-1 mt-0.5">{isRecommended && <span className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-2xs font-semibold ${checked || derivedFrom ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{checked || derivedFrom ? <Check className="h-2.5 w-2.5" /> : null}Disarankan</span>}{activePreset && checked && !isRecommended && <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-2xs font-semibold text-amber-800">Di luar rekomendasi</span>}{derivedFrom && <span className="inline-flex items-center gap-0.5 rounded bg-indigo-100 px-1.5 py-0.5 text-2xs font-semibold text-indigo-800"><Link2 className="h-2.5 w-2.5" />Turunan</span>}{item.sensitive && <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 text-2xs font-semibold text-rose-800">Sensitif</span>}</div></div><span className="text-2xs font-semibold text-slate-400 shrink-0">{item.action === "view" ? "LIHAT" : "AKSI"}</span></label>; })}</div></section>; })}{!Object.keys(groups).length && <p className="py-10 text-center text-sm text-slate-500">Izin tidak ditemukan.</p>}</div></section></div><footer className="modal-footer"><button type="button" className="btn-secondary" onClick={close}>Batal</button><button type="submit" className="btn-primary" disabled={saving}>{saving ? "Menyimpan…" : "Simpan Peran"}</button></footer></form></div>, document.body)}
        <ConfirmModal isOpen={confirmation?.action === "save"} title={confirmation?.step === 1 ? "Tinjau perubahan peran" : "Verifikasi terakhir"} message={confirmation?.step === 1 ? `Peran “${form.name}” akan memiliki ${form.permissionCodes.length} izin langsung (${effectiveCount} efektif dengan turunan).${presetStats?.extraSensitive?.length ? ` Catatan: terdapat ${presetStats.extraSensitive.length} izin sensitif di luar rekomendasi template.` : ""} Lanjutkan untuk verifikasi akhir.` : "Anda akan menerapkan perubahan hak akses. Tindakan ini langsung berlaku untuk pengguna terkait."} confirmText={confirmation?.step === 1 ? "Lanjutkan" : "Ya, simpan perubahan"} onCancel={() => setConfirmation(null)} onConfirm={() => confirmation?.step === 1 ? setConfirmation({ action: "save", step: 2 }) : save()} loading={saving} variant={confirmation?.step === 2 ? "warning" : "primary"} />
        <ConfirmModal isOpen={confirmation?.action === "delete"} title={confirmation?.step === 1 ? "Hapus peran?" : "Verifikasi penghapusan"} message={confirmation?.step === 1 ? `Peran “${confirmation?.role?.name}” akan dihapus. Lanjutkan untuk verifikasi akhir.` : "Penghapusan peran tidak dapat dibatalkan."} confirmText={confirmation?.step === 1 ? "Lanjutkan" : "Ya, hapus peran"} onCancel={() => setConfirmation(null)} onConfirm={() => confirmation?.step === 1 ? setConfirmation(current => ({ ...current, step: 2 })) : remove(confirmation?.role)} loading={saving} isDanger />
        <ConfirmModal isOpen={confirmation?.action === "discard"} title="Buang perubahan?" message="Perubahan peran yang belum disimpan akan hilang. Anda yakin ingin menutup editor?" confirmText="Ya, buang perubahan" cancelText="Lanjut edit" onCancel={() => setConfirmation(null)} onConfirm={finishClose} variant="warning" />
        <ConfirmModal isOpen={confirmation?.action === "sync-presets"} title={confirmation?.roles?.length > 1 ? `Rapikan ${confirmation.roles.length} peran sekaligus?` : `Sesuaikan peran “${confirmation?.roles?.[0]?.name}”?`} message={confirmation?.roles?.length > 1 ? `Peran (${confirmation.roles.map(r => r.name).join(", ")}) akan disinkronkan ke daftar izin rekomendasi terbaru.` : `Izin peran “${confirmation?.roles?.[0]?.name}” akan disinkronkan ke template rekomendasi terbaru.`} confirmText="Ya, sesuaikan sekarang" onCancel={() => setConfirmation(null)} onConfirm={() => applyPresetToRoleOneClick(confirmation?.roles || [])} loading={saving} variant="warning" />
    </div>;
}
