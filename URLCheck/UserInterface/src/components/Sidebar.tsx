import React, {useEffect, useState} from "react";
import styled from "styled-components";
import {Native, useTranslation} from "@t2penbix99wcoxkv3a4g/photino-net-utils";
import {TABS, type TabType} from "../tabs";
import {
    getAppInfo,
    getUpdateStatus,
    knownAppInfo,
    openReleasesPage,
    RELEASES_URL,
    type UpdateCheck,
} from "../api/system";

interface SidebarProps {
    currentTab: TabType;
    onSelectTab: (tab: TabType) => void;
}

/** The panel fill is `.glass--strong`; the 260px rail and its border are local. */
const SidebarContainer = styled.aside.attrs({className: "glass--strong"})`
    width: 260px;
    display: flex;
    flex-direction: column;
    height: 100%;
    flex-shrink: 0;
    border-right: 1px solid var(--border);
    user-select: none;
`;

const NavList = styled.nav`
    padding: 18px 12px 16px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    flex: 1;
`;

/**
 * A sidebar tab is a `.nav-item`; only its roomier geometry and the icon stroke, which the shared
 * class does not touch, are declared here.
 */
const NavItem = styled.button.attrs<{ $active: boolean }>((props) => ({
    className: props.$active ? "nav-item is-active" : "nav-item",
}))`
    gap: 12px;
    padding: 12px 14px;
    font-size: 0.925rem;

    svg {
        stroke: ${(props) => (props.$active ? "var(--link)" : "var(--text-secondary)")};
        transition: stroke 0.2s ease;
    }

    &:hover svg {
        stroke: ${(props) => (props.$active ? "var(--accent-soft)" : "var(--text-primary)")};
    }
`;

const FooterSection = styled.div`
    padding: 16px 20px;
    border-top: 1px solid var(--border-faint);
    display: flex;
    align-items: center;
    gap: 8px;
`;

/** Sits beside the version when a newer release exists, and opens its page when clicked. */
const UpdateDot = styled.button.attrs({className: "dot dot--warn dot--pulse"})`
    padding: 0;
    border: none;
    cursor: pointer;
`;

export const Sidebar: React.FC<SidebarProps> = ({currentTab, onSelectTab}) => {
    const t = useTranslation();
    const [version, setVersion] = useState<string | null>(() => knownAppInfo()?.version ?? null);
    const [debug, setDebug] = useState(() => knownAppInfo()?.debug === true);
    /** The automatically checked update state; null until it is known. */
    const [update, setUpdate] = useState<UpdateCheck | null>(null);

    useEffect(() => {
        if (knownAppInfo()) return;

        let cancelled = false;

        getAppInfo().then((info) => {
            if (cancelled) return;
            setVersion(info.version);
            setDebug(info.debug === true);
        }).catch(() => {
            if (cancelled) return;
            setVersion(null);
            setDebug(false);
        });

        return () => {
            cancelled = true;
        };
    }, []);

    /* The first ask runs the check; the backend answers from its cache after that. */
    useEffect(() => {
        getUpdateStatus().then(setUpdate).catch(() => setUpdate(null));

        /* A check started from the settings page reports its result here too. */
        return Native.on("update.checked", (message) => {
            const check = message.data as UpdateCheck | undefined;
            if (check)
                setUpdate(check);
        });
    }, []);

    return (
        <SidebarContainer>
            <NavList>
                {TABS.map((tab) => {
                    const Icon = tab.icon;
                    return (
                        <NavItem
                            key={tab.id}
                            $active={currentTab === tab.id}
                            onClick={() => onSelectTab(tab.id)}
                        >
                            <Icon size={18}/>
                            <span>{t(tab.labelKey)}</span>
                        </NavItem>
                    );
                })}
            </NavList>

            <FooterSection>
                <span className="caption caption--mono">{version ? `v${version}` : "…"}</span>
                {debug && <span className="badge badge--warning" title="Debug build">DEBUG</span>}
                {update?.available && (
                    <UpdateDot
                        type="button"
                        title={t("app.update_available", {version: update.latest})}
                        onClick={() => void openReleasesPage(RELEASES_URL).catch(() => undefined)}
                    />
                )}
            </FooterSection>
        </SidebarContainer>
    );
};
