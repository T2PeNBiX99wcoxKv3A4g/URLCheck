import {
    loadSettings,
    Native,
    resetSettings,
    saveSettings,
    type SettingsReply,
} from "@t2penbix99wcoxkv3a4g/photino-net-utils";
import type {AppSettings} from "../types";
import {onPushedEvent} from "./events";

/**
 * The bounds the backend keeps the settings in. They travel with every settings payload, so the
 * interface never has to keep a copy of the numbers.
 */
export interface SettingsLimits {
    timeoutMinMs: number;
    timeoutMaxMs: number;
    filterMinutesMax: number;
}

export interface SettingsPayload extends SettingsReply<AppSettings> {
    limits: SettingsLimits;
}

/**
 * A settings object with nothing filled in yet. Every default and bound belongs to the backend, so
 * this only holds the shape the form needs for its first render; the payload replaces it right away.
 */
export function emptySettings(): AppSettings {
    return {
        requestTimeoutMs: 0,
        userAgents: [],
        selectedUserAgentId: "",
        language: "",
        theme: "",
        browsers: [],
        borderlessPopup: false,
        autoStripTrackingParams: false,
        autoRedirectHosts: [],
        hideOnLaunch: false,
        showUrlButton: false,
        allowScriptNetwork: false,
        deviceName: "",
        deviceId: "",
        forwardingEnabled: false,
        forwardPort: 0,
        filterAutoUpdate: false,
        filterAutoUpdateMinutes: 0,
        devices: [],
    };
}

/** Adds a URL's host to the auto-redirect list. Idempotent. */
export async function addAutoRedirect(url: string): Promise<void> {
    if (!Native.available) return;

    await Native.request("settings.addAutoRedirect", {url});
}

let remembered: SettingsPayload | null = null;
let loading: Promise<SettingsPayload> | null = null;
let syncStarted = false;
const listeners = new Set<(payload: SettingsPayload) => void>();

/**
 * The settings payload this window last loaded or received. Surfaces that mount later — the
 * settings tab after startup, a popup that opened after the language changed — read it without
 * asking the host again.
 */
export function latestSettingsPayload(): SettingsPayload | null {
    return remembered;
}

/** Told whenever the settings move, so every holder of one copy redraws from the new payload. */
export function subscribeSettings(listener: (payload: SettingsPayload) => void): () => void {
    listeners.add(listener);

    return () => {
        listeners.delete(listener);
    };
}

/** Keeps {@link remembered} in step with what the host answered and hands the same value back. */
export function rememberSettings(payload: SettingsPayload): SettingsPayload {
    remembered = payload;

    for (const listener of [...listeners])
        listener(payload);

    return payload;
}

/** Seeds the settings `app.bootstrap` already carried, avoiding the first `settings.get` round trip. */
export function primeBootstrapSettings(payload: SettingsPayload): void {
    remembered = payload;
}

/** The settings, shared by every caller in this window and asked for once. */
export function loadSettingsPayload(): Promise<SettingsPayload> {
    if (remembered)
        return Promise.resolve(remembered);

    if (!Native.available)
        return loadSettings<SettingsPayload>();

    loading ??= loadSettings<SettingsPayload>()
        .then((payload) => {
            loading = null;
            return rememberSettings(payload);
        }, (error: unknown) => {
            loading = null;
            throw error;
        });

    return loading;
}

/** Stores the settings, remembers what the host kept, and hands the reply back. */
export async function saveSettingsPayload(settings: unknown): Promise<SettingsPayload> {
    return rememberSettings(await saveSettings<SettingsPayload>(settings));
}

/** Restores the host defaults, remembers the reply, and hands it back. */
export async function resetSettingsPayload(): Promise<SettingsPayload> {
    return rememberSettings(await resetSettings<SettingsPayload>());
}

/**
 * Pushes one change per window onto the shared remembered settings. Started once by the page,
 * before the first render, so no surface has to subscribe to the ping itself.
 */
export function startSettingsSync(): void {
    if (syncStarted) return;
    syncStarted = true;

    if (!Native.available) return;

    onPushedEvent<SettingsPayload>("settings.changed", (payload) => {
        if (payload?.settings)
            rememberSettings(payload);
    });
}
