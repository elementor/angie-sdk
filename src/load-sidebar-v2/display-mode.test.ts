import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AngieMcpSdk } from '../angie-mcp-sdk';
import type { AppState } from '../config';
import { createAngieInstance, resetInstancesForTests } from '../instance-registry';
import { bindAngieTriggerChannel, resetTriggerChannelsForTests } from '../sdk';
import { MessageEventType } from '../types';
import { CHAT_WIDGET_CONTAINER_CLASS, CHAT_WIDGET_FULLSCREEN_CLASS, CHAT_WIDGET_HIDDEN_CLASS } from './chat-toggle/constants';
import { DISPLAY_MODE_FULL_CONTAINER, DISPLAY_MODE_FULL_SCREEN, DISPLAY_MODE_SIDE_PANEL } from './config';
import { ANGIE_DISPLAY_FULLSCREEN_CLASS, ANGIE_SIDEBAR_FULLSCREEN_CLASS, rememberContentMaxWidth, setAngieDisplayMode } from './display-mode';

const ANGIE_ORIGIN = 'https://angie.elementor.com';

const attachIframe = ( instance: AppState ): void => {
	instance.iframeUrlObject = new URL( `${ ANGIE_ORIGIN }/angie/embedded` );
	instance.iframe = { contentWindow: { postMessage: jest.fn() } } as unknown as HTMLIFrameElement;
};

const latestTriggerPort = (): { postMessage: jest.Mock } => {
	const results = ( global.MessageChannel as jest.Mock ).mock.results;
	const channel = results[ results.length - 1 ]?.value as { port1: { postMessage: jest.Mock } };
	return channel.port1;
};

