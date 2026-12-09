import type { AppState } from '../config';
import { postOnTriggerChannel } from '../sdk';
import { MessageEventType } from '../types';
import {
	CHAT_WIDGET_CONTAINER_CLASS,
	CHAT_WIDGET_FULLSCREEN_CLASS,
	CHAT_WIDGET_HIDDEN_CLASS,
} from './chat-toggle/constants';
import {
	DISPLAY_MODE_FULL_SCREEN,
	LAYOUT_FLOATING_CHAT,
	type AngieDisplayMode,
} from './config';

export const ANGIE_DISPLAY_FULLSCREEN_CLASS = 'angie-display-fullscreen';
export const ANGIE_SIDEBAR_FULLSCREEN_CLASS = 'angie-sidebar-fullscreen';

export const isFullScreenDisplayMode = ( value: unknown ): value is AngieDisplayMode =>
	value === DISPLAY_MODE_FULL_SCREEN;

const openSidebarShell = (): void => {
	const toggle = window.toggleAngieSidebar;

	if ( typeof toggle === 'function' ) {
		toggle( true, true );
		return;
	}

	document.body.classList.add( 'angie-sidebar-active' );
};

const expandShell = ( instance: AppState ): boolean => {
	const container = document.getElementById( instance.containerId );

	if ( ! container ) {
		return false;
	}

	const useFloatingShell = instance.layout === LAYOUT_FLOATING_CHAT
		|| container.classList.contains( CHAT_WIDGET_CONTAINER_CLASS );

	if ( useFloatingShell ) {
		container.classList.remove( CHAT_WIDGET_HIDDEN_CLASS );
		container.classList.add( CHAT_WIDGET_FULLSCREEN_CLASS );
		container.setAttribute( 'aria-hidden', 'false' );
		return true;
	}

	document.documentElement.classList.add( ANGIE_DISPLAY_FULLSCREEN_CLASS );
	container.classList.add( ANGIE_SIDEBAR_FULLSCREEN_CLASS );
	openSidebarShell();
	return true;
};

export const applyFullScreenDisplay = ( instance: AppState ): boolean => {
	if ( ! expandShell( instance ) ) {
		return false;
	}

	postOnTriggerChannel( instance, {
		type: MessageEventType.SDK_SET_DISPLAY_MODE,
		payload: { displayMode: DISPLAY_MODE_FULL_SCREEN },
		timestamp: Date.now(),
	} );

	return true;
};

export const setAngieDisplayMode = ( instance: AppState, displayMode: unknown ): boolean => {
	if ( ! isFullScreenDisplayMode( displayMode ) ) {
		return false;
	}

	return applyFullScreenDisplay( instance );
};
