import type React from "react";
import LinkSvg from "./icons/link.svg?react";
import AppIconSvg from "./icons/app-icon.svg?react";
import LogoSvg from "./icons/logo.svg?react";
import HomeSvg from "./icons/home.svg?react";
import LayersSvg from "./icons/layers.svg?react";
import HistorySvg from "./icons/history.svg?react";
import SettingsSvg from "./icons/settings.svg?react";
import CheckCircleSvg from "./icons/check-circle.svg?react";
import AlertTriangleSvg from "./icons/alert-triangle.svg?react";
import XCircleSvg from "./icons/x-circle.svg?react";
import SearchSvg from "./icons/search.svg?react";
import ShieldCheckSvg from "./icons/shield-check.svg?react";
import LockSvg from "./icons/lock.svg?react";
import CopySvg from "./icons/copy.svg?react";
import RedirectSvg from "./icons/redirect.svg?react";
import PlusSvg from "./icons/plus.svg?react";
import TrashSvg from "./icons/trash.svg?react";
import PlaySvg from "./icons/play.svg?react";
import SendSvg from "./icons/send.svg?react";
import ShareSvg from "./icons/share.svg?react";
import SaveSvg from "./icons/save.svg?react";
import UndoSvg from "./icons/undo.svg?react";
import RefreshSvg from "./icons/refresh.svg?react";
import DownloadSvg from "./icons/download.svg?react";
import FolderSvg from "./icons/folder.svg?react";
import XSvg from "./icons/x.svg?react";
import CheckSvg from "./icons/check.svg?react";
import PaletteSvg from "./icons/palette.svg?react";
import GlobeSvg from "./icons/globe.svg?react";
import UserSvg from "./icons/user.svg?react";
import PowerSvg from "./icons/power.svg?react";
import InfoSvg from "./icons/info.svg?react";
import CodeSvg from "./icons/code.svg?react";
import EditSvg from "./icons/edit.svg?react";
import ExternalLinkSvg from "./icons/external-link.svg?react";

export interface IconProps extends React.SVGProps<SVGSVGElement> {
    size?: number;
}

type SvgComponent = React.FC<React.SVGProps<SVGSVGElement>>;

/** Wraps an imported SVG so it keeps the shared `size` prop and inherits `currentColor`. */
function sized(Svg: SvgComponent): React.FC<IconProps> {
    const Icon: React.FC<IconProps> = ({size = 20, ...props}) => <Svg width={size} height={size} {...props}/>;
    Icon.displayName = Svg.displayName ?? "Icon";
    return Icon;
}

export const LinkIcon = sized(LinkSvg);
export const AppIcon = sized(AppIconSvg);
export const LogoIcon = sized(LogoSvg);
export const HomeIcon = sized(HomeSvg);
export const LayersIcon = sized(LayersSvg);
export const HistoryIcon = sized(HistorySvg);
export const SettingsIcon = sized(SettingsSvg);
export const CodeIcon = sized(CodeSvg);
export const CheckCircleIcon = sized(CheckCircleSvg);
export const AlertTriangleIcon = sized(AlertTriangleSvg);
export const XCircleIcon = sized(XCircleSvg);
export const SearchIcon = sized(SearchSvg);
export const ShieldCheckIcon = sized(ShieldCheckSvg);
export const LockIcon = sized(LockSvg);
export const CopyIcon = sized(CopySvg);
export const RedirectIcon = sized(RedirectSvg);
export const PlusIcon = sized(PlusSvg);
export const TrashIcon = sized(TrashSvg);
export const PlayIcon = sized(PlaySvg);
export const SendIcon = sized(SendSvg);
export const ShareIcon = sized(ShareSvg);
export const SaveIcon = sized(SaveSvg);
export const UndoIcon = sized(UndoSvg);
export const RefreshIcon = sized(RefreshSvg);
export const DownloadIcon = sized(DownloadSvg);
export const FolderIcon = sized(FolderSvg);
export const XIcon = sized(XSvg);
export const CheckIcon = sized(CheckSvg);
export const PaletteIcon = sized(PaletteSvg);
export const GlobeIcon = sized(GlobeSvg);
export const UserIcon = sized(UserSvg);
export const PowerIcon = sized(PowerSvg);
export const InfoIcon = sized(InfoSvg);
export const ExternalLinkIcon = sized(ExternalLinkSvg);
export const EditIcon = sized(EditSvg);
