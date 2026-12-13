import React, {useEffect, useRef, useState} from "react";
import styled from "styled-components";
import {type LocalizationKey, Native, useTranslation} from "@t2penbix99wcoxkv3a4g/photino-net-utils";
import {PageContainer} from "../components/Layout";
import {CodeEditor} from "../components/CodeEditor";
import {
    AlertTriangleIcon,
    CodeIcon,
    EditIcon,
    ExternalLinkIcon,
    PlayIcon,
    PlusIcon,
    TrashIcon
} from "../components/Icons";
import {
    checkScriptUpdates,
    clearScriptLogs,
    createScript,
    deleteScript,
    downloadScript,
    importScripts,
    listScripts,
    openScript,
    readScript,
    renameScript,
    saveScript,
    type ScriptEntry,
    type ScriptLogEntry,
    scriptLogs,
    type ScriptTestResult,
    type ScriptUpdateEntry,
    testScript,
    updateAllScripts,
    updateScript,
} from "../api/scripts";

type Mode = "idle" | "new" | "download";

/** Adds the extension the backend expects; the backend drops any folder part the same way. */
const luaName = (name: string) => {
    const file = name.split(/[\\/]/).pop() ?? name;

    return /\.lua$/i.test(file) ? file : `${file}.lua`;
};

