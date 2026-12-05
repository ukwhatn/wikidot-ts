/**
 * Page file list acquisition unit tests
 * (an empty list must only come from a response that says the page has no files)
 */
import { describe, expect, test } from 'bun:test';
import * as cheerio from 'cheerio';
import { okAsync } from 'neverthrow';
import { ResponseDataError } from '../../../src/common/errors';
import type { AMCRequestBody, AMCResponse } from '../../../src/connector';
import type { Page } from '../../../src/module/page/page';
import { PageCollection } from '../../../src/module/page/page';
import { PageFileCollection } from '../../../src/module/page/page-file';
import type { Site } from '../../../src/module/site';
import { loadHtmlFixture } from '../../fixtures/loader';
import { TEST_SITE_DATA } from '../../setup';

function createMockSite(respond: (bodies: AMCRequestBody[]) => AMCResponse[]): Site {
  return {
    id: TEST_SITE_DATA.id,
    unixName: TEST_SITE_DATA.unixName,
    domain: TEST_SITE_DATA.domain,
    sslSupported: TEST_SITE_DATA.sslSupported,
    getBaseUrl: () => `https://${TEST_SITE_DATA.domain}`,
    amcRequest: (bodies: AMCRequestBody[]) => okAsync(respond(bodies)),
  } as unknown as Site;
}

function createMockPage(site: Site, id: number): Page {
  return { fullname: `page-${id}`, id, site, _files: null } as unknown as Page;
}

function parse(html: string): ReturnType<typeof PageFileCollection._parseFromHtml> {
  const page = createMockPage(
    createMockSite(() => []),
    1
  );
  return PageFileCollection._parseFromHtml(page, cheerio.load(html));
}

describe('PageFileCollection._parseFromHtml', () => {
  test('parses every row of a file list', () => {
    const files = parse(loadHtmlFixture('page_files_list.html'));

    expect(files.map((f) => f.id)).toEqual([
      3772097, 3772104, 3772088, 3772094, 3772087, 3772101, 3772099,
    ]);
    expect(files[0]?.name).toBe('alex4.png');
    expect(files[0]?.size).toBe(26730);
  });

  test('returns an empty list for a page that has no files', () => {
    expect(parse(loadHtmlFixture('page_files_empty.html'))).toEqual([]);
  });

  test('fails when the response is neither a file list nor an empty list', () => {
    expect(() => parse('<p>Something went wrong</p>')).toThrow(ResponseDataError);
  });

  test('fails when a file row cannot be parsed', () => {
    const html = loadHtmlFixture('page_files_list.html').replace(
      '<a href="/local--files/null-terminating-string/alex4.png">alex4.png</a>',
      ''
    );

    expect(() => parse(html)).toThrow(ResponseDataError);
  });
});

describe('PageCollection.acquirePageFiles', () => {
  test('sets the file list of every page', async () => {
    const site = createMockSite(() => [
      { status: 'ok', body: loadHtmlFixture('page_files_list.html') },
      { status: 'ok', body: loadHtmlFixture('page_files_empty.html') },
    ]);
    const withFiles = createMockPage(site, 1);
    const withoutFiles = createMockPage(site, 2);

    const result = await PageCollection.acquirePageFiles(site, [withFiles, withoutFiles]);

    expect(result.isOk()).toBe(true);
    expect(withFiles._files?.length).toBe(7);
    expect(withoutFiles._files?.length).toBe(0);
  });

  test('fails when a page has no response', async () => {
    const site = createMockSite(() => [
      { status: 'ok', body: loadHtmlFixture('page_files_list.html') },
    ]);
    const pages = [createMockPage(site, 1), createMockPage(site, 2)];

    const result = await PageCollection.acquirePageFiles(site, pages);

    expect(result.isErr()).toBe(true);
    if (result.isErr()) expect(result.error).toBeInstanceOf(ResponseDataError);
    expect(pages[1]?._files).toBeNull();
  });
});
