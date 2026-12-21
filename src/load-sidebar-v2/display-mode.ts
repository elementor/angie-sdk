import type { AppState } from '../config';
import { postOnTriggerChannel } from '../sdk';
import { MessageEventType } from '../types';
import {
	CHAT_WIDGET_FULLSCREEN_CLASS,
	CHAT_WIDGET_HIDDEN_CLASS,
} from './chat-toggle/constants';
import {
	DISPLAY_MODE_FULL_CONTAINER,
	DISPLAY_MODE_FULL_SCREEN,
	DISPLAY_MODE_SIDE_PANEL,
	type AngieDisplayMode,
	isAngieDisplayMode,
	LAYOUT_FLOATING_CHAT,
} from './config';

export const ANGIE_DISPLAY_FULLSCREEN_CLASS = 'angie-display-fullscreen';
export const ANGIE_SIDEBAR_FULLSCREEN_CLASS = 'angie-sidebar-fullscreen';

const openSidebarShell = ( instance: AppState ): void => {
	const toggle = instance.toggleSidebar;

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

	const useFloatingShell = instance.layout === LAYOUT_FLOATING_CHAT;

	if ( useFloatingShell ) {
		container.classList.remove( CHAT_WIDGET_HIDDEN_CLASS );
		container.classList.add( CHAT_WIDGET_FULLSCREEN_CLASS );
		container.setAttribute( 'aria-hidden', 'false' );
		return true;
	}

	document.documentElement.classList.add( ANGIE_DISPLAY_FULLSCREEN_CLASS );
	container.classList.add( ANGIE_SIDEBAR_FULLSCREEN_CLASS );
	openSidebarShell( instance );
	return true;
};

const clearFullScreenChrome = ( container: HTMLElement ): void => {
	document.documentElement.classList.remove( ANGIE_DISPLAY_FULLSCREEN_CLASS );
	container.classList.remove( ANGIE_SIDEBAR_FULLSCREEN_CLASS );
	container.classList.remove( CHAT_WIDGET_FULLSCREEN_CLASS );
};

const postDisplayMode = ( instance: AppState, displayMode: AngieDisplayMode ): void => {
	postOnTriggerChannel( instance, {
		type: MessageEventType.SDK_SET_DISPLAY_MODE,
		payload: { displayMode },
		timestamp: Date.now(),
	} );
};

export const applyFullScreenDisplay = ( instance: AppState ): boolean => {
	if ( ! expandShell( instance ) ) {
		return false;
	}

	postDisplayMode( instance, DISPLAY_MODE_FULL_SCREEN );
	return true;
};

const applyFullContainerDisplay = ( instance: AppState ): boolean => {
	const container = document.getElementById( instance.containerId );

	if ( ! container ) {
		return false;
	}

	clearFullScreenChrome( container );
	postDisplayMode( instance, DISPLAY_MODE_FULL_CONTAINER );
	return true;
};

const applySidePanelDisplay = ( instance: AppState ): boolean => {
	const container = document.getElementById( instance.containerId );

	if ( ! container ) {
		return false;
	}

	clearFullScreenChrome( container );
	postDisplayMode( instance, DISPLAY_MODE_SIDE_PANEL );
	return true;
};

export const setAngieDisplayMode = ( instance: AppState, displayMode: unknown ): boolean => {
	if ( ! isAngieDisplayMode( displayMode ) ) {
		return false;
	}

	if ( displayMode === DISPLAY_MODE_FULL_CONTAINER ) {
		return applyFullContainerDisplay( instance );
	}

	if ( displayMode === DISPLAY_MODE_SIDE_PANEL ) {
		return applySidePanelDisplay( instance );
	}

	return applyFullScreenDisplay( instance );
};
