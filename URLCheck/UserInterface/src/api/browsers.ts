import {Native} from "@t2penbix99wcoxkv3a4g/photino-net-utils";
import type {BrowserEntry} from "../types";

/** Asks the C# backend to enumerate installed browsers from the Windows registry. */
export async function detectBrowsers(): Promise<BrowserEntry[]> {
    if (!Native.available) return [];

    const data = await Native.request<{ browsers: BrowserEntry[] }>("browsers.detect");
    return data.browsers ?? [];
}

/** Opens a URL with a specific browser (or the default one when no id is given). */
export async function openWithBrowser(url: string, browserId?: string, privateMode = false): Promise<void> {
    if (!Native.available) {
        window.open(url, "_blank", "noopener,noreferrer");
        return;
    }

    await Native.request("popup.open", {url, browserId, private: privateMode});
}

/**
 * Hands a URL to the system's default handler instead of a configured browser. When URLCheck is
 * that handler, the URL comes back as a forwarded link and opens the inspection popup.
 */
export async function openWithDefaultHandler(url: string): Promise<void> {
    if (!Native.available) {
        window.open(url, "_blank", "noopener,noreferrer");
        return;
    }

    await Native.request("browsers.openDefault", {url});
}
