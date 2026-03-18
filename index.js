const WebSocket = require('ws');
const http = require('http');

const PORT = process.env.PORT || 8080;
const PASSWORD = process.env.PASSWORD || "family123";

console.log("========================================");
console.log("  家庭远程录音控制系统 - 服务器");
console.log("========================================");
console.log("端口:", PORT);
console.log("配对密码:", PASSWORD);
console.log("========================================");

let controller = null;
let remote = null;

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', time: Date.now() }));
  } else if (req.url === '/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ 
      controller: controller !== null,
      remote: remote !== null,
      password: PASSWORD
    }));
  } else {
    res.writeHead(404);
    res.end();
  }
});

const wss = new WebSocket.Server({ server });

wss.on('connection', (ws, req) => {
  const clientIP = req.socket.remoteAddress;
  console.log('新连接来自:', clientIP);
  
  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      console.log('收到消息类型:', data.type);
      
      switch (data.type) {
        case 'register_controller':
          if (data.password === PASSWORD) {
            controller = ws;
            ws.send(JSON.stringify({ type: 'registered', role: 'controller', success: true }));
            console.log('✓ 控制端已连接');
            
            if (remote && remote.readyState === WebSocket.OPEN) {
              controller.send(JSON.stringify({ type: 'status', connected: true }));
            }
          } else {
            ws.send(JSON.stringify({ type: 'error', message: '密码错误' }));
            ws.close();
            console.log('✗ 控制端密码错误');
          }
          break;
          
        case 'register_remote':
          if (data.password === PASSWORD) {
            remote = ws;
            ws.send(JSON.stringify({ type: 'registered', role: 'remote', success: true }));
            console.log('✓ 被控端已连接');
            
            if (controller && controller.readyState === WebSocket.OPEN) {
              controller.send(JSON.stringify({ type: 'status', connected: true }));
            }
          } else {
            ws.send(JSON.stringify({ type: 'error', message: '密码错误' }));
            ws.close();
            console.log('✗ 被控端密码错误');
          }
          break;
          
        case 'start_recording':
          if (remote && remote.readyState === WebSocket.OPEN) {
            remote.send(JSON.stringify({ type: 'start_recording', duration: data.duration || 120 }));
            if (controller) {
              controller.send(JSON.stringify({ type: 'command_result', command: 'start_recording', success: true }));
            }
            console.log('→ 发送开始录音指令到被控端');
          } else {
            if (controller) {
              controller.send(JSON.stringify({ type: 'error', message: '被控端未连接' }));
            }
          }
          break;
          
        case 'stop_recording':
          if (remote && remote.readyState === WebSocket.OPEN) {
            remote.send(JSON.stringify({ type: 'stop_recording' }));
          }
          break;
          
        case 'delete_recordings':
          if (remote && remote.readyState === WebSocket.OPEN) {
            remote.send(JSON.stringify({ type: 'delete_recordings' }));
            console.log('→ 发送删除录音指令到被控端');
          } else {
            if (controller) {
              controller.send(JSON.stringify({ type: 'error', message: '被控端未连接' }));
            }
          }
          break;
          
        case 'audio_data':
          if (controller && controller.readyState === WebSocket.OPEN) {
            controller.send(JSON.stringify({ 
              type: 'audio_data', 
              data: data.data,
              duration: data.duration,
              timestamp: data.timestamp
            }));
            console.log('→ 转发录音数据到控制端');
          }
          break;
          
        case 'delete_result':
          if (controller && controller.readyState === WebSocket.OPEN) {
            controller.send(JSON.stringify({ type: 'delete_result', success: data.success }));
          }
          break;
          
        case 'recording_status':
          if (controller && controller.readyState === WebSocket.OPEN) {
            controller.send(JSON.stringify({ 
              type: 'recording_status', 
              recording: data.recording 
            }));
          }
          break;
      }
    } catch (e) {
      console.error('消息解析错误:', e.message);
    }
  });
  
  ws.on('close', () => {
    console.log('连接断开');
    if (ws === controller) {
      console.log('✗ 控制端断开');
      controller = null;
    }
    if (ws === remote) {
      console.log('✗ 被控端断开');
      remote = null;
      if (controller && controller.readyState === WebSocket.OPEN) {
        controller.send(JSON.stringify({ type: 'status', connected: false }));
      }
    }
  });
  
  ws.on('error', (err) => {
    console.error('WebSocket错误:', err.message);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('========================================');
  console.log(`服务器已启动: http://localhost:${PORT}`);
  console.log(`状态检查: http://localhost:${PORT}/status`);
  console.log('========================================');
});
