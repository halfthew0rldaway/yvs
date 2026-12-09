const WIB_OFFSET = 7 * 60 * 60 * 1000;

export function toInterviewInput(value) {
    return value ? new Date(new Date(value).getTime() + WIB_OFFSET).toISOString().slice(0, 16) : "";
}

export function formatInterview(value) {
    return new Intl.DateTimeFormat("id-ID", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Jakarta"
    }).format(new Date(value)) + " WIB";
}

export function safeRecruitmentUrl(value) {
    try {
        const url = new URL(value);
        return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : null;
    } catch {
        return null;
    }
}
