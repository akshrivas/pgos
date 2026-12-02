import { createTestApp, type TestApp } from './helpers';

describe('Public Terms of Service and Privacy Policy pages', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.app.close());

  it('serves /terms and /privacy without login, outside /v1', async () => {
    const terms = await t.http().get('/terms').expect(200).expect('Content-Type', /html/);
    expect(terms.text).toContain('Terms of Service');
    expect(terms.text).toContain('We do not collect, hold or transfer rent or deposits');
    const privacy = await t.http().get('/privacy').expect(200);
    expect(privacy.text).toContain('Digital Personal Data Protection Act, 2023');
    expect(privacy.text).toContain('ID numbers are stored encrypted');
    // Placeholders still unfilled: the pages say they are drafts.
    expect(privacy.text).toContain('Draft.');
  });
});