export const ScriptsPage: React.FC = () => {
    const t = useTranslation();
    const [scripts, setScripts] = useState<ScriptEntry[]>([]);
    const [directory, setDirectory] = useState("");
    const [selected, setSelected] = useState<string | null>(null);
    const [content, setContent] = useState("");
    const [saved, setSaved] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [mode, setMode] = useState<Mode>("idle");
    const [draft, setDraft] = useState("");
    const [armed, setArmed] = useState(false);
    const [logs, setLogs] = useState<ScriptLogEntry[]>([]);
    const [testUrl, setTestUrl] = useState("");
    const [test, setTest] = useState<ScriptTestResult | null>(null);
    const [testing, setTesting] = useState(false);
    const [renaming, setRenaming] = useState(false);
    const [renameDraft, setRenameDraft] = useState("");
    const [updates, setUpdates] = useState<Record<string, ScriptUpdateEntry>>({});
    const [checkingUpdates, setCheckingUpdates] = useState(false);
    const [updating, setUpdating] = useState<string | null>(null);
    const [armedUpdate, setArmedUpdate] = useState<string | null>(null);
    const logBody = useRef<HTMLDivElement | null>(null);
    const saveRef = useRef<() => Promise<void>>(async () => undefined);
    /** The open script and its dirty flag, for the callbacks registered once. */
    const openRef = useRef({name: null as string | null, dirty: false});

    const dirty = content !== saved;
    const gone = selected !== null && !scripts.some((script) => script.name === selected);
    const availableUpdates = Object.values(updates).filter((entry) => entry.available);
    const selectedUpdate = selected === null ? undefined : updates[selected];
    const canUpdate = selectedUpdate !== undefined && (selectedUpdate.available || selectedUpdate.changed);
    const selectedScript = selected === null ? undefined : scripts.find((script) => script.name === selected);

    useEffect(() => {
        openRef.current = {name: selected, dirty};
    });

    const close = () => {
        setSelected(null);
        setContent("");
        setSaved("");
        setArmed(false);
        setArmedUpdate(null);
        setTest(null);
        setRenaming(false);
    };

    const select = async (name: string) => {
        setError(null);
        setArmed(false);
        setArmedUpdate(null);
        setTest(null);
        setRenaming(false);

        try {
            const source = await readScript(name);
            setSelected(name);
            setContent(source);
            setSaved(source);
        } catch (problem) {
            setError(problem instanceof Error ? problem.message : String(problem));
        }
    };

    /**
     * Reloads the list; `preferred` wins, then the current selection, then the first script. A
     * script that disappeared from disk while it had unsaved edits stays open, so the edits can
     * still be saved (which writes the file again).
     */
    const refresh = async (preferred?: string) => {
        const list = await listScripts();
        setScripts(list.scripts);
        setDirectory(list.directory);

        const current = openRef.current.name;
        const wanted = preferred ?? current;
        const next = list.scripts.find((script) => script.name === wanted)?.name;

        if (next) {
            // Re-reading the script that is already open would throw away unsaved edits.
            if (next !== current) await select(next);
            return;
        }

        if (current !== null && openRef.current.dirty) return;

        const first = list.scripts[0];
        if (first) {
            await select(first.name);
            return;
        }

        close();
    };

    /** Reads every script's published version; the page calls it on open and on demand. */
    const checkUpdates = async (silent = false) => {
        setCheckingUpdates(true);

        try {
            const list = await checkScriptUpdates();
            setUpdates(Object.fromEntries(list.map((entry) => [entry.name, entry])));
        } catch (problem) {
            if (!silent) setError(problem instanceof Error ? problem.message : String(problem));
        } finally {
            setCheckingUpdates(false);
        }
    };

    /**
     * Replaces one script. A changed same-version copy, or an open buffer with unsaved edits, asks
     * for a second click first: both would throw work away.
     */
    const applyUpdate = async (entry: ScriptUpdateEntry) => {
        const confirm = entry.changed || (openRef.current.name === entry.name && openRef.current.dirty);

        if (confirm && armedUpdate !== entry.name) {
            setArmedUpdate(entry.name);
            return;
        }

        setUpdating(entry.name);
        setError(null);

        const problem = await updateScript(entry.name, entry.changed);
        setUpdating(null);
        setArmedUpdate(null);

        if (problem) {
            setError(problem);
            return;
        }

        await refresh(entry.name);

        // refresh keeps an open buffer on purpose, so read the replaced file again here.
        if (openRef.current.name === entry.name) await select(entry.name);

        await checkUpdates(true);
    };

    const applyAllUpdates = async () => {
        if (dirty && armedUpdate !== "all") {
            setArmedUpdate("all");
            return;
        }

        const open = openRef.current.name;
        setUpdating("all");
        setError(null);

        const result = await updateAllScripts();
        setUpdating(null);
        setArmedUpdate(null);

        if (result.failed > 0) setError(t("scripts.update_all_failed", {failed: result.failed}));

        await refresh();
        if (open) await select(open);
        await checkUpdates(true);
    };

    useEffect(() => {
        void refresh();
        void checkUpdates(true);
        void scriptLogs().then(setLogs).catch(() => setLogs([]));

        let timer: number | undefined;

        const unsubscribe = Native.on((message) => {
            if (message.type === "scripts.log") {
                // The ping only says the log grew; the list itself is read back in one request.
                window.clearTimeout(timer);
                timer = window.setTimeout(() => {
                    void scriptLogs().then(setLogs).catch(() => undefined);
                }, 120);
                return;
            }

            if (message.type === "scripts.changed") void refresh();
        });

        return () => {
            window.clearTimeout(timer);
            unsubscribe();
        };
    }, []);

    useEffect(() => {
        const body = logBody.current;
        if (body) body.scrollTop = body.scrollHeight;
    }, [logs.length]);

    const save = async () => {
        if (!selected) return;

        setBusy(true);
        setError(null);

        const problem = await saveScript(selected, content);
        setBusy(false);

        if (problem) {
            setError(problem);
            return;
        }

        setSaved(content);
        await refresh();
    };

    const create = async () => {
        const draftName = draft.trim();
        if (draftName.length === 0) return;

        const name = luaName(draftName);

        setBusy(true);
        setError(null);

        const problem = await createScript(name);
        setBusy(false);

        if (problem) {
            setError(problem);
            return;
        }

        setMode("idle");
        setDraft("");
        await refresh(name);
    };

    const download = async () => {
        const url = draft.trim();
        if (url.length === 0) return;

        setBusy(true);
        setError(null);

        const problem = await downloadScript(url);
        setBusy(false);

        if (problem) {
            setError(problem);
            return;
        }

        setMode("idle");
        setDraft("");
        await refresh();
    };

    const remove = async () => {
        if (!selected) return;

        if (!armed) {
            setArmed(true);
            return;
        }

        setBusy(true);
        const problem = await deleteScript(selected);
        setBusy(false);

        if (problem) {
            setError(problem);
            return;
        }

        close();
        await refresh();
    };

    const importFiles = async () => {
        setBusy(true);
        setError(null);

        const problem = await importScripts();
        setBusy(false);

        if (problem) setError(problem);
        await refresh();
    };

    const startRename = () => {
        if (!selected) return;

        setRenaming(true);
        setRenameDraft(selected);
    };

    const commitRename = async () => {
        if (!selected) return;

        const draftName = renameDraft.trim();
        const name = draftName.length === 0 ? "" : luaName(draftName);

        if (name.length === 0 || name === selected) {
            setRenaming(false);
            return;
        }

        setBusy(true);
        setError(null);

        const problem = await renameScript(selected, name);
        setBusy(false);

        if (problem) {
            setError(problem);
            return;
        }

        // The file moved, not its contents: keep the buffer (and any unsaved edits) as it is.
        setRenaming(false);
        setSelected(name);
        openRef.current = {name, dirty: openRef.current.dirty};
        await refresh(name);
    };

    const submit = () => void (mode === "new" ? create() : download());

    const open = async () => {
        if (!selected) return;

        const problem = await openScript(selected);
        if (problem) setError(problem);
    };

    const runTest = async () => {
        if (!selected) return;

        const url = testUrl.trim();
        if (url.length === 0) return;

        setTesting(true);
        setError(null);

        try {
            setTest(await testScript(selected, url, content));
        } catch (problem) {
            setError(problem instanceof Error ? problem.message : String(problem));
        } finally {
            setTesting(false);
        }
    };

    // The save handler changes with every keystroke; the shortcut is registered once and reads it here.
    useEffect(() => {
        saveRef.current = save;
    });

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;

            event.preventDefault();
            void saveRef.current();
        };

        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, []);

    return (
        <Page $maxWidth={1180}>
            {error && (
                <Banner>
                    <AlertTriangleIcon size={16}/>
                    <span>{t(error as LocalizationKey)}</span>
                </Banner>
            )}

            <Workspace>
                <ListPane>
                    <ListHeader>
                        <span>{t("tabs.scripts.label")}</span>
                        <span className="badge">{scripts.length}</span>
                        <Spacer/>
                        <Folder title={directory}>{directory.split(/[\\/]/).pop()}</Folder>
                    </ListHeader>

                    <List>
                        {scripts.length === 0 && <p className="empty empty--compact">{t("scripts.empty")}</p>}

                        {scripts.map((script) => (
                            <ListItem
                                $active={script.name === selected}
                                key={script.name}
                                onClick={() => void select(script.name)}
                                title={script.name}
                                type="button"
                            >
                                <NameText>{script.name}</NameText>
                                {script.version && <Version>v{script.version}</Version>}
                                {updates[script.name]?.available && (
                                    <UpdateDot title={t("scripts.update_available")}/>
                                )}
                                {updates[script.name]?.changed && (
                                    <UpdateDot $changed title={t("scripts.update_changed")}/>
                                )}
                                {script.error && (
                                    <Problem title={t(script.error as LocalizationKey)}>
                                        <AlertTriangleIcon size={14}/>
                                    </Problem>
                                )}
                            </ListItem>
                        ))}
                    </List>

                    {/* Creation floats over the bottom of the list, out of the way until it is needed. */}
                    <Dock>
                        {mode === "idle" ? (
                            <DockStack>
                                <PrimaryButton
                                    disabled={busy}
                                    onClick={() => {
                                        setMode("new");
                                        setDraft("");
                                        setError(null);
                                    }}
                                    type="button"
                                >
                                    <PlusIcon size={16}/>
                                    {t("scripts.new")}
                                </PrimaryButton>
                                <DockRow>
                                    <DockGhostButton disabled={busy} onClick={() => void importFiles()} type="button">
                                        {t("scripts.import")}
                                    </DockGhostButton>
                                    <DockGhostButton
                                        disabled={busy}
                                        onClick={() => {
                                            setMode("download");
                                            setDraft("");
                                            setError(null);
                                        }}
                                        type="button"
                                    >
                                        {t("scripts.download")}
                                    </DockGhostButton>
                                </DockRow>
                                <DockRow>
                                    <DockGhostButton
                                        disabled={busy || checkingUpdates}
                                        onClick={() => void checkUpdates()}
                                        type="button"
                                    >
                                        {checkingUpdates ? t("scripts.checking_updates") : t("scripts.check_updates")}
                                    </DockGhostButton>
                                    {availableUpdates.length > 0 && (
                                        <DockGhostButton
                                            disabled={busy || updating !== null}
                                            onClick={() => void applyAllUpdates()}
                                            type="button"
                                        >
                                            {armedUpdate === "all"
                                                ? t("scripts.update_overwrite")
                                                : t("scripts.update_all_count", {count: availableUpdates.length})}
                                        </DockGhostButton>
                                    )}
                                </DockRow>
                            </DockStack>
                        ) : (
                            <DockStack>
                                <input
                                    autoFocus
                                    className="input input--sm input--mono"
                                    onChange={(event) => setDraft(event.target.value)}
                                    onKeyDown={(event) => {
                                        if (event.key === "Enter") submit();
                                        if (event.key === "Escape") setMode("idle");
                                    }}
                                    placeholder={mode === "new" ? t("scripts.name_placeholder") : t("scripts.download_placeholder")}
                                    value={draft}
                                />
                                <DockRow>
                                    <PrimaryButton
                                        disabled={busy || draft.trim().length === 0}
                                        onClick={submit}
                                        type="button"
                                    >
                                        {mode === "new" ? t("scripts.create") : t("scripts.download")}
                                    </PrimaryButton>
                                    <GhostButton onClick={() => setMode("idle")} type="button">
                                        {t("scripts.cancel")}
                                    </GhostButton>
                                </DockRow>
                            </DockStack>
                        )}
                    </Dock>
                </ListPane>

                <Main>
                    <EditorCard>
                        {selected ? (
                            <>
                                <EditorHeader>
                                    <CodeIcon size={16}/>
                                    {renaming ? (
                                        <RenameInput
                                            autoFocus
                                            onBlur={() => setRenaming(false)}
                                            onChange={(event) => setRenameDraft(event.target.value)}
                                            onKeyDown={(event) => {
                                                if (event.key === "Enter") void commitRename();
                                                if (event.key === "Escape") setRenaming(false);
                                            }}
                                            spellCheck={false}
                                            value={renameDraft}
                                        />
                                    ) : (
                                        <Name>{selected}</Name>
                                    )}
                                    {selectedScript?.version && <Version>v{selectedScript.version}</Version>}
                                    {gone && (
                                        <Gone title={t("scripts.file_gone")}>
                                            <AlertTriangleIcon size={14}/>
                                        </Gone>
                                    )}
                                    {dirty && <span className="dot dot--sm dot--warn" title={t("settings.unsaved")}/>}
                                    <GhostButton
                                        disabled={busy}
                                        onClick={startRename}
                                        title={t("scripts.rename")}
                                        type="button"
                                    >
                                        <EditIcon size={15}/>
                                    </GhostButton>
                                    <GhostButton
                                        disabled={busy}
                                        onClick={() => void open()}
                                        title={t("scripts.open_external")}
                                        type="button"
                                    >
                                        <ExternalLinkIcon size={15}/>
                                    </GhostButton>
                                    {canUpdate && selectedUpdate && (
                                        <GhostButton
                                            disabled={busy || updating !== null}
                                            onClick={() => void applyUpdate(selectedUpdate)}
                                            title={selectedUpdate.changed
                                                ? t("scripts.update_changed")
                                                : t("scripts.update_available")}
                                            type="button"
                                        >
                                            {armedUpdate === selected
                                                ? t("scripts.update_overwrite")
                                                : t("scripts.update")}
                                        </GhostButton>
                                    )}
                                    <GhostButton
                                        disabled={!dirty || busy}
                                        onClick={() => void save()}
                                        title="Ctrl+S"
                                        type="button"
                                    >
                                        {dirty ? t("scripts.save") : t("scripts.saved")}
                                    </GhostButton>
                                    <DangerButton $armed={armed} disabled={busy} onClick={() => void remove()}
                                                  type="button">
                                        {armed ? t("scripts.delete_confirm") : <TrashIcon size={15}/>}
                                    </DangerButton>
                                </EditorHeader>

                                <TestBar>
                                    <TestInput
                                        onChange={(event) => setTestUrl(event.target.value)}
                                        onKeyDown={(event) => {
                                            if (event.key === "Enter") void runTest();
                                        }}
                                        placeholder={t("scripts.test_placeholder")}
                                        spellCheck={false}
                                        value={testUrl}
                                    />
                                    <PrimaryButton
                                        disabled={testing || busy || testUrl.trim().length === 0}
                                        onClick={() => void runTest()}
                                        type="button"
                                    >
                                        <PlayIcon size={14}/>
                                        {t("scripts.test")}
                                    </PrimaryButton>
                                </TestBar>

                                {test && (
                                    <TestOutput $error={test.error !== null}>
                                        {test.error === null ? (
                                            <ResultRow>
                                                <ResultLabel>{t("scripts.test_final_url")}</ResultLabel>
                                                <ResultUrl>{test.url}</ResultUrl>
                                            </ResultRow>
                                        ) : (
                                            <ResultUrl $error>{test.error}</ResultUrl>
                                        )}
                                    </TestOutput>
                                )}

                                <CodeEditor onChange={setContent} value={content}/>
                            </>
                        ) : (
                            <div className="empty empty--fill">
                                <CodeIcon size={30}/>
                                <span>{t("scripts.no_script")}</span>
                            </div>
                        )}
                    </EditorCard>

                    <Logs>
                        <LogHeader>
                            <span>{t("scripts.logs")}</span>
                            <GhostButton onClick={() => void clearScriptLogs().then(() => setLogs([]))} type="button">
                                {t("scripts.clear_logs")}
                            </GhostButton>
                        </LogHeader>

                        <LogBody ref={logBody}>
                            {logs.length === 0 && <p className="empty empty--compact">{t("scripts.logs_empty")}</p>}
                            {logs.map((entry, index) => (
                                <LogLine $error={entry.level === "error"} key={`${entry.time}-${index}`}>
                                    <time>{entry.time}</time>
                                    <ScriptName>{entry.script}</ScriptName>
                                    <span className="wrap-anywhere">{entry.message}</span>
                                </LogLine>
                            ))}
                        </LogBody>
                    </Logs>
                </Main>
            </Workspace>
        </Page>
    );
};

