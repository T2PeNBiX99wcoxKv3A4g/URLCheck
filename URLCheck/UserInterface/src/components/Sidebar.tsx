import React, {useEffect, useState} from "react";
import styled from "styled-components";
import {Native, useTranslation} from "@t2penbix99wcoxkv3a4g/photino-net-utils";
import {TABS, type TabType} from "../tabs";
import {getAppInfo, getUpdateStatus, openReleasesPage, RELEASES_URL, type UpdateCheck} from "../api/system";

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

const VersionLabel = styled.span.attrs({className: "caption"})`
    font-family: var(--font-mono);
`;

/** Sits beside the version when a newer release exists, and opens its page when clicked. */
const UpdateDot = styled.button.attrs({className: "dot dot--warn dot--pulse"})`
    padding: 0;
    border: none;
    cursor: pointer;
`;

export const Sidebar: React.FC<SidebarProps> = ({currentTab, onSelectTab}) => {
    const t = useTranslation();
    const [version, setVersion] = useState<string | null>(null);
    const [debug, setDebug] = useState(false);
    /** The automatically checked update state; null until it is known. */
    const [update, setUpdate] = useState<UpdateCheck | null>(null);

    useEffect(() => {
        getAppInfo().then((info) => {
            setVersion(info.version);
            setDebug(info.debug === true);
        }).catch(() => {
            setVersion(null);
            setDebug(false);
        });
    }, []);

    /* The first ask runs the check; the backend answers from its cache after that. */
    useEffect(() => {
        getUpdateStatus().then(setUpdate).catch(() => setUpdate(null));

        /* A check started from the settings page reports its result here too. */
        return Native.on((message) => {
            const event = message as { type?: string; data?: UpdateCheck };
            if (event.type === "update.checked" && event.data)
                setUpdate(event.data);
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
                <VersionLabel>{version ? `v${version}` : "…"}</VersionLabel>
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
