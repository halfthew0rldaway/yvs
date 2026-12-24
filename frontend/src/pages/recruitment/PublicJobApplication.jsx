import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { Briefcase, CheckCircle2, MapPin } from "lucide-react";
import api from "../../services/api";
import { formatJobSalary } from "./jobPresets";

const inputClass = "mt-1.5 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base font-normal text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 sm:text-sm";

const fields = [
    { name: "nama_lengkap", label: "Nama lengkap", required: true, autoComplete: "name", maxLength: 150 },
    { name: "nomor_telepon", label: "Nomor WhatsApp", required: true, type: "tel", autoComplete: "tel", maxLength: 30 },
    { name: "email", label: "Email", type: "email", autoComplete: "email", maxLength: 150 },
    { name: "alamat", label: "Kota / Alamat domisili", maxLength: 255 },
    { name: "pendidikan", label: "Pendidikan terakhir (SMK/SMA/D3/S1)", maxLength: 100 },
    { name: "nama_sekolah", label: "Nama sekolah / kampus", maxLength: 150 },
    { name: "jurusan", label: "Jurusan (mis. TKJ, Elektronika)", maxLength: 150 },
    { name: "tahun_lulus", label: "Tahun lulus", type: "number", min: 1990, max: 2035 },
    { name: "pengalaman_thn", label: "Pengalaman kerja (tahun)", type: "number", min: 0, max: 80 },
    { name: "resume_url", label: "Tautan CV (Google Drive / PDF)", type: "url", placeholder: "https://drive.google.com/...", maxLength: 255 },
    { name: "portofolio_url", label: "Tautan portofolio (opsional)", type: "url", placeholder: "https://", maxLength: 255 }
];

const textareaFields = [
    { name: "pengalaman_kerja_detail", label: "Ringkasan pengalaman kerja / PKL", placeholder: "Ceritakan pengalaman kerja, magang/PKL, atau proyek perbaikan perangkat...", maxLength: 2500 },
    { name: "keahlian_teknis", label: "Keahlian teknis (Hardware / Software / Jaringan)", placeholder: "Contoh: rakit PC, bongkar laptop, instalasi Windows, troubleshooting jaringan...", maxLength: 2500 },
    { name: "motivasi", label: "Motivasi melamar di KomputerAwet / Yangversa", placeholder: "Apa yang membuat Anda tertarik bergabung bersama tim kami?", maxLength: 2000 }
];