const Page = styled(PageContainer)`
    height: 100%;
    min-height: 420px;
    gap: 16px;
`;

const Workspace = styled.div`
    display: flex;
    flex: 1;
    gap: 16px;
    min-height: 0;
`;

/** The card surface and its flush padding are `.card`; only the fixed width and stacking are local. */
const ListPane = styled.section.attrs({className: "card card--flush card--static"})`
    position: relative;
    display: flex;
    flex-direction: column;
    width: 280px;
    flex-shrink: 0;
`;

const ListHeader = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 12px 14px;
    border-bottom: 1px solid var(--border);
    font-size: 0.8rem;
    font-weight: 600;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    color: var(--text-secondary);
    flex-shrink: 0;
`;

const Spacer = styled.div`
    flex: 1;
`;

const Folder = styled.span.attrs({className: "truncate"})`
    font-family: var(--font-mono);
    font-size: 0.68rem;
    font-weight: 400;
    text-transform: none;
    letter-spacing: 0;
    color: var(--text-muted);
    max-width: 110px;
`;

const List = styled.div`
    display: flex;
    flex-direction: column;
    gap: 4px;
    flex: 1;
    min-height: 0;
    padding: 10px 10px 118px;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: var(--scrollbar-hover) transparent;

    &::-webkit-scrollbar {
        width: 8px;
    }

    &::-webkit-scrollbar-thumb {
        background: var(--scrollbar-hover);
        border-radius: var(--radius-xs);
    }

    &::-webkit-scrollbar-thumb:hover {
        background: var(--scrollbar-hover);
    }
