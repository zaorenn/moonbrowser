// A small internet for the tests: every address goes to this one program, which answers by host name and notes what was asked.
import { createServer } from 'node:http';
export async function web(sites) {
  const asked = [];
  const srv = createServer(async (q, r) => {
    const u = new URL(q.url, `http://${q.headers.host}/`), s = sites[u.host + u.pathname] ?? sites[u.host];
    asked.push(u.host + u.pathname);
    if (s === undefined) { r.statusCode = 404; return r.end(); }
    const body = typeof s === 'function' ? await s(u, q, r) : s;
    if (!r.hasHeader('content-type')) r.setHeader('content-type', u.pathname.endsWith('.js') ? 'text/javascript' : u.pathname.endsWith('.json') ? 'application/json' : 'text/html; charset=utf-8');
    r.setHeader('access-control-allow-origin', '*');
    return r.end(body);
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  return { asked, port, close: () => srv.close(), prefs: { 'network.proxy.type': 1, 'network.proxy.http': '127.0.0.1', 'network.proxy.http_port': port, 'dom.security.https_only_mode': false, 'dom.security.https_first': false, 'dom.security.https_first_schemeless': false } };
}
