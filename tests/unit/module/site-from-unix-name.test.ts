/**
 * Site.fromUnixName unit tests
 */
import { afterEach, describe, expect, test } from 'bun:test';
import { NotFoundException } from '../../../src/common/errors';
import { Client } from '../../../src/module/client/client';
import { Site } from '../../../src/module/site/site';

const SITE_HTML = `<html><head><title>SCP Foundation</title><script>
WIKIREQUEST.info.domain = "scp-jp.wikidot.com";
WIKIREQUEST.info.siteId = 578002;
WIKIREQUEST.info.siteUnixName = "scp-jp";
</script></head></html>`;

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

/** Replace fetch with a fixed response whose `url` is the final URL after redirects */
function mockFetch(status: number, body: string, finalUrl?: string): string[] {
  const requested: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    requested.push(url);
    const response = new Response(body, { status });
    Object.defineProperty(response, 'url', { value: finalUrl ?? `${url}/` });
    return response;
  }) as typeof fetch;
  return requested;
}

describe('Site.fromUnixName', () => {
  test('fetches the site over https', async () => {
    const requested = mockFetch(200, SITE_HTML);

    const site = (await Site.fromUnixName(Client.createAnonymous(), 'scp-jp'))._unsafeUnwrap();

    expect(requested).toEqual(['https://scp-jp.wikidot.com']);
    expect(site.id).toBe(578002);
    expect(site.unixName).toBe('scp-jp');
    expect(site.domain).toBe('scp-jp.wikidot.com');
    expect(site.title).toBe('SCP Foundation');
    expect(site.sslSupported).toBe(true);
  });

  test('a site that redirects back to http is not SSL-supported', async () => {
    mockFetch(200, SITE_HTML, 'http://scp-jp.wikidot.com/');

    const site = (await Site.fromUnixName(Client.createAnonymous(), 'scp-jp'))._unsafeUnwrap();

    expect(site.sslSupported).toBe(false);
  });

  test('404 raises NotFoundException', async () => {
    mockFetch(404, 'Not Found');

    const result = await Site.fromUnixName(Client.createAnonymous(), 'no-such-site');

    expect(result._unsafeUnwrapErr()).toBeInstanceOf(NotFoundException);
  });
});
