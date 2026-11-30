import React, {useEffect, useState} from "react";
import styled from "styled-components";
import {isDefaultBrowser, showPopup} from "../api/system";
import {AlertTriangleIcon, LinkIcon, SearchIcon, ShieldCheckIcon} from "../components/Icons";
import {PageContainer, StackCard} from "../components/Layout";
import {useTranslation} from "@t2penbix99wcoxkv3a4g/photino-net-utils";
import {useNavigate} from "../navigation";

const Title = styled.h3`
    font-size: 1.05rem;
    font-weight: 700;
    color: var(--text-primary);
    display: flex;
    align-items: center;
    gap: 8px;
`;

const Description = styled.p`
    font-size: 0.85rem;
    color: var(--text-secondary);
    line-height: 1.6;
`;

const InputForm = styled.form`
    display: flex;
    gap: 12px;
`;

const InputWrapper = styled.div`
    position: relative;
    flex: 1;
    display: flex;
    align-items: center;

    svg {
        position: absolute;
        left: 16px;
        stroke: var(--text-secondary);
    }
`;

const StyledInput = styled.input`
    width: 100%;
    padding: 14px 16px 14px 48px;
    font-size: 0.95rem;
    border: 1px solid var(--border-strong);
    border-radius: 8px;
    background: var(--input);
    color: var(--text-primary);
    outline: none;
    font-family: inherit;
    transition: all 0.2s ease;

    &:focus {
        background: var(--input-focus);
        border-color: #3b82f6;
        box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.25);
    }

    &::placeholder {
        color: var(--text-muted);
    }
`;

const PrimaryButton = styled.button`
    padding: 0 24px;
    height: 50px;
    background: linear-gradient(135deg, #3b82f6 0%, #6366f1 50%, #8b5cf6 100%);
    color: #ffffff;
    border: none;
    border-radius: 8px;
    font-weight: 600;
    font-size: 0.95rem;
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
    transition: all 0.2s ease;
    box-shadow: 0 0 20px rgba(99, 102, 241, 0.35);

    /* Gradients cannot be interpolated, so the hover motion lives in the glow and lift. */

    &:hover:not(:disabled) {
        background: linear-gradient(135deg, #2563eb 0%, #4f46e5 50%, #7c3aed 100%);
        box-shadow: 0 0 28px rgba(99, 102, 241, 0.55);
        transform: translateY(-1px);
    }

    &:active:not(:disabled) {
        transform: translateY(0);
    }

    &:disabled {
        opacity: 0.55;
        cursor: not-allowed;
        box-shadow: none;
    }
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

const PresetChip = styled.button`
    background: var(--surface-soft);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 4px 10px;
    font-size: 0.75rem;
    color: var(--text-secondary);
    cursor: pointer;
    transition: all 0.15s ease;

    &:hover {
        background: var(--hover);
        color: var(--text-primary);
        border-color: rgba(99, 102, 241, 0.35);
    }
`;

const Banner = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 16px 20px;
    border-radius: 12px;
    border: 1px solid rgba(245, 158, 11, 0.35);
    background: rgba(245, 158, 11, 0.12);
    color: var(--warning);
    transition: border-color 0.25s ease, background 0.25s ease;

    &:hover {
        border-color: rgba(245, 158, 11, 0.5);
        background: rgba(245, 158, 11, 0.16);
    }

    @media (max-width: 640px) {
        flex-direction: column;
        align-items: flex-start;
    }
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

const BannerButton = styled.button`
    flex-shrink: 0;
    padding: 10px 18px;
    border-radius: 8px;
    border: none;
    background: linear-gradient(135deg, #f59e0b 0%, #f59e0b 100%);
    color: #1f2937;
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
                <Banner>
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
                </Banner>
            )}

            <StackCard>
                <Title>
                    <LinkIcon size={18}/>
                    <span>{t("home.open_title")}</span>
                </Title>
                <Description>
                    {t("home.open_description")}
                </Description>

                <InputForm onSubmit={handleSubmit}>
                    <InputWrapper>
                        <SearchIcon size={20}/>
                        <StyledInput
                            type="text"
                            placeholder="https://example.com/path?key=value"
                            value={url}
                            onChange={(e) => setUrl(e.target.value)}
                        />
                    </InputWrapper>
                    <PrimaryButton type="submit" disabled={busy}>
                        <ShieldCheckIcon size={18}/>
                        <span>{t("home.open")}</span>
                    </PrimaryButton>
                </InputForm>

                <Presets>
                    <PresetLabel>{t("home.samples")}</PresetLabel>
                    {SAMPLE_URLS.map((sample) => (
                        <PresetChip
                            key={sample}
                            type="button"
                            onClick={() => setUrl(sample)}
                        >
                            {sample}
                        </PresetChip>
                    ))}
                </Presets>
            </StackCard>
        </PageContainer>
    );
};
