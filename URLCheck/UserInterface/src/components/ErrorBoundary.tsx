import React from "react";
import styled from "styled-components";
import {useTranslation} from "@t2penbix99wcoxkv3a4g/photino-net-utils";
import {AlertTriangleIcon} from "./Icons";

/** The danger callout: the `.banner--danger` colours at callout size, which no shared class covers. */
const Fallback = styled.div`
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    padding: 48px 24px;
    border: 1px solid var(--danger-line);
    border-radius: var(--radius-xl);
    background: var(--danger-faint);
    color: var(--danger);
    font-size: 0.9rem;
`;

const Crash: React.FC = () => {
    const t = useTranslation();

    return (
        <Fallback>
            <AlertTriangleIcon size={28}/>
            <span>{t("error.unknown")}</span>
        </Fallback>
    );
};

/** Keeps one page's crash from taking the sidebar and the whole window down with it. */
export class ErrorBoundary extends React.Component<React.PropsWithChildren, { failed: boolean }> {
    state = {failed: false};

    static getDerivedStateFromError() {
        return {failed: true};
    }

    componentDidCatch(error: unknown) {
        console.error("Page crashed", error);
    }

    render() {
        return this.state.failed ? <Crash/> : this.props.children;
    }
}
