import React, {useEffect, useMemo, useReducer, useRef, useState} from "react";
import styled, {css} from "styled-components";
import {BrowserEntry, DeviceEntry, UserAgentEntry} from "../types";
import {
    latestSettingsPayload,
    loadSettingsPayload,
    subscribeSettings,
    type SettingsPayload,
} from "../api/settings";
import {onPushedEvent} from "../api/events";
import {openWithBrowser} from "../api/browsers";
import {type DevicePresence, forwardUrl, getDevicePresence} from "../api/forward";
import {checkStatus, type StatusResult} from "../api/inspect";
import {closePopup, getAppInfo, resizePopup, shareUrl} from "../api/system";
import {loadFilterRules} from "../api/filters";
import {type CompiledRules, compileRules, stripTrackingParams, trackingParamKeys} from "../data/filterRules";
import {type HostWarning, hostWarnings} from "../data/linkCheck";
import {readableHost} from "../data/punycode";
import {type LocalizationKey, Native, useTranslation} from "@t2penbix99wcoxkv3a4g/photino-net-utils";
import {
    AlertTriangleIcon,
    CheckCircleIcon,
    CopyIcon,
    LockIcon,
    PlusIcon,
    SendIcon,
    ShareIcon,
    ShieldCheckIcon,
    TrashIcon,
    XCircleIcon,
} from "../components/Icons";
import {Caret, Dropdown, DropdownItem, DropdownMenu, useMenuFit} from "../components/Dropdown";

/* ------------------------------------------------------------------ history */

interface HistoryState {
    entries: string[];
    index: number;
    editing: boolean;
}

type HistoryAction =
    | { type: "edit"; value: string }
    | { type: "commit"; value: string }
    | { type: "reset"; value: string }
    | { type: "jump"; index: number };

function append(state: HistoryState, value: string): HistoryState {
    if (state.entries[state.index] === value) return {...state, editing: false};

    const entries = [...state.entries.slice(0, state.index + 1), value];
    return {entries, index: entries.length - 1, editing: false};
}

function historyReducer(state: HistoryState, action: HistoryAction): HistoryState {
    switch (action.type) {
        case "edit": {
            // A burst of typing collapses into a single entry.
            if (state.editing) {
                const entries = [...state.entries];
                entries[state.index] = action.value;
                return {...state, entries};
            }

            return {...append(state, action.value), editing: true};
        }

        case "commit":
            return append(state, action.value);

        case "reset":
            return {entries: [action.value], index: 0, editing: false};

        case "jump":
            return {...state, index: Math.max(0, Math.min(action.index, state.entries.length - 1)), editing: false};
    }
}

function readInitialUrl(): string {
    const hash = window.location.hash;
    const queryIndex = hash.indexOf("?");
    if (queryIndex < 0) return "";

    return new URLSearchParams(hash.slice(queryIndex + 1)).get("url") ?? "";
}

/**
 * Reads a `1`/`0` flag from the popup's `#popup?...` query. The backend decides these — the
 * borderless state may have fallen back when the screen cannot do transparent windows — so a missing
 * query means "on".
 */
function readPopupFlag(name: string): boolean {
    const hash = window.location.hash;
    const queryIndex = hash.indexOf("?");
    if (queryIndex < 0) return true;

    return new URLSearchParams(hash.slice(queryIndex + 1)).get(name) !== "0";
}