`;

/** The row look, the active wash and the hover are `.nav-item`; only the row geometry is local. */
const ListItem = styled.button.attrs<{ $active: boolean }>((props) => ({
    className: props.$active ? "nav-item is-active" : "nav-item",
}))`
    justify-content: space-between;
    gap: 8px;
    padding: 9px 12px;
    overflow: hidden;
`;

const Problem = styled.span`
    display: grid;
    place-items: center;
    color: var(--warning);
    flex-shrink: 0;
`;

/** The script name takes the room the version and the icon do not need. */
const NameText = styled.span.attrs({className: "truncate"})`
    flex: 1;
    min-width: 0;
`;

const Version = styled.span`
    flex-shrink: 0;
    font-family: var(--font-mono);
    font-size: 0.66rem;
    color: var(--text-muted);
`;

const UpdateDot = styled.span.attrs<{ $changed?: boolean }>((props) => ({
    className: props.$changed ? "dot dot--sm dot--warn" : "dot dot--sm dot--ok",
}))``;

/** Floats over the list, so it keeps the strong glass surface and its own offset and elevation. */
const Dock = styled.div.attrs({className: "glass--strong"})`
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: 10px;
    padding: 10px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-xl);
    box-shadow: var(--elev-3);
`;

const DockStack = styled.div`
    display: flex;
    flex-direction: column;
    gap: 8px;
