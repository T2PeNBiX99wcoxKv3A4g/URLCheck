/**
 * The text of the site, one block per language. The language list comes from these keys, in this
 * order, so adding a block is all it takes to add a language.
 */
export const labels = {
    "en-US": {
        language: "English",
        nav: {
            home: "Home",
            scripts: "Scripts",
            docs: "Documentation",
            version: "Version"
        },
        docs: {
            scripting: "Scripting",
            libraries: "Libraries",
            history: "History"
        },
        titles: {Changelog: "Changelog"},
        footer: {
            message: "Released under the MIT License.",
            copyright: "Copyright © 2026-present yukiyosanako / ゆきよさなこ"
        },
        theme: {
            outline: "On this page",
            returnToTop: "Return to top",
            previous: "Previous",
            next: "Next",
            lastUpdated: "Last updated",
            editLink: "Edit this page",
            feedback: "Found a mistake? Open an issue",
            search: "Search",
            searchPlaceholder: "Search the documentation",
            noResults: "No results",
            loading: "Loading…",
            appearance: "Appearance",
            language: "Language",
            menu: "Menu",
            skip: "Skip to content",
            copy: "Copy",
            copied: "Copied",
            notFound: "This page does not exist.",
            backHome: "Back to the start",
            navigateHint: "↑ ↓ to navigate · Enter to open · Esc to close"
        },
        home: {
            tagline: "Check the URL before it opens in your browser.",
            download: "Download",
            installScript: "Install a script",
            documentation: "Documentation",
            mainWindow: "The main window",
            mainWindowAlt: "The URLCheck main window",
            whatTitle: "What it does",
            whatText: "URLCheck registers itself as a link handler, so clicking an http/https link opens a small inspection popup instead of going straight to a browser. You get to see where the link really goes, strip the tracking junk, and only then hand it to the browser you want.",
            popupTitle: "The popup",
            popupText: "Every clicked link opens this before anything reaches the browser. The URL is split into domain, parameters and fragment; insecure links and known tracking parameters are flagged, and the button at the bottom picks which browser finally opens it.",
            popupCaption: "Inspecting http://www.google.com/?foo=bar#tag",
            popupAlt: "The URLCheck popup for an insecure link",
            featuresTitle: "Features",
            features: [
                {
                    name: "Intercept links",
                    text: "Installed as the default handler for http/https, so every clicked link passes through the popup. Stays in the tray."
                },
                {
                    name: "Inspect before opening",
                    text: "A borderless popup shows the URL broken into scheme, host, parameters and fragment."
                },
                {
                    name: "Clean the URL",
                    text: "Edit or remove any query parameter, clear the fragment, or strip tracking parameters in one click."
                },
                {
                    name: "Script it",
                    text: "Lua scripts can rewrite every URL before it opens; install them from the scripts page."
                },
                {
                    name: "Forward to another device",
                    text: "Send a URL to another URLCheck on the local network, end-to-end encrypted."
                },
                {
                    name: "History",
                    text: "Every intercepted URL is recorded locally in SQLite and can be searched."
                }
            ],
            installTitle: "Install",
            readme: "README",
            platforms: [
                {
                    name: "Windows",
                    note: "x64 installer (.msi)"
                },
                {
                    name: "Fedora",
                    note: "x86_64 (.rpm)"
                },
                {
                    name: "Debian / Ubuntu",
                    note: "amd64 (.deb)"
                },
                {
                    name: "Arch Linux",
                    note: "x86_64 (.pkg.tar.zst)"
                }
            ],
            installWindows: "The build is self-contained: the .NET runtime is bundled. Windows 11 includes the WebView2 runtime; Windows 10 needs it installed first, from [Microsoft Edge WebView2](https://developer.microsoft.com/microsoft-edge/webview2/).",
            installLinux: "The build is self-contained: the .NET runtime is bundled. Linux needs WebKitGTK and the AppIndicator library, which the packages pull in."
        },
        scripts: {
            subtitle: "Click Install to hand the script to URLCheck. The app must be running and registered for {scheme}. If nothing happens, copy the script URL and add it under Scripts → Download in the app.",
            install: "Install",
            copy: "Copy URL",
            copied: "Copied"
        }
    },

    "ja-JP": {
        language: "日本語",
        nav: {
            home: "ホーム",
            scripts: "スクリプト",
            docs: "ドキュメント",
            version: "バージョン"
        },
        docs: {
            scripting: "スクリプト",
            libraries: "ライブラリ",
            history: "更新履歴"
        },
        titles: {Changelog: "変更履歴"},
        footer: {
            message: "MIT ライセンスで公開しています。",
            copyright: "Copyright © 2026-present yukiyosanako / ゆきよさなこ"
        },
        theme: {
            outline: "このページ",
            returnToTop: "トップへ戻る",
            previous: "前へ",
            next: "次へ",
            lastUpdated: "最終更新",
            editLink: "このページを編集",
            feedback: "間違いを見つけましたか？Issue を作成",
            search: "検索",
            searchPlaceholder: "ドキュメントを検索",
            noResults: "見つかりませんでした",
            loading: "読み込み中…",
            appearance: "外観",
            language: "言語",
            menu: "メニュー",
            skip: "本文へ移動",
            copy: "コピー",
            copied: "コピーしました",
            notFound: "このページは存在しません。",
            backHome: "最初に戻る",
            navigateHint: "↑ ↓ で移動 · Enter で開く · Esc で閉じる"
        },
        home: {
            tagline: "ブラウザで開く前に、URL を確認できます。",
            download: "ダウンロード",
            installScript: "スクリプトを追加",
            documentation: "ドキュメント",
            mainWindow: "メイン ウィンドウ",
            mainWindowAlt: "URLCheck のメイン ウィンドウ",
            whatTitle: "できること",
            whatText: "URLCheck はリンク ハンドラーとして登録されるので、http/https のリンクをクリックするとブラウザに直接渡す代わりに小さな確認ポップアップが開きます。リンクの本当の行き先を確かめ、追跡用のパラメーターを削除してから、好きなブラウザで開けます。",
            popupTitle: "ポップアップ",
            popupText: "クリックしたリンクは、ブラウザに届く前に必ずここを通ります。URL はドメイン、パラメーター、フラグメントに分解され、安全でないリンクや既知の追跡パラメーターには印が付きます。最後に開くブラウザは下部のボタンで選べます。",
            popupCaption: "http://www.google.com/?foo=bar#tag を確認中",
            popupAlt: "安全でないリンクに対する URLCheck のポップアップ",
            featuresTitle: "機能",
            features: [
                {
                    name: "リンクを横取り",
                    text: "http/https の既定のハンドラーとして登録されるので、クリックしたリンクはすべてポップアップを通ります。常駐してトレイに残ります。"
                },
                {
                    name: "開く前に確認",
                    text: "枠なしのポップアップが、URL をスキーム、ホスト、パラメーター、フラグメントに分けて表示します。"
                },
                {
                    name: "URL を整理",
                    text: "クエリ パラメーターの編集・削除、フラグメントの消去、追跡パラメーターの削除をワンクリックで行えます。"
                },
                {
                    name: "スクリプトで拡張",
                    text: "Lua スクリプトは開く前の URL を書き換えられます。スクリプト ページから追加できます。"
                },
                {
                    name: "別のデバイスへ転送",
                    text: "同じローカル ネットワーク上の別の URLCheck へ URL を送れます。通信は端末間で暗号化されます。"
                },
                {
                    name: "履歴",
                    text: "横取りした URL はすべてローカルの SQLite に記録され、検索できます。"
                }
            ],
            installTitle: "インストール",
            readme: "README",
            platforms: [
                {
                    name: "Windows",
                    note: "x64 インストーラー（.msi）"
                },
                {
                    name: "Fedora",
                    note: "x86_64（.rpm）"
                },
                {
                    name: "Debian / Ubuntu",
                    note: "amd64（.deb）"
                },
                {
                    name: "Arch Linux",
                    note: "x86_64（.pkg.tar.zst）"
                }
            ],
            installWindows: "ビルドは自己完結型で、.NET ランタイムを同梱しています。Windows 11 には WebView2 ランタイムが含まれています。Windows 10 では [Microsoft Edge WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) から先にインストールしてください。",
            installLinux: "ビルドは自己完結型で、.NET ランタイムを同梱しています。Linux では WebKitGTK と AppIndicator ライブラリ が必要で、パッケージが自動的に導入します。"
        },
        scripts: {
            subtitle: "「Install」を押すとスクリプトが URLCheck に渡されます。アプリが起動していて {scheme} が登録されている必要があります。何も起きない場合は、スクリプトの URL をコピーして、アプリの「スクリプト」タブの「ダウンロード」から追加してください。",
            install: "インストール",
            copy: "URL をコピー",
            copied: "コピーしました"
        }
    },

    "zh-Hans": {
        language: "简体中文",
        nav: {
            home: "首页",
            scripts: "脚本",
            docs: "文档",
            version: "版本"
        },
        docs: {
            scripting: "脚本",
            libraries: "函数库",
            history: "更新记录"
        },
        titles: {Changelog: "更新日志"},
        footer: {
            message: "以 MIT 授权发布。",
            copyright: "Copyright © 2026-present yukiyosanako / ゆきよさなこ"
        },
        theme: {
            outline: "本页内容",
            returnToTop: "返回顶部",
            previous: "上一页",
            next: "下一页",
            lastUpdated: "最后更新",
            editLink: "编辑本页",
            feedback: "发现错误？提交 issue",
            search: "搜索",
            searchPlaceholder: "搜索文档",
            noResults: "没有找到结果",
            loading: "加载中…",
            appearance: "主题",
            language: "语言",
            menu: "菜单",
            skip: "跳到正文",
            copy: "复制",
            copied: "已复制",
            notFound: "此页面不存在。",
            backHome: "返回首页",
            navigateHint: "↑ ↓ 选择 · Enter 打开 · Esc 关闭"
        },
        home: {
            tagline: "在浏览器打开之前，先看清楚这个链接。",
            download: "下载",
            installScript: "安装脚本",
            documentation: "文档",
            mainWindow: "主窗口",
            mainWindowAlt: "URLCheck 主窗口",
            whatTitle: "它做什么",
            whatText: "URLCheck 把自己注册为链接处理程序，点击 http/https 链接时会先弹出一个小窗口，而不是直接交给浏览器。你可以看清链接真正要去哪里，去掉跟踪参数，再交给想用的浏览器打开。",
            popupTitle: "弹窗",
            popupText: "点击的每个链接都会先经过这里。URL 会被拆成域名、参数和片段；不安全的链接和已知的跟踪参数会被标出来，最后由底部的按钮决定用哪个浏览器打开。",
            popupCaption: "正在检查 http://www.google.com/?foo=bar#tag",
            popupAlt: "URLCheck 针对不安全链接的弹窗",
            featuresTitle: "功能",
            features: [
                {
                    name: "拦截链接",
                    text: "注册为 http/https 的默认处理程序，点击的链接都会先经过弹窗。常驻托盘。"
                },
                {
                    name: "打开前检查",
                    text: "无边框弹窗会把 URL 拆成协议、主机、参数和片段显示。"
                },
                {
                    name: "清理 URL",
                    text: "编辑或删除任意查询参数、清除片段，或一键删除跟踪参数。"
                },
                {
                    name: "脚本扩展",
                    text: "Lua 脚本可以在打开前改写每个 URL；在脚本页面一键安装。"
                },
                {
                    name: "转发到其他设备",
                    text: "把 URL 发送到同一局域网内的另一台 URLCheck，端到端加密。"
                },
                {
                    name: "历史记录",
                    text: "拦截过的 URL 都会记录在本地 SQLite 中，可以搜索。"
                }
            ],
            installTitle: "安装",
            readme: "README",
            platforms: [
                {
                    name: "Windows",
                    note: "x64 安装程序（.msi）"
                },
                {
                    name: "Fedora",
                    note: "x86_64（.rpm）"
                },
                {
                    name: "Debian / Ubuntu",
                    note: "amd64（.deb）"
                },
                {
                    name: "Arch Linux",
                    note: "x86_64（.pkg.tar.zst）"
                }
            ],
            installWindows: "构建版本是自包含的：.NET 运行时已一并打包。Windows 11 已内置 WebView2 运行时；Windows 10 需要先安装，请从 [Microsoft Edge WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) 获取。",
            installLinux: "构建版本是自包含的：.NET 运行时已一并打包。Linux 需要 WebKitGTK 和 AppIndicator 库，安装包会自动带上。"
        },
        scripts: {
            subtitle: "点击「Install」会把脚本交给 URLCheck。应用需要在运行中，并且已注册 {scheme}。如果没有反应，请复制脚本 URL，在应用的「脚本 → 下载」里添加。",
            install: "安装",
            copy: "复制 URL",
            copied: "已复制"
        }
    },

    "zh-Hant": {
        language: "繁體中文",
        nav: {
            home: "首頁",
            scripts: "腳本",
            docs: "文件",
            version: "版本"
        },
        docs: {
            scripting: "腳本",
            libraries: "函式庫",
            history: "更新紀錄"
        },
        titles: {Changelog: "更新紀錄"},
        footer: {
            message: "以 MIT 授權發布。",
            copyright: "Copyright © 2026-present yukiyosanako / ゆきよさなこ"
        },
        theme: {
            outline: "本頁內容",
            returnToTop: "回到頂部",
            previous: "上一頁",
            next: "下一頁",
            lastUpdated: "最後更新",
            editLink: "編輯本頁",
            feedback: "發現錯誤？提出 issue",
            search: "搜尋",
            searchPlaceholder: "搜尋文件",
            noResults: "沒有符合的結果",
            loading: "載入中…",
            appearance: "主題",
            language: "語言",
            menu: "選單",
            skip: "跳到內容",
            copy: "複製",
            copied: "已複製",
            notFound: "此頁面不存在。",
            backHome: "回到首頁",
            navigateHint: "↑ ↓ 選擇 · Enter 開啟 · Esc 關閉"
        },
        home: {
            tagline: "在瀏覽器開啟之前，先看清楚這個連結。",
            download: "下載",
            installScript: "安裝腳本",
            documentation: "文件",
            mainWindow: "主視窗",
            mainWindowAlt: "URLCheck 主視窗",
            whatTitle: "它能做什麼",
            whatText: "URLCheck 會把自己註冊為連結處理常式，點擊 http/https 連結時先開啟一個小視窗，而不是直接交給瀏覽器。你可以看清連結真正要去哪裡、去掉追蹤參數，再交給想用的瀏覽器開啟。",
            popupTitle: "彈窗",
            popupText: "點擊的每個連結都會先經過這裡。URL 會被拆成網域、參數與片段；不安全的連結和已知的追蹤參數會被標示出來，最後由底部的按鈕決定用哪個瀏覽器開啟。",
            popupCaption: "正在檢查 http://www.google.com/?foo=bar#tag",
            popupAlt: "URLCheck 針對不安全連結的彈窗",
            featuresTitle: "功能",
            features: [
                {
                    name: "攔截連結",
                    text: "註冊為 http/https 的預設處理常式，點擊的連結都會先經過彈窗。常駐系統匣。"
                },
                {
                    name: "開啟前檢查",
                    text: "無邊框彈窗會把 URL 拆成通訊協定、主機、參數與片段顯示。"
                },
                {
                    name: "清理 URL",
                    text: "編輯或刪除任意查詢參數、清除片段，或一鍵刪除追蹤參數。"
                },
                {
                    name: "腳本擴充",
                    text: "Lua 腳本可以在開啟前改寫每個 URL；在腳本頁面一鍵安裝。"
                },
                {
                    name: "轉送到其他裝置",
                    text: "把 URL 傳送到同一區域網路上的另一台 URLCheck，端對端加密。"
                },
                {
                    name: "歷史記錄",
                    text: "攔截過的 URL 都會記錄在本機 SQLite 中，可以搜尋。"
                }
            ],
            installTitle: "安裝",
            readme: "README",
            platforms: [
                {
                    name: "Windows",
                    note: "x64 安裝程式（.msi）"
                },
                {
                    name: "Fedora",
                    note: "x86_64（.rpm）"
                },
                {
                    name: "Debian / Ubuntu",
                    note: "amd64（.deb）"
                },
                {
                    name: "Arch Linux",
                    note: "x86_64（.pkg.tar.zst）"
                }
            ],
            installWindows: "建置版本是自包含的：.NET 執行階段已一併打包。Windows 11 已內建 WebView2 執行階段；Windows 10 需要先安裝，請從 [Microsoft Edge WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) 取得。",
            installLinux: "建置版本是自包含的：.NET 執行階段已一併打包。Linux 需要 WebKitGTK 與 AppIndicator 函式庫，套件會自動帶入。"
        },
        scripts: {
            subtitle: "按下「Install」會把腳本交給 URLCheck。應用程式必須在執行中，且已註冊 {scheme}。如果沒有反應，請複製腳本 URL，在應用程式的「腳本 → 下載」中加入。",
            install: "安裝",
            copy: "複製 URL",
            copied: "已複製"
        }
    },
};
