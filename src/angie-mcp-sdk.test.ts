import { describe, expect, it, beforeEach, jest, afterEach } from '@jest/globals';
import { AngieMcpSdk, resetPromptHashListenersForTests } from './angie-mcp-sdk';
import { bindAngieTriggerChannel, resetTriggerChannelsForTests } from './sdk';
import { appState } from './config';
import * as instanceRegistry from './instance-registry';
import type { AngieServerConfig, ServerRegistration, AngieDetectionResult, ClientCreationResponse } from './types';
import { AngieServerType, CLIENT_CREATION_UNAUTHENTICATED_ERROR, MessageEventType } from './types';

// Mock dependencies
jest.mock('./angie-detector');
jest.mock('./registration-queue');
jest.mock('./client-manager');
jest.mock('./browser-context-transport');
jest.mock('./sidebar', () => ({
  initAngieSidebar: jest.fn(),
}));
jest.mock('./iframe', () => ({
  openIframe: jest.fn(),
  MessageEventType: {
    SDK_REQUEST_INIT_SERVER: 'sdk-request-init-server',
    SDK_ANGIE_REFRESH_PING: 'sdk-angie-refresh-ping',
  },
}));
jest.mock('./load-sidebar-v2/boot-sidebar', () => ({
  bootSidebar: jest.fn( () => Promise.resolve() ),
}));

