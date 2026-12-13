import React, {useEffect, useState} from "react";
import styled from "styled-components";
import {isDefaultBrowser, showPopup} from "../api/system";
import {AlertTriangleIcon, LinkIcon, SearchIcon, ShieldCheckIcon} from "../components/Icons";
import {PageContainer, StackCard} from "../components/Layout";
import {useTranslation} from "@t2penbix99wcoxkv3a4g/photino-net-utils";
import {useNavigate} from "../navigation";

const Title = styled.h3.attrs({className: "page-title"})`
    display: flex;
    align-items: center;
    gap: 8px;
`;

const InputForm = styled.form`
    display: flex;
    gap: 12px;
`;

const Presets = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
`;

const PresetLabel = styled.span`
    font-size: 0.8rem;
    color: var(--text-secondary);
    font-weight: 500;
`;

const BannerText = styled.div`
    display: flex;
    flex-direction: column;
    gap: 6px;
`;

const BannerTitle = styled.span`
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 0.95rem;
    font-weight: 700;
`;

const BannerBody = styled.span`
    font-size: 0.82rem;
    color: var(--text-soft);
    line-height: 1.55;
`;

/* The one amber action in the interface, so it stays local rather than joining the button set. */
const BannerButton = styled.button`
    flex-shrink: 0;
    padding: 10px 18px;
    border: none;
    border-radius: var(--radius-md);
    background: var(--warning-strong);
    color: var(--text-on-warning);
    font-weight: 700;
    font-size: 0.85rem;
    cursor: pointer;
    white-space: nowrap;
    transition: filter 0.2s ease, transform 0.15s ease;

    &:hover {
        filter: brightness(1.1);
    }

    &:active {
        transform: scale(0.97);
    }
`;

const SAMPLE_URLS = [
    "http://www.google.com/?ref=referrer&foo=bar#tag",
    "https://www.google.com/search?q=photino+net&utm_source=test&utm_medium=email",
    "https://example.com/path/to/page?key=value&lang=en#section",
];

const SAMPLE_URL = SAMPLE_URLS[0];

export const HomePage: React.FC = () => {
    const t = useTranslation();
    const navigate = useNavigate();
    const [url, setUrl] = useState(SAMPLE_URL);
    const [busy, setBusy] = useState(false);
    const [isDefault, setIsDefault] = useState(true);

    useEffect(() => {
        isDefaultBrowser().then(setIsDefault).catch(() => setIsDefault(true));
    }, []);

    const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
        e.preventDefault();

        const target = url.trim();
        if (!target) return;

        setBusy(true);
        try {
            await showPopup(target);
        } finally {
            setBusy(false);
        }
    };

    return (
        <PageContainer $maxWidth={820}>
            {!isDefault && (
                <div className="banner banner--warning banner--lg">
                    <BannerText>
                        <BannerTitle>
                            <AlertTriangleIcon size={16}/>
                            <span>{t("home.banner_title")}</span>
                        </BannerTitle>
                        <BannerBody>
                            {t("home.banner_body")}
                        </BannerBody>
                    </BannerText>
                    <BannerButton onClick={() => navigate("settings")}>{t("home.open_settings")}</BannerButton>
                </div>
            )}

            <StackCard>
                <Title>
                    <LinkIcon size={18}/>
                    <span>{t("home.open_title")}</span>
                </Title>
                <p className="page-subtitle">
                    {t("home.open_description")}
                </p>

                <InputForm onSubmit={handleSubmit}>
                    <div className="field">
                        <SearchIcon size={20}/>
                        <input
                            className="input input--lg input--icon"
                            type="text"
                            placeholder="https://example.com/path?key=value"
                            value={url}
                            onChange={(e) => setUrl(e.target.value)}
                        />
                    </div>
                    <button className="btn btn--primary btn--lg" type="submit" disabled={busy}>
                        <ShieldCheckIcon size={18}/>
                        <span>{t("home.open")}</span>
                    </button>
                </InputForm>

                <Presets>
                    <PresetLabel>{t("home.samples")}</PresetLabel>
                    {SAMPLE_URLS.map((sample) => (
                        <button
                            className="chip"
                            key={sample}
                            type="button"
                            onClick={() => setUrl(sample)}
                        >
                            {sample}
                        </button>
                    ))}
                </Presets>
            </StackCard>
        </PageContainer>
    );
};
