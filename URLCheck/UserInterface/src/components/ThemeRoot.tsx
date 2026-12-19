import React, {useEffect, useState} from "react";
import {type ThemeMode, useTheme} from "@t2penbix99wcoxkv3a4g/photino-net-utils";
import {
    latestSettingsPayload,
    loadSettingsPayload,
    subscribeSettings,
    type SettingsPayload,
} from "../api/settings";

/** Any stored value other than an explicit theme falls back to following the system. */
const asMode = (theme: string | undefined): ThemeMode =>
    theme === "light" || theme === "dark" ? theme : "system";

/**
 * Applies the saved theme to the document and follows later changes. Every window (management,
 * popup, floating button) wraps its page in this, so all of them switch together. The payload is
 * shared with the rest of the window, so a mounted page does not ask for the settings again.
 */
export const ThemeRoot: React.FC<{ children: React.ReactNode }> = ({children}) => {
    const [mode, setMode] = useState<ThemeMode>(() =>
        asMode(latestSettingsPayload()?.settings.theme));

    useEffect(() => {
        let cancelled = false;

        const apply = (payload: SettingsPayload) => {
            if (!cancelled)
                setMode(asMode(payload.settings.theme));
        };

        if (!latestSettingsPayload())
            void loadSettingsPayload().then(apply, () => undefined);

        const unsubscribe = subscribeSettings(apply);

        return () => {
            cancelled = true;
            unsubscribe();
        };
    }, []);

    useTheme(mode);
    return <>{children}</>;
};
