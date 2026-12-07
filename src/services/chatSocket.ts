import {getMemoryUserToken} from './api';
import {PrivateMessageItem} from '../types/ficg';

export type ChatSocketEvent =
  | {type: 'ws:connected'; userId: string}
  | {type: 'chat:message'; message: PrivateMessageItem}
  | {
      type: 'chat:status';
      peerId: string;
      status: 'delivered' | 'read';
      messageIds?: string[];
      timestamp?: string;
    }
  | {type: 'chat:typing'; fromUserId: string; isTyping: boolean}
  | {type: 'presence:update'; userId: string; online: boolean}
  | {type: 'friend:request'; requestId: string; fromUser: Record<string, unknown>}
  | {type: 'friend:accepted'; peerId: string; requestId: string}
  | {type: 'friend:removed'; peerId: string}
  | {type: 'notification:new'; notification: Record<string, unknown>}
  | {type: 'live:joined'; roomId: string; viewersCount?: number}
  | {
      type: 'live:message';
      roomId: string;
      message: {
        id: string;
        room_id: string;
        sender_id: string;
        username?: string;
        display_name?: string;
        content: string;
        created_at: string;
      };
    }
  | {type: 'live:error'; error: string}
  | {type: 'chat:error'; error: string; errorCode?: string; clientTempId?: string};

type SocketListener = (event: ChatSocketEvent) => void;

class FicgChatSocket {
  private ws: WebSocket | null = null;
  private listeners = new Set<SocketListener>();
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private shouldConnect = false;
  private connectedUserId: string | null = null;

  subscribe(listener: SocketListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(event: ChatSocketEvent) {
    for (const fn of this.listeners) {
      try {
        fn(event);
      } catch {
        // Ignore subscriber error
      }
    }
  }

  connect(userId: string) {
    if (typeof window === 'undefined') return;
    if (this.ws && this.connectedUserId === userId && this.ws.readyState <= WebSocket.OPEN) {
      return;
    }
    this.disconnect();
    this.shouldConnect = true;
    this.connectedUserId = userId;
    this.openSocket();
  }

  disconnect() {
    this.shouldConnect = false;
    this.connectedUserId = null;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close error
      }
      this.ws = null;
    }
  }

  private openSocket() {
    if (!this.shouldConnect || !this.connectedUserId) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const token = getMemoryUserToken();
    const url = `${protocol}//${window.location.host}/ws/chat`;

    try {
      const socket = new WebSocket(url);
      this.ws = socket;

      socket.onopen = () => {
        if (token) {
          socket.send(JSON.stringify({type: 'auth', token}));
        }
        if (this.heartbeatTimer !== null) {
          window.clearInterval(this.heartbeatTimer);
        }
        this.heartbeatTimer = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({type: 'ping'}));
          }
        }, 25000);
      };

      socket.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as ChatSocketEvent;
          if (parsed && typeof parsed.type === 'string') {
            this.emit(parsed);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      socket.onclose = () => {
        if (this.heartbeatTimer !== null) {
          window.clearInterval(this.heartbeatTimer);
          this.heartbeatTimer = null;
        }
        this.ws = null;
        if (this.shouldConnect && this.connectedUserId) {
          this.reconnectTimer = window.setTimeout(() => {
            this.openSocket();
          }, 3000);
        }
      };

      socket.onerror = () => {
        // Closed handler triggers reconnect cleanly
      };
    } catch {
      // Retry later
    }
  }

  sendRaw(payload: Record<string, unknown>): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  sendMessage(peerId: string, content: string, clientTempId?: string): boolean {
    return this.sendRaw({type: 'chat:send', peerId, content, clientTempId});
  }

  sendTyping(peerId: string, isTyping: boolean): boolean {
    return this.sendRaw({type: 'chat:typing', peerId, isTyping});
  }

  markRead(peerId: string): boolean {
    return this.sendRaw({type: 'chat:read', peerId});
  }
}

export const ficgChatSocket = new FicgChatSocket();
