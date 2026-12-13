import React from "react";
import styled from "styled-components";
import {useTranslation, useWindowControls, useWindowDrag} from "@t2penbix99wcoxkv3a4g/photino-net-utils";
import {LogoIcon} from "./Icons";

/**
 * The window's title bar. The host has no native one, so the interface draws it: the brand, the
 * strip that moves the window, and the window buttons.
 */
export const TitleBar: React.FC = () => {
    const t = useTranslation();
    const controls = useWindowControls();
    const drag = useWindowDrag();

    return (
        <Bar>
            <Brand {...drag}>
                <Mark>
                    <LogoIcon size={17}/>
                </Mark>
                <Name>URLCheck</Name>
                <Tagline>{t("app.tagline")}</Tagline>
            </Brand>

            <DragArea {...drag}/>

            <Controls>
                <ControlButton onClick={controls.minimize} title={t("window.minimize")} type="button">
                    <svg aria-hidden="true" viewBox="0 0 10 10">
                        <path d="M2 5h6"/>
                    </svg>
                </ControlButton>

                <ControlButton
                    onClick={controls.toggleMaximize}
                    title={t(controls.maximized ? "window.restore" : "window.maximize")}
                    type="button"
                >
                    {controls.maximized
                        ? <svg aria-hidden="true" viewBox="0 0 10 10">
                            <rect height="6" width="6" x="3" y="1"/>
                            <rect height="6" width="6" x="1" y="3"/>
                        </svg>
                        : <svg aria-hidden="true" viewBox="0 0 10 10">
                            <rect height="6" width="6" x="2" y="2"/>
                        </svg>}
                </ControlButton>

                <CloseButton onClick={controls.close} title={t("window.close")} type="button">
                    <svg aria-hidden="true" viewBox="0 0 10 10">
                        <path d="m2 2 6 6M8 2 2 8"/>
                    </svg>
                </CloseButton>
            </Controls>
        </Bar>
    );
};

/** The dense chrome fill is `.glass--strong`; the 40px strip and its border are local. */
const Bar = styled.header.attrs({className: "glass--strong"})`
    display: flex;
    align-items: stretch;
    height: 40px;
    flex-shrink: 0;
    border-bottom: 1px solid var(--border);
    user-select: none;
    -webkit-user-select: none;
`;

const Brand = styled.div`
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 0 14px 0 12px;
    flex-shrink: 0;
`;

/** The app mark: the shared brand fill and glow, with the 24px tile geometry local. */
const Mark = styled.span.attrs({className: "brand-fill brand-glow"})`
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: var(--radius-md);
`;

const Name = styled.strong`
    font-size: 0.85rem;
    font-weight: 700;
    letter-spacing: -0.01em;
    color: var(--text-primary);
`;

const Tagline = styled.span.attrs({className: "caption"})`
    font-size: 0.7rem;

    /* The first thing to go when the window gets narrow. */
    @media (max-width: 640px) {
        display: none;
    }
`;

const DragArea = styled.div`
    flex: 1;
    min-width: 24px;
`;

const Controls = styled.div`
    display: flex;
    flex-shrink: 0;
`;

/**
 * A window button is not a `.btn`: it fills the strip height at 46px and is a glyph cell, so its
 * geometry stays here.
 */
const ControlButton = styled.button`
    display: grid;
    place-items: center;
    width: 46px;
    height: 100%;
    border: 0;
    background: transparent;
    color: var(--text-secondary);
    cursor: pointer;
    transition: background 120ms ease, color 120ms ease;

    svg {
        width: 10px;
        height: 10px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.2;
    }

    &:hover {
        background: var(--border);
        color: var(--text-primary);
    }

    &:focus-visible {
        outline: 2px solid var(--accent-outline);
        outline-offset: -2px;
    }
`;

/** The OS close colour is not part of the palette; only the glyph colour follows the theme. */
const CloseButton = styled(ControlButton)`
    &:hover {
        background: #e81123;
        color: var(--text-on-accent);
    }
`;