/** Percent-decodes a value, leaving it untouched when it is not valid encoding. */
function decode(value: string): string {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

/** A text value from the start URL's fragment, decoded; null when it is absent. */
function readPopupText(name: string): string | null {
    const hash = window.location.hash;
    const queryIndex = hash.indexOf("?");
    if (queryIndex < 0) return null;

    const value = new URLSearchParams(hash.slice(queryIndex + 1)).get(name);
    return value ? decode(value) : null;
}

/** The path without its leading slash, decoded the way it is shown. */
function pathFrom(target: URL | null): string {
    return target ? decode(target.pathname).replace(/^\//, "") : "";
}

/* ------------------------------------------------------------------- styled */

const Root = styled.div.attrs({className: "window-backdrop window-backdrop--popup"})<{ $borderless: boolean }>`
    min-height: 100vh;
    border-radius: ${(p) => (p.$borderless ? "var(--radius-md)" : "0")};
    box-shadow: ${(p) => (p.$borderless ? "inset 0 0 0 1px var(--border-strong)" : "none")};
    overflow: hidden;
    animation: uc-note-in 0.24s var(--ease-out);
`;

const TopBar = styled.div`
    height: 24px;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    padding: 0 2px 0 6px;
`;

/** The popup's only window control; `.is-danger` gives it the destructive hover. */
const CloseButton = styled.button.attrs({className: "btn btn--icon is-danger"})`
    width: 24px;
    height: 20px;
    line-height: 1;
`;

const Content = styled.div.attrs({className: "stack"})`
    gap: 8px;
    padding: 0 12px 12px;
`;

/** The URL box: the shared small mono input, 34px tall to match the popup's density. */
const UrlInput = styled.input.attrs({className: "input input--sm input--mono"})<{ $warn?: boolean }>`
    height: 34px;
    padding: 0 11px;

    /* A plain-HTTP or suspicious host keeps a warning frame instead of the accent focus ring. */
    ${(p) => p.$warn && css`
        border-color: var(--warning-line);
        background: var(--warning-tint);

        &:focus {
            border-color: var(--warning-strong);
            background: var(--warning-tint);
            box-shadow: 0 0 0 3px var(--warning-line);
        }
    `}
`;

/** Everything that is wrong with this URL, one line each. */
const WarningList = styled.div.attrs({className: "stack"})`
    gap: 4px;
    margin-top: -4px;
`;

const Warning = styled.div.attrs({className: "note note--warning callout-compact"})`
    svg {
        flex: none;
        margin-top: 1px;
    }
`;

/** A script failed on this URL; the popup shows it rather than pretending the URL was handled. */
const ScriptProblem = styled.div.attrs({className: "banner banner--danger callout-compact"})`
    gap: 6px;
    padding: 8px 10px;

    button {
        border: 0;
        background: transparent;
        color: inherit;
        font: inherit;
        cursor: pointer;
        padding: 0 2px;
    }
`;

const Toolbar = styled.div.attrs({className: "row"})`
    position: relative;
    justify-content: center;
    gap: 5px;
`;

const SmallButton = styled.button.attrs({className: "btn btn--ghost btn--xs"})`
    /* Wide enough for the history glyphs, which are narrower than a label. */
    min-width: 28px;
`;

const StatusPill = styled.button<{ $tone: "idle" | "ok" | "info" | "error" }>`
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    height: 30px;
    padding: 0 10px;
    border-radius: var(--radius-md);
    cursor: pointer;
    font-size: 0.76rem;
    font-weight: 500;
    line-height: 1;
    white-space: nowrap;
    transition: filter 0.15s ease, transform 0.1s ease;

    &:hover:not(:disabled) {
        filter: brightness(1.35);
        transform: translateY(-1px);
    }

    &:active:not(:disabled) {
        transform: translateY(0);
    }

    border: 1px solid ${(p) =>
            p.$tone === "ok"
                    ? "var(--success-line)"
                    : p.$tone === "info"
                            ? "var(--accent-line)"
                            : p.$tone === "error"
                                    ? "var(--danger-line)"
                                    : "var(--border-soft)"};
    background: ${(p) =>
            p.$tone === "ok"
                    ? "var(--success-tint)"
                    : p.$tone === "info"
                            ? "var(--accent-tint)"
                            : p.$tone === "error"
                                    ? "var(--danger-tint)"
                                    : "var(--border-faint)"};
    color: ${(p) =>
            p.$tone === "ok"
                    ? "var(--success)"
                    : p.$tone === "info"
                            ? "var(--link)"
                            : p.$tone === "error"
                                    ? "var(--danger)"
                                    : "var(--text-secondary)"};
`;

const Actions = styled.div.attrs({className: "row"})`
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
`;

/* `.btn--sm` gives every action the same 30px height as the status pill, whatever the language;
   the accent variant switches to the shared warning button tone. */
const ActionButton = styled.button.attrs<{ $accent?: boolean }>((p) => ({
    className: p.$accent ? "btn btn--warning btn--sm" : "btn btn--ghost btn--sm",
}))`
    gap: 5px;
    font-size: 0.76rem;
`;

const Section = styled.div.attrs({className: "card--flat card--static"})`
    overflow: hidden;
`;

const SectionHeader = styled.div.attrs({className: "row"})`
    gap: 6px;
    padding: 4px 6px 4px 10px;
`;

const SectionToggle = styled.button`
    display: flex;
    align-items: center;
    gap: 7px;
    flex: 1;
    min-width: 0;
    padding: 2px 0;
    border: none;
    background: transparent;
    color: var(--text-secondary);
    font-size: 0.82rem;
    font-weight: 600;
    cursor: pointer;
    text-align: left;
    transition: color 0.15s ease;

    &:hover {
        color: var(--text-primary);
    }
`;

const HeaderAction = styled.button.attrs({className: "btn btn--icon"})``;

/** The same glyph button, but it deletes, so its hover is the destructive tone. */
const ClearAction = styled.button.attrs({className: "btn btn--icon is-danger"})``;

const Chevron = styled.span<{ $open: boolean }>`
    display: inline-block;
    transition: transform 0.15s ease;
    transform: rotate(${(p) => (p.$open ? "90deg" : "0deg")});
    font-size: 0.65rem;
`;

const CountBadge = styled.span.attrs({className: "badge"})`
    flex-shrink: 0;
`;

const EmptyHint = styled.span.attrs({className: "empty empty--compact"})`
    align-items: flex-start;
    padding: 6px 2px;
    font-size: 0.76rem;
`;

const SectionBody = styled.div`
    display: flex;
    flex-direction: column;
    padding: 0 10px 7px;
    animation: uc-note-in 0.15s ease;
`;

const Row = styled.div`
    display: flex;
    gap: 10px;
    padding: 4px 0;
    border-top: 1px solid var(--border-faint);
    font-family: var(--font-mono);
    font-size: 0.75rem;
`;

const RowKey = styled.span.attrs({className: "truncate"})`
    color: var(--link);
    flex-shrink: 0;
    min-width: 78px;
`;

const RowValue = styled.span.attrs({className: "break-all"})`
    color: var(--text-soft);
    flex: 1;
`;

const ParamInput = styled.input.attrs({className: "input input--inline"})`
    font-size: inherit;

    &.key {
        color: var(--link);
        flex: 0 0 40%;
        min-width: 0;
    }

    &.value {
        color: var(--text-soft);
        flex: 1;
        min-width: 0;
    }

    &:hover {
        border-color: var(--border-strong);
    }
`;

const RemoveParam = styled.button`
    background: none;
    border: none;
    color: var(--text-muted);
    cursor: pointer;
    padding: 0 2px;
    flex-shrink: 0;
    transition: var(--transition-colors);

    &:hover:not(:disabled) {
        color: var(--danger);
    }

    &:disabled {
        opacity: var(--disabled-opacity);
        cursor: not-allowed;
    }
`;

const Footer = styled.div.attrs({className: "stack"})`
    position: relative;
    align-items: center;
    gap: 8px;
    margin-top: 4px;
`;

/** One centred row of footer actions; wraps instead of squeezing a narrow popup. */
const FooterRow = styled.div.attrs({className: "row"})`
    flex-wrap: wrap;
    justify-content: center;
    gap: 7px;
    width: 100%;
`;

const SplitButton = styled.div`
    position: relative;
    display: flex;
`;

/** Anchors the "send to device" menu to its button, the way `SplitButton` anchors the browser one. */
const ForwardGroup = styled.div`
    position: relative;
    display: flex;
`;

/** The primary half of the split action; only the left corners are rounded so the arrow continues it. */
const OpenButton = styled.button.attrs({className: "btn btn--primary"})`
    /* Fixed height keeps the primary button aligned with the ghost buttons in every language. */
    height: 32px;
    padding: 0 14px;
    gap: 6px;
    border-radius: var(--radius-md) 0 0 var(--radius-md);
    font-size: 0.82rem;
`;

const ArrowButton = styled.button`
    width: 30px;
    border: none;
    border-left: 1px solid var(--border-hover);
    border-radius: 0 var(--radius-md) var(--radius-md) 0;
    background: var(--brand-gradient-hover);
    color: var(--text-on-accent);
    cursor: pointer;
    transition: filter 0.15s ease;

    &:hover:not(:disabled) {
        filter: brightness(1.15);
    }

    &:disabled {
        opacity: var(--disabled-opacity);
        cursor: not-allowed;
    }
`;

const GhostButton = styled(ActionButton)<{ $active?: boolean }>`
    height: 32px;

    /* ActionButton's hover knows nothing about $active, so it would flatten the active wash back to
       the plain one. Restate the active state to keep the two distinguishable. */
    ${(p) => p.$active && css`
        border-color: var(--brand-line-strong);
        background: var(--brand-line);
        color: var(--accent-soft);

        &:hover:not(:disabled) {
            border-color: var(--brand-line-strong);
            background: var(--brand-soft);
            color: var(--accent-soft);
        }
    `}
`;

const Message = styled.div.attrs<{ $tone: "error" | "ok" }>((props) => ({
    className: props.$tone === "error" ? "banner banner--danger" : "banner banner--success",
}))`
    padding: 7px 10px;
    font-size: 0.76rem;
`;

/* ---------------------------------------------------------------- component */

interface SectionState {
    domain: boolean;
    parameters: boolean;
    fragment: boolean;
}

export const PopupPage: React.FC = () => {
    const t = useTranslation();
    const initialUrl = useMemo(readInitialUrl, []);
    const [arrival, setArrival] = useState(() => ({url: initialUrl, sequence: 0}));
    const [history, dispatch] = useReducer(historyReducer, {
        entries: [initialUrl],
        index: 0,
        editing: false,
    });
    const url = history.entries[history.index];
    const urlRef = useRef(url);
    urlRef.current = url;

    const seededSettings = latestSettingsPayload()?.settings;
    const [browsers, setBrowsers] = useState<BrowserEntry[]>(() => seededSettings?.browsers ?? []);
    const [userAgents, setUserAgents] = useState<UserAgentEntry[]>(() => seededSettings?.userAgents ?? []);
    /* Devices this URL can be forwarded to; the button is hidden while none of them answer. */
    const [devices, setDevices] = useState<DeviceEntry[]>(() => seededSettings?.devices ?? []);
    /* Ids of the devices that answered the last reachability check. */
    const [onlineDevices, setOnlineDevices] = useState<Set<string>>(() => new Set());
    /* Picked here for this popup only; the settings hold the default. */
    const [userAgentId, setUserAgentId] = useState(() => seededSettings?.selectedUserAgentId ?? "");
    const [status, setStatus] = useState<StatusResult | null>(null);
    const [statusBusy, setStatusBusy] = useState(false);
    const [browserMenuOpen, setBrowserMenuOpen] = useState(false);
    const [historyMenuOpen, setHistoryMenuOpen] = useState(false);
    const [forwardMenuOpen, setForwardMenuOpen] = useState(false);
    /* Id of the device the URL was just sent to, so its entry can confirm the send briefly. */
    const [forwardedTo, setForwardedTo] = useState<string | null>(null);
    const [privateMode, setPrivateMode] = useState(false);
    const [copied, setCopied] = useState(false);
    const [borderless] = useState(() => readPopupFlag("borderless"));
    const [autoStrip, setAutoStrip] = useState(
        () => seededSettings?.autoStripTrackingParams ?? readPopupFlag("strip")
    );
    /** A script failed on this URL; shown instead of silently pretending it was handled. */
    const [scriptError, setScriptError] = useState<string | null>(() => readPopupText("scriptError"));
    /* The URL-cleaning rules come from the backend: the embedded list plus every enabled filter list. */
    const [rules, setRules] = useState<CompiledRules | null>(null);

    /**
     * Cleans a URL with the filter lists, but only when the setting asks for it. Untouched URLs are
     * returned as they are, so a URL without tracking parameters is never re-serialized.
     */
    const cleanUrl = (value: string) =>
        autoStrip && rules && trackingParamKeys(value, rules).length > 0
            ? stripTrackingParams(value, rules)
            : value;
    const [error, setError] = useState<string | null>(null);
    const [canShare, setCanShare] = useState(false);
    const [sharing, setSharing] = useState(false);
    const [open, setOpen] = useState<SectionState>({domain: false, parameters: false, fragment: false});

    const contentRef = useRef<HTMLDivElement>(null);
    const lastHeight = useRef(0);
    const resizeTimer = useRef<number | undefined>(undefined);
    /* Anchors for the two menus that are not `Dropdown`s, so they stay inside the window too. */
    const historyAnchor = useRef<HTMLDivElement>(null);
    const browserAnchor = useRef<HTMLDivElement>(null);
    const forwardAnchor = useRef<HTMLDivElement>(null);

    const historyMenuStyle = useMenuFit(historyMenuOpen, false, historyAnchor);
    const browserMenuStyle = useMenuFit(browserMenuOpen, true, browserAnchor);
    const forwardMenuStyle = useMenuFit(forwardMenuOpen, true, forwardAnchor);

    /* Clicking anywhere outside an open menu (or leaving the window) closes it, like a native menu. */
    useEffect(() => {
        if (!historyMenuOpen && !browserMenuOpen && !forwardMenuOpen) return;

        const closeAll = () => {
            setHistoryMenuOpen(false);
            setBrowserMenuOpen(false);
            setForwardMenuOpen(false);
        };
        const onPointerDown = (event: MouseEvent) => {
            const target = event.target as Node;

            if (historyMenuOpen && !historyAnchor.current?.contains(target)) setHistoryMenuOpen(false);
            if (browserMenuOpen && !browserAnchor.current?.contains(target)) setBrowserMenuOpen(false);
            if (forwardMenuOpen && !forwardAnchor.current?.contains(target)) setForwardMenuOpen(false);
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") closeAll();
        };

        document.addEventListener("mousedown", onPointerDown);
        document.addEventListener("keydown", onKeyDown);
        window.addEventListener("blur", closeAll);
        return () => {
            document.removeEventListener("mousedown", onPointerDown);
            document.removeEventListener("keydown", onKeyDown);
            window.removeEventListener("blur", closeAll);
        };
    }, [historyMenuOpen, browserMenuOpen, forwardMenuOpen]);

    const parsed = useMemo(() => {
        try {
            return new URL(url);
        } catch {
            return null;
        }
    }, [url]);

    /* The path edits a draft and applies it on blur, so half-typed input never has to be parsed as
       half a URL. */
    const [pathDraft, setPathDraft] = useState(() => pathFrom(parsed));

    useEffect(() => {
        setPathDraft(pathFrom(parsed));
    }, [parsed]);

    const params = useMemo(
        () => (parsed ? [...parsed.searchParams.entries()].map(([key, value]) => ({key, value})) : []),
        [parsed]
    );

    const fragment = decode(parsed?.hash.replace(/^#/, "") ?? "");
    const isHttp = parsed?.protocol === "http:";
    const defaultBrowser = browsers[0];
    const canOpen = Boolean(parsed) && browsers.length > 0;
    const trackingCount = rules ? trackingParamKeys(url, rules).length : 0;

    /* A phishing check runs on every edit, so the warning follows what the URL now says. */
    const warnings = useMemo(() => hostWarnings(url), [url]);

    const warningText = (warning: HostWarning) => {
        switch (warning.kind) {
            case "nonAscii":
                return t("popup.host_non_ascii");
            case "punycode":
                return t("popup.host_punycode");
            case "lookalike":
                return t("popup.host_lookalike", {brand: warning.brand, domain: warning.domain});
        }
    };

    /* load the browser and User-Agent lists */
    useEffect(() => {
        let cancelled = false;

        const apply = (payload: SettingsPayload) => {
            if (cancelled) return;
            setBrowsers(payload.settings.browsers);
            setUserAgents(payload.settings.userAgents);
            setUserAgentId(payload.settings.selectedUserAgentId);
            setDevices(payload.settings.devices ?? []);
            setAutoStrip(payload.settings.autoStripTrackingParams);
        };

        if (!latestSettingsPayload())
            loadSettingsPayload().then(apply).catch(() => undefined);

        return () => {
            cancelled = true;
        };
    }, []);

    /* the device list can change while the popup is open, since the settings live in another window */
    useEffect(() => {
        let cancelled = false;

        const unsubscribe = subscribeSettings((payload) => {
            if (cancelled) return;
            setDevices(payload.settings.devices ?? []);
            setAutoStrip(payload.settings.autoStripTrackingParams);
        });

        return () => {
            cancelled = true;
            unsubscribe();
        };
    }, []);

    /* load the URL-cleaning rules */
    useEffect(() => {
        let cancelled = false;
        loadFilterRules()
            .then((loaded) => {
                if (!cancelled) setRules(compileRules(loaded));
            })
            .catch(() => undefined);

        return () => {
            cancelled = true;
        };
    }, []);

    /* A borderless window is transparent on Linux, so the page must not paint over it. */
    useEffect(() => {
        document.documentElement.classList.toggle("popup-transparent", borderless);
        return () => document.documentElement.classList.remove("popup-transparent");
    }, [borderless]);

    /* Only a link opened from outside the popup arrives here; edits made in the page stay on the history actions. */
    useEffect(() => {
        return Native.on("popup.navigate", (message) => {
            const event = message as { data?: { url?: string; scriptError?: string | null } };
            if (event.data?.url) {
                const nextUrl = event.data.url;
                dispatch({type: "reset", value: nextUrl});
                setArrival((previous) => ({url: nextUrl, sequence: previous.sequence + 1}));
                setStatus(null);
                setStatusBusy(false);
                setError(null);
                setScriptError(event.data.scriptError ?? null);
                setBrowserMenuOpen(false);
                setHistoryMenuOpen(false);
                setForwardMenuOpen(false);
                setForwardedTo(null);
                setPrivateMode(false);
                setCopied(false);
                setSharing(false);
                setOpen({domain: false, parameters: false, fragment: false});
            }
        });
    }, []);

    /* The backend holds the URL back when it is too long for the start URL, and sends it once we are listening. */
    useEffect(() => {
        Native.send({type: "popup.ready"});
    }, []);

    /* The system share sheet only exists on Windows; elsewhere the button is simply not shown. */
    useEffect(() => {
        let cancelled = false;

        getAppInfo()
            .then((info) => {
                if (!cancelled) setCanShare(info.platform === "windows");
            })
            .catch(() => undefined);

        return () => {
            cancelled = true;
        };
    }, []);

    /* Only devices that answer are offered; the list is rechecked while the popup is open. */
    useEffect(() => {
        let cancelled = false;

        getDevicePresence()
            .then((online) => {
                if (!cancelled) setOnlineDevices(online);
            })
            .catch(() => undefined);

        const unsubscribe = onPushedEvent<DevicePresence>("forward.presence", (data) =>
            setOnlineDevices(new Set(data.online ?? [])));

        return () => {
            cancelled = true;
            unsubscribe();
        };
    }, []);

    const sendableDevices = devices.filter((device) => onlineDevices.has(device.id));

    /* Nothing to pick from, so the menu never stays open on an empty list. */
    useEffect(() => {
        if (sendableDevices.length === 0) setForwardMenuOpen(false);
    }, [sendableDevices.length]);

    /* tracking parameters are stripped as soon as the popup opens, unless the setting turns it off */
    useEffect(() => {
        if (!rules || urlRef.current !== arrival.url) return;
        const cleaned = cleanUrl(arrival.url);
        if (cleaned !== arrival.url) dispatch({type: "commit", value: cleaned});
    }, [arrival, rules]);

    /* keep the window sized to its content */
    useEffect(() => {
        const el = contentRef.current;
        if (!el) return;

        const fit = () => {
            window.clearTimeout(resizeTimer.current);
            resizeTimer.current = window.setTimeout(() => {
                const height = Math.ceil(el.offsetHeight) + 24; // + the top bar
                if (Math.abs(height - lastHeight.current) < 2) return;
                lastHeight.current = height;
                resizePopup(height);
            }, 60);
        };

        const observer = new ResizeObserver(fit);
        observer.observe(el);
        window.addEventListener("resize", fit);

        return () => {
            window.clearTimeout(resizeTimer.current);
            observer.disconnect();
            window.removeEventListener("resize", fit);
        };
    }, []);

    const commit = (value: string) => {
        dispatch({type: "commit", value});
        setStatus(null);
    };

    /* typing edits collapse into a single history entry */
    const applyEdit = (value: string) => {
        dispatch({type: "edit", value});
        setStatus(null);
    };

    const enterBlurs = (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.key === "Enter") event.currentTarget.blur();
    };

    /* Commits the edited URL, then snaps the draft back to what it really became. */
    const applyPath = () => {
        if (!parsed) return;

        const next = new URL(url);
        next.pathname = `/${pathDraft}`;
        const result = next.toString();
        commit(result);
        setPathDraft(pathFrom(new URL(result)));
    };

    /* Clearing the path leaves the URL pointing at the host itself. */
    const handleClearPath = () => {
        if (!parsed) return;

        const next = new URL(url);
        next.pathname = "/";
        commit(next.toString());
    };

    const updateParamAt = (index: number, patch: { key?: string; value?: string }) => {
        if (!parsed) return;

        const entries = [...parsed.searchParams.entries()].map(([key, value], i) =>
            i === index ? {key: patch.key ?? key, value: patch.value ?? value} : {key, value}
        );

        const next = new URL(url);
        next.search = "";
        for (const entry of entries) next.searchParams.append(entry.key, entry.value);

        applyEdit(next.toString());
    };

    const updateFragment = (value: string) => {
        if (!parsed) return;

        const next = new URL(url);
        next.hash = value;
        applyEdit(next.toString());
    };

    const addParam = () => {
        if (!parsed) return;

        const next = new URL(url);
        next.searchParams.append("", "");
        commit(next.toString());
    };

    const clearFragment = () => {
        if (!parsed) return;

        const next = new URL(url);
        next.hash = "";
        commit(next.toString());
    };

    const useOrigin = () => {
        if (!parsed) return;
        commit(`${parsed.origin}/`);
    };

    const handleCheckStatus = async () => {
        const checkedUrl = url;
        setStatusBusy(true);
        setError(null);
        try {
            const result = await checkStatus(checkedUrl, userAgentId);
            if (urlRef.current !== checkedUrl) return;
            // The pill reports the response's own status — a redirect shows the exact 3xx it is — and
            // the URL box moves straight to the target, with no confirmation.
            if (result.location) {
                // The target is recorded first and cleaned second, exactly like a URL that is opened
                // directly, so the edit history keeps the uncleaned target as its own step.
                dispatch({type: "commit", value: result.location});

                const cleaned = cleanUrl(result.location);
                if (cleaned !== result.location) dispatch({type: "commit", value: cleaned});
            }

            setStatus(result);
        } catch (err) {
            if (urlRef.current === checkedUrl)
                setError(err instanceof Error ? err.message : String(err));
        } finally {
            if (urlRef.current === checkedUrl) setStatusBusy(false);
        }
    };

    const handleOpen = async (browserId?: string) => {
        setBrowserMenuOpen(false);
        setError(null);
        try {
            await openWithBrowser(url, browserId, privateMode);
            closePopup();
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    };

    const handleCopy = async () => {
        setError(null);
        try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    };

    const handleForward = async (deviceId: string) => {
        setForwardMenuOpen(false);
        setError(null);
        try {
            await forwardUrl(url, deviceId);
            setForwardedTo(deviceId);
            setTimeout(() => setForwardedTo(null), 1500);
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    };

    const handleShare = async () => {
        if (!parsed) return;

        setError(null);
        setSharing(true);
        try {
            await shareUrl(url, parsed.host);
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setSharing(false);
        }
    };

    const handleRemoveParam = (key: string, value: string) => {
        if (!parsed) return;

        const next = new URL(url);
        const entries = [...next.searchParams.entries()];
        next.search = "";
        for (const [k, v] of entries) {
            if (k === key && v === value) continue;
            next.searchParams.append(k, v);
        }

        commit(next.toString());
    };

    const handleClearParams = () => {
        if (!parsed) return;

        const next = new URL(url);
        next.search = "";
        commit(next.toString());
    };

    const handleUseHttps = () => {
        if (!parsed) return;

        const next = new URL(url);
        next.protocol = "https:";
        commit(next.toString());
    };

    const toggleSection = (key: keyof SectionState) => setOpen((prev) => ({...prev, [key]: !prev[key]}));

    const tone: "idle" | "ok" | "info" | "error" = !status
        ? "idle"
        : status.ok
            ? "ok"
            : status.statusCode >= 300 && status.statusCode < 400
                ? "info"
                : "error";

    /* A followed redirect says so, rather than repeating the server's "Found"/"Moved Permanently". */
    const statusDetail = status?.location
        ? t("popup.redirected")
        : status?.statusText === "error.timeout"
            ? t("error.timeout")
            : status?.statusText;

    const statusText = statusBusy
        ? t("popup.checking")
        : status
            ? `${status.statusCode || "!"} ${statusDetail ?? ""}`.trim()
            : t("popup.check_status");

    const StatusIcon = tone === "ok" ? CheckCircleIcon : tone === "error" ? XCircleIcon : AlertTriangleIcon;

    return (
        <Root $borderless={borderless}>
            <TopBar>
                <CloseButton onClick={closePopup} title={t("popup.close")}>
                    ✕
                </CloseButton>
            </TopBar>

            {scriptError && (
                <ScriptProblem>
                    <AlertTriangleIcon size={13}/>
                    <span>{t("popup.script_error", {error: scriptError})}</span>
                    <button onClick={() => setScriptError(null)} title={t("popup.close")} type="button">×</button>
                </ScriptProblem>
            )}

            <Content ref={contentRef}>
                <UrlInput
                    type="text"
                    value={url}
                    spellCheck={false}
                    $warn={isHttp || warnings.length > 0}
                    onChange={(e) => applyEdit(e.target.value)}
                    onBlur={() => dispatch({type: "commit", value: url})}
                    placeholder="https://example.com/path?key=value"
                />

                {(warnings.length > 0 || isHttp) && (
                    <WarningList>
                        {warnings.map((warning) => (
                            <Warning key={warning.kind}>
                                <AlertTriangleIcon size={13}/>
                                <span>{warningText(warning)}</span>
                            </Warning>
                        ))}

                        {isHttp && (
                            <Warning>
                                <AlertTriangleIcon size={13}/>
                                <span>{t("popup.http_warning")}</span>
                            </Warning>
                        )}
                    </WarningList>
                )}

                {history.entries.length > 1 && (
                    <Toolbar ref={historyAnchor}>
                        <SmallButton onClick={() => dispatch({type: "jump", index: 0})} disabled={history.index === 0}
                                     title={t("popup.first")}>|◀
                        </SmallButton>
                        <SmallButton onClick={() => dispatch({type: "jump", index: history.index - 1})}
                                     disabled={history.index === 0} title={t("popup.back")}>◀
                        </SmallButton>
                        <SmallButton onClick={() => setHistoryMenuOpen((open) => !open)}
                                     title={t("popup.history")}>▾</SmallButton>
                        <SmallButton onClick={() => dispatch({type: "jump", index: history.index + 1})}
                                     disabled={history.index >= history.entries.length - 1}
                                     title={t("popup.forward")}>▶
                        </SmallButton>
                        <SmallButton onClick={() => dispatch({type: "jump", index: history.entries.length - 1})}
                                     disabled={history.index >= history.entries.length - 1}
                                     title={t("popup.last")}>▶|
                        </SmallButton>

                        {historyMenuOpen && (
                            <DropdownMenu $stretch style={historyMenuStyle}>
                                {history.entries.map((entry, index) => (
                                    <DropdownItem
                                        key={`${index}-${entry}`}
                                        $mono
                                        $active={index === history.index}
                                        onClick={() => {
                                            dispatch({type: "jump", index});
                                            setHistoryMenuOpen(false);
                                        }}
                                    >
                                        {entry}
                                    </DropdownItem>
                                ))}
                            </DropdownMenu>
                        )}
                    </Toolbar>
                )}

                <Actions>
                    {userAgents.length > 0 && (
                        <Dropdown
                            value={userAgentId}
                            disabled={statusBusy}
                            options={userAgents.map((agent) => ({value: agent.id, label: agent.name}))}
                            onChange={setUserAgentId}
                            title={t("popup.user_agent_tooltip")}
                        />
                    )}

                    <StatusPill $tone={tone} onClick={handleCheckStatus} disabled={statusBusy}
                                title={t("popup.check_status")}>
                        <StatusIcon size={13}/>
                        <span>{statusText}</span>
                    </StatusPill>

                    <ActionButton onClick={() => rules && commit(stripTrackingParams(url, rules))}
                                  disabled={!parsed || !rules}
                                  title={t("popup.remove_tracking_tooltip")}>
                        <TrashIcon size={13}/>
                        {t("popup.tracking")}{trackingCount > 0 ? ` (${trackingCount})` : ""}
                    </ActionButton>

                    {isHttp && (
                        <ActionButton $accent onClick={handleUseHttps}>
                            {t("popup.use_https")}
                        </ActionButton>
                    )}
                </Actions>

                <Section>
                    <SectionHeader>
                        <SectionToggle onClick={() => toggleSection("domain")}>
                            <Chevron $open={open.domain}>▶</Chevron>
                            <span>{t("popup.domain")}</span>
                        </SectionToggle>
                    </SectionHeader>
                    {open.domain && (
                        <SectionBody>
                            <Row>
                                <RowKey>{t("popup.scheme")}</RowKey>
                                <RowValue>{parsed?.protocol.replace(/:$/, "") ?? "(none)"}</RowValue>
                            </Row>
                            <Row>
                                <RowKey>{t("popup.host")}</RowKey>
                                <RowValue>
                                    {parsed ? (
                                        <button
                                            className="link-button link-button--mono break-all"
                                            onClick={useOrigin}
                                            title={t("popup.host_tooltip")}
                                        >
                                            {readableHost(parsed.host)}
                                        </button>
                                    ) : (
                                        "(none)"
                                    )}
                                </RowValue>
                            </Row>
                            <Row>
                                <RowKey>{t("popup.path")}</RowKey>
                                <ParamInput
                                    className="value"
                                    spellCheck={false}
                                    placeholder={t("popup.empty")}
                                    value={pathDraft}
                                    disabled={!parsed}
                                    onChange={(e) => setPathDraft(e.target.value)}
                                    onBlur={applyPath}
                                    onKeyDown={enterBlurs}
                                />
                                <RemoveParam
                                    title={t("popup.clear_path")}
                                    onClick={handleClearPath}
                                    disabled={!parsed || pathDraft.length === 0}
                                >
                                    <TrashIcon size={12}/>
                                </RemoveParam>
                            </Row>
                        </SectionBody>
                    )}
                </Section>

                <Section>
                    <SectionHeader>
                        <SectionToggle onClick={() => toggleSection("parameters")}>
                            <Chevron $open={open.parameters}>▶</Chevron>
                            <span>{t("popup.parameters")}</span>
                        </SectionToggle>
                        <CountBadge>{params.length}</CountBadge>
                        <HeaderAction title={t("popup.add_parameter")} onClick={addParam} disabled={!parsed}>
                            <PlusIcon size={14}/>
                        </HeaderAction>
                        <ClearAction
                            title={t("popup.remove_all_parameters")}
                            onClick={handleClearParams}
                            disabled={!parsed || params.length === 0}
                        >
                            <TrashIcon size={13}/>
                        </ClearAction>
                    </SectionHeader>
                    {open.parameters && (
                        <SectionBody>
                            {params.length === 0 && <EmptyHint>{t("popup.no_parameters")}</EmptyHint>}
                            {params.map((param, index) => (
                                <Row key={index}>
                                    <ParamInput
                                        className="key"
                                        title={t("popup.parameter_name")}
                                        value={param.key}
                                        onChange={(e) => updateParamAt(index, {key: e.target.value})}
                                    />
                                    <ParamInput
                                        className="value"
                                        title={t("popup.parameter_value")}
                                        placeholder={t("popup.empty")}
                                        value={param.value}
                                        onChange={(e) => updateParamAt(index, {value: e.target.value})}
                                    />
                                    <RemoveParam
                                        title={t("popup.remove_parameter")}
                                        onClick={() => handleRemoveParam(param.key, param.value)}
                                    >
                                        <TrashIcon size={12}/>
                                    </RemoveParam>
                                </Row>
                            ))}
                        </SectionBody>
                    )}
                </Section>

                <Section>
                    <SectionHeader>
                        <SectionToggle onClick={() => toggleSection("fragment")}>
                            <Chevron $open={open.fragment}>▶</Chevron>
                            <span>{t("popup.fragment")}</span>
                        </SectionToggle>
                        <ClearAction
                            title={t("popup.remove_fragment")}
                            onClick={clearFragment}
                            disabled={!parsed || fragment.length === 0}
                        >
                            <TrashIcon size={13}/>
                        </ClearAction>
                    </SectionHeader>
                    {open.fragment && (
                        <SectionBody>
                            <Row>
                                <RowKey>#</RowKey>
                                <ParamInput
                                    className="value"
                                    title={t("popup.fragment_tooltip")}
                                    placeholder={t("popup.empty")}
                                    value={fragment}
                                    onChange={(e) => updateFragment(e.target.value)}
                                />
                            </Row>
                        </SectionBody>
                    )}
                </Section>

                {error && (
                    <Message $tone="error">
                        <AlertTriangleIcon size={13}/>
                        <span>{t(error as LocalizationKey)}</span>
                    </Message>
                )}

                <Footer>
                    <FooterRow>
                        <GhostButton $active={privateMode} onClick={() => setPrivateMode((value) => !value)}
                                     title={t("popup.private_tooltip")}>
                            <LockIcon size={13}/>
                            {t("popup.private")}
                        </GhostButton>

                        {sendableDevices.length > 0 && (
                            <ForwardGroup ref={forwardAnchor}>
                                <GhostButton onClick={() => setForwardMenuOpen((open) => !open)}
                                             disabled={!parsed}
                                             title={t("popup.send_to_tooltip")}>
                                    <SendIcon size={13}/>
                                    {t("popup.send_to")}
                                    <Caret $open={forwardMenuOpen}>▾</Caret>
                                </GhostButton>
                                {forwardMenuOpen && (
                                    <DropdownMenu $up
                                                  style={{...forwardMenuStyle, left: "auto", right: 0, maxWidth: 280}}>
                                        {sendableDevices.map((device) => (
                                            <DropdownItem key={device.id} onClick={() => handleForward(device.id)}>
                                                {forwardedTo === device.id
                                                    ? t("popup.sent")
                                                    : device.name || device.host}
                                            </DropdownItem>
                                        ))}
                                    </DropdownMenu>
                                )}
                            </ForwardGroup>
                        )}

                        {canShare && (
                            <GhostButton onClick={handleShare} disabled={!parsed || sharing}
                                         title={t("popup.share_tooltip")}>
                                <ShareIcon size={13}/>
                                {t("popup.share")}
                            </GhostButton>
                        )}

                        <GhostButton onClick={handleCopy} disabled={!parsed}>
                            <CopyIcon size={13}/>
                            {copied ? t("popup.copied") : t("popup.copy")}
                        </GhostButton>
                    </FooterRow>

                    <FooterRow>
                        <SplitButton ref={browserAnchor}>
                            <OpenButton disabled={!canOpen} onClick={() => handleOpen()}>
                                <ShieldCheckIcon size={14}/>
                                <span>{t("popup.open", {browser: defaultBrowser?.name ?? t("popup.open_fallback")})}</span>
                            </OpenButton>
                            <ArrowButton
                                disabled={browsers.length === 0}
                                onClick={() => setBrowserMenuOpen((open) => !open)}
                                title={t("popup.choose_browser")}
                            >
                                ▾
                            </ArrowButton>
                            {browserMenuOpen && (
                                <DropdownMenu $up style={browserMenuStyle}>
                                    {browsers.map((browser) => (
                                        <DropdownItem key={browser.id} onClick={() => handleOpen(browser.id)}>
                                            {browser.name}
                                        </DropdownItem>
                                    ))}
                                </DropdownMenu>
                            )}
                        </SplitButton>
                    </FooterRow>
                </Footer>
            </Content>
        </Root>
    );
};
