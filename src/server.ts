import { WebSocketServer, WebSocket } from 'ws';
import { createServer } from 'http';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { randomUUID } from 'crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

interface Message {
  id: string;
  nickname: string;
  text: string;
  timestamp: number;
}

interface Client {
  ws: WebSocket;
  nickname: string;
  id: string;
}

const MAX_MESSAGES = 100;
const MAX_NICKNAME_LENGTH = 20;
const MAX_MESSAGE_SIZE = 1024 * 1024; // 1MB
const MAX_MESSAGE_TEXT_LENGTH = 500;
const PORT = process.env.PORT || 3000;

const server = createServer();
const wss = new WebSocketServer({ server });

let messages: Message[] = [];
let clients: Client[] = [];

function generateId(): string {
  return randomUUID();
}

function validateNickname(nickname: string): boolean {
  return nickname.trim().length > 0 && nickname.length <= MAX_NICKNAME_LENGTH;
}

function isNicknameAvailable(nickname: string): boolean {
  return !clients.some(client => client.nickname.toLowerCase() === nickname.trim().toLowerCase());
}

function broadcast(message: any, excludeWs?: WebSocket) {
  const messageStr = JSON.stringify(message);
  const disconnectedClients: string[] = [];
  
  clients.forEach(client => {
    if (client.ws.readyState === WebSocket.OPEN) {
      if (client.ws !== excludeWs) {
        try {
          client.ws.send(messageStr);
        } catch (error) {
          console.error('Error sending message to client:', error);
          disconnectedClients.push(client.id);
        }
      }
    } else {
      disconnectedClients.push(client.id);
    }
  });
  
  // Remove disconnected clients
  if (disconnectedClients.length > 0) {
    clients = clients.filter(client => !disconnectedClients.includes(client.id));
  }
}

function addMessage(nickname: string, text: string): Message {
  const message: Message = {
    id: generateId(),
    nickname: nickname.trim(),
    text: text.trim(),
    timestamp: Date.now()
  };

  messages.push(message);
  
  if (messages.length > MAX_MESSAGES) {
    messages = messages.slice(-MAX_MESSAGES);
  }

  return message;
}

wss.on('connection', (ws: WebSocket) => {
  console.log('New client connected');
  
  let client: Client | null = null;

  ws.on('message', (data: Buffer) => {
    if (data.length > MAX_MESSAGE_SIZE) {
      ws.close(1009, 'Message too large');
      return;
    }

    try {
      const message = JSON.parse(data.toString());

      switch (message.type) {
        case 'join':
          if (!validateNickname(message.nickname)) {
            ws.send(JSON.stringify({
              type: 'error',
              message: 'Invalid nickname. Must be 1-20 characters.'
            }));
            return;
          }

          if (!isNicknameAvailable(message.nickname)) {
            ws.send(JSON.stringify({
              type: 'error',
              message: 'Nickname already taken. Please choose another.'
            }));
            return;
          }

          client = {
            ws,
            nickname: message.nickname.trim(),
            id: generateId()
          };

          clients.push(client);

          ws.send(JSON.stringify({
            type: 'joined',
            messages: messages
          }));

          broadcast({
            type: 'system',
            message: `${client.nickname} joined the chat`
          }, ws);

          console.log(`Client ${client.nickname} joined`);
          break;

        case 'message':
          if (!client) {
            ws.send(JSON.stringify({
              type: 'error',
              message: 'Please set a nickname first'
            }));
            return;
          }

          if (!message.text || message.text.trim().length === 0) {
            ws.send(JSON.stringify({
              type: 'error',
              message: 'Message cannot be empty'
            }));
            return;
          }

          if (message.text.length > MAX_MESSAGE_TEXT_LENGTH) {
            ws.send(JSON.stringify({
              type: 'error',
              message: `Message too long (max ${MAX_MESSAGE_TEXT_LENGTH} characters)`
            }));
            return;
          }

          const newMessage = addMessage(client.nickname, message.text);
          
          broadcast({
            type: 'message',
            message: newMessage
          });

          console.log(`${client.nickname}: ${message.text}`);
          break;

        default:
          ws.send(JSON.stringify({
            type: 'error',
            message: 'Unknown message type'
          }));
      }
    } catch (error) {
      console.error('Error processing message:', error);
      ws.send(JSON.stringify({
        type: 'error',
        message: 'Invalid message format'
      }));
    }
  });

  ws.on('close', () => {
    if (client) {
      clients = clients.filter(c => c.id !== client!.id);
      
      broadcast({
        type: 'system',
        message: `${client.nickname} left the chat`
      });

      console.log(`Client ${client.nickname} disconnected`);
    }
  });

  ws.on('error', (error) => {
    console.error('WebSocket error:', error);
  });
});

function serveFile(res: any, filePath: string, contentType: string) {
  try {
    const content = readFileSync(filePath, 'utf8');
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(content);
  } catch (error) {
    console.error(`Error serving ${contentType} file:`, error);
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      res.writeHead(404);
      res.end('Not found');
    } else {
      res.writeHead(500);
      res.end('Internal server error');
    }
  }
}

server.on('request', (req, res) => {
  if (req.url === '/' || req.url === '/index.html') {
    serveFile(res, join(__dirname, 'client', 'index.html'), 'text/html');
  } else if (req.url === '/style.css') {
    serveFile(res, join(__dirname, 'client', 'style.css'), 'text/css');
  } else if (req.url === '/chat.js') {
    serveFile(res, join(__dirname, 'client', 'chat.js'), 'application/javascript');
  } else {
    res.writeHead(404);
    res.end('Not found');
  }
});

server.listen(PORT, () => {
  console.log(`SSChat server running on port ${PORT}`);
  console.log(`Open http://localhost:${PORT} in your browser`);
});

process.on('SIGINT', () => {
  console.log('\nShutting down server...');
  
  // Notify all clients about shutdown
  broadcast({
    type: 'system',
    message: 'Server is shutting down...'
  });
  
  // Close all WebSocket connections
  wss.close(() => {
    console.log('WebSocket server closed');
  });
  
  let checkClients: NodeJS.Timeout | null = null;
  
  // Force close remaining connections after 5 seconds
  const shutdownTimeout = setTimeout(() => {
    console.log('Forcing shutdown - some clients may not have disconnected');
    if (checkClients) {
      clearInterval(checkClients);
    }
    server.close(() => {
      console.log('Server closed forcefully');
      process.exit(0);
    });
  }, 5000);
  
  // Wait for all clients to disconnect before closing server
  checkClients = setInterval(() => {
    if (clients.length === 0) {
      if (checkClients) {
        clearInterval(checkClients);
      }
      clearTimeout(shutdownTimeout);
      server.close(() => {
        console.log('Server closed gracefully - all clients disconnected');
        process.exit(0);
      });
    } else {
      console.log(`Waiting for ${clients.length} client(s) to disconnect...`);
      // Force close remaining client connections
      clients.forEach(client => {
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.close(1001, 'Server shutdown');
        }
      });
    }
  }, 100);
});
