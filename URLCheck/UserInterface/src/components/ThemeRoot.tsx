import React, {useEffect, useState} from "react";
import {loadSettings, type ThemeMode, useTheme} from "@t2penbix99wcoxkv3a4g/photino-net-utils";
import type {SettingsPayload} from "../api/settings";
import {onPushedEvent} from "../api/events";

/** Any stored value other than an explicit theme falls back to following the system. */
const asMode = (theme: string | undefined): ThemeMode =>
    theme === "light" || theme === "dark" ? theme : "system";

/**
 * Applies the saved theme to the document and follows later changes. Every window (management,
 * popup, floating button) wraps its page in this, so all of them switch together.
 */
export const ThemeRoot: React.FC<{ children: React.ReactNode }> = ({children}) => {
    const [mode, setMode] = useState<ThemeMode>("system");

    useEffect(() => {
        let cancelled = false;

        loadSettings<SettingsPayload>()
            .then((payload) => {
                if (!cancelled) setMode(asMode(payload.settings.theme));
            })
            .catch(() => undefined);

        const unsubscribe = onPushedEvent<SettingsPayload>("settings.changed", (payload) =>
            setMode(asMode(payload.settings.theme)));

        return () => {
            cancelled = true;
            unsubscribe();
        };
    }, []);

    useTheme(mode);
    return <>{children}</>;
};
