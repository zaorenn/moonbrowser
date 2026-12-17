import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { nap, open } from './setup.mjs';
import { web } from './web.mjs';

const LOGIN = '<!doctype html><title>Giriş</title><form><input name="u"><input type="password" name="p"></form>';
let net, f;
before(async () => { net = await web({ 'githuh.com': LOGIN, 'github.com': LOGIN, 'www.benimsitem.com': LOGIN }); f = await open({ prefs: net.prefs }); });
after(async () => { await f?.close(); net?.close(); });

test('it knows a look-alike from a site that is what it says', async () => {
  const got = await f.run(() => {
    const { pretends } = ChromeUtils.importESModule('resource://moon/guard.sys.mjs'), known = ['github.com', 'paypal.com', 'turkiye.gov.tr', 'garantibbva.com.tr', 'google.com', 'x.com', 'steamcommunity.com', 'medium.com'];
    const host = h => new URL('http://' + h).hostname;
    return Object.fromEntries(['githuh.com', 'gıthub.com', 'раураl.com', 'paypa1.com', 'paypal-giris.com', 'paypal.com.guvenli.io', 'turkiye.gov.tr.odeme.xyz', 'garantibvva.com.tr', 'steamcornmunity.com', 'google.top',
      'github.com', 'gist.github.com', 'google.de', 'medya.com', 'bitbucket.org', 'go.com', 'max.com', 'gitlab.com', 'medium.com', 'kitap.com', 'haber7.com'].map(h => [h, pretends(host(h), known)]));
  });
  assert.deepEqual(got, {
    'githuh.com': 'github.com', 'gıthub.com': 'github.com', 'раураl.com': 'paypal.com', 'paypa1.com': 'paypal.com', 'paypal-giris.com': 'paypal.com', 'paypal.com.guvenli.io': 'paypal.com', 'turkiye.gov.tr.odeme.xyz': 'turkiye.gov.tr',
    'garantibvva.com.tr': 'garantibbva.com.tr', 'steamcornmunity.com': 'steamcommunity.com', 'google.top': 'google.com',
    'github.com': null, 'gist.github.com': null, 'google.de': null, 'medya.com': null, 'bitbucket.org': null, 'go.com': null, 'max.com': null, 'gitlab.com': null, 'medium.com': null, 'kitap.com': null, 'haber7.com': null,
  });
});
test('a page that asks for a password under such a name is called out; others are not', async () => {
  for (const [host, warned] of [['githuh.com', true], ['github.com', false], ['www.benimsitem.com', false]]) {
    await f.go(`http://${host}/`);
    await nap(500);
    await f.chrome();
    const text = await f.run(() => gBrowser.getNotificationBox().getNotificationWithValue('moon-guard')?.messageText?.textContent ?? gBrowser.getNotificationBox().getNotificationWithValue('moon-guard')?.label ?? '');
    assert.equal(!!text, warned, `${host}: ${text}`);
    if (warned) assert.match(text, /github\.com.*githuh\.com/);
  }
});
