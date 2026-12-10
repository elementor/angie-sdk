import { describe, expect, it, jest } from '@jest/globals';
import { DISPLAY_MODE_FULL_CONTAINER, DISPLAY_MODE_FULL_SCREEN, DISPLAY_MODE_SIDE_PANEL, LAYOUT_FLOATING_CHAT, LAYOUT_SIDEBAR } from './config';
import type { Env } from './env';
import { resolveConfig, shouldBoot } from './resolve-config';

const DEFAULT_ENV: Env = {
	browserUiTheme: 'light',
	isInIframe: false,
	isRTL: false,
};

describe( 'load-sidebar-v2/resolve-config', () => {
	it( 'should resolve sidebar defaults when layout is omitted', () => {
		const config = resolveConfig( { host: { appId: 'editor-lite' } }, DEFAULT_ENV );

		expect( config.container.layout ).toBe( LAYOUT_SIDEBAR );
		expect( config.container.styleTheme ).toBe( '' );
		expect( config.container.persistOpenState ).toBe( true );
		expect( config.container.chatToggleButton.enabled ).toBe( false );
		expect( config.container.create ).toBe( true );
		expect( config.container.skipDefaultCss ).toBe( false );
		expect( config.widgetConfig ).toEqual( { closeButton: 'collapse' } );
	} );

	it( 'should resolve with no host at all', () => {
		const config = resolveConfig( {}, DEFAULT_ENV );

		expect( config.host ).toEqual( {
			appId: undefined,
			instanceId: undefined,
			aiContext: undefined,
			website: undefined,
			analytics: undefined,
		} );
		expect( config.container.layout ).toBe( LAYOUT_SIDEBAR );
	} );

	it( 'should let the host own the container element and its styling', () => {
		const config = resolveConfig( {
			container: { create: false, skipDefaultCss: true },
			host: { appId: 'my-elementor' },
		}, DEFAULT_ENV );

		expect( config.container.create ).toBe( false );
		expect( config.container.skipDefaultCss ).toBe( true );
	} );

	it( 'should carry context providers through to the resolved callbacks', () => {
		const getWebsiteContext = jest.fn( () => ( { appId: 'wordpress' } ) );
		const getAnalyticsContext = jest.fn( () => ( { siteKey: 'abc' } ) );
		const onToggle = jest.fn();

		const config = resolveConfig( {
			callbacks: { getAnalyticsContext, getWebsiteContext, onToggle },
			host: { appId: 'wordpress' },
		}, DEFAULT_ENV );

		expect( config.callbacks.getWebsiteContext ).toBe( getWebsiteContext );
		expect( config.callbacks.getAnalyticsContext ).toBe( getAnalyticsContext );
		expect( config.callbacks.onToggle ).toBe( onToggle );
	} );

	it( 'should resolve floating-chat defaults', () => {
		const config = resolveConfig(
			{ container: { layout: LAYOUT_FLOATING_CHAT }, host: { appId: 'editor-lite' } },
			DEFAULT_ENV,
		);

		expect( config.container.layout ).toBe( LAYOUT_FLOATING_CHAT );
		expect( config.container.styleTheme ).toBe( '' );
		expect( config.container.persistOpenState ).toBe( false );
		expect( config.container.chatToggleButton.enabled ).toBe( true );
		expect( config.widgetConfig ).toEqual( { closeButton: 'close' } );
	} );

	it( 'should resolve sidebar layout defaults', () => {
		const config = resolveConfig(
			{ container: { layout: LAYOUT_SIDEBAR }, host: { appId: 'editor-lite' } },
			DEFAULT_ENV,
		);

		expect( config.container.persistOpenState ).toBe( true );
		expect( config.container.chatToggleButton.enabled ).toBe( false );
		expect( config.widgetConfig ).toEqual( { closeButton: 'collapse' } );
	} );

	it( 'should keep full screen and the host content area, and drop any other display mode', () => {
		const fullScreen = resolveConfig(
			{ container: { displayMode: DISPLAY_MODE_FULL_SCREEN } },
			DEFAULT_ENV,
		);
		const fullContainer = resolveConfig(
			{ container: { displayMode: DISPLAY_MODE_FULL_CONTAINER, contentMaxWidth: 992 } },
			DEFAULT_ENV,
		);
		const sidePanel = resolveConfig(
			{ container: { displayMode: DISPLAY_MODE_SIDE_PANEL, contentMaxWidth: ' 60rem ' } },
			DEFAULT_ENV,
		);
		const dropped = resolveConfig(
			{ container: { displayMode: 'wide' as never, contentMaxWidth: -1 } },
			DEFAULT_ENV,
		);

		expect( fullScreen.container.displayMode ).toBe( DISPLAY_MODE_FULL_SCREEN );
		expect( fullContainer.container.displayMode ).toBe( DISPLAY_MODE_FULL_CONTAINER );
		expect( fullContainer.container.contentMaxWidth ).toBe( 992 );
		expect( sidePanel.container.displayMode ).toBe( DISPLAY_MODE_SIDE_PANEL );
		expect( sidePanel.container.contentMaxWidth ).toBe( '60rem' );
		expect( dropped.container.displayMode ).toBeUndefined();
		expect( dropped.container.contentMaxWidth ).toBeUndefined();
	} );

	it( 'should apply container overrides', () => {
		const config = resolveConfig(
			{
				container: {
					styleTheme: 'wordpress',
					persistOpenState: false,
					resizable: false,
					chatToggleButton: { enabled: true, selector: '#angie-lite-toggle' },
				},
				host: { appId: 'editor-lite' },
			},
			DEFAULT_ENV,
		);

		expect( config.container.styleTheme ).toBe( 'wordpress' );
		expect( config.container.persistOpenState ).toBe( false );
		expect( config.container.resizable ).toBe( false );
		expect( config.container.chatToggleButton ).toEqual( {
			enabled: true,
			selector: '#angie-lite-toggle',
		} );
	} );

	it( 'should merge widgetConfig.topBar with layout defaults', () => {
		const config = resolveConfig(
			{
				host: { appId: 'editor-lite' },
				widgetConfig: { topBar: { enabled: false } },
			},
			DEFAULT_ENV,
		);

		expect( config.widgetConfig ).toEqual( {
			closeButton: 'collapse',
			topBar: { enabled: false },
		} );
	} );

	it( 'should keep widgetConfig.generationTypes as an object per kind', () => {
		const generationTypes = { artifacts: { enabled: true } };
		const config = resolveConfig(
			{
				host: { appId: 'wordpress' },
				widgetConfig: { generationTypes },
			},
			DEFAULT_ENV,
		);

		expect( config.widgetConfig?.generationTypes ).toEqual( generationTypes );
	} );

	it( 'should not allow mobile by default', () => {
		const config = resolveConfig( { host: { appId: 'editor-lite' } }, DEFAULT_ENV );

		expect( config.iframe.allowMobile ).toBe( false );
	} );

	it( 'should resolve iframe.allowMobile', () => {
		const config = resolveConfig(
			{ host: { appId: 'editor-lite' }, iframe: { allowMobile: true } },
			DEFAULT_ENV,
		);

		expect( config.iframe.allowMobile ).toBe( true );
	} );

	it( 'should preserve callbacks.onClose', () => {
		const onClose = jest.fn();
		const config = resolveConfig(
			{ callbacks: { onClose }, host: { appId: 'editor-lite' } },
			DEFAULT_ENV,
		);

		expect( config.callbacks.onClose ).toBe( onClose );
	} );

	it( 'should preserve callbacks.getExternalHeaders', () => {
		const getExternalHeaders = jest.fn<() => Record<string, string>>();
		const config = resolveConfig(
			{ callbacks: { getExternalHeaders }, host: { appId: 'editor-lite' } },
			DEFAULT_ENV,
		);

		expect( config.callbacks.getExternalHeaders ).toBe( getExternalHeaders );
	} );

	it( 'should add authMode=session to the iframe path when getSessionToken is set', () => {
		// Arrange
		const getSessionToken = jest.fn<() => Promise<string>>();

		// Act
		const config = resolveConfig(
			{ callbacks: { getSessionToken }, iframe: { path: 'angie/embedded?x=1' } },
			DEFAULT_ENV,
		);

		// Assert
		expect( config.callbacks.getSessionToken ).toBe( getSessionToken );
		expect( config.iframe.path ).toBe( 'angie/embedded?x=1&authMode=session' );
	} );

	it( 'should keep the iframe path when getSessionToken is not set', () => {
		// Act
		const config = resolveConfig( { iframe: { path: 'angie/embedded' } }, DEFAULT_ENV );

		// Assert
		expect( config.iframe.path ).toBe( 'angie/embedded' );
	} );

	it( 'should apply env-detected RTL and theme to iframe', () => {
		const config = resolveConfig(
			{ host: { appId: 'editor-lite' } },
			{ ...DEFAULT_ENV, browserUiTheme: 'dark', isRTL: true },
		);

		expect( config.iframe.isRTL ).toBe( true );
		expect( config.iframe.uiTheme ).toBe( 'dark' );
	} );

	it( 'should skip boot when embedded in iframe by default', () => {
		const config = resolveConfig( { host: { appId: 'editor-lite' } }, DEFAULT_ENV );

		expect( shouldBoot( config, { ...DEFAULT_ENV, isInIframe: true } ) ).toBe( false );
		expect( shouldBoot( config, DEFAULT_ENV ) ).toBe( true );
	} );

} );
