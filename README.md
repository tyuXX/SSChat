# Super Simple Chat

Literally just a simple ahh web based chat app with one chat room
Uses WebSockets for communication with the server, runs on Node.js

## Docker Setup

This project includes Docker configuration to run the app with Cloudflare Tunnel for secure external access without exposing ports on your machine.

### Prerequisites

- Docker and Docker Compose installed
- A Cloudflare account with a tunnel token

### Setup

1. Create a `.env` file from the example:
```bash
cp .env.example .env
```

2. Get your Cloudflare Tunnel Token:
   - Go to [Cloudflare Zero Trust Dashboard](https://dash.cloudflare.com)
   - Navigate to Access > Tunnels
   - Create a new tunnel or use an existing one
   - Copy the tunnel token

3. Add your tunnel token to `.env`:
```
CLOUDFLARE_TUNNEL_TOKEN=your_actual_token_here
```

4. Configure your Cloudflare Tunnel to point to `http://app:3000` (the internal Docker service name)

5. Start the services:
```bash
docker-compose up -d
```

The app will be accessible via your Cloudflare Tunnel URL. The application runs entirely within Docker and is never exposed to your local machine's network interfaces.