`;

const DockRow = styled.div`
    display: flex;
    gap: 8px;
`;

const Main = styled.div`
    display: flex;
    flex-direction: column;
    flex: 1;
    gap: 12px;
    min-width: 0;
    min-height: 0;
`;

/** Same card surface as the list pane; the editor owns the leftover height. */
const EditorCard = styled.section.attrs({className: "card card--flush card--static"})`
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
`;

const EditorHeader = styled.div`
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 14px;
    border-bottom: 1px solid var(--border);
    color: var(--text-secondary);
    flex-shrink: 0;
`;

const Name = styled.strong.attrs({className: "truncate"})`
    flex: 1;
    font-size: 0.85rem;
    color: var(--text-primary);
`;

const RenameInput = styled.input.attrs({className: "input input--sm input--mono"})`
    flex: 1;
    min-width: 0;
    font-size: 0.82rem;
`;

const Gone = styled.span`
    display: grid;
    place-items: center;
    color: var(--warning);
    flex-shrink: 0;
`;

const TestBar = styled.div`
    display: flex;
    gap: 8px;
    padding: 10px 14px;
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;
`;

const TestInput = styled.input.attrs({className: "input input--sm input--mono"})`
    flex: 1;
    min-width: 0;
    font-size: 0.78rem;
`;

const TestOutput = styled.div<{ $error: boolean }>`
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 8px 14px;
    max-height: 120px;
    overflow-y: auto;
    flex-shrink: 0;
    border-bottom: 1px solid var(--border);
    background: ${(props) => (props.$error ? "var(--danger-faint)" : "var(--surface-dim)")};
    font-family: var(--font-mono);
    font-size: 0.75rem;