describe('AngieMcpSdk', () => {
  let sdk: AngieMcpSdk;
  let mockAngieDetector: any;
  let mockRegistrationQueue: any;
  let mockClientManager: any;
  let mockBrowserContextTransport: any;
  let mockInitAngieSidebar: any;
  let mockOpenIframe: any;
  let addEventListenerSpy: ReturnType<typeof jest.spyOn>;

  const attachHostIframe = ( instanceId?: string ) => {
    const iframePostMessage = jest.fn();
    appState.iframe = { contentWindow: { postMessage: iframePostMessage } } as unknown as HTMLIFrameElement;
    appState.iframeUrlObject = new URL( 'https://angie.elementor.com/angie/embedded' );
    appState.instanceId = instanceId ?? ( sdk as any ).instanceId;
    bindAngieTriggerChannel( appState );

    const results = ( global.MessageChannel as jest.Mock ).mock.results;
    const port = ( results[ results.length - 1 ] as { value: { port1: {
      postMessage: jest.Mock;
      onmessage: ( ( event: MessageEvent ) => void ) | null;
    } } } ).value.port1;

    return { iframePostMessage, port };
  };

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Mock window.addEventListener before creating SDK instance
    addEventListenerSpy = jest.spyOn(global.window, 'addEventListener');
    
    // Mock dependencies
    mockAngieDetector = {
      waitForReady: jest.fn(),
      isReady: jest.fn(),
    };

    mockRegistrationQueue = {
      add: jest.fn(),
      getAll: jest.fn(),
      getPending: jest.fn(),
      processQueue: jest.fn(),
      updateStatus: jest.fn(),
      resetAllToPending: jest.fn(),
      clear: jest.fn(),
    };

    mockClientManager = {
      requestClientCreation: jest.fn(),
    };

    mockBrowserContextTransport = jest.fn().mockImplementation(() => ({}));

    // Mock sidebar, iframe, and postMessage functions
    mockInitAngieSidebar = require('./sidebar').initAngieSidebar as jest.MockedFunction<any>;
    mockOpenIframe = require('./iframe').openIframe as jest.MockedFunction<any>;
    mockOpenIframe.mockResolvedValue(undefined);

    // Mock the constructors
    (require('./angie-detector') as any).AngieDetector.mockImplementation(() => mockAngieDetector);
    (require('./registration-queue') as any).RegistrationQueue.mockImplementation(() => mockRegistrationQueue);
    (require('./client-manager') as any).ClientManager.mockImplementation(() => mockClientManager);
    (require('./browser-context-transport') as any).BrowserContextTransport = mockBrowserContextTransport;

    // Set up mock return values before constructor
    mockAngieDetector.waitForReady.mockResolvedValue({ isReady: false });
    mockAngieDetector.isReady.mockReturnValue(false);
    mockRegistrationQueue.getAll.mockReturnValue([]);
    mockRegistrationQueue.getPending.mockReturnValue([]);
    mockRegistrationQueue.resetAllToPending.mockReturnValue(true);
    mockRegistrationQueue.processQueue.mockResolvedValue(undefined);
    mockClientManager.requestClientCreation.mockResolvedValue({
      success: true,
      clientId: 'client_123',
    });

    sdk = new AngieMcpSdk();
  });

  afterEach(() => {
    // Detach every listener this test registered, otherwise SDK instances keep
    // reacting to events (hashchange in particular) during later tests.
    for ( const [ type, listener ] of addEventListenerSpy.mock.calls as [ string, ( event: Event ) => void ][] ) {
      window.removeEventListener( type, listener );
    }

    jest.restoreAllMocks();
    addEventListenerSpy.mockRestore();
    resetPromptHashListenersForTests();
    resetTriggerChannelsForTests();
    appState.iframe = null;
    appState.iframeUrlObject = null;
  });

  describe('constructor', () => {
    it('should set up message event listeners', () => {
      // Assert
      expect(global.window.addEventListener).toHaveBeenCalledWith('message', expect.any(Function));
    });

    it('should pass instance id getter to AngieDetector', () => {
      const AngieDetectorMock = (require('./angie-detector') as any).AngieDetector;

      expect(AngieDetectorMock).toHaveBeenCalledWith(expect.any(Function));

      const getInstanceId = AngieDetectorMock.mock.calls[0][0];
      expect(getInstanceId()).toBe((sdk as any).instanceId);
    });
  });

  describe('registerServer', () => {
    const mockServerConfig: AngieServerConfig = {
      name: 'test-server',
      version: '1.0.0',
      description: 'Test server',
      server: {} as any, // Mock server instance
      type: AngieServerType.LOCAL,
    };

    it('should register server successfully when Angie is ready', async () => {
      // Arrange
      mockAngieDetector.isReady.mockReturnValue(true);
      mockRegistrationQueue.add.mockReturnValue({
        id: 'reg_123',
        config: mockServerConfig,
        timestamp: Date.now(),
        status: 'pending',
      });

      // Act
      await sdk.registerServer(mockServerConfig);

      // Assert
      expect(mockRegistrationQueue.add).toHaveBeenCalledWith(mockServerConfig);
      expect(mockClientManager.requestClientCreation).toHaveBeenCalled();
      expect(mockRegistrationQueue.updateStatus).toHaveBeenCalledWith('reg_123', 'registered');
    });

    it('should keep the server pending when Angie is signed out', async () => {
      // Arrange
      mockAngieDetector.isReady.mockReturnValue(true);
      mockRegistrationQueue.add.mockReturnValue({
        id: 'reg_123',
        config: mockServerConfig,
        timestamp: Date.now(),
        status: 'pending',
      });
      mockClientManager.requestClientCreation.mockResolvedValue({
        success: true,
        data: { success: false, error: CLIENT_CREATION_UNAUTHENTICATED_ERROR },
      });

      // Act
      await sdk.registerServer(mockServerConfig);

      // Assert
      expect(mockRegistrationQueue.updateStatus).not.toHaveBeenCalled();
    });

    it('should queue server when Angie is not ready', async () => {
      // Arrange
      mockAngieDetector.isReady.mockReturnValue(false);
      mockRegistrationQueue.add.mockReturnValue({
        id: 'reg_123',
        config: mockServerConfig,
        timestamp: Date.now(),
        status: 'pending',
      });

      // Act
      await sdk.registerServer(mockServerConfig);

      // Assert
      expect(mockRegistrationQueue.add).toHaveBeenCalledWith(mockServerConfig);
      expect(mockClientManager.requestClientCreation).not.toHaveBeenCalled();
    });

    it('should throw error when server instance is missing', async () => {
      // Arrange
      const invalidConfig = {
        ...mockServerConfig,
        server: undefined,
      };

      // Act & Assert
      await expect(sdk.registerServer(invalidConfig as any)).rejects.toThrow(
        'Server instance is required'
      );
    });

    it('should handle registration errors', async () => {
      // Arrange
      mockAngieDetector.isReady.mockReturnValue(true);
      mockRegistrationQueue.add.mockReturnValue({
        id: 'reg_123',
        config: mockServerConfig,
        timestamp: Date.now(),
        status: 'pending',
      });
      mockClientManager.requestClientCreation.mockRejectedValue(new Error('Registration failed'));

      // Act & Assert
      await expect(sdk.registerServer(mockServerConfig)).rejects.toThrow('Registration failed');
      expect(mockRegistrationQueue.updateStatus).toHaveBeenCalledWith('reg_123', 'failed', 'Registration failed');
    });
  });

  describe('isAngieReady', () => {
    it('should return Angie ready status', () => {
      // Arrange
      mockAngieDetector.isReady.mockReturnValue(true);

      // Act
      const result = sdk.isAngieReady();

      // Assert
      expect(result).toBe(true);
      expect(mockAngieDetector.isReady).toHaveBeenCalled();
    });
  });

  describe('isReady', () => {
    it('should return initialization status', () => {
      // Act
      const result = sdk.isReady();

      // Assert
      expect(result).toBe(false);
    });
  });

  describe('triggerAngie', () => {
    const latestTriggerPayload = () => {
      const results = ( global.MessageChannel as jest.Mock ).mock.results;
      const created = results[ results.length - 1 ].value as { port1: { postMessage: jest.Mock } };
      return created.port1.postMessage.mock.calls[ 0 ][ 0 ] as {
        payload: {
          prompt?: string;
          contextAttachment?: unknown;
          context?: unknown;
          suggestions?: unknown;
          options?: unknown;
          metadata?: unknown;
        };
      };
    };

    it('should send the trigger on the private port', async () => {
      const { iframePostMessage, port } = attachHostIframe();
      mockAngieDetector.isReady.mockReturnValue(true);
      port.postMessage.mockImplementation( ( message: unknown ) => {
        const requestId = ( message as { payload?: { requestId?: string } } ).payload?.requestId;
        port.onmessage?.( {
          data: {
            type: MessageEventType.SDK_TRIGGER_ANGIE_RESPONSE,
            payload: {
              success: true,
              requestId,
              response: 'Angie triggered successfully',
            },
          },
        } as MessageEvent );
      } );

      const response = await sdk.triggerAngie({ prompt: 'hello' });

      expect( response.success ).toBe( true );
      expect( iframePostMessage ).toHaveBeenCalledWith(
        expect.objectContaining( { type: MessageEventType.SDK_INIT_TRIGGER_ANGIE } ),
        'https://angie.elementor.com',
        expect.any( Array ),
      );
      expect( latestTriggerPayload().payload.prompt ).toBe( 'hello' );
    });

    it('should send context, attachments, suggestions, and options unchanged', async () => {
      const { port } = attachHostIframe();
      mockAngieDetector.isReady.mockReturnValue(true);
      port.postMessage.mockImplementation( ( message: unknown ) => {
        const requestId = ( message as { payload?: { requestId?: string } } ).payload?.requestId;
        port.onmessage?.( {
          data: {
            type: MessageEventType.SDK_TRIGGER_ANGIE_RESPONSE,
            payload: { success: true, requestId },
          },
        } as MessageEvent );
      } );

      const contextAttachment = {
        label: 'Selected error',
        content: 'Checkout failed with error code PAYMENT_DECLINED.',
      };
      const suggestions = { items: [ { label: 'Fix it', value: 'Fix it', autoSend: true } ] };
      const options = { autoSend: true, newChat: true };

      await sdk.triggerAngie( {
        contextAttachment,
        suggestions,
        options,
        context: {
          source: 'checkout-plugin',
          pageUrl: 'https://example.com/checkout',
          pageTitle: 'Checkout',
        },
      } );

      expect( latestTriggerPayload().payload ).toEqual( expect.objectContaining( {
        contextAttachment,
        suggestions,
        options,
        context: {
          source: 'checkout-plugin',
          pageUrl: 'https://example.com/checkout',
          pageTitle: 'Checkout',
        },
      } ) );
    });

    it('should send metadata unchanged on the private port', async () => {
      const { port } = attachHostIframe();
      mockAngieDetector.isReady.mockReturnValue(true);
      port.postMessage.mockImplementation( ( message: unknown ) => {
        const requestId = ( message as { payload?: { requestId?: string } } ).payload?.requestId;
        port.onmessage?.( {
          data: { type: MessageEventType.SDK_TRIGGER_ANGIE_RESPONSE, payload: { success: true, requestId } },
        } as MessageEvent );
      } );

      const metadata = { plan: 'pro', seats: 3, trial: false, variant: null };
      await sdk.triggerAngie( { metadata } );
      await sdk.triggerAngie( { prompt: 'no metadata' } );
      await sdk.triggerAngie( { metadata: {} } );

      const payloads = port.postMessage.mock.calls.map( ( [ message ] ) => ( message as { payload: { metadata?: unknown } } ).payload );
      expect( payloads[ 0 ].metadata ).toEqual( metadata );
      expect( payloads[ 1 ].metadata ).toBeUndefined();
      expect( payloads[ 2 ].metadata ).toEqual( {} );
    });
  });

  describe('waitForReady', () => {
    it('should wait for Angie and initialization', async () => {
      // Arrange
      appState.iframe = document.createElement( 'iframe' );
      mockAngieDetector.waitForReady.mockResolvedValue({ isReady: true });

      // Act
      const promise = sdk.waitForReady();
      
      // Simulate initialization completion
      setTimeout(() => {
        // This would normally be set by handleAngieReady
        (sdk as any).isInitialized = true;
      }, 0);

      await promise;

      // Assert
      expect(mockAngieDetector.waitForReady).toHaveBeenCalled();
    });

    it('should throw error when Angie is not available', async () => {
      // Arrange
      appState.iframe = document.createElement( 'iframe' );
      mockAngieDetector.waitForReady.mockResolvedValue({ isReady: false });

      // Act & Assert
      await expect(sdk.waitForReady()).rejects.toThrow('Angie is not available');
    });
  });

  describe('destroy', () => {
    it('should clear registration queue', () => {
      // Act
      sdk.destroy();

      // Assert
      expect(mockRegistrationQueue.clear).toHaveBeenCalled();
    });
  });

  describe('message handling', () => {
    let messageHandler: (event: MessageEvent<any>) => void;
    let refreshPingHandler: (event: MessageEvent<any>) => void;
    const ANGIE_ORIGIN = 'https://angie.elementor.com';
    const angieWindow = {} as Window;

    const trustAngieIframe = () => {
      jest.spyOn( instanceRegistry, 'getInstanceById' ).mockReturnValue( {
        iframe: { contentWindow: angieWindow } as HTMLIFrameElement,
        iframeUrlObject: new URL( `${ ANGIE_ORIGIN }/angie/embedded` ),
      } as ReturnType<typeof instanceRegistry.getInstanceById> );
    };

    beforeEach(() => {
      // Extract the message handler that was registered
      const calls = addEventListenerSpy.mock.calls;
      const messageCalls = calls.filter((call: any[]) => call[0] === 'message');

      // Find the message event handler from the SDK constructor call
      messageHandler = messageCalls[0]?.[1] as (event: MessageEvent<any>) => void;
      refreshPingHandler = messageCalls[1]?.[1] as (event: MessageEvent<any>) => void;

      // Ensure we have a valid message handler
      if (!messageHandler || !refreshPingHandler) {
        throw new Error('Message handler not found in addEventListener calls');
      }
    });

    it('should handle server init request', () => {
      // Arrange
      const mockPort = {
        postMessage: jest.fn(),
      };

      const mockServer = {
        connect: jest.fn(),
      };

      const mockRegistration: ServerRegistration = {
        id: 'server_123',
        config: {
          name: 'test-server',
          version: '1.0.0',
          description: 'Test server',
          server: mockServer as any,
        },
        timestamp: Date.now(),
        status: 'registered',
      };

      mockRegistrationQueue.getAll.mockReturnValue([mockRegistration]);
      trustAngieIframe();

      // Act
      const event = {
        origin: ANGIE_ORIGIN,
        source: angieWindow,
        data: {
          type: 'sdk-request-init-server',
          payload: {
            clientId: 'client_123',
            serverId: 'server_123',
            instanceId: (sdk as any).instanceId,
          },
        },
        ports: [mockPort],
      } as unknown as MessageEvent<any>;

      messageHandler(event);

      // Assert
      expect(mockBrowserContextTransport).toHaveBeenCalledWith(mockPort);
      expect(mockServer.connect).toHaveBeenCalled();
    });

    it('should handle server init request with non-existent server', () => {
      // Arrange
      mockRegistrationQueue.getAll.mockReturnValue([]);
      trustAngieIframe();

      // Act
      const event = {
        origin: ANGIE_ORIGIN,
        source: angieWindow,
        data: {
          type: 'sdk-request-init-server',
          payload: {
            clientId: 'client_123',
            serverId: 'non_existent_server',
            instanceId: (sdk as any).instanceId,
          },
        },
        ports: [],
      } as unknown as MessageEvent<any>;

      messageHandler(event);

      // Assert
      expect(mockBrowserContextTransport).not.toHaveBeenCalled();
    });

    it('should handle server init request with server connection error', () => {
      // Arrange
      const mockPort = {
        postMessage: jest.fn(),
      };

      const mockServer = {
        connect: jest.fn().mockImplementation(() => {
          throw new Error('Connection failed');
        }),
      };

      const mockRegistration: ServerRegistration = {
        id: 'server_123',
        config: {
          name: 'test-server',
          version: '1.0.0',
          description: 'Test server',
          server: mockServer as any,
        },
        timestamp: Date.now(),
        status: 'registered',
      };

      mockRegistrationQueue.getAll.mockReturnValue([mockRegistration]);
      trustAngieIframe();

      // Act
      const event = {
        origin: ANGIE_ORIGIN,
        source: angieWindow,
        data: {
          type: 'sdk-request-init-server',
          payload: {
            clientId: 'client_123',
            serverId: 'server_123',
            instanceId: (sdk as any).instanceId,
          },
        },
        ports: [mockPort],
      } as unknown as MessageEvent<any>;

      messageHandler(event);

      // Assert
      expect(mockBrowserContextTransport).toHaveBeenCalledWith(mockPort);
      expect(mockServer.connect).toHaveBeenCalled();
    });

    describe('server init request sender checks', () => {
      let mockServer: { connect: jest.Mock };

      const initEvent = ( overrides: Record<string, unknown> = {}, payload: Record<string, unknown> = {} ) => ( {
        origin: ANGIE_ORIGIN,
        source: angieWindow,
        data: {
          type: 'sdk-request-init-server',
          payload: { clientId: 'client_123', serverId: 'server_123', instanceId: ( sdk as any ).instanceId, ...payload },
        },
        ports: [ { postMessage: jest.fn() } ],
        ...overrides,
      } as unknown as MessageEvent<any> );

      beforeEach(() => {
        mockServer = { connect: jest.fn() };
        mockRegistrationQueue.getAll.mockReturnValue( [ {
          id: 'server_123',
          config: { name: 'test-server', version: '1.0.0', description: 'Test server', server: mockServer as any },
          timestamp: Date.now(),
          status: 'registered',
        } ] );
      });

      it('should connect the server for a request from the Angie iframe', () => {
        trustAngieIframe();

        messageHandler( initEvent() );

        expect(mockServer.connect).toHaveBeenCalled();
      });

      it('should ignore a request from the Angie origin from a different window', () => {
        trustAngieIframe();

        messageHandler( initEvent( { source: {} as Window } ) );

        expect(mockServer.connect).not.toHaveBeenCalled();
      });

      it('should ignore a request from the Angie window with a wrong origin', () => {
        trustAngieIframe();

        messageHandler( initEvent( { origin: 'https://other.example' } ) );

        expect(mockServer.connect).not.toHaveBeenCalled();
      });

      it('should ignore a request with no source window', () => {
        trustAngieIframe();

        messageHandler( initEvent( { source: null } ) );

        expect(mockServer.connect).not.toHaveBeenCalled();
      });

      it('should ignore a request that omits instanceId', () => {
        trustAngieIframe();

        messageHandler( initEvent( {}, { instanceId: undefined } ) );

        expect(mockServer.connect).not.toHaveBeenCalled();
      });

      it('should ignore a request when no Angie iframe is known', () => {
        messageHandler( initEvent() );

        expect(mockServer.connect).not.toHaveBeenCalled();
      });

      it('should accept the page Angie iframe when another SDK copy owns it', () => {
        const iframe = document.createElement( 'iframe' );
        iframe.src = `${ ANGIE_ORIGIN }/angie/wp-admin`;
        document.body.appendChild( iframe );

        messageHandler( initEvent( { source: iframe.contentWindow } ) );
        messageHandler( initEvent( { source: iframe.contentWindow, origin: 'https://other.example' } ) );

        iframe.remove();
        expect(mockServer.connect).toHaveBeenCalledTimes( 1 );
      });
    });

    it('should ignore non-server-init messages', () => {
      // Act
      const event = {
        data: {
          type: 'other-message-type',
          payload: {},
        },
        ports: [],
      } as unknown as MessageEvent<any>;

      messageHandler(event);

      // Assert
      expect(mockBrowserContextTransport).not.toHaveBeenCalled();
    });

    it('should not reset queue on refresh ping for a different instance', () => {
      trustAngieIframe();
      const event = {
        origin: ANGIE_ORIGIN,
        source: angieWindow,
        data: {
          type: 'sdk-angie-refresh-ping',
          payload: {
            instanceId: 'other-instance-id',
          },
        },
      } as unknown as MessageEvent<any>;

      refreshPingHandler(event);

      expect(mockRegistrationQueue.resetAllToPending).not.toHaveBeenCalled();
    });

    it('should reset queue on refresh ping for its own instanceId', () => {
      trustAngieIframe();
      const event = {
        origin: ANGIE_ORIGIN,
        source: angieWindow,
        data: {
          type: 'sdk-angie-refresh-ping',
          payload: {
            instanceId: (sdk as any).instanceId,
          },
        },
      } as unknown as MessageEvent<any>;

      refreshPingHandler(event);

      expect(mockRegistrationQueue.resetAllToPending).toHaveBeenCalled();
    });

    it('should ignore a refresh ping sent by another instance iframe', () => {
      const ownWindow = {} as Window;
      const siblingWindow = {} as Window;
      jest.spyOn( instanceRegistry, 'getInstanceById' ).mockReturnValue( {
        iframe: { contentWindow: ownWindow } as HTMLIFrameElement,
        iframeUrlObject: new URL( 'https://angie.elementor.com/angie/embedded' ),
      } as ReturnType<typeof instanceRegistry.getInstanceById> );

      refreshPingHandler( {
        origin: 'https://angie.elementor.com',
        source: siblingWindow,
        data: { type: 'sdk-angie-refresh-ping', payload: { timestamp: 1 } },
      } as unknown as MessageEvent<any> );

      expect(mockRegistrationQueue.resetAllToPending).not.toHaveBeenCalled();
    });

    it('should accept an id-less refresh ping sent by its own iframe', () => {
      const ownWindow = {} as Window;
      jest.spyOn( instanceRegistry, 'getInstanceById' ).mockReturnValue( {
        iframe: { contentWindow: ownWindow } as HTMLIFrameElement,
        iframeUrlObject: new URL( 'https://angie.elementor.com/angie/embedded' ),
      } as ReturnType<typeof instanceRegistry.getInstanceById> );

      refreshPingHandler( {
        origin: 'https://angie.elementor.com',
        source: ownWindow,
        data: { type: 'sdk-angie-refresh-ping', payload: { timestamp: 1 } },
      } as unknown as MessageEvent<any> );

      expect(mockRegistrationQueue.resetAllToPending).toHaveBeenCalled();
    });

    it('should ignore an unverifiable id-less refresh ping while siblings are registered', () => {
      jest.spyOn( instanceRegistry, 'getInstanceCount' ).mockReturnValue( 2 );
      jest.spyOn( instanceRegistry, 'getInstanceById' ).mockReturnValue( {
        iframe: null,
        iframeUrlObject: new URL( 'https://angie.elementor.com/angie/embedded' ),
      } as ReturnType<typeof instanceRegistry.getInstanceById> );

      refreshPingHandler( {
        origin: 'https://angie.elementor.com',
        data: { type: 'sdk-angie-refresh-ping', payload: { timestamp: 1 } },
      } as unknown as MessageEvent<any> );

      expect(mockRegistrationQueue.resetAllToPending).not.toHaveBeenCalled();
    });

    it('should still accept an id-less refresh ping from the page Angie iframe as the only instance', () => {
      jest.spyOn( instanceRegistry, 'getInstanceCount' ).mockReturnValue( 1 );
      jest.spyOn( instanceRegistry, 'getInstanceById' ).mockReturnValue( {
        iframe: null,
        iframeUrlObject: new URL( 'https://angie.elementor.com/angie/embedded' ),
      } as ReturnType<typeof instanceRegistry.getInstanceById> );
      const iframe = document.createElement( 'iframe' );
      iframe.src = 'https://angie.elementor.com/angie/embedded';
      document.body.appendChild( iframe );

      refreshPingHandler( {
        origin: 'https://angie.elementor.com',
        source: iframe.contentWindow,
        data: { type: 'sdk-angie-refresh-ping', payload: { timestamp: 1 } },
      } as unknown as MessageEvent<any> );

      iframe.remove();
      expect(mockRegistrationQueue.resetAllToPending).toHaveBeenCalled();
    });

    it('should ignore an unverifiable id-less refresh ping with no Angie iframe on the page', () => {
      jest.spyOn( instanceRegistry, 'getInstanceCount' ).mockReturnValue( 1 );
      jest.spyOn( instanceRegistry, 'getInstanceById' ).mockReturnValue( {
        iframe: null,
        iframeUrlObject: new URL( 'https://angie.elementor.com/angie/embedded' ),
      } as ReturnType<typeof instanceRegistry.getInstanceById> );

      refreshPingHandler( {
        origin: 'https://angie.elementor.com',
        data: { type: 'sdk-angie-refresh-ping', payload: { timestamp: 1 } },
      } as unknown as MessageEvent<any> );

      expect(mockRegistrationQueue.resetAllToPending).not.toHaveBeenCalled();
    });

    it('should ignore a refresh ping from the right origin but a different window', () => {
      trustAngieIframe();

      refreshPingHandler( {
        origin: ANGIE_ORIGIN,
        source: {} as Window,
        data: { type: 'sdk-angie-refresh-ping', payload: { instanceId: ( sdk as any ).instanceId } },
      } as unknown as MessageEvent<any> );

      expect(mockRegistrationQueue.resetAllToPending).not.toHaveBeenCalled();
    });

    it('should ignore a refresh ping from the Angie window but a wrong origin', () => {
      trustAngieIframe();

      refreshPingHandler( {
        origin: 'https://other.example',
        source: angieWindow,
        data: { type: 'sdk-angie-refresh-ping', payload: { instanceId: ( sdk as any ).instanceId } },
      } as unknown as MessageEvent<any> );

      expect(mockRegistrationQueue.resetAllToPending).not.toHaveBeenCalled();
    });

    it('should ignore refresh ping from host origin when iframe origin is known', () => {
      jest.spyOn( instanceRegistry, 'getInstanceById' ).mockReturnValue( {
        iframeUrlObject: new URL( 'https://angie.elementor.com/angie/embedded' ),
      } as ReturnType<typeof instanceRegistry.getInstanceById> );

      const event = {
        origin: window.location.origin,
        data: {
          type: 'sdk-angie-refresh-ping',
          payload: {
            instanceId: ( sdk as any ).instanceId,
          },
        },
      } as unknown as MessageEvent<any>;

      refreshPingHandler(event);

      expect(mockRegistrationQueue.resetAllToPending).not.toHaveBeenCalled();
    });

    it('should accept refresh ping from iframe origin', () => {
      trustAngieIframe();

      const event = {
        origin: 'https://angie.elementor.com',
        source: angieWindow,
        data: {
          type: 'sdk-angie-refresh-ping',
          payload: {
            instanceId: ( sdk as any ).instanceId,
          },
        },
      } as unknown as MessageEvent<any>;

      refreshPingHandler(event);

      expect(mockRegistrationQueue.resetAllToPending).toHaveBeenCalled();
    });
  });

  describe('migrateInstructionsCompat (backward compatibility)', () => {
    it('should migrate instructions from serverInfo to _instructions when _instructions is absent', () => {
      const mockServer = {
        _serverInfo: { instructions: 'do the thing' },
      };

      (sdk as any).migrateInstructionsCompat(mockServer);

      expect(mockServer).toHaveProperty('_instructions', 'do the thing');
    });

    it('should NOT overwrite _instructions when it already exists', () => {
      const mockServer = {
        _serverInfo: { instructions: 'new instructions' },
        _instructions: 'original instructions',
      };

      (sdk as any).migrateInstructionsCompat(mockServer);

      expect((mockServer as any)._instructions).toBe('original instructions');
    });

    it('should do nothing when serverInfo has no instructions', () => {
      const mockServer: any = {
        _serverInfo: {},
      };

      (sdk as any).migrateInstructionsCompat(mockServer);

      expect(mockServer._instructions).toBeUndefined();
    });

    it('should do nothing when _serverInfo is absent', () => {
      const mockServer: any = {};

      (sdk as any).migrateInstructionsCompat(mockServer);

      expect(mockServer._instructions).toBeUndefined();
    });

    it('should operate on the nested server.server when present', () => {
      const innerServer: any = {
        _serverInfo: { instructions: 'nested instructions' },
      };
      const mockServer = {
        server: innerServer,
      };

      (sdk as any).migrateInstructionsCompat(mockServer);

      expect(innerServer._instructions).toBe('nested instructions');
    });

    it('should not throw when an unexpected error occurs (best-effort)', () => {
      const brokenServer = Object.create(null);
      Object.defineProperty(brokenServer, '_serverInfo', {
        get() { throw new Error('Unexpected access error'); },
      });

      expect(() => (sdk as any).migrateInstructionsCompat(brokenServer)).not.toThrow();
    });
  });

  describe('loadSidebar', () => {
    it('should call initAngieSidebar and openIframe with default options', async () => {
      // Act
      await sdk.loadSidebar();

      // Assert
      expect(mockInitAngieSidebar).toHaveBeenCalledTimes(1);
      expect(mockInitAngieSidebar).toHaveBeenCalledWith({
        skipDefaultCss: false,
      });
      expect(mockOpenIframe).toHaveBeenCalledTimes(1);
      expect(mockOpenIframe).toHaveBeenCalledWith({
        origin: 'https://angie.elementor.com',
        uiTheme: 'light',
        isRTL: false,
        containerId: 'angie-sidebar-container',
        skipDefaultCss: false,
        path: 'angie/wp-admin',
      });
    });

    it('should call initAngieSidebar and openIframe with custom options', async () => {
      // Arrange
      const customOptions = {
        origin: 'https://custom-origin.example.com',
        uiTheme: 'dark',
        isRTL: true,
        containerId: 'my-custom-container',
        skipDefaultCss: true,
      };

      // Act
      await sdk.loadSidebar(customOptions);

      // Assert
      expect(mockInitAngieSidebar).toHaveBeenCalledTimes(1);
      expect(mockInitAngieSidebar).toHaveBeenCalledWith({
        skipDefaultCss: true,
      });
      expect(mockOpenIframe).toHaveBeenCalledTimes(1);
      expect(mockOpenIframe).toHaveBeenCalledWith({
        origin: 'https://custom-origin.example.com',
        uiTheme: 'dark',
        isRTL: true,
        containerId: 'my-custom-container',
        skipDefaultCss: true,
        path: 'angie/wp-admin',
      });
    });

    it('should send widget config via postMessage when provided', async () => {
      // Arrange
      const iframePostMessage = jest.fn();
      mockOpenIframe.mockResolvedValue({
        iframe: { contentWindow: { postMessage: iframePostMessage } },
        iframeOrigin: 'https://angie.elementor.com',
      });
      const widgetConfig = {
        title: 'Custom Title',
        subtitle: 'Custom Subtitle',
        promptLibrary: { enabled: false },
        fileUpload: { enabled: false },
        feedback: { enabled: false },
        featuredMcpServer: 'wp-search',
        suggestions: { items: [{ label: 'Search', value: 'search for' }] },
      };

      // Act
      await sdk.loadSidebar({ widgetConfig });

      // Assert
      expect(iframePostMessage).toHaveBeenCalledWith(
        { type: 'sdk-widget-config', payload: widgetConfig },
        'https://angie.elementor.com',
      );
    });

    it('should send widget config with generationTypes via postMessage', async () => {
      const iframePostMessage = jest.fn();
      mockOpenIframe.mockResolvedValue({
        iframe: { contentWindow: { postMessage: iframePostMessage } },
        iframeOrigin: 'https://angie.elementor.com',
      });
      const widgetConfig = {
        generationTypes: { artifacts: { enabled: true } },
      };

      await sdk.loadSidebar({ widgetConfig });

      expect(iframePostMessage).toHaveBeenCalledWith(
        { type: 'sdk-widget-config', payload: widgetConfig },
        'https://angie.elementor.com',
      );
    });

    it('should send widget config with modeSwitcher and closeButton via postMessage', async () => {
      // Arrange
      const iframePostMessage = jest.fn();
      mockOpenIframe.mockResolvedValue({
        iframe: { contentWindow: { postMessage: iframePostMessage } },
        iframeOrigin: 'https://angie.elementor.com',
      });
      const widgetConfig = {
        title: 'Custom Title',
        modeSwitcher: { enabled: true, default: 'plan' as const },
        closeButton: 'collapse' as const,
      };

      // Act
      await sdk.loadSidebar({ widgetConfig });

      // Assert
      expect(iframePostMessage).toHaveBeenCalledWith(
        { type: 'sdk-widget-config', payload: widgetConfig },
        'https://angie.elementor.com',
      );
    });

    it('should not send widget config when not provided', async () => {
      // Arrange
      const iframePostMessage = jest.fn();
      mockOpenIframe.mockResolvedValue({
        iframe: { contentWindow: { postMessage: iframePostMessage } },
        iframeOrigin: 'https://angie.elementor.com',
      });

      // Act
      await sdk.loadSidebar();

      // Assert
      expect(iframePostMessage).not.toHaveBeenCalled();
    });
  });

  describe('loadSidebarV2', () => {
    it('should delegate to bootSidebar', async () => {
      const mockBootSidebar = require('./load-sidebar-v2/boot-sidebar').bootSidebar as jest.MockedFunction<any>;
      const options = {
        host: {
          appId: 'editor-lite',
        },
      };

      await sdk.loadSidebarV2( options );

      expect( mockBootSidebar ).toHaveBeenCalledTimes( 1 );
      expect( mockBootSidebar ).toHaveBeenCalledWith( {
        ...options,
        sdkInstanceId: expect.any( String ),
      } );
    });

    it('should adopt host.instanceId so routing matches the booted instance', async () => {
      const mockBootSidebar = require('./load-sidebar-v2/boot-sidebar').bootSidebar as jest.MockedFunction<any>;
      const options = {
        host: {
          appId: 'editor-lite',
          instanceId: 'stable-id',
        },
      };
      mockAngieDetector.isReady.mockReturnValue(true);

      await sdk.loadSidebarV2( options );

      expect( mockBootSidebar ).toHaveBeenCalledWith( {
        ...options,
        sdkInstanceId: 'stable-id',
      } );

      const { port } = attachHostIframe( 'stable-id' );
      const promise = sdk.triggerAngie( { prompt: 'hi', context: {}, options: { timeout: 50 } } );
      const call = port.postMessage.mock.calls.find(
        ( item: unknown[] ) => ( item[ 0 ] as { type?: string } )?.type === 'sdk-trigger-angie',
      ) as [ { payload: { instanceId?: string } } ] | undefined;

      expect( call?.[ 0 ].payload.instanceId ).toBe( 'stable-id' );
      await expect( promise ).rejects.toThrow( 'timed out' );
    });
  });

  describe('parseHashParams', () => {
    it('should parse prompt from hash', () => {
      const params = (sdk as any).parseHashParams('#angie-prompt=Hello%20world');
      expect(params.get('angie-prompt')).toBe('Hello world');
    });

    it('should parse prompt with new-chat', () => {
      const params = (sdk as any).parseHashParams('#angie-prompt=Fix%20error&angie-new-chat=true');
      expect(params.get('angie-prompt')).toBe('Fix error');
      expect(params.get('angie-new-chat')).toBe('true');
    });

    it('should return null for missing params', () => {
      const params = (sdk as any).parseHashParams('#angie-prompt=Hello');
      expect(params.get('angie-new-chat')).toBeNull();
    });

    it('should handle hash without # prefix', () => {
      const params = (sdk as any).parseHashParams('angie-prompt=Test');
      expect(params.get('angie-prompt')).toBe('Test');
    });
  });

  describe('handlePromptHash', () => {
    let triggerPort: {
      postMessage: jest.Mock;
      onmessage: ( ( event: MessageEvent ) => void ) | null;
    };

    beforeEach(() => {
      triggerPort = attachHostIframe().port;
      triggerPort.postMessage.mockImplementation((message: any) => {
        if ( message?.type === 'sdk-trigger-angie' ) {
          triggerPort.onmessage?.( {
            data: {
              type: 'sdk-trigger-angie-response',
              payload: {
                success: true,
                requestId: message.payload.requestId,
                response: 'Triggered',
              },
            },
          } as MessageEvent );
        }
      });
      mockAngieDetector.isReady.mockReturnValue(true);
      mockAngieDetector.waitForReady.mockResolvedValue({ isReady: true });
      (sdk as any).isInitialized = true;
    });

    afterEach(() => {
      window.location.hash = '';
    });

    it('should do nothing when hash has no angie-prompt', async () => {
      window.location.hash = '#other-param=value';

      await (sdk as any).handlePromptHash();

      expect(triggerPort.postMessage).not.toHaveBeenCalled();
    });

    it('should do nothing for empty prompt', async () => {
      window.location.hash = '#angie-prompt=';

      await (sdk as any).handlePromptHash();

      expect(triggerPort.postMessage).not.toHaveBeenCalled();
    });

    it('should trigger with newChat=true when param is set', async () => {
      window.location.hash = '#angie-prompt=Fix%20error&angie-new-chat=true';

      await (sdk as any).handlePromptHash();

      expect(triggerPort.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'sdk-trigger-angie',
          payload: expect.objectContaining({
            prompt: 'Fix error',
            options: expect.objectContaining({
              newChat: true,
            }),
          }),
        })
      );
    });

    it('should default newChat to false when not in hash', async () => {
      window.location.hash = '#angie-prompt=Just%20a%20prompt';

      await (sdk as any).handlePromptHash();

      expect(triggerPort.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'sdk-trigger-angie',
          payload: expect.objectContaining({
            prompt: 'Just a prompt',
            options: expect.objectContaining({
              newChat: false,
            }),
          }),
        })
      );
    });

    it('should trigger from the hash after loadSidebarV2', async () => {
      window.location.hash = '#angie-prompt=Fix%20error';

      await sdk.loadSidebarV2( { host: { appId: 'editor-lite' } } );
      await new Promise( ( resolve ) => setTimeout( resolve, 0 ) );

      expect(triggerPort.postMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'sdk-trigger-angie',
          payload: expect.objectContaining({ prompt: 'Fix error' }),
        })
      );
    });

    it('should clear hash after successful trigger', async () => {
      window.location.hash = '#angie-prompt=Test&angie-new-chat=true';

      await (sdk as any).handlePromptHash();

      expect(window.location.hash).toBe('');
    });

    it('should attach only one hashchange listener when loadSidebarV2 is called twice', async () => {
      const options = { host: { appId: 'editor-lite', instanceId: 'stable-id' } };

      await sdk.loadSidebarV2( options );
      await sdk.loadSidebarV2( options );

      const hashListeners = ( addEventListenerSpy.mock.calls as [ string, ( event: Event ) => void ][] ).filter(
        ( [ type ] ) => type === 'hashchange',
      );

      expect( hashListeners ).toHaveLength( 1 );
    });

    it('should trigger from only the first SDK when two instances share an unaddressed hash', async () => {
      const sdk2 = new AngieMcpSdk();
      ( sdk as any ).isInitialized = true;
      ( sdk2 as any ).isInitialized = true;

      await sdk.loadSidebarV2( { host: { appId: 'app-a', instanceId: 'first' } } );
      await sdk2.loadSidebarV2( { host: { appId: 'app-b', instanceId: 'second' } } );
      triggerPort.postMessage.mockClear();

      window.location.hash = '#angie-prompt=Shared%20prompt';
      window.dispatchEvent( new HashChangeEvent( 'hashchange' ) );
      await new Promise( ( resolve ) => setTimeout( resolve, 0 ) );

      const triggerCalls = ( triggerPort.postMessage.mock.calls as [ { type?: string; payload?: { instanceId?: string } } ][] ).filter(
        ( [ message ] ) => message?.type === 'sdk-trigger-angie',
      );

      expect( triggerCalls ).toHaveLength( 1 );
      expect( triggerCalls[ 0 ][ 0 ].payload?.instanceId ).toBe( 'first' );
    });

    it('should trigger only the SDK named in angie-instance', async () => {
      const sdk2 = new AngieMcpSdk();
      ( sdk as any ).isInitialized = true;
      ( sdk2 as any ).isInitialized = true;

      await sdk.loadSidebarV2( { host: { appId: 'app-a', instanceId: 'first' } } );
      await sdk2.loadSidebarV2( { host: { appId: 'app-b', instanceId: 'second' } } );
      triggerPort.postMessage.mockClear();

      window.location.hash = '#angie-prompt=Targeted%20prompt&angie-instance=second';
      window.dispatchEvent( new HashChangeEvent( 'hashchange' ) );
      await new Promise( ( resolve ) => setTimeout( resolve, 0 ) );

      const triggerCalls = ( triggerPort.postMessage.mock.calls as [ { type?: string; payload?: { instanceId?: string } } ][] ).filter(
        ( [ message ] ) => message?.type === 'sdk-trigger-angie',
      );

      expect( triggerCalls ).toHaveLength( 1 );
      expect( triggerCalls[ 0 ][ 0 ].payload?.instanceId ).toBe( 'second' );
    });
  });
});