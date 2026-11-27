// Local UI review server. Never creates accounts, sends messages or calls production.
import { createServer } from 'node:http';
const port = Number(process.env.PORT || 5010);
createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  const path = new URL(req.url, `http://localhost:${port}`).pathname;
  if (req.method === 'GET' && path.startsWith('/api/leads/form-status/')) {
    res.end(JSON.stringify({ enabled: true }));
  } else if (req.method === 'POST' && path === '/api/auth/check-candidate-status') {
    res.end(JSON.stringify({ has_account: false, has_invitation: false, submissions: [], prefilled_location: null, prefilled_candidate: null }));
  } else if (path.includes('check-existing')) {
    res.end(JSON.stringify({ exists: false }));
  } else {
    res.statusCode = 503;
    res.end(JSON.stringify({ message: 'Local preview: connect the application backend to verify WhatsApp and create an account.', error: 'Account creation is disabled in the local UI preview.' }));
  }
}).listen(port, '127.0.0.1', () => console.log(`Talent signup UI preview API: http://127.0.0.1:${port}`));
