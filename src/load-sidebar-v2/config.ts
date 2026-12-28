import type { WidgetConfig } from '../angie-mcp-sdk';

export const LOAD_SIDEBAR_V2_CONFIG_VERSION = 2 as const;

export const LAYOUT_SIDEBAR = 'sidebar' as const;

export const LAYOUT_FLOATING_CHAT = 'floatingChat' as const;

export type LoadSidebarV2Layout = typeof LAYOUT_SIDEBAR | typeof LAYOUT_FLOATING_CHAT;

export const DISPLAY_MODE_FULL_SCREEN = 'fullScreen' as const;

export const DISPLAY_MODE_FULL_CONTAINER = 'fullContainer' as const;

export const DISPLAY_MODE_SIDE_PANEL = 'sidePanel' as const;

export type AngieDisplayMode =
	| typeof DISPLAY_MODE_FULL_SCREEN
	| typeof DISPLAY_MODE_FULL_CONTAINER
	| typeof DISPLAY_MODE_SIDE_PANEL;

export const isAngieDisplayMode = ( value: unknown ): value is AngieDisplayMode =>
	value === DISPLAY_MODE_FULL_SCREEN
	|| value === DISPLAY_MODE_FULL_CONTAINER
	|| value === DISPLAY_MODE_SIDE_PANEL;

export const normalizeContentMaxWidth = ( value: unknown ): number | string | undefined => {
	if ( typeof value === 'number' && Number.isFinite( value ) && value >= 0 ) {
		return value;
	}

	if ( typeof value === 'string' && value.trim() ) {
		return value.trim();
	}

	return undefined;
};

export type LoadSidebarV2ContainerStyleTheme = 'wordpress' | '';

export type HostConfig = {
	/**
	 * @deprecated Not used to identify the app. Pass `appId` to `new AngieMcpSdk( { appId } )` instead:
	 * that value reaches the iframe URL and every chat request. This field is only forwarded in the
	 * embedded config payload as a host label.
	 */
	appId?: string;
	instanceId?: string;
	aiContext?: Record<string, unknown>;
	website?: Record<string, unknown>;
	analytics?: Record<string, unknown>;
};

export type BootConfig = {
	allowInIframe: boolean;
};

export type BootOptions = Partial<BootConfig>;

export type ContainerConfig = {
	id: string;
	layout: LoadSidebarV2Layout;
	displayMode?: AngieDisplayMode;
	contentMaxWidth?: number | string;
	styleTheme: LoadSidebarV2ContainerStyleTheme;
	/** `false`: wait for a host-rendered element with this id. */
	create: boolean;
	skipDefaultCss: boolean;
	persistOpenState: boolean;
	resizable: boolean;
	chatToggleButton: {
		enabled: boolean;
		selector: string;
	};
};

export type ContainerOptions = Partial<ContainerConfig>;

export type IframeConfig = {
	origin: string;
	path: string;
	uiTheme: string;
	isRTL: boolean;
	/** Mount the iframe on narrow screens (`screen.availWidth` <= 768). Default `false`: skipped on mobile. */
	allowMobile: boolean;
};

export type IframeOptions = Partial<IframeConfig>;

export type ExternalHeadersCallback = () =>
	| Record<string, string | undefined>
	| Promise<Record<string, string | undefined>>;

/** Per-request context when boot-time `host.website` / `host.analytics` is not enough. */
export type HostContextProvider = () =>
	| Record<string, unknown>
	| Promise<Record<string, unknown>>;

/** Returns a raw Angie session JWT from the host's own backend (which calls POST /api/session). */
export type SessionTokenCallback = () => Promise<string>;

export type CallbacksConfig = {
	onClose?: () => void;
	/** Sidebar only. Floating chat uses `onClose`. */
	onToggle?: ( isOpen: boolean ) => void;
	getExternalHeaders?: ExternalHeadersCallback;
	getWebsiteContext?: HostContextProvider;
	getAnalyticsContext?: HostContextProvider;
	getSessionToken?: SessionTokenCallback;
};

export type LoadSidebarV2Options = {
	host?: HostConfig;
	boot?: BootOptions;
	container?: ContainerOptions;
	iframe?: IframeOptions;
	callbacks?: CallbacksConfig;
	widgetConfig?: WidgetConfig;
	sdkInstanceId?: string;
	appId?: string;
};

export type ResolvedConfigV2 = {
	host: HostConfig;
	boot: BootConfig;
	container: ContainerConfig;
	iframe: IframeConfig;
	callbacks: CallbacksConfig;
	widgetConfig?: WidgetConfig;
};

export type HostEmbeddedConfigPayload = {
	aiContext?: Record<string, unknown>;
	appId?: string;
	configVersion: typeof LOAD_SIDEBAR_V2_CONFIG_VERSION;
	telemetry?: Record<string, unknown>;
	website?: Record<string, unknown>;
};

export const buildHostEmbeddedConfigPayload = (
	host: ResolvedConfigV2['host']
): HostEmbeddedConfigPayload => ( {
	aiContext: host.aiContext,
	appId: host.appId,
	configVersion: LOAD_SIDEBAR_V2_CONFIG_VERSION,
	telemetry: {
		screenPath: window.location.pathname,
	},
	website: {
		docTitle: document.title,
		homeUrl: window.location.origin,
		name: document.title,
		platform: 'frontend',
		siteLang: document.documentElement.lang,
		tagline: '',
		...host.website,
	},
} );
