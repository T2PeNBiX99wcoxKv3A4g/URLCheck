import {StrictMode} from "react";
import {createRoot} from "react-dom/client";
import "./globals.scss";
// Self-hosted so the interface does not depend on whatever the OS happens to have installed.
// Latin subsets only — the CJK faces stay system fonts, they are far too large to bundle.
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "@fontsource/jetbrains-mono/latin-600.css";
import "@fontsource/jetbrains-mono/latin-700.css";
import App from "./App";
import {ContextMenu} from "./components/ContextMenu";
import {LocalizationProvider, seedLocalization} from "./Localization";
import {ThemeRoot} from "./components/ThemeRoot";
import {TooltipLayer} from "./components/TooltipLayer";
import {PopupPage} from "./pages/PopupPage";
import {SelectionButtonPage} from "./pages/SelectionButtonPage";
import {loadBootstrap, type AppBootstrapPayload} from "./api/bootstrap";
import {primeBootstrapSettings, startSettingsSync} from "./api/settings";
import {seedAppInfo} from "./api/system";

const rootElement = document.getElementById("root");
if (rootElement) {
    // The popup and the floating button are their own windows, each loaded with its own fragment;
    // everything else is the management shell.
    const hash = window.location.hash;
    const selection = hash.startsWith("#selection");
    const page = hash.startsWith("#popup")
        ? <PopupPage/>
        : selection
            ? <SelectionButtonPage/>
            : <App/>;

    const start = (payload: AppBootstrapPayload | null) => {
        if (payload) {
            if (payload.info)
                seedAppInfo(payload.info);
            if (payload.settings)
                primeBootstrapSettings(payload.settings);
            if (payload.i18n)
                seedLocalization(payload.i18n, payload.settings?.settings.language);
        }

        startSettingsSync();

        createRoot(rootElement).render(
            <StrictMode>
                <LocalizationProvider>
                    <ThemeRoot>
                        {page}
                        <ContextMenu/>
                        {/* The floating button's window is barely larger than the button, so a panel
                            would be clipped there; it keeps the engine's own tooltip instead. */}
                        {!selection && <TooltipLayer/>}
                    </ThemeRoot>
                </LocalizationProvider>
            </StrictMode>
        );
    };

    // The button is reused and appears right after a copy, so it paints at once and asks for its
    // few strings while it is shown. The management and popup windows wait briefly for the single
    // bootstrap reply so their first frame already has the settings, strings and build info.
    if (selection) {
        start(null);
    } else {
        let settled = false;
        const timer = window.setTimeout(() => {
            if (settled) return;
            settled = true;
            start(null);
        }, 300);

        void loadBootstrap().then((payload) => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            start(payload);
        }, () => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            start(null);
        });
    }
}
