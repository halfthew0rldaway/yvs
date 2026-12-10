import React from "react";

/**
 * Canonical ERP Page Header
 *
 * Ensures every module page shares the exact same top anchor, typography,
 * vertical rhythm (min-h-[52px]), badge styling, and right-aligned action bar
 * so switching routes in the sidebar feels completely seamless with zero jump.
 */
export default function PageHeader({
    title,
    subtitle,
    badge = null,
    actions = null,
    className = "",
}) {
    return (
        <div
            className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-h-[52px] ${className}`.trim()}
        >
            <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2.5 flex-wrap">
                    <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight leading-tight">
                        {title}
                    </h1>
                    {badge}
                </div>
                {subtitle && (
                    <p className="text-xs sm:text-sm text-slate-500 mt-1 leading-snug">
                        {subtitle}
                    </p>
                )}
            </div>

            {actions && (
                <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-center">
                    {actions}
                </div>
            )}
        </div>
    );
}
