import { AngieMcpSdk, DISPLAY_MODE_FULL_CONTAINER, DISPLAY_MODE_FULL_SCREEN, DISPLAY_MODE_SIDE_PANEL, LAYOUT_SIDEBAR } from '../../dist/index.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

const DEMO_SERVER_NAME = 'demo-product-editor';

const root = document.getElementById( 'demo-host-app' );

const readField = ( selector ) => root?.querySelector( selector )?.textContent?.trim() ?? '';

const aiContext = {
	whatUserSees: {
		screen: 'Product editor',
		productName: readField( '[data-field="name"]' ) || 'Wireless Headphones',
		status: root?.dataset.status ?? 'draft',
		price: `$${ root?.dataset.price ?? '79.99' }`,
		sku: root?.dataset.sku ?? 'WH-100',
		description: readField( '[data-field="description"]' ),
	},
	whatUserCanDo: [
		'Edit the product name, description, price, and status',
		'Publish the product when ready (currently draft)',
		'Ask Angie to review the listing before publishing or suggest improvements',
	],
};

// Optional `?appId=` lets CI open Angie as a specific Angie App.
const appId = new URLSearchParams( window.location.search ).get( 'appId' ) || undefined;

const sdk = new AngieMcpSdk( { appId } );

const toggle = document.getElementById( 'demo-toggle' );
const fullscreen = document.getElementById( 'demo-fullscreen' );
const contentArea = document.getElementById( 'demo-content-area' );
const sidePanel = document.getElementById( 'demo-side-panel' );

const setHostContentArea = ( enabled ) => {
	document.documentElement.classList.toggle( 'host-content-area', enabled );
};

fullscreen?.addEventListener( 'click', () => {
	setHostContentArea( false );
	sdk.setDisplayMode( DISPLAY_MODE_FULL_SCREEN );
} );

contentArea?.addEventListener( 'click', () => {
	setHostContentArea( true );
	sdk.setDisplayMode( DISPLAY_MODE_FULL_CONTAINER );
} );

sidePanel?.addEventListener( 'click', () => {
	setHostContentArea( false );
	sdk.setDisplayMode( DISPLAY_MODE_SIDE_PANEL );
} );

toggle?.addEventListener( 'click', async () => {
	const isOpening = toggle.getAttribute( 'aria-expanded' ) !== 'true';

	if ( ! isOpening ) {
		return;
	}

	await sdk.waitForReady();
	await sdk.triggerAngie( {
		prompt: 'Review this product listing before I publish it. Tell me what looks good and what I should fix.',
	} );
} );

sdk.loadSidebarV2( {
	host: {
		aiContext,
	},
	boot: {
		allowInIframe: false,
	},
	container: {
		// Default id angie-sidebar-container — matches SDK sidebar.css; override in demo-host.css
		layout: LAYOUT_SIDEBAR,
		contentMaxWidth: 992,
		styleTheme: 'wordpress',
		persistOpenState: true,
		resizable: true,
		chatToggleButton: {
			enabled: true,
			selector: '#demo-toggle',
		},
	},
	iframe: {
		origin: 'https://angie.elementor.com',
		path: 'angie/embedded',
		uiTheme: 'light',
		isRTL: false,
	},
	callbacks: {
		onClose: () => console.log( 'onClose' ),
		getExternalHeaders: async () => ( {
			'X-Demo-App-Id': 'demo-full-config',
		} ),
	},
	widgetConfig: {
		title: 'Angie',
		subtitle: 'Acme Store Builder',
		suggestions: {
			items: [
				{
					label: 'Review before publish',
					value: 'Review this product listing before I publish it. What looks good, and what should I fix?',
				},
				{
					label: 'Improve description',
					value: 'Suggest a clearer, more compelling product description for this listing.',
				},
			],
		},
		closeButton: 'collapse',
	},
} ).catch( ( error ) => {
	console.error( 'loadSidebarV2 failed:', error );
} );

const createProductServer = () => {
	const server = new McpServer(
		{
			name: DEMO_SERVER_NAME,
			version: '1.0.0',
			title: 'Product editor',
		},
		{
			capabilities: {
				tools: {},
			},
			instructions: 'Call get-product-listing to read the product shown in the editor.',
		}
	);

	server.registerTool(
		'get-product-listing',
		{
			description: 'Read the product listing shown in the editor: name, status, price, SKU, and description.',
			annotations: {
				readOnlyHint: true,
			},
		},
		async () => ( {
			content: [ {
				type: 'text',
				text: JSON.stringify( aiContext.whatUserSees ),
			} ],
		} )
	);

	return server;
};

await sdk.waitForReady();
await sdk.registerServer( {
	name: DEMO_SERVER_NAME,
	version: '1.0.0',
	description: 'Read the product listing shown in the editor',
	server: createProductServer(),
	capabilities: {
		tools: {},
	},
} );
