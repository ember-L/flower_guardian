import { getToken as getAuthToken } from './auth';
import { API_BASE_URL } from './config';

export interface WSCallbacks {
  onPush?: (data: any) => void;
  onChatMessage?: (message: any) => void;
  onConnected?: () => void;
  onDisconnected?: () => void;
  onError?: (error: Event) => void;
}

interface WSMessage {
  type?: string;
  action?: string;
  data?: any;
  content?: string;
  seq?: number;
  timestamp?: string;
  [key: string]: any;
}

class WebSocketService {
  private ws: WebSocket | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private baseReconnectDelay = 1000;
  private heartbeatInterval = 30000;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private callbacks: WSCallbacks = {};
  private isManualClose = false;
  private isConnected = false;

  private pushWs: WebSocket | null = null;
  private pushConnection: Promise<boolean> | null = null;
  private pushAbort: AbortController | null = null;
  private pushReconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pushReconnectAttempts = 0;
  private pushHeartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private pushCallbacks: WSCallbacks = {};

  connect = async (callbacks?: WSCallbacks): Promise<boolean> => {
    this.callbacks = callbacks || {};
    this.isManualClose = false;

    const token = await getAuthToken();
    if (!token) {
      return false;
    }

    return new Promise((resolve) => {
      try {
        const wsUrl = `${API_BASE_URL.replace('http', 'ws')}/ws/ai/chat?token=${token}`;

        this.ws = new WebSocket(wsUrl);

        this.ws.onopen = () => {
          this.isConnected = true;
          this.reconnectAttempts = 0;
          this.startHeartbeat();
          this.callbacks.onConnected?.();
          resolve(true);
        };

        this.ws.onmessage = (event) => {
          try {
            const message: WSMessage = JSON.parse(event.data);

            // 心跳响应
            if (message.type === 'heartbeat' && message.action === 'pong') {
              // 收到 pong，连接正常
            } else if (message.type === 'connected') {
              // 连接成功
            } else {
              this.handleMessage(message);
            }
          } catch (e) {
          }
        };

        this.ws.onerror = (error) => {
          console.error('[WS/Chat] Error:', error);
          this.callbacks.onError?.(error);
        };

        this.ws.onclose = () => {
          this.isConnected = false;
          this.stopHeartbeat();
          this.callbacks.onDisconnected?.();
          this.scheduleReconnect();
        };
      } catch (e) {
        console.error('[WS/Chat] Connection failed:', e);
        resolve(false);
      }
    });
  };