function JobApplication({ jobId }) {
    const [job, setJob] = useState(null);
    const [status, setStatus] = useState("loading");
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState("");
    const [candidateCode, setCandidateCode] = useState(null);
    const submitLock = useRef(false);
    const successHeading = useRef(null);
    const endpoint = `/recruitment/public/jobs/${encodeURIComponent(jobId)}`;

    useEffect(() => {
        let current = true;
        api.get(endpoint, { skipCache: true })
            .then(({ data }) => {
                if (!current) return;
                setJob(data?.data ?? null);
                setStatus(data?.data ? "ready" : "unavailable");
            })
            .catch(err => {
                if (!current) return;
                setStatus(err.response?.status === 404 ? "unavailable" : "error");
            });
        return () => { current = false; };
    }, [endpoint, loadAttempt]);

    useEffect(() => {
        if (status === "submitted") successHeading.current?.focus();
    }, [status]);

    async function submit(event) {
        event.preventDefault();
        if (submitLock.current) return;
        const form = new FormData(event.currentTarget);
        const payload = Object.fromEntries(
            fields.map(({ name }) => [name, String(form.get(name) ?? "").trim()])
                .filter(([, value]) => value !== "")
        );
        if (payload.pengalaman_thn !== undefined) payload.pengalaman_thn = Number(payload.pengalaman_thn);
        if (payload.tahun_lulus !== undefined) payload.tahun_lulus = Number(payload.tahun_lulus);
        payload.lulusan_baru = form.get("lulusan_baru") === "on";
        const profilDetail = Object.fromEntries(
            textareaFields.map(({ name }) => [name, String(form.get(name) ?? "").trim()])
                .filter(([, value]) => value !== "")
        );
        if (Object.keys(profilDetail).length > 0) payload.profil_detail = profilDetail;
        payload.website = String(form.get("website") ?? "");
        submitLock.current = true;
        setSubmitting(true);
        setSubmitError("");
        try {
            const res = await api.post(`${endpoint}/applications`, payload);
            setCandidateCode(res.data?.kode_kandidat || null);
            setStatus("submitted");
        } catch (err) {
            if (err.response?.status === 404) {
                setStatus("unavailable");
            } else {
                setSubmitError(err.response?.data?.message || "Lamaran belum terkirim. Periksa koneksi lalu coba lagi.");
            }
        } finally {
            submitLock.current = false;
            setSubmitting(false);
        }
    }

    const salary = job ? formatJobSalary(job.gaji_min, job.gaji_max) : "";
    return (
        <main className="min-h-screen bg-slate-50 text-slate-900">
            <header className="border-b border-slate-200 bg-white">
                <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-4 sm:px-6">
                    <img src="/logo-yangversa.png" alt="" width="36" height="36" className="h-9 w-9 object-contain" />
                    <span className="font-bold">Yangversa Computer</span>
                </div>
            </header>

            <div className="mx-auto max-w-6xl px-4 pb-12 pt-8 sm:px-6 sm:pt-12">
                {status === "loading" ? (
                    <p role="status" className="text-sm text-slate-600">Memuat lowongan…</p>
                ) : status === "unavailable" ? (
                    <section className="max-w-xl rounded-2xl border border-slate-200 bg-white p-6">
                        <h1 className="text-xl font-bold">Lowongan tidak tersedia</h1>
                        <p className="mt-2 text-sm leading-6 text-slate-600">Lowongan ini sudah ditutup atau tautannya tidak berlaku.</p>
                    </section>
                ) : status === "error" ? (
                    <section className="max-w-xl rounded-2xl border border-slate-200 bg-white p-6">
                        <h1 className="text-xl font-bold">Lowongan belum bisa dimuat</h1>
                        <p className="mt-2 text-sm text-slate-600">Periksa koneksi internet lalu coba lagi.</p>
                        <button type="button" onClick={() => { setStatus("loading"); setLoadAttempt(value => value + 1); }} className="mt-4 min-h-11 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700">
                            Coba lagi
                        </button>
                    </section>
                ) : (
                    <div className="grid items-start gap-8 lg:grid-cols-2 lg:gap-12">
                        <article className="min-w-0">
                            <h1 className="text-3xl font-bold leading-tight sm:text-4xl">{job.judul_posisi}</h1>
                            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-700">
                                {job.tipe_kerja && <span className="inline-flex items-center gap-2"><Briefcase size={16} className="text-blue-600" aria-hidden="true" />{job.tipe_kerja}</span>}
                                {job.lokasi && <span className="inline-flex items-center gap-2"><MapPin size={16} className="text-blue-600" aria-hidden="true" />{job.lokasi}</span>}
                                {job.departemen && <span>{job.departemen}</span>}
                            </div>
                            {salary && <p className="mt-4 text-sm font-semibold text-slate-800">{salary} / bulan</p>}
                            <div className="mt-6 space-y-5 border-t border-slate-200 pt-5">
                                {[
                                    ["Tanggung jawab", job.deskripsi],
                                    ["Kualifikasi", job.kualifikasi]
                                ].map(([label, content]) => content ? (
                                    <section key={label}>
                                        <h2 className="font-semibold">{label}</h2>
                                        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-slate-700">{content}</p>
                                    </section>
                                ) : null)}
                            </div>
                        </article>

                        {status === "submitted" ? (
                            <section className="rounded-2xl border border-emerald-200 bg-white p-6">
                                <CheckCircle2 size={28} className="mb-3 text-emerald-600" aria-hidden="true" />
                                <h2 ref={successHeading} tabIndex={-1} className="text-xl font-bold">Lamaran sudah terkirim</h2>
                                {candidateCode && (
                                    <p className="mt-2 inline-flex items-center rounded-lg bg-slate-900 px-3 py-1 font-mono text-xs font-bold text-white">
                                        ID Kandidat: {candidateCode}
                                    </p>
                                )}
                                <p className="mt-2 text-sm leading-6 text-slate-700">Tim rekrutmen akan meninjau lamaran dan menghubungi Anda jika ada tahap lanjutan.</p>
                            </section>
                        ) : (
                            <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                                <h2 className="text-xl font-bold">Kirim lamaran</h2>
                                <p className="mt-1 text-sm text-slate-600">Nama dan nomor WhatsApp wajib diisi.</p>
                                <form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2">
                                    {fields.map(({ name, label, type = "text", ...props }) => (
                                        <label key={name} className={`block text-sm font-medium text-slate-800 ${type === "url" ? "sm:col-span-2" : ""}`}>
                                            {label}
                                            <input name={name} type={type} className={inputClass} {...props} />
                                        </label>
                                    ))}
                                    <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 sm:col-span-2 cursor-pointer">
                                        <input type="checkbox" name="lulusan_baru" className="h-4 w-4 rounded border-slate-300 text-blue-600" />
                                        <span>Saya lulusan baru (Fresh Graduate)</span>
                                    </label>
                                    {textareaFields.map(({ name, label, placeholder, maxLength }) => (
                                        <label key={name} className="block text-sm font-medium text-slate-800 sm:col-span-2">
                                            {label}
                                            <textarea name={name} rows={3} placeholder={placeholder} maxLength={maxLength} className={inputClass} />
                                        </label>
                                    ))}
                                    <label className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
                                        Situs web<input name="website" tabIndex={-1} autoComplete="off" />
                                    </label>
                                    <p className="text-xs leading-5 text-slate-600 sm:col-span-2">Data yang Anda kirim digunakan tim rekrutmen untuk meninjau lamaran ini.</p>
                                    {submitError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 sm:col-span-2">{submitError}</p>}
                                    <button type="submit" disabled={submitting} className="min-h-11 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60 sm:col-span-2">
                                        {submitting ? "Mengirim lamaran…" : "Kirim lamaran"}
                                    </button>
                                </form>
                            </section>
                        )}
                    </div>
                )}
            </div>
        </main>
    );
}

export default function PublicJobApplication() {
    const { id } = useParams();
    return <JobApplication key={id} jobId={id} />;
}
