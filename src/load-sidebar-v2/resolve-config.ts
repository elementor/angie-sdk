import { DEFAULT_CONTAINER_ID, DEFAULTS } from './defaults';
import type { Env } from './env';
import {
	isAngieDisplayMode,
	LAYOUT_FLOATING_CHAT,
	type LoadSidebarV2Layout,
	type LoadSidebarV2Options,
	normalizeContentMaxWidth,
	type ResolvedConfigV2,
} from './config';
import { FLOATING_CHAT_PRESET_DEFAULTS } from './presets/floating-chat';
import { SIDEBAR_PRESET_DEFAULTS } from './presets/sidebar';
import { resolveWidgetConfig } from './widget-config';

const getLayoutDefaults = ( layout: LoadSidebarV2Layout ) => (
	layout === LAYOUT_FLOATING_CHAT ? FLOATING_CHAT_PRESET_DEFAULTS : SIDEBAR_PRESET_DEFAULTS
);

export const shouldBoot = ( config: ResolvedConfigV2, env: Env ): boolean => {
	if ( ! config.boot.allowInIframe && env.isInIframe ) {
		return false;
	}

	return true;
};

// The iframe reads `authMode=session` on its first render, so it skips the login screen and asks the host for a token.
const withSessionAuthMode = ( path: string, enabled: boolean ): string =>
	enabled ? `${ path }${ path.includes( '?' ) ? '&' : '?' }authMode=session` : path;

export const resolveConfig = ( options: LoadSidebarV2Options, env: Env ): ResolvedConfigV2 => {
	const host = options.host ?? {};
	const boot = options.boot ?? {};
	const container = options.container ?? {};
	const iframe = options.iframe ?? {};
	const callbacks = options.callbacks ?? {};

	const layout = container.layout ?? DEFAULTS.container.layout;
	const layoutDefaults = getLayoutDefaults( layout );
	const chatToggleEnabled = container.chatToggleButton?.enabled ?? layoutDefaults.chatToggleButtonEnabled;

	return {
		host: {
			appId: host.appId,
			instanceId: host.instanceId,
			aiContext: host.aiContext,
			website: host.website,
			analytics: host.analytics,
		},
		boot: {
			allowInIframe: boot.allowInIframe ?? DEFAULTS.boot.allowInIframe,
		},
		container: {
			id: container.id?.trim() || DEFAULT_CONTAINER_ID,
			layout,
			displayMode: isAngieDisplayMode( container.displayMode ) ? container.displayMode : undefined,
			contentMaxWidth: normalizeContentMaxWidth( container.contentMaxWidth ),
			styleTheme: container.styleTheme ?? layoutDefaults.styleTheme,
			create: container.create ?? layoutDefaults.create,
			skipDefaultCss: container.skipDefaultCss ?? layoutDefaults.skipDefaultCss,
			persistOpenState: container.persistOpenState ?? layoutDefaults.persistOpenState,
			resizable: container.resizable ?? layoutDefaults.resizable,
			chatToggleButton: {
				enabled: chatToggleEnabled,
				selector: container.chatToggleButton?.selector?.trim() || DEFAULTS.container.chatToggleButtonSelector,
			},
		},
		iframe: {
			origin: iframe.origin?.trim() || DEFAULTS.iframe.origin,
			path: withSessionAuthMode( iframe.path?.trim() || DEFAULTS.iframe.path, !! callbacks.getSessionToken ),
			uiTheme: iframe.uiTheme ?? env.browserUiTheme,
			isRTL: iframe.isRTL ?? env.isRTL,
			allowMobile: iframe.allowMobile ?? DEFAULTS.iframe.allowMobile,
		},
		callbacks: {
			onClose: callbacks.onClose,
			onToggle: callbacks.onToggle,
			getExternalHeaders: callbacks.getExternalHeaders,
			getWebsiteContext: callbacks.getWebsiteContext,
			getAnalyticsContext: callbacks.getAnalyticsContext,
			getSessionToken: callbacks.getSessionToken,
		},
		widgetConfig: resolveWidgetConfig( layout, options.widgetConfig ),
	};
};
