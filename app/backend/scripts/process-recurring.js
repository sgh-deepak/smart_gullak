const { URL } = require('url');
const http = require('http');
const https = require('https');

const target = new URL('/api/recurring/process', process.env.RENDER_EXTERNAL_URL);
const client = target.protocol === 'https:' ? https : http;
const request = client.request(target, {
  method: 'POST',
  headers: { 'x-cron-secret': process.env.CRON_SECRET },
}, (response) => {
  response.pipe(process.stdout);
  response.on('end', () => process.exit(response.statusCode >= 400 ? 1 : 0));
});

request.on('error', (error) => {
  console.error(error);
  process.exit(1);
});
request.end();
