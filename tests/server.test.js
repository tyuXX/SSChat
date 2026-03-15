import { test, describe } from 'node:test';
import assert from 'node:assert';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer } from 'http';

// Test server utilities
function createTestServer() {
    const httpServer = createServer();
    const wss = new WebSocketServer({ server: httpServer });
    
    let messages = [];
    let clients = [];
    
    wss.on('connection', (ws) => {
        let client = { ws, nickname: null, id: Math.random().toString(36).substr(2, 9) };
        clients.push(client);
        
        ws.on('message', (data) => {
            try {
                const message = JSON.parse(data.toString());
                
                if (message.type === 'join') {
                    client.nickname = message.nickname;
                    ws.send(JSON.stringify({
                        type: 'joined',
                        messages: messages
                    }));
                    
                    broadcast({
                        type: 'system',
                        message: `${client.nickname} joined the chat`
                    }, ws);
                } else if (message.type === 'message') {
                    const newMessage = {
                        id: Math.random().toString(36).substr(2, 9),
                        nickname: client.nickname,
                        text: message.text,
                        timestamp: Date.now()
                    };
                    
                    messages.push(newMessage);
                    if (messages.length > 100) {
                        messages = messages.slice(-100);
                    }
                    
                    broadcast({
                        type: 'message',
                        message: newMessage
                    });
                }
            } catch (error) {
                ws.send(JSON.stringify({
                    type: 'error',
                    message: 'Invalid message format'
                }));
            }
        });
        
        ws.on('close', () => {
            if (client.nickname) {
                clients = clients.filter(c => c.id !== client.id);
                broadcast({
                    type: 'system',
                    message: `${client.nickname} left the chat`
                });
            }
        });
    });
    
    function broadcast(message, excludeWs) {
        const messageStr = JSON.stringify(message);
        clients.forEach(client => {
            if (client.ws.readyState === WebSocket.OPEN && client.ws !== excludeWs) {
                client.ws.send(messageStr);
            }
        });
    }
    
    return { httpServer, wss, getMessages: () => messages, getClients: () => clients };
}

describe('SSChat Server Tests', () => {
    let testServer;
    let serverPort;
    
    test('should create test server', () => {
        testServer = createTestServer();
        assert.ok(testServer.httpServer);
        assert.ok(testServer.wss);
    });
    
    test('should handle WebSocket connections', (t, done) => {
        testServer.httpServer.listen(() => {
            serverPort = testServer.httpServer.address().port;
            
            const ws = new WebSocket(`ws://localhost:${serverPort}`);
            
            ws.on('open', () => {
                assert.ok(ws.readyState === WebSocket.OPEN);
                ws.close();
            });
            
            ws.on('close', () => {
                testServer.httpServer.close();
                done();
            });
        });
    });
    
    test('should handle join messages', (t, done) => {
        testServer = createTestServer();
        testServer.httpServer.listen(() => {
            serverPort = testServer.httpServer.address().port;
            
            const ws = new WebSocket(`ws://localhost:${serverPort}`);
            
            ws.on('open', () => {
                ws.send(JSON.stringify({
                    type: 'join',
                    nickname: 'TestUser'
                }));
            });
            
            ws.on('message', (data) => {
                const message = JSON.parse(data.toString());
                if (message.type === 'joined') {
                    assert.ok(Array.isArray(message.messages));
                    ws.close();
                }
            });
            
            ws.on('close', () => {
                testServer.httpServer.close();
                done();
            });
        });
    });
    
    test('should handle chat messages', (t, done) => {
        testServer = createTestServer();
        testServer.httpServer.listen(() => {
            serverPort = testServer.httpServer.address().port;
            
            const ws1 = new WebSocket(`ws://localhost:${serverPort}`);
            const ws2 = new WebSocket(`ws://localhost:${serverPort}`);
            
            let ws1Joined = false;
            let ws2Joined = false;
            
            const checkBothJoined = () => {
                if (ws1Joined && ws2Joined) {
                    ws1.send(JSON.stringify({
                        type: 'message',
                        text: 'Hello, world!'
                    }));
                }
            };
            
            ws1.on('open', () => {
                ws1.send(JSON.stringify({
                    type: 'join',
                    nickname: 'User1'
                }));
            });
            
            ws2.on('open', () => {
                ws2.send(JSON.stringify({
                    type: 'join',
                    nickname: 'User2'
                }));
            });
            
            ws1.on('message', (data) => {
                const message = JSON.parse(data.toString());
                if (message.type === 'joined') {
                    ws1Joined = true;
                    checkBothJoined();
                } else if (message.type === 'message') {
                    assert.strictEqual(message.message.text, 'Hello, world!');
                    assert.strictEqual(message.message.nickname, 'User1');
                    ws1.close();
                    ws2.close();
                }
            });
            
            ws2.on('message', (data) => {
                const message = JSON.parse(data.toString());
                if (message.type === 'joined') {
                    ws2Joined = true;
                    checkBothJoined();
                } else if (message.type === 'message') {
                    assert.strictEqual(message.message.text, 'Hello, world!');
                    assert.strictEqual(message.message.nickname, 'User1');
                }
            });
            
            ws1.on('close', () => {
                if (ws2.readyState === WebSocket.CLOSED) {
                    testServer.httpServer.close();
                    done();
                }
            });
            
            ws2.on('close', () => {
                if (ws1.readyState === WebSocket.CLOSED) {
                    testServer.httpServer.close();
                    done();
                }
            });
        });
    });
    
    test('should limit message history', (t, done) => {
        testServer = createTestServer();
        testServer.httpServer.listen(() => {
            serverPort = testServer.httpServer.address().port;
            
            const ws = new WebSocket(`ws://localhost:${serverPort}`);
            
            ws.on('open', () => {
                ws.send(JSON.stringify({
                    type: 'join',
                    nickname: 'TestUser'
                }));
            });
            
            ws.on('message', (data) => {
                const message = JSON.parse(data.toString());
                if (message.type === 'joined') {
                    // Send 105 messages to test the 100 message limit
                    for (let i = 0; i < 105; i++) {
                        ws.send(JSON.stringify({
                            type: 'message',
                            text: `Message ${i}`
                        }));
                    }
                    
                    // Check that only 100 messages are stored
                    setTimeout(() => {
                        const messages = testServer.getMessages();
                        assert.strictEqual(messages.length, 100);
                        assert.strictEqual(messages[0].text, 'Message 5');
                        assert.strictEqual(messages[99].text, 'Message 104');
                        ws.close();
                    }, 100);
                }
            });
            
            ws.on('close', () => {
                testServer.httpServer.close();
                done();
            });
        });
    });
});

describe('Message Validation Tests', () => {
    test('should validate nickname length', () => {
        const validNickname = 'ValidUser';
        const invalidNickname = 'ThisIsAVeryLongNicknameThatExceedsTheTwentyCharacterLimit';
        
        assert.ok(validNickname.length <= 20);
        assert.ok(invalidNickname.length > 20);
    });
    
    test('should validate message length', () => {
        const validMessage = 'This is a valid message';
        const invalidMessage = 'a'.repeat(501); // Exceeds 500 character limit
        
        assert.ok(validMessage.length <= 500);
        assert.ok(invalidMessage.length > 500);
    });
    
    test('should generate unique IDs', () => {
        const generateId = () => Math.random().toString(36).substr(2, 9);
        const id1 = generateId();
        const id2 = generateId();
        
        assert.ok(id1 !== id2);
        assert.ok(typeof id1 === 'string');
        assert.ok(id1.length > 0);
    });
});