describe( 'load-sidebar-v2/display-mode', () => {
	beforeEach( () => {
		resetInstancesForTests();
		resetTriggerChannelsForTests();
		document.body.innerHTML = '';
		document.documentElement.classList.remove( ANGIE_DISPLAY_FULLSCREEN_CLASS );
		document.body.classList.remove( 'angie-sidebar-active' );
		Reflect.deleteProperty( window, 'toggleAngieSidebar' );
	} );

	afterEach( () => {
		resetTriggerChannelsForTests();
	} );

	it( 'should expand a sidebar container and tell the iframe on the trigger port', () => {
		const instance = createAngieInstance( {
			containerId: 'angie-sidebar-container',
			instanceId: 'sidebar-1',
			layout: 'sidebar',
		} );
		document.body.innerHTML = '<div id="angie-sidebar-container"></div>';
		attachIframe( instance );
		bindAngieTriggerChannel( instance );

		expect( setAngieDisplayMode( instance, DISPLAY_MODE_FULL_SCREEN ) ).toBe( true );

		const container = document.getElementById( 'angie-sidebar-container' );
		expect( container?.classList.contains( ANGIE_SIDEBAR_FULLSCREEN_CLASS ) ).toBe( true );
		expect( document.documentElement.classList.contains( ANGIE_DISPLAY_FULLSCREEN_CLASS ) ).toBe( true );
		expect( document.body.classList.contains( 'angie-sidebar-active' ) ).toBe( true );
		expect( latestTriggerPort().postMessage ).toHaveBeenCalledWith(
			expect.objectContaining( {
				type: MessageEventType.SDK_SET_DISPLAY_MODE,
				payload: { displayMode: DISPLAY_MODE_FULL_SCREEN },
			} ),
		);
	} );

	it( 'should open a hidden floating chat to full screen', () => {
		const instance = createAngieInstance( {
			containerId: 'angie-chat',
			instanceId: 'chat-1',
			layout: 'floatingChat',
		} );
		document.body.innerHTML = `<div id="angie-chat" class="${ CHAT_WIDGET_CONTAINER_CLASS } ${ CHAT_WIDGET_HIDDEN_CLASS }" aria-hidden="true"></div>`;

		expect( setAngieDisplayMode( instance, DISPLAY_MODE_FULL_SCREEN ) ).toBe( true );

		const container = document.getElementById( 'angie-chat' );
		expect( container?.classList.contains( CHAT_WIDGET_FULLSCREEN_CLASS ) ).toBe( true );
		expect( container?.classList.contains( CHAT_WIDGET_HIDDEN_CLASS ) ).toBe( false );
		expect( container?.getAttribute( 'aria-hidden' ) ).toBe( 'false' );
		expect( document.documentElement.classList.contains( ANGIE_DISPLAY_FULLSCREEN_CLASS ) ).toBe( false );
	} );

	it( 'should use the host toggle when the sidebar shell provides one', () => {
		const toggle = jest.fn();
		window.toggleAngieSidebar = toggle;
		const instance = createAngieInstance( {
			containerId: 'angie-sidebar-container',
			instanceId: 'sidebar-1',
			layout: 'sidebar',
		} );
		document.body.innerHTML = '<div id="angie-sidebar-container"></div>';

		setAngieDisplayMode( instance, DISPLAY_MODE_FULL_SCREEN );

		expect( toggle ).toHaveBeenCalledWith( true, true );
		expect( document.body.classList.contains( 'angie-sidebar-active' ) ).toBe( false );
	} );

	it( 'should fill the host box without moving the wrapper', () => {
		const instance = createAngieInstance( {
			containerId: 'angie-sidebar-container',
			instanceId: 'sidebar-1',
			layout: 'sidebar',
		} );
		document.body.innerHTML = '<div id="angie-sidebar-container"></div>';
		const container = document.getElementById( 'angie-sidebar-container' ) as HTMLElement;
		container.style.position = 'absolute';
		container.style.top = '4rem';
		container.style.width = '100%';
		container.style.height = '80vh';
		container.style.background = 'white';
		container.style.zIndex = '2';
		const iframe = document.createElement( 'iframe' );
		container.appendChild( iframe );
		instance.iframe = iframe;
		rememberContentMaxWidth( instance, 992 );
		attachIframe( instance );
		instance.iframe = iframe;
		bindAngieTriggerChannel( instance );

		expect( setAngieDisplayMode( instance, DISPLAY_MODE_FULL_CONTAINER ) ).toBe( true );

		expect( container.style.position ).toBe( 'absolute' );
		expect( container.style.top ).toBe( '4rem' );
		expect( container.style.width ).toBe( '100%' );
		expect( container.style.height ).toBe( '80vh' );
		expect( container.style.background ).toBe( 'white' );
		expect( container.style.zIndex ).toBe( '2' );
		expect( container.classList.contains( ANGIE_SIDEBAR_FULLSCREEN_CLASS ) ).toBe( false );
		expect( document.documentElement.classList.contains( ANGIE_DISPLAY_FULLSCREEN_CLASS ) ).toBe( false );
		expect( iframe.style.maxWidth ).toBe( '992px' );
		expect( iframe.style.margin ).toBe( '0px auto' );
		expect( iframe.style.display ).toBe( 'block' );
		expect( iframe.style.clipPath ).toBe( 'inset(0 1px 0 0)' );
		expect( iframe.style.border ).toBe( '0px' );
		expect( iframe.style.boxShadow ).toBe( 'none' );
		expect( latestTriggerPort().postMessage ).toHaveBeenCalledWith(
			expect.objectContaining( {
				type: MessageEventType.SDK_SET_DISPLAY_MODE,
				payload: { displayMode: DISPLAY_MODE_FULL_CONTAINER },
			} ),
		);

		expect( setAngieDisplayMode( instance, DISPLAY_MODE_FULL_SCREEN ) ).toBe( true );
		expect( iframe.style.maxWidth ).toBe( '' );
		expect( iframe.style.clipPath ).toBe( 'inset(0 1px 0 0)' );
		expect( container.style.position ).toBe( 'absolute' );
		expect( container.style.top ).toBe( '4rem' );
		expect( container.classList.contains( ANGIE_SIDEBAR_FULLSCREEN_CLASS ) ).toBe( true );

		document.documentElement.dir = 'rtl';
		expect( setAngieDisplayMode( instance, DISPLAY_MODE_FULL_CONTAINER ) ).toBe( true );
		expect( iframe.style.clipPath ).toBe( 'inset(0 0 0 1px)' );
		document.documentElement.dir = '';
	} );

	it( 'should return a full container chat to the side panel', () => {
		const instance = createAngieInstance( {
			containerId: 'angie-sidebar-container',
			instanceId: 'sidebar-1',
			layout: 'sidebar',
		} );
		document.body.innerHTML = '<div id="angie-sidebar-container" class="angie-sidebar-fullscreen"></div>';
		document.documentElement.classList.add( ANGIE_DISPLAY_FULLSCREEN_CLASS );
		const iframe = document.createElement( 'iframe' );
		iframe.style.maxWidth = '992px';
		iframe.style.margin = '0 auto';
		iframe.style.display = 'block';
		document.getElementById( 'angie-sidebar-container' )?.appendChild( iframe );
		attachIframe( instance );
		instance.iframe = iframe;
		bindAngieTriggerChannel( instance );

		expect( setAngieDisplayMode( instance, DISPLAY_MODE_SIDE_PANEL ) ).toBe( true );

		const container = document.getElementById( 'angie-sidebar-container' );
		expect( container?.classList.contains( ANGIE_SIDEBAR_FULLSCREEN_CLASS ) ).toBe( false );
		expect( document.documentElement.classList.contains( ANGIE_DISPLAY_FULLSCREEN_CLASS ) ).toBe( false );
		expect( container?.style.position ).toBe( '' );
		expect( container?.style.width ).toBe( '' );
		expect( iframe.style.maxWidth ).toBe( '' );
		expect( iframe.style.margin ).toBe( '' );
		expect( iframe.style.clipPath ).toBe( '' );
		expect( latestTriggerPort().postMessage ).toHaveBeenCalledWith(
			expect.objectContaining( {
				payload: { displayMode: DISPLAY_MODE_SIDE_PANEL },
			} ),
		);
	} );

	it( 'should do nothing for an unknown display mode', () => {
		const instance = createAngieInstance( {
			containerId: 'angie-sidebar-container',
			instanceId: 'sidebar-1',
			layout: 'sidebar',
		} );
		document.body.innerHTML = '<div id="angie-sidebar-container"></div>';

		expect( setAngieDisplayMode( instance, 'wide' ) ).toBe( false );
		expect( document.getElementById( 'angie-sidebar-container' )?.className ).toBe( '' );
	} );

	it( 'should return false when the container is missing', () => {
		const instance = createAngieInstance( {
			containerId: 'missing',
			instanceId: 'sidebar-1',
			layout: 'sidebar',
		} );

		expect( setAngieDisplayMode( instance, DISPLAY_MODE_FULL_SCREEN ) ).toBe( false );
	} );

	it( 'should expose setDisplayMode on the sdk instance', () => {
		const sdk = new AngieMcpSdk();
		document.body.innerHTML = '<div id="angie-sidebar-container"></div>';
		createAngieInstance( {
			containerId: 'angie-sidebar-container',
			instanceId: 'sidebar-1',
			layout: 'sidebar',
		} );

		expect( sdk.setDisplayMode( DISPLAY_MODE_FULL_SCREEN ) ).toBe( true );
		expect( document.documentElement.classList.contains( ANGIE_DISPLAY_FULLSCREEN_CLASS ) ).toBe( true );
		expect( sdk.setDisplayMode( DISPLAY_MODE_FULL_CONTAINER ) ).toBe( true );
		expect( document.documentElement.classList.contains( ANGIE_DISPLAY_FULLSCREEN_CLASS ) ).toBe( false );
		expect( sdk.setDisplayMode( DISPLAY_MODE_SIDE_PANEL ) ).toBe( true );
		expect( sdk.setDisplayMode( 'sidebar' as never ) ).toBe( false );
	} );
} );
