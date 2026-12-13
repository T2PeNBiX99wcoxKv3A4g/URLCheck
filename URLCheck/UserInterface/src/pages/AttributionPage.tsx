import React, {useEffect, useState} from "react";
import styled from "styled-components";
import {ATTRIBUTIONS} from "../data/attributions";
import {useTranslation} from "@t2penbix99wcoxkv3a4g/photino-net-utils";

/**
 * The open-source notices, shown as a floating panel from the settings: the projects are listed on
 * the left and the selected licence fills the right, because the texts are long.
 */
/* `.dialog` carries the frame and the open animation; only the size belongs to this panel. */
const Panel = styled.div.attrs({className: "dialog"})`
    width: min(920px, 100%);
    max-height: min(680px, 100%);
`;

const Header = styled.header`
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    flex-shrink: 0;
    padding: 18px 22px;
    border-bottom: 1px solid var(--border);
`;

const Intro = styled.p.attrs({className: "page-subtitle"})`
    margin-top: 6px;
    max-width: 620px;
`;

const CloseButton = styled.button.attrs({className: "btn btn--icon is-danger"})`
    width: 30px;
    height: 30px;
    flex-shrink: 0;
`;

const Body = styled.div`
    display: flex;
    flex: 1;
    min-height: 0;

    @media (max-width: 700px) {
        flex-direction: column;
    }
`;

const Sidebar = styled.nav`
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: 260px;
    flex-shrink: 0;
    padding: 10px;
    border-right: 1px solid var(--border);
    overflow-y: auto;

    @media (max-width: 700px) {
        width: 100%;
        max-height: 150px;
        border-right: none;
        border-bottom: 1px solid var(--border);
    }
`;

/* The shared row look, plus this list's own two-line layout: a name above its version. */
const Item = styled.button.attrs<{ $active: boolean }>((props) => ({
    className: props.$active ? "nav-item is-active" : "nav-item",
}))`
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
`;

const ItemName = styled.span`
    font-size: 0.85rem;
    font-weight: 600;
    word-break: break-word;
`;

const Meta = styled.span.attrs({className: "caption caption--mono"})`
    font-size: 0.7rem;
`;

const Article = styled.article`
    flex: 1;
    min-width: 0;
    padding: 18px 22px 22px;
    overflow-y: auto;
`;

const ArticleHead = styled.div`
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 4px 10px;
    margin-bottom: 12px;
`;

const ArticleName = styled.h3`
    margin: 0;
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--text-primary);
`;

const Licence = styled.pre`
    margin: 0;
    font-family: var(--font-mono);
    font-size: 0.72rem;
    line-height: 1.6;
    color: var(--text-secondary);
    white-space: pre-wrap;
    word-break: break-word;
`;

const meta = (entry: { version: string; license: string }) =>
    [entry.version, entry.license].filter(Boolean).join(" · ");

export const AttributionPage: React.FC<{ onClose: () => void }> = ({onClose}) => {
    const t = useTranslation();
    const [selected, setSelected] = useState(0);
    const entry = ATTRIBUTIONS[selected] ?? ATTRIBUTIONS[0];

    // Escape closes the panel, like the other overlays.
    useEffect(() => {
        const close = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose();
        };

        window.addEventListener("keydown", close);
        return () => window.removeEventListener("keydown", close);
    }, [onClose]);

    return (
        <div className="overlay overlay--top" onClick={onClose}>
            <Panel onClick={(event) => event.stopPropagation()}>
                <Header>
                    <div>
                        <h2 className="page-title">{t("attribution.title")}</h2>
                        <Intro>{t("attribution.description", {count: ATTRIBUTIONS.length})}</Intro>
                    </div>
                    <CloseButton type="button" onClick={onClose} title={t("attribution.close")}>
                        ✕
                    </CloseButton>
                </Header>

                <Body>
                    <Sidebar>
                        {ATTRIBUTIONS.map((item, position) => (
                            <Item
                                $active={position === selected}
                                key={`${item.name}@${item.version}`}
                                onClick={() => setSelected(position)}
                                type="button"
                            >
                                <ItemName>{item.name}</ItemName>
                                <Meta>{meta(item)}</Meta>
                            </Item>
                        ))}
                    </Sidebar>

                    <Article>
                        <ArticleHead>
                            <ArticleName>{entry.name}</ArticleName>
                            <Meta>{meta(entry)}</Meta>
                        </ArticleHead>
                        <Licence>{entry.text}</Licence>
                    </Article>
                </Body>
            </Panel>
        </div>
    );
};
