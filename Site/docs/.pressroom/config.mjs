/**
 * The site's configuration: a script, not a form. `defineSite` hands over what the build found on
 * disk, so anything that can be computed can be written down instead of repeated.
 *
 * The language list comes from `labels.mjs`; the first block is the default language.
 */
import {defineSite} from "@t2penbix99wcoxkv3a4g/pressroom";
import {collectFiles} from "@t2penbix99wcoxkv3a4g/pressroom/collect";

const repository = "https://github.com/T2PeNBiX99wcoxKv3A4g/URLCheck";
const scheme = "checkurl://script?url=";

export default defineSite(() => ({
    name: "URLCheck",
    tagline: "Check the URL before it opens in your browser.",
    description: "URLCheck shows where a link really goes before it opens in your browser.",
    url: "https://t2penbix99wcoxkv3a4g.github.io/URLCheck/",
    icon: "./icon.svg",
    repository,
    defaultLanguage: "en-US",
    appearance: "system",
    search: true,
    // The file's last commit is the page's last update, and what the sitemap puts in `<lastmod>`.
    lastUpdated: true,

    screenshots: {
        main: "https://raw.githubusercontent.com/T2PeNBiX99wcoxKv3A4g/URLCheck/master/docs/main-window.png",
        popup: "https://raw.githubusercontent.com/T2PeNBiX99wcoxKv3A4g/URLCheck/master/docs/popup.png",
    },

    // The scripts page lists the `.lua` files the repository ships, with the link that installs one.
    scriptInstall: "scripts",
    pages: [{key: "scripts"}],
    data: {
        scheme,
        scripts: collectFiles({
            directory: "../Lua",
            extension: ".lua",
            comment: "--",
            repository,
            branch: "master",
            folder: "Lua",
            scheme,
        }),
    },

    groups: [
        {id: "scripting", docs: ["Lua-Scripts", "Lua-Script-Examples", "API"]},
        {id: "libraries", docs: ["_G", "table", "string", "math", "coroutine", "bit32"]},
        {id: "history", docs: ["Changelog"]},
    ],

    // The changelog is written by the release workflow, so the page reads the file the repository
    // already holds instead of a copy under `docs/`.
    sources: {
        Changelog: {file: "../../CHANGELOG.md", remote: "master/CHANGELOG.md"},
    },

    theme: {
        preset: "ocean",
        accent: "#3b82f6",
        accentStrong: "#6366f1",
        background: "#0b0f19",
        card: "rgba(17, 24, 39, 0.6)",
        topBar: "rgba(11, 15, 25, 0.85)",
        textPrimary: "#f9fafb",
        textSecondary: "#9ca3af",
        textMuted: "#6b7280",
        body: "#d1d5db",
        border: "rgba(59, 130, 246, 0.14)",
        borderHover: "rgba(59, 130, 246, 0.42)",
    },
}));
