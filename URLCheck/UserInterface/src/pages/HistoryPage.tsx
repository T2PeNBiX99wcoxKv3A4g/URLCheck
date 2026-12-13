import React, {useEffect, useState} from "react";
import styled from "styled-components";
import {HistoryItem} from "../types";
import {AlertTriangleIcon, SearchIcon, TrashIcon} from "../components/Icons";
import {Card, PageContainer} from "../components/Layout";
import {type LocalizationKey, Native, useLocale, useTranslation} from "@t2penbix99wcoxkv3a4g/photino-net-utils";
import {clearHistory, listHistory} from "../api/history";
import {showPopup} from "../api/system";

/* `Card` already carries `.card`; the toolbar row's own layout is the only thing added here. */
const ControlsCard = styled(Card)`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
`;

/* `.field` owns the icon position; the search box is the one that is also capped in width. */
const SearchField = styled.div.attrs({className: "field"})`
    max-width: 400px;
`;

const Table = styled.table`
    width: 100%;
    border-collapse: collapse;
    font-size: 0.9rem;

    th {
        text-align: left;
        padding: 12px 18px;
        background: var(--surface-soft);
        color: var(--text-secondary);
        font-weight: 600;
        font-size: 0.8rem;
        border-bottom: 1px solid var(--border);
        text-transform: uppercase;
        letter-spacing: 0.03em;
    }

    td {
        padding: 14px 18px;
        border-bottom: 1px solid var(--border-faint);
        color: var(--text-strong);
        transition: background 0.2s ease, box-shadow 0.2s ease;
    }

    /* The first column is the timestamp: one step down from the URL. The box-shadow is the accent
       bar's starting value, so the bar slides in on hover instead of popping. */
    td:first-child {
        color: var(--text-secondary);
        font-size: 0.85rem;
        box-shadow: inset 0 0 0 0 transparent;
    }

    /* The empty and loading states are one cell spanning both columns. Ordered after the rule above
       because both selectors are equally specific. */
    td[colspan] {
        padding: 36px;
        text-align: center;
        color: var(--text-muted);
    }

    tr:last-child td {
        border-bottom: none;
    }

    tr:hover td {
        background: var(--accent-faint);
    }

    tr:hover td:first-child {
        box-shadow: inset 3px 0 0 0 var(--link);
    }
`;

/** Renders an epoch-milliseconds timestamp in the app's language (local time zone). */
function formatTimestamp(value: number, locale: string): string {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString(locale);
}

export const HistoryPage: React.FC = () => {
    const t = useTranslation();
    const locale = useLocale();
    const [history, setHistory] = useState<HistoryItem[]>([]);
    const [keyword, setKeyword] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        (async () => {
            try {
                const entries = await listHistory();
                if (!cancelled) setHistory(entries);
            } catch (err) {
                if (!cancelled) setError(err instanceof Error ? err.message : String(err));
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, []);

    const filteredHistory = history.filter((item) => item.url.toLowerCase().includes(keyword.toLowerCase()));

    /* The backend pushes `history.changed` whenever a URL is recorded or the history is cleared. */
    useEffect(() => {
        let cancelled = false;
        let timer: number | undefined;

        const reload = async () => {
            try {
                const entries = await listHistory();
                if (!cancelled) setHistory(entries);
            } catch {
                // Keep the current list; the next change tries again.
            }
        };

        const unsubscribe = Native.on((message) => {
            if ((message as { type?: string }).type !== "history.changed") return;

            // A burst of records collapses into a single reload.
            window.clearTimeout(timer);
            timer = window.setTimeout(() => {
                void reload();
            }, 150);
        });

        return () => {
            cancelled = true;
            window.clearTimeout(timer);
            unsubscribe();
        };
    }, []);

    const handleOpen = async (target: string) => {
        setError(null);
        try {
            await showPopup(target);
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    };

    const handleClearHistory = async () => {
        setError(null);
        try {
            await clearHistory();
            setHistory([]);
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    };

    return (
        <PageContainer>
            {error && (
                <div className="banner banner--danger">
                    <AlertTriangleIcon size={16}/>
                    <span>{t(error as LocalizationKey)}</span>
                </div>
            )}

            <ControlsCard>
                <SearchField>
                    <SearchIcon size={18}/>
                    <input
                        className="input input--icon"
                        type="text"
                        placeholder={t("history.search_placeholder")}
                        value={keyword}
                        onChange={(e) => setKeyword(e.target.value)}
                    />
                </SearchField>

                <button className="btn btn--danger" onClick={handleClearHistory} disabled={history.length === 0}>
                    <TrashIcon size={15}/>
                    <span>{t("history.clear_all")}</span>
                </button>
            </ControlsCard>

            <Card className="card--flush">
                <Table>
                    <thead>
                    <tr>
                        <th style={{width: "200px"}}>{t("history.timestamp")}</th>
                        <th>{t("history.url")}</th>
                    </tr>
                    </thead>
                    <tbody>
                    {filteredHistory.length > 0 ? (
                        filteredHistory.map((item) => (
                            <tr key={item.id} data-history-url={item.url}>
                                <td>
                                    {formatTimestamp(item.timestamp, locale)}
                                </td>
                                <td className="break-all">
                                    <button
                                        className="link-button link-button--mono"
                                        onClick={() => handleOpen(item.url)}
                                        title={t("history.open_tooltip")}
                                    >
                                        {item.url}
                                    </button>
                                </td>
                            </tr>
                        ))
                    ) : (
                        <tr>
                            <td colSpan={2}>
                                {loading ? t("history.loading") : t("history.empty")}
                            </td>
                        </tr>
                    )}
                    </tbody>
                </Table>
            </Card>
        </PageContainer>
    );
};
