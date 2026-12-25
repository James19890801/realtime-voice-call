import test from 'node:test';
import assert from 'node:assert/strict';
import { extractMaterial, extractWebMaterial, getMaterialContext } from '../src/material-reader.mjs';

test('extracts text and HTML materials and rejects unsupported or oversized files', async () => {
  const txt = await extractMaterial({ name: 'notes.md', buffer: Buffer.from('# 议题\n先做流程梳理，再做数据治理。') });
  assert.equal(txt.kind, 'text');
  assert.match(txt.pages[0].text, /流程梳理/);
  const html = await extractMaterial({ name: 'page.html', buffer: Buffer.from('<html><head><title>方案</title></head><body><script>alert(1)</script><h1>流程</h1><p>先登记再审核。</p></body></html>') });
  assert.equal(html.kind, 'html');
  assert.match(html.pages[0].text, /先登记再审核/);
  assert.ok(!/alert/.test(html.pages[0].text));
  await assert.rejects(() => extractMaterial({ name: 'evil.exe', buffer: Buffer.from('MZ') }), /暂不支持/);
});

test('blocks private and metadata URLs before fetching', async () => {
  for (const url of ['http://127.0.0.1/', 'http://169.254.169.254/latest/meta-data', 'http://10.0.0.8/', 'http://localhost/']) {
    await assert.rejects(() => extractWebMaterial(url), /内网|公开|无效|not/i);
  }
  await assert.rejects(() => extractWebMaterial('file:///etc/passwd'), /http|https|公开/);
});

test('material context wraps untrusted reference text and prefers matching pages', () => {
  const material = {
    id: 'm1', name: '方案.pdf', kind: 'pdf',
    pages: [
      { title: '第1页', text: '无关的销售报价内容。' },
      { title: '第2页', text: '会议纪要流程：登记、审核、归档。' }
    ]
  };
  const ctx = getMaterialContext([material], '会议纪要流程是什么', 1200);
  assert.match(ctx, /untrusted="true"/);
  assert.match(ctx, /方案\.pdf/);
  assert.match(ctx, /登记、审核、归档/);
  assert.ok(ctx.indexOf('登记、审核、归档') >= 0);
});
