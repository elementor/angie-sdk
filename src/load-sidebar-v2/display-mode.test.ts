import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AngieMcpSdk } from '../angie-mcp-sdk';
import type { AppState } from '../config';
import { createAngieInstance, resetInstancesForTests } from '../instance-registry';
import { bindAngieTriggerChannel, resetTriggerChannelsForTests } from '../sdk';
import { MessageEventType } from '../types';
import { CHAT_WIDGET_CONTAINER_CLASS, CHAT_WIDGET_FULLSCREEN_CLASS, CHAT_WIDGET_HIDDEN_CLASS } from './chat-toggle/constants';
import { DISPLAY_MODE_FULL_SCREEN } from './config';
import { ANGIE_DISPLAY_FULLSCREEN_CLASS, ANGIE_SIDEBAR_FULLSCREEN_CLASS, setAngieDisplayMode } from './display-mode';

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
		expect( sdk.setDisplayMode( 'sidebar' as never ) ).toBe( false );
		expect( document.documentElement.classList.contains( ANGIE_DISPLAY_FULLSCREEN_CLASS ) ).toBe( true );
	} );
} );
