import { useState, useEffect } from "react";
import toast from "react-hot-toast";
import { MessageSquare, Send, CheckCircle2, AlertTriangle, ExternalLink, RefreshCw } from "lucide-react";
import api from "../../services/api";
import PageHeader from "../../components/common/PageHeader";
import CustomSelect from "../../components/common/CustomSelect";

export default function WhatsappCenterPage() {
    const [statusData, setStatusData] = useState(null);
    const [logs, setLogs] = useState([]);
    const [phone, setPhone] = useState("");
    const [nama, setNama] = useState("");
    const [kode, setKode] = useState("");
    const [eventType, setEventType] = useState("tiket_masuk");
    const [message, setMessage] = useState("");
    const [sending, setSending] = useState(false);
    const [lastFallbackUrl, setLastFallbackUrl] = useState(null);

    useEffect(() => {
        loadAll();
    }, []);

    async function loadAll() {
        try {
            const [stRes, logRes] = await Promise.all([
                api.get("/whatsapp/status"),
                api.get("/whatsapp/logs"),
            ]);
            setStatusData(stRes.data);
            setLogs(Array.isArray(logRes.data) ? logRes.data : []);
            if (!message && stRes.data?.templates?.[0]) {
                setMessage(stRes.data.templates[0].body);
            }
        } catch {
            toast.error("Gagal memuat status WhatsApp Gateway");
        }
    }

    function applyTemplate(tplId) {
        setEventType(tplId);
        const tpl = (statusData?.templates || []).find((t) => t.id === tplId);
        if (!tpl) return;
        const filled = tpl.body
            .replace(/\{\{nama\}\}/g, nama.trim() || "Pelanggan")
            .replace(/\{\{kode\}\}/g, kode.trim() || "-");
        setMessage(filled);
    }

    async function handleSend(e) {
        e.preventDefault();
        setSending(true);
        setLastFallbackUrl(null);
        try {
            const res = await api.post("/whatsapp/send", {
                phone: phone.trim(),
                nama: nama.trim() || null,
                event_type: eventType,
                message: message.trim(),
            });
            toast.success(res.data?.message || "Pesan diproses!");
            if (res.data?.data?.waMeUrl && res.data?.data?.status !== "terkirim") {
                setLastFallbackUrl(res.data.data.waMeUrl);
            }
            loadAll();
        } catch (err) {
            toast.error(err.response?.data?.message || "Gagal mengirim pesan WhatsApp");
        } finally {
            setSending(false);
        }
    }

    return (
        <div className="space-y-5">
            <PageHeader
                icon={MessageSquare}
                title="WhatsApp Automation Gateway"
                subtitle="Kirim notifikasi otomatis via Fonnte / Wablas / Webhook dengan fallback aman wa.me dan log audit"
                actions={(
                    <button type="button" onClick={loadAll} className="h-9 px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Muat Ulang</span>
                    </button>
                )}
            />

            {/* Gateway Status Banner */}
            {statusData && (
                <div className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${statusData.gateway?.isLive ? "bg-emerald-50 border-emerald-200" : "bg-amber-50 border-amber-200"}`}>
                    <div className="flex items-center gap-3">
                        {statusData.gateway?.isLive ? <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" /> : <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />}
                        <div className="text-xs">
                            <p className="font-bold text-slate-900">
                                {statusData.gateway?.isLive
                                    ? `Gateway Live Aktif (Provider: ${statusData.gateway.provider.toUpperCase()})`
                                    : "Gateway dalam Mode Simulasi + Fallback wa.me"}
                            </p>
                            <p className="text-slate-600 mt-0.5">
                                {statusData.gateway?.isLive
                                    ? "Notifikasi dikirim otomatis langsung ke nomor WhatsApp tujuan."
                                    : "Untuk kirim otomatis tanpa klik, isi WA_PROVIDER (fonnte/wablas/webhook) dan WA_API_TOKEN di environment server."}
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-3 text-xs font-mono">
                        <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200">Terkirim: <strong className="text-emerald-600">{statusData.stats?.terkirim || 0}</strong></span>
                        <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200">Simulasi: <strong className="text-amber-600">{statusData.stats?.simulasi || 0}</strong></span>
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Composer */}
                <form onSubmit={handleSend} className="lg:col-span-5 bg-white p-5 rounded-2xl border border-slate-200 space-y-3.5 text-xs">
                    <h3 className="font-bold text-sm text-slate-900">Kirim Pesan / Uji Template</h3>
                    <div>
                        <label className="block font-bold text-slate-700 mb-1">Pilih Template Cepat</label>
                        <CustomSelect value={eventType} onChange={(e) => applyTemplate(e.target.value)} label="Template">
                            {(statusData?.templates || []).map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                            <option value="manual">Pesan Manual Bebas</option>
                        </CustomSelect>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="min-w-0">
                            <label className="block font-bold text-slate-700 mb-1">No. WhatsApp Tujuan *</label>
                            <input type="text" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0812xxxxxxxx" className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs sm:text-sm" />
                        </div>
                        <div className="min-w-0">
                            <label className="block font-bold text-slate-700 mb-1">Nama Penerima</label>
                            <input type="text" value={nama} onChange={(e) => setNama(e.target.value)} placeholder="Budi Santoso" className="w-full h-10 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm" />
                        </div>
                    </div>
                    <div>
                        <label className="block font-bold text-slate-700 mb-1">No. Tiket / ID Kandidat (Opsional)</label>
                        <input type="text" value={kode} onChange={(e) => setKode(e.target.value)} placeholder="215262 / KA-20261213-001" className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-xl font-mono" />
                    </div>
                    <div>
                        <label className="block font-bold text-slate-700 mb-1">Isi Pesan *</label>
                        <textarea rows={4} required value={message} onChange={(e) => setMessage(e.target.value)} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl leading-relaxed" />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <button type="submit" disabled={sending} className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer">
                            <Send className="w-3.5 h-3.5" />
                            <span>{sending ? "Mengirim..." : "Kirim via Gateway"}</span>
                        </button>
                        {lastFallbackUrl && (
                            <a href={lastFallbackUrl} target="_blank" rel="noopener noreferrer" className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1.5">
                                <span>Buka di WhatsApp</span>
                                <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                        )}
                    </div>
                </form>

                {/* Log Table */}
                <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70 font-bold text-xs text-slate-800 uppercase tracking-wider">
                        Riwayat Pengiriman WhatsApp (100 Terakhir)
                    </div>
                    <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto custom-scrollbar">
                        {logs.length === 0 ? (
                            <div className="p-10 text-center text-xs text-slate-400">Belum ada log pengiriman WhatsApp.</div>
                        ) : logs.map((l) => (
                            <div key={l.id} className="p-3.5 text-xs space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-slate-900">{l.tujuan_nama || l.tujuan_telepon} <span className="font-mono font-normal text-slate-500">({l.tujuan_telepon})</span></span>
                                    <span className={`px-2 py-0.5 rounded-full text-3xs font-bold uppercase ${l.status === "terkirim" ? "bg-emerald-100 text-emerald-700" : l.status === "gagal" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-700"}`}>
                                        {l.status} · {l.provider}
                                    </span>
                                </div>
                                <p className="text-slate-600 line-clamp-2">{l.pesan}</p>
                                <p className="text-3xs text-slate-400">{new Date(l.created_at).toLocaleString("id-ID")} · {l.event_type}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}
