import React from "react";
import styled from "styled-components";
import {useTranslation} from "@t2penbix99wcoxkv3a4g/photino-net-utils";
import {AlertTriangleIcon} from "./Icons";

/** The danger callout uses the shared banner colours; only the centered callout size is local. */
const Fallback = styled.div.attrs({className: "banner banner--danger"})`
    flex-direction: column;
    justify-content: center;
    gap: 12px;
    padding: 48px 24px;
    border-radius: var(--radius-xl);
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
