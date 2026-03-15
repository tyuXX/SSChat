class SSChat {
    constructor() {
        this.ws = null;
        this.nickname = null;
        this.reconnectAttempts = 0;
        this.MAX_RECONNECT_ATTEMPTS = 5;
        this.RECONNECT_DELAY = 1000;
        this.MAX_MESSAGE_TEXT_LENGTH = 500;
        this.MAX_NICKNAME_LENGTH = 20;
        this.ERROR_MESSAGE_TIMEOUT = 5000;
        
        this.elements = {
            status: document.getElementById('status'),
            messages: document.getElementById('messages'),
            nicknameInput: document.getElementById('nickname-input'),
            messageInput: document.getElementById('message-input'),
            joinBtn: document.getElementById('join-btn'),
            sendBtn: document.getElementById('send-btn'),
            joinForm: document.getElementById('join-form'),
            messageForm: document.getElementById('message-form')
        };
        
        this.init();
    }
    
    init() {
        this.setupEventListeners();
        this.connect();
    }
    
    setupEventListeners() {
        this.elements.joinBtn.addEventListener('click', () => this.join());
        this.elements.sendBtn.addEventListener('click', () => this.sendMessage());
        
        this.elements.nicknameInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.join();
        });
        
        this.elements.messageInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.sendMessage();
        });
        
        window.addEventListener('beforeunload', () => {
            if (this.ws) this.ws.close();
        });
    }
    
    connect() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}`;
        
        this.updateStatus('Connecting...', 'disconnected');
        
        try {
            this.ws = new WebSocket(wsUrl);
            
            this.ws.onopen = () => {
                console.log('Connected to chat server');
                this.updateStatus('Connected', 'connected');
                this.reconnectAttempts = 0;
                
                if (this.nickname) {
                    this.sendJoin();
                }
            };
            
            this.ws.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    this.handleMessage(data);
                } catch (error) {
                    console.error('Error parsing message:', error);
                }
            };
            
            this.ws.onclose = () => {
                console.log('Disconnected from chat server');
                this.updateStatus('Disconnected', 'disconnected');
                this.attemptReconnect();
            };
            
            this.ws.onerror = (error) => {
                console.error('WebSocket error:', error);
                this.updateStatus('Connection error', 'disconnected');
            };
        } catch (error) {
            console.error('Error creating WebSocket:', error);
            this.updateStatus('Connection failed', 'disconnected');
            this.attemptReconnect();
        }
    }
    
    attemptReconnect() {
        if (this.reconnectAttempts < this.MAX_RECONNECT_ATTEMPTS) {
            this.reconnectAttempts++;
            const delay = this.RECONNECT_DELAY * Math.pow(2, this.reconnectAttempts - 1);
            
            console.log(`Attempting to reconnect in ${delay}ms (attempt ${this.reconnectAttempts}/${this.MAX_RECONNECT_ATTEMPTS})`);
            
            setTimeout(() => this.connect(), delay);
        } else {
            this.updateStatus('Connection failed', 'disconnected');
            this.showError('Unable to connect to chat server. Please refresh the page.');
        }
    }
    
    handleMessage(data) {
        switch (data.type) {
            case 'joined':
                this.handleJoined(data.messages);
                break;
            case 'message':
                this.displayMessage(data.message);
                break;
            case 'system':
                this.displaySystemMessage(data.message);
                break;
            case 'error':
                this.showError(data.message);
                break;
            default:
                console.warn('Unknown message type:', data.type);
        }
    }
    
    handleJoined(messages) {
        this.elements.joinForm.classList.add('hidden');
        this.elements.messageForm.classList.remove('hidden');
        this.elements.messageInput.focus();
        
        this.elements.messages.innerHTML = '';
        messages.forEach(message => this.displayMessage(message, false));
        
        this.scrollToBottom();
    }
    
    join() {
        const nickname = this.elements.nicknameInput.value.trim();
        
        if (!nickname) {
            this.showError('Please enter a nickname');
            return;
        }
        
        if (nickname.length > this.MAX_NICKNAME_LENGTH) {
            this.showError(`Nickname must be ${this.MAX_NICKNAME_LENGTH} characters or less`);
            return;
        }
        
        this.nickname = nickname;
        this.sendJoin();
    }
    
    sendJoin() {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({
                type: 'join',
                nickname: this.nickname
            }));
        }
    }
    
    sendMessage() {
        const text = this.elements.messageInput.value.trim();
        
        if (!text) return;
        
        if (text.length > this.MAX_MESSAGE_TEXT_LENGTH) {
            this.showError(`Message must be ${this.MAX_MESSAGE_TEXT_LENGTH} characters or less`);
            return;
        }
        
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({
                type: 'message',
                text: text
            }));
            
            this.elements.messageInput.value = '';
            this.elements.messageInput.focus();
        } else {
            this.showError('Not connected to chat server');
        }
    }
    
    displayMessage(message, scroll = true) {
        const messageEl = document.createElement('div');
        messageEl.className = 'message';
        
        if (message.nickname === this.nickname) {
            messageEl.classList.add('own');
        }
        
        const time = new Date(message.timestamp).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit'
        });
        
        const headerEl = document.createElement('div');
        headerEl.className = 'message-header';
        
        const nicknameEl = document.createElement('span');
        nicknameEl.className = 'message-nickname';
        nicknameEl.textContent = this.escapeHtml(message.nickname);
        
        const timeEl = document.createElement('span');
        timeEl.className = 'message-time';
        timeEl.textContent = time;
        
        headerEl.appendChild(nicknameEl);
        headerEl.appendChild(timeEl);
        
        const textEl = document.createElement('div');
        textEl.className = 'message-text';
        textEl.textContent = this.escapeHtml(message.text);
        
        messageEl.appendChild(headerEl);
        messageEl.appendChild(textEl);
        
        this.elements.messages.appendChild(messageEl);
        
        if (scroll) {
            this.scrollToBottom();
        }
    }
    
    displaySystemMessage(text) {
        const messageEl = document.createElement('div');
        messageEl.className = 'message system';
        messageEl.textContent = text;
        
        this.elements.messages.appendChild(messageEl);
        this.scrollToBottom();
    }
    
    showError(message) {
        const errorEl = document.createElement('div');
        errorEl.className = 'error-message';
        errorEl.textContent = message;
        
        const container = this.elements.nicknameInput.parentElement;
        container.insertBefore(errorEl, this.elements.nicknameInput);
        
        setTimeout(() => {
            if (errorEl.parentElement) {
                errorEl.remove();
            }
        }, this.ERROR_MESSAGE_TIMEOUT);
    }
    
    updateStatus(text, className) {
        this.elements.status.textContent = text;
        this.elements.status.className = className;
    }
    
    scrollToBottom() {
        this.elements.messages.scrollTop = this.elements.messages.scrollHeight;
    }
    
    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
}

const chat = new SSChat();