  private startHeartbeat = () => {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.send({ type: 'heartbeat', action: 'ping' });
      }
    }, this.heartbeatInterval);
  };

  private stopHeartbeat = () => {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  };

  private scheduleReconnect = () => {
    if (this.isManualClose || this.reconnectAttempts >= this.maxReconnectAttempts) {
      return;
    }

    const delay = this.baseReconnectDelay * Math.pow(2, this.reconnectAttempts);

    this.reconnectTimer = setTimeout(() => {
      this.reconnectAttempts++;
      this.connect(this.callbacks);
    }, delay);
  };

  send = (data: any): boolean => {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data));
      return true;
    }
    return false;
  };

  sendChatMessage = (content: string, context?: any): boolean => {
    const message: any = { content };
    if (context) {
      message.context = context;
    }
    return this.send(message);
  };

  private handleMessage = (message: WSMessage) => {
    if (message.action === 'push') {
      this.callbacks.onPush?.(message.data);
    } else {
      this.callbacks.onChatMessage?.(message);
    }
  };

  disconnectChat = () => {
    this.isManualClose = true;
    this.stopHeartbeat();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.isConnected = false;
  };

  disconnect = () => this.disconnectChat();

  // Push notification WebSocket
  connectPush = (callbacks?: WSCallbacks): Promise<boolean> => {
    if (callbacks) this.pushCallbacks = callbacks;
    if (this.pushConnection) return this.pushConnection;
    if (this.isPushConnected()) return Promise.resolve(true);

    if (this.pushReconnectTimer !== null) {
      clearTimeout(this.pushReconnectTimer);
      this.pushReconnectTimer = null;
    }
    const controller = new AbortController();
    this.pushAbort = controller;
    const connection = this.openPushSocket(controller.signal).finally(() => {
      if (this.pushConnection === connection) this.pushConnection = null;
    });
    this.pushConnection = connection;
    return connection;
  };

  private openPushSocket = async (signal: AbortSignal): Promise<boolean> => {
    const token = await getAuthToken();
    if (!token || signal.aborted) return false;

    try {
      const url = `${API_BASE_URL.replace('http', 'ws')}/ws/push?token=${encodeURIComponent(token)}`;
      const socket = new WebSocket(url);
      this.pushWs = socket;
      return await new Promise((resolve) => {
        const timeout = setTimeout(() => {
          resolve(false);
          socket.close();
        }, 10000);
        signal.addEventListener('abort', () => {
          clearTimeout(timeout);
          resolve(false);
        }, { once: true });

        socket.onopen = () => {
          if (this.pushWs !== socket) return;
          clearTimeout(timeout);
          this.pushReconnectAttempts = 0;
          this.startPushHeartbeat();
          this.pushCallbacks.onConnected?.();
          resolve(true);
        };
        socket.onmessage = (event) => {
          if (this.pushWs !== socket) return;
          try {
            this.handlePushMessage(JSON.parse(event.data));
          } catch {}
        };
        socket.onclose = (event) => {
          clearTimeout(timeout);
          resolve(false);
          if (this.pushWs !== socket) return;
          this.pushWs = null;
          this.stopPushHeartbeat();
          if (event.code === 403 || event.code === 4001) return;
          this.pushCallbacks.onDisconnected?.();
          this.schedulePushReconnect();
        };
      });
    } catch {
      return false;
    }
  };

  private startPushHeartbeat = () => {
    this.stopPushHeartbeat();
    this.pushHeartbeatTimer = setInterval(() => {
      if (this.pushWs?.readyState === WebSocket.OPEN) {
        this.sendPush({ type: 'heartbeat', action: 'ping' });
      }
    }, this.heartbeatInterval);
  };

  private stopPushHeartbeat = () => {
    if (this.pushHeartbeatTimer) {
      clearInterval(this.pushHeartbeatTimer);
      this.pushHeartbeatTimer = null;
    }
  };

  private schedulePushReconnect = () => {
    if (this.pushReconnectAttempts >= this.maxReconnectAttempts) return;

    const delay = this.baseReconnectDelay * Math.pow(2, this.pushReconnectAttempts);
    this.pushReconnectTimer = setTimeout(() => {
      this.pushReconnectTimer = null;
      this.pushReconnectAttempts++;
      void this.connectPush();
    }, delay);
  };

  sendPush = (data: any): boolean => {
    if (this.pushWs?.readyState === WebSocket.OPEN) {
      this.pushWs.send(JSON.stringify(data));
      return true;
    }
    return false;
  };

  private handlePushMessage = (message: WSMessage) => {
    if (message.type === 'push') {
      this.pushCallbacks.onPush?.(message.data);
    }
  };

  disconnectPush = () => {
    if (this.pushReconnectTimer !== null) {
      clearTimeout(this.pushReconnectTimer);
      this.pushReconnectTimer = null;
    }
    this.pushReconnectAttempts = 0;
    this.pushAbort?.abort();
    this.pushAbort = null;
    this.pushConnection = null;
    this.stopPushHeartbeat();
    const socket = this.pushWs;
    this.pushWs = null;
    socket?.close();
  };

  isPushConnected = () => {
    return this.pushWs?.readyState === WebSocket.OPEN;
  };

  isChatConnected = () => {
    return this.ws?.readyState === WebSocket.OPEN;
  };
}

export const webSocketService = new WebSocketService();
