/**
 * AMCClient.checkSiteSSL unit tests
 *
 * The check must connect over https only: Wikidot redirects http to https for every host,
 * including nonexistent sites, and port 80 is not reliably reachable.
 */
import { afterEach, describe, expect, test } from 'bun:test';
import { NotFoundException } from '../../../src/common/errors';
import { AMCClient } from '../../../src/connector/amc-client';
import type { AMCConfig } from '../../../src/connector/amc-config';
import { createHttpMock, type HttpMock, type MockResponse } from '../../mocks/http.mock';

const SITE_URL = 'https://scp-jp.wikidot.com';

const FAST_CONFIG: AMCConfig = {
  timeout: 5000,
  retryLimit: 2,
  retryInterval: 0,
  backoffFactor: 2,
  maxBackoff: 1000,
  semaphoreLimit: 5,
};

let httpMock: HttpMock | undefined;

afterEach(() => {
  httpMock?.restore();
  httpMock = undefined;
});

describe('checkSiteSSL', () => {
  const cases: [string, MockResponse, boolean][] = [
    ['200', { status: 200, body: '<html></html>' }, true],
    [
      '301 redirect to another https URL',
      { status: 301, headers: { Location: 'https://example.com/' } },
      true,
    ],
    ['302 redirect to a relative path', { status: 302, headers: { Location: '/start' } }, true],
    [
      '301 redirect to an http URL on another host (custom domain)',
      { status: 301, headers: { Location: 'http://example.com/' } },
      true,
    ],
    [
      '301 redirect back to http',
      { status: 301, headers: { Location: 'http://scp-jp.wikidot.com/' } },
      false,
    ],
    [
      '308 redirect back to http',
      { status: 308, headers: { Location: 'http://scp-jp.wikidot.com/' } },
      false,
    ],
  ];

  test.each(cases)('%s', async (_name, response, expected) => {
    httpMock = createHttpMock();
    httpMock.addMock({ url: SITE_URL }, response);

    const result = await new AMCClient(FAST_CONFIG).checkSiteSSL('scp-jp');

    expect(result._unsafeUnwrap()).toBe(expected);
    expect(httpMock.getRequestHistory().map((r) => r.url)).toEqual([SITE_URL]);
  });

  test('404 raises NotFoundException (site does not exist)', async () => {
    httpMock = createHttpMock();
    httpMock.addMock({ url: SITE_URL }, { status: 404, body: 'Not Found' });

    const result = await new AMCClient(FAST_CONFIG).checkSiteSSL('scp-jp');

    expect(result._unsafeUnwrapErr()).toBeInstanceOf(NotFoundException);
    expect(httpMock.getRequestHistory().map((r) => r.url)).toEqual([SITE_URL]);
  });

  test('https connection failure is an error and does not fall back to http', async () => {
    httpMock = createHttpMock();
    const urls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      urls.push(String(input));
      throw new TypeError('connection failed');
    }) as typeof fetch;

    const result = await new AMCClient(FAST_CONFIG).checkSiteSSL('scp-jp');

    expect(result.isErr()).toBe(true);
    expect(urls).toEqual([SITE_URL, SITE_URL]);
  });
});
