import {
    type AppInfo,
    type I18nPayload,
    Native,
} from "@t2penbix99wcoxkv3a4g/photino-net-utils";
import type {SettingsPayload} from "./settings";

/**
 * The initial state the host sends in one `app.bootstrap` reply. Every field keeps the shape of
 * its individual message and stays optional here: a host that failed to answer, or answered only
 * part of the payload, lets each consumer fall back to its existing single call.
 */
export interface AppBootstrapPayload {
    info?: AppInfo;
    settings?: SettingsPayload;
    i18n?: I18nPayload;
}

const BootstrapTimeoutMs = 6_000;

let bootstrapTask: Promise<AppBootstrapPayload | null> | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

function normalize(raw: unknown): AppBootstrapPayload | null {
    if (!isRecord(raw))
        return null;

    const payload: AppBootstrapPayload = {};
    let recognized = false;

    if (isRecord(raw.info)) {
        payload.info = raw.info as unknown as AppInfo;
        recognized = true;
    }

    if (isRecord(raw.settings) && isRecord(raw.settings.settings)) {
        payload.settings = raw.settings as unknown as SettingsPayload;
        recognized = true;
    }

    if (isRecord(raw.i18n) && typeof raw.i18n.locale === "string" && isRecord(raw.i18n.strings)) {
        payload.i18n = raw.i18n as unknown as I18nPayload;
        recognized = true;
    }

    return recognized ? payload : null;
}

/** Asks for the startup state once, sharing the same request with every caller. */
export function loadBootstrap(): Promise<AppBootstrapPayload | null> {
    bootstrapTask ??= (async () => {
        if (!Native.available)
            return null;

        try {
            return normalize(await Native.request<unknown>("app.bootstrap", undefined, BootstrapTimeoutMs));
        } catch {
            return null;
        }
    })();

    return bootstrapTask;
}
