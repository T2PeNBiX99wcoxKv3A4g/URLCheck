import {useEffect, useState} from "react";
import styled from "styled-components";
import {DEFAULT_TAB, findTab, type TabType} from "./tabs";
import {Native, ResizeHandles, useWindowCorners} from "@t2penbix99wcoxkv3a4g/photino-net-utils";
import {NavigationContext} from "./navigation";
import {Sidebar} from "./components/Sidebar";
import {Header} from "./components/Header";
import {TitleBar} from "./components/TitleBar";
import {ErrorBoundary} from "./components/ErrorBoundary";

const AppContainer = styled.div<{ $rounded: boolean }>`
    display: flex;
    flex-direction: column;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
    background-color: var(--bg-primary);
    background-image: radial-gradient(circle at 50% 0%, var(--accent-faint), transparent 70%);

    /* GTK gives an undecorated window no frame at all, so the corners and the border are drawn
       here; the window itself is transparent behind them. The fill and the clipping are load-bearing
       in that mode: html/body are transparent there, so this element is the window's own surface. */
    border-radius: ${(props) => (props.$rounded ? "var(--radius-lg)" : "0")};
    box-shadow: ${(props) => (props.$rounded ? "inset 0 0 0 1px var(--border-soft)" : "none")};
`;

const Body = styled.div`
    display: flex;
    flex: 1;
    min-height: 0;
    overflow: hidden;
`;

const MainLayout = styled.div`
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    overflow: hidden;
`;

const ContentArea = styled.main`
    flex: 1;
    padding: 28px 32px 40px;
    overflow-y: auto;
`;

export default function App() {
    const [currentTab, setCurrentTab] = useState<TabType>(DEFAULT_TAB);
    const corners = useWindowCorners();

    // The tray menu can request a specific tab (e.g. "Settings").
    useEffect(() => {
        return Native.on((message) => {
            const event = message as { type?: string; data?: { tab?: TabType } };

            if (event.type === "app.resume") {
                // The host waits for this before it pushes events again: a frozen page (Windows) is
                // answering, a dropped one (Linux) has just loaded.
                window.setTimeout(() => Native.send({type: "app.ready"}), 200);
                return;
            }

            if (event.type === "app.navigate" && event.data?.tab) {
                setCurrentTab(event.data.tab);
            }
        });
    }, []);

    // Tells the backend the interface is up and painting. A hidden start uses this to keep the window
    // minimised — and its web view rendering — until the first frame has really been drawn, instead of
    // hiding it while the web view is still starting up, which would leave it blank for good.
    useEffect(() => {
        const timer = window.setTimeout(() => Native.send({type: "app.ready"}), 250);
        return () => window.clearTimeout(timer);
    }, []);

    const CurrentPage = findTab(currentTab).page;

    return (
        <AppContainer $rounded={corners}>
            <TitleBar/>

            <Body>
                <Sidebar currentTab={currentTab} onSelectTab={setCurrentTab}/>

                <MainLayout>
                    <Header currentTab={currentTab}/>
                    <ContentArea>
                        <NavigationContext.Provider value={setCurrentTab}>
                            <ErrorBoundary key={currentTab}>
                                <CurrentPage/>
                            </ErrorBoundary>
                        </NavigationContext.Provider>
                    </ContentArea>
                </MainLayout>
            </Body>

            {/* A chromeless window has no frame to grab, so the edges are resized from here. */}
            <ResizeHandles/>
        </AppContainer>
    );
}
