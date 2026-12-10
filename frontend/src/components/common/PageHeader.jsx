import React from "react";

/**
 * Canonical ERP Page Header
 *
 * Ensures every module page shares the exact same top anchor, uniform 40x40
 * icon container, typography, vertical rhythm (min-h-[52px]), badge styling,
 * and right-aligned action bar so switching routes feels completely seamless.
 */
export default function PageHeader({
    icon: Icon = null,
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
            <div className="flex items-center gap-3 min-w-0 flex-1">
                {Icon && (
                    <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shadow-2xs shrink-0">
                        <Icon className="w-5 h-5" />
                    </div>
                )}
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight leading-tight truncate">
                            {title}
                        </h1>
                        {badge}
                    </div>
                    {subtitle && (
                        <p className="text-xs sm:text-sm text-slate-500 mt-0.5 leading-snug">
                            {subtitle}
                        </p>
                    )}
                </div>
            </div>

            {actions && (
                <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-center">
                    {actions}
                </div>
            )}
        </div>
    );
}