`;

const ResultRow = styled.div`
    display: flex;
    gap: 8px;
    align-items: baseline;
`;

const ResultLabel = styled.span`
    color: var(--text-muted);
    flex-shrink: 0;
`;

const ResultUrl = styled.span.attrs({className: "wrap-anywhere"})<{ $error?: boolean }>`
    color: ${(props) => (props.$error ? "var(--danger)" : "var(--accent-soft)")};
`;

const Banner = styled.div.attrs({className: "banner banner--danger"})`
    flex-shrink: 0;
`;

/** Same card surface as the editor, sized by its own log body. */
const Logs = styled.section.attrs({className: "card card--flush card--static"})`
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
`;

const LogHeader = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 14px;
    border-bottom: 1px solid var(--border);
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--text-primary);
`;

const LogBody = styled.div`
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 0;
    height: 132px;
    overflow-y: auto;
    font-family: var(--font-mono);
    font-size: 0.76rem;
`;

const ScriptName = styled.span`
    flex-shrink: 0;
    color: var(--accent-soft);
`;

const LogLine = styled.div<{ $error: boolean }>`
    display: flex;
    gap: 10px;
    padding: 2px 14px;
    color: ${(props) => (props.$error ? "var(--danger)" : "var(--text-secondary)")};

    time {
        color: var(--text-muted);
        flex-shrink: 0;
    }
`;

/** The soft accent action of the dock and the test bar, not the gradient primary. */
const PrimaryButton = styled.button.attrs({className: "btn"})`
    border-color: var(--brand-soft);
    background: var(--accent-wash);
    color: var(--accent-soft);
    font-weight: 600;

    &:hover:not(:disabled) {
        background: var(--accent-wash-strong);
    }
`;

const GhostButton = styled.button.attrs({className: "btn btn--ghost"})`
    padding: 7px 12px;
`;

/** The two secondary actions in the dock share the row evenly. */
const DockGhostButton = styled(GhostButton)`
    flex: 1;
`;

const DangerButton = styled(GhostButton).attrs<{ $armed: boolean }>((props) => ({
    className: props.$armed ? "btn btn--danger is-armed" : "btn btn--danger",
}))`
    display: grid;
    place-items: center;
    min-width: 34px;
`;
