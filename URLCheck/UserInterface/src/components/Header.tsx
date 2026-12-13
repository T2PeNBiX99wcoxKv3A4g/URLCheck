import React from "react";
import styled from "styled-components";
import {findTab, type TabType} from "../tabs";
import {useTranslation} from "@t2penbix99wcoxkv3a4g/photino-net-utils";

interface HeaderProps {
    currentTab: TabType;
}

/** The panel look (fill + blur) is `.glass`; only the strip's geometry lives here. */
const HeaderContainer = styled.header.attrs({className: "glass"})`
    height: 64px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 32px;
    border-bottom: 1px solid var(--border);
    flex-shrink: 0;
`;

/** The enter animation on tab change is the shared `anim-header-enter` class. */
const PageTitleGroup = styled.div.attrs({className: "anim-header-enter"})`
    display: flex;
    flex-direction: column;
`;

const PageTitle = styled.h1.attrs({className: "page-title"})`
    font-size: 1.25rem;
    letter-spacing: -0.01em;
`;

export const Header: React.FC<HeaderProps> = ({currentTab}) => {
    const t = useTranslation();
    const current = findTab(currentTab);

    return (
        <HeaderContainer>
            <PageTitleGroup key={currentTab}>
                <PageTitle>{t(current.titleKey)}</PageTitle>
                <span className="page-subtitle">{t(current.subtitleKey)}</span>
            </PageTitleGroup>
        </HeaderContainer>
    );
};
