import { useEffect, useState, useMemo } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import {
    ArrowLeft,
    BookOpen,
    Clock,
    Search,
    Share2,
    Check,
    MessageCircle,
    Wrench,
    Sparkles,
    ChevronRight,
    User,
    Tag
} from "lucide-react";
import api from "../../services/api";
import "../../components/tracking-exp/TrackingExp.css";

const PERSONA_FILTERS = [
    "Semua",
    "Pelajar & Mahasiswa",
    "Pekerja Kantoran",
    "Desainer & Kreator",
    "Gamer & Workstation",
    "Pengguna Printer & UMKM",
    "Umum"
];

function formatDateId(value) {
    if (!value) return "";
    try {
        return new Date(value).toLocaleDateString("id-ID", {
            day: "numeric",
            month: "long",
            year: "numeric"
        });
    } catch (_) {
        return "";
    }
}

function estimateReadMinutes(article) {
    const words = [article?.judul, article?.gejala, article?.penyebab, article?.solusi_langkah]
        .filter(Boolean)
        .join(" ")
        .trim()
        .split(/\s+/).length;
    return Math.max(1, Math.round(words / 180));
}

export default function PublicGuides() {
    const { slug } = useParams();
    const navigate = useNavigate();

    // List state
    const [articles, setArticles] = useState([]);
    const [loadingList, setLoadingList] = useState(!slug);
    const [search, setSearch] = useState("");
    const [selectedPersona, setSelectedPersona] = useState("Semua");

    // Detail state
    const [activeArticle, setActiveArticle] = useState(null);
    const [loadingDetail, setLoadingDetail] = useState(Boolean(slug));
    const [detailError, setDetailError] = useState("");
    const [copiedLink, setCopiedLink] = useState(false);

    useEffect(() => {
        if (slug) return;
        let cancelled = false;
        setLoadingList(true);
        api.get("/tracking/articles", {
            params: {
                ...(selectedPersona !== "Semua" ? { persona: selectedPersona } : {})
            }
        })
            .then((res) => {
                if (cancelled) return;
                setArticles(Array.isArray(res.data?.articles) ? res.data.articles : []);
            })
            .catch(() => {
                if (!cancelled) setArticles([]);
            })
            .finally(() => {
                if (!cancelled) setLoadingList(false);
            });
        return () => {
            cancelled = true;
        };
    }, [slug, selectedPersona]);

    useEffect(() => {
        if (!slug) {
            setActiveArticle(null);
            setDetailError("");
            document.title = "Panduan Komputer Awet • YVS Computer Bekasi";
            return;
        }
        let cancelled = false;
        setLoadingDetail(true);
        setDetailError("");
        api.get(`/tracking/articles/${encodeURIComponent(slug)}`)
            .then((res) => {
                if (cancelled) return;
                const art = res.data?.article || null;
                setActiveArticle(art);
                if (art?.judul) {
                    document.title = `${art.judul} • Panduan YVS Computer`;
                }
            })
            .catch((err) => {
                if (cancelled) return;
                setActiveArticle(null);
                setDetailError(err.response?.data?.message || "Artikel tidak ditemukan atau belum diterbitkan.");
            })
            .finally(() => {
                if (!cancelled) setLoadingDetail(false);
            });
        return () => {
            cancelled = true;
        };
    }, [slug]);

    const filteredArticles = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return articles;
        return articles.filter((item) =>
            [item.judul, item.summary, item.kategori, item.merek, item.target_persona]
                .filter(Boolean)
                .some((field) => String(field).toLowerCase().includes(q))
        );
    }, [articles, search]);

    async function handleCopyShareLink() {
        try {
            await navigator.clipboard.writeText(window.location.href);
            setCopiedLink(true);
            window.setTimeout(() => setCopiedLink(false), 2200);
        } catch (_) {}
    }

    return (
        <div className="yvs-exp-scope min-h-screen bg-[var(--yvs-paper)] text-[var(--yvs-ink)]">
            {/* Editorial Top Bar */}
            <header className="sticky top-0 z-40 bg-[var(--yvs-paper)]/95 backdrop-blur-md border-b border-[var(--yvs-rule)] h-16">
                <div className="max-w-5xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
                    <Link
                        to="/tracking"
                        className="inline-flex items-center gap-2.5 min-h-[44px] text-[var(--yvs-ink)] hover:text-[var(--yvs-accent)] transition-colors"
                    >
                        <img
                            src="/logo-yangversa-64.png"
                            alt="YVS Computer"
                            width="32"
                            height="32"
                            className="w-8 h-8 rounded-lg object-contain bg-white p-0.5 border border-[var(--yvs-rule)] shrink-0"
                        />
                        <div className="leading-tight">
                            <span className="font-display font-bold text-sm sm:text-base tracking-[-0.02em] block">
                                YVS Computer
                            </span>
                            <span className="text-3xs font-semibold uppercase tracking-wider text-[var(--yvs-muted)] block">
                                Panduan Komputer Awet
                            </span>
                        </div>
                    </Link>

                    <div className="flex items-center gap-2">
                        <Link
                            to="/tracking"
                            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-[var(--yvs-paper-2)] hover:bg-blue-50 border border-[var(--yvs-rule)] text-xs sm:text-sm font-semibold text-[var(--yvs-ink)] hover:text-[var(--yvs-accent)] transition-colors whitespace-nowrap"
                        >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            <span>Lacak Servis</span>
                        </Link>
                    </div>
                </div>
            </header>

            <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
                {slug ? (
                    /* ARTICLE READER VIEW */
                    <div>
                        <button
                            type="button"
                            onClick={() => navigate("/tracking/panduan")}
                            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[var(--yvs-muted)] hover:text-[var(--yvs-accent)] mb-6 cursor-pointer"
                        >
                            <ArrowLeft className="w-4 h-4" />
                            <span>Semua panduan &amp; artikel</span>
                        </button>

                        {loadingDetail ? (
                            <div className="bg-white rounded-2xl border border-[var(--yvs-rule)] p-8 sm:p-10 space-y-4 animate-pulse">
                                <div className="h-4 w-32 bg-slate-200 rounded" />
                                <div className="h-8 w-3/4 bg-slate-200 rounded" />
                                <div className="h-24 w-full bg-slate-100 rounded-xl" />
                                <div className="h-40 w-full bg-slate-100 rounded-xl" />
                            </div>
                        ) : detailError || !activeArticle ? (
                            <div className="bg-white rounded-2xl border border-[var(--yvs-rule)] p-10 text-center space-y-4">
                                <BookOpen className="w-10 h-10 text-slate-300 mx-auto" />
                                <h1 className="font-display text-xl font-bold text-slate-900">
                                    Artikel Tidak Ditemukan
                                </h1>
                                <p className="text-sm text-[var(--yvs-muted)] max-w-md mx-auto">
                                    {detailError || "Artikel ini belum diterbitkan atau tautannya sudah berubah."}
                                </p>
                                <Link
                                    to="/tracking/panduan"
                                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--yvs-accent)] text-white text-sm font-semibold hover:bg-[var(--yvs-accent-hover)]"
                                >
                                    Kembali ke Daftar Panduan
                                </Link>
                            </div>
                        ) : (
                            <article className="bg-white rounded-2xl border border-[var(--yvs-rule)] overflow-hidden shadow-xs">
                                <div className="p-6 sm:p-10 border-b border-[var(--yvs-rule)] bg-gradient-to-b from-blue-50/40 to-white">
                                    <div className="flex flex-wrap items-center gap-2 mb-4">
                                        <span className="px-2.5 py-1 rounded-full text-2xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                            {activeArticle.kategori}
                                        </span>
                                        {activeArticle.target_persona && (
                                            <span className="px-2.5 py-1 rounded-full text-2xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 inline-flex items-center gap-1">
                                                <Tag className="w-3 h-3" />
                                                {activeArticle.target_persona}
                                            </span>
                                        )}
                                        {activeArticle.merek && (
                                            <span className="px-2.5 py-1 rounded-full text-2xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                                {activeArticle.merek}
                                                {activeArticle.model_seri ? ` • ${activeArticle.model_seri}` : ""}
                                            </span>
                                        )}
                                    </div>

                                    <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 leading-tight">
                                        {activeArticle.judul}
                                    </h1>

                                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--yvs-muted)]">
                                        <div className="flex flex-wrap items-center gap-4">
                                            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                                                <User className="w-3.5 h-3.5 text-[var(--yvs-accent)]" />
                                                {activeArticle.author_nama || "Tim Teknisi YVS"}
                                            </span>
                                            <span className="inline-flex items-center gap-1.5">
                                                <Clock className="w-3.5 h-3.5" />
                                                {estimateReadMinutes(activeArticle)} menit baca
                                            </span>
                                            {activeArticle.published_at && (
                                                <span>{formatDateId(activeArticle.published_at)}</span>
                                            )}
                                        </div>

                                        <button
                                            type="button"
                                            onClick={handleCopyShareLink}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
                                        >
                                            {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Share2 className="w-3.5 h-3.5" />}
                                            <span>{copiedLink ? "Tautan disalin" : "Bagikan"}</span>
                                        </button>
                                    </div>
                                </div>

                                <div className="p-6 sm:p-10 space-y-6 text-sm sm:text-base leading-relaxed text-slate-700">
                                    {activeArticle.summary && (
                                        <p className="text-base sm:text-lg font-medium text-slate-800 border-l-4 border-[var(--yvs-accent)] pl-4 py-1 bg-slate-50/70 rounded-r-xl">
                                            {activeArticle.summary}
                                        </p>
                                    )}

                                    <section className="space-y-2">
                                        <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
                                            Tanda &amp; Gejala yang Perlu Diperhatikan
                                        </h2>
                                        <div className="whitespace-pre-line bg-slate-50 border border-slate-200/80 rounded-xl p-4 text-slate-800">
                                            {activeArticle.gejala}
                                        </div>
                                    </section>

                                    {activeArticle.penyebab && (
                                        <section className="space-y-2">
                                            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
                                                Mengapa Ini Terjadi?
                                            </h2>
                                            <div className="whitespace-pre-line text-slate-700">
                                                {activeArticle.penyebab}
                                            </div>
                                        </section>
                                    )}

                                    <section className="space-y-2">
                                        <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
                                            Panduan Perawatan &amp; Penanganan Disarankan
                                        </h2>
                                        <div className="whitespace-pre-line bg-blue-50/40 border border-blue-200/70 rounded-xl p-4 sm:p-5 text-slate-800">
                                            {activeArticle.solusi_langkah}
                                        </div>
                                    </section>

                                    {/* Contextual Workshop CTA */}
                                    <div className="mt-8 p-5 sm:p-6 rounded-2xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                        <div className="space-y-1">
                                            <p className="text-xs font-semibold uppercase tracking-wider text-blue-300">
                                                Butuh Pengecekan Langsung?
                                            </p>
                                            <h3 className="font-display text-lg font-bold">
                                                Konsultasi gratis sebelum bongkar di YVS Computer Pekayon
                                            </h3>
                                            <p className="text-xs sm:text-sm text-slate-300">
                                                Diagnosa terbuka, estimasi biaya disetujui dulu, dan garansi jelas.
                                            </p>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                                            <a
                                                href={`https://wa.me/628121034212?text=${encodeURIComponent(`Halo YVS Computer, saya baru baca panduan "${activeArticle.judul}" dan ingin konsultasi soal perangkat saya.`)}`}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold transition-colors"
                                            >
                                                <MessageCircle className="w-4 h-4" />
                                                <span>Tanya Teknisi (WA)</span>
                                            </a>
                                            <Link
                                                to="/tracking"
                                                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-semibold transition-colors"
                                            >
                                                <span>Lacak Tiket</span>
                                            </Link>
                                        </div>
                                    </div>
                                </div>
                            </article>
                        )}
                    </div>
                ) : (
                    /* ARTICLE DIRECTORY VIEW */
                    <div className="space-y-8">
                        <section className="space-y-4">
                            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-xs font-semibold">
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>Komputerawet oleh YVS Computer</span>
                            </div>
                            <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 max-w-2xl leading-tight">
                                Panduan merawat perangkat agar lebih awet, sesuai kebutuhan Anda.
                            </h1>
                            <p className="text-sm sm:text-base text-[var(--yvs-muted)] max-w-2xl leading-relaxed">
                                Ditulis dan dikurasi langsung dari pengalaman nyata teknisi workshop YVS Computer Pekayon — membantu Anda mengenali gejala awal, merawat laptop, PC, hingga printer sebelum rusak parah.
                            </p>

                            {/* Search & Persona Filter */}
                            <div className="pt-2 space-y-3">
                                <div className="relative max-w-lg">
                                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="search"
                                        value={search}
                                        onChange={(e) => setSearch(e.target.value)}
                                        placeholder="Cari panduan (mis. printer buntu, overheat, laptop pelajar)..."
                                        className="w-full h-12 pl-10 pr-4 bg-white border border-[var(--yvs-rule)] rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                                    />
                                </div>

                                <div className="flex items-center gap-2 overflow-x-auto pb-1 yvs-no-scrollbar">
                                    {PERSONA_FILTERS.map((persona) => (
                                        <button
                                            key={persona}
                                            type="button"
                                            onClick={() => setSelectedPersona(persona)}
                                            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer border ${
                                                selectedPersona === persona
                                                    ? "bg-[var(--yvs-accent)] text-white border-[var(--yvs-accent)]"
                                                    : "bg-white text-slate-700 border-[var(--yvs-rule)] hover:border-blue-300 hover:text-blue-700"
                                            }`}
                                        >
                                            {persona}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </section>

                        {loadingList ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                {[1, 2, 3].map((idx) => (
                                    <div key={idx} className="bg-white rounded-2xl border border-[var(--yvs-rule)] p-5 space-y-3 animate-pulse">
                                        <div className="h-4 w-24 bg-slate-200 rounded" />
                                        <div className="h-6 w-5/6 bg-slate-200 rounded" />
                                        <div className="h-16 w-full bg-slate-100 rounded-xl" />
                                    </div>
                                ))}
                            </div>
                        ) : filteredArticles.length === 0 ? (
                            <div className="bg-white rounded-2xl border border-[var(--yvs-rule)] p-8 sm:p-12 text-center space-y-4">
                                <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 mx-auto flex items-center justify-center">
                                    <Wrench className="w-6 h-6" />
                                </div>
                                <h2 className="font-display text-lg font-bold text-slate-900">
                                    {search || selectedPersona !== "Semua"
                                        ? "Belum ada panduan yang cocok dengan filter ini"
                                        : "Artikel panduan sedang dikurasi oleh tim teknisi kami"}
                                </h2>
                                <p className="text-sm text-[var(--yvs-muted)] max-w-md mx-auto">
                                    {search || selectedPersona !== "Semua"
                                        ? "Coba pilih tipe pembaca 'Semua' atau gunakan kata kunci yang lebih umum."
                                        : "Tim YVS Computer sedang menyiapkan catatan perawatan laptop, PC, dan printer yang praktis untuk Anda. Punya pertanyaan mendesak? Tanya langsung lewat WhatsApp."}
                                </p>
                                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                                    {(search || selectedPersona !== "Semua") && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setSearch("");
                                                setSelectedPersona("Semua");
                                            }}
                                            className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs sm:text-sm font-semibold cursor-pointer"
                                        >
                                            Reset Filter
                                        </button>
                                    )}
                                    <a
                                        href="https://wa.me/628121034212?text=Halo%20YVS%20Computer,%20saya%20ingin%20konsultasi%20perawatan%20atau%20servis%20perangkat"
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--yvs-accent)] hover:bg-[var(--yvs-accent-hover)] text-white text-xs sm:text-sm font-semibold"
                                    >
                                        <MessageCircle className="w-4 h-4" />
                                        <span>Konsultasi Teknisi</span>
                                    </a>
                                </div>
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                                {filteredArticles.map((item) => (
                                    <Link
                                        key={item.id}
                                        to={`/tracking/panduan/${encodeURIComponent(item.slug)}`}
                                        className="bg-white rounded-2xl border border-[var(--yvs-rule)] hover:border-blue-300 hover:shadow-md transition-all p-5 flex flex-col justify-between group"
                                    >
                                        <div className="space-y-3">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="px-2 py-0.5 rounded-md text-2xs font-semibold bg-blue-50 text-blue-700 border border-blue-100">
                                                    {item.kategori}
                                                </span>
                                                {item.target_persona && item.target_persona !== "Umum" && (
                                                    <span className="px-2 py-0.5 rounded-md text-2xs font-medium bg-slate-100 text-slate-600">
                                                        {item.target_persona}
                                                    </span>
                                                )}
                                            </div>
                                            <h2 className="font-display text-base font-bold text-slate-900 group-hover:text-[var(--yvs-accent)] transition-colors line-clamp-2">
                                                {item.judul}
                                            </h2>
                                            <p className="text-xs sm:text-sm text-[var(--yvs-muted)] line-clamp-3 leading-relaxed">
                                                {item.summary}
                                            </p>
                                        </div>

                                        <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                                            <span className="truncate max-w-[160px]">{item.author_nama}</span>
                                            <span className="inline-flex items-center gap-1 font-semibold text-[var(--yvs-accent)] group-hover:translate-x-0.5 transition-transform shrink-0">
                                                Baca <ChevronRight className="w-3.5 h-3.5" />
                                            </span>
                                        </div>
                                    </Link>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </main>
        </div>
    );
}
