import { io, Socket } from 'socket.io-client';
import { frontendEnv } from '../config/env';

let socketInstance: Socket | null = null;
let currentToken: string | null = null;

export function getSocket(token: string): Socket {
  if (frontendEnv.missingRequired.length > 0 || !frontendEnv.socketUrl) {
    throw new Error(
      `Socket.IO is misconfigured: missing ${frontendEnv.missingRequired.join(', ') || 'VITE_SOCKET_URL'}.`
    );
  }

  if (socketInstance && currentToken === token) {
    return socketInstance;
  }

  if (socketInstance) {
    socketInstance.disconnect();
  }

  currentToken = token;
  socketInstance = io(frontendEnv.socketUrl, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });

  return socketInstance;
}

export function disconnectSocket(): void {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
    currentToken = null;
  }
}
