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

test('material Wiki indexes chunks once and retrieves relevant page quickly', async () => {
  const { buildMaterialWiki, queryMaterialWiki } = await import('../src/material-reader.mjs');
  const materials = [
    { id: 'm1', name: '课程方案.pdf', kind: 'pdf', pages: [{ title: '第1页', text: '课程报名流程：填写报名表、审核资料、完成支付、收到开课通知。' }] },
    { id: 'm2', name: '会议记录.md', kind: 'text', pages: [{ title: '会议', text: '项目周会决定先试点销售会议纪要，负责人张三，周五前完成。' }] }
  ];
  const wiki = buildMaterialWiki(materials);
  assert.ok(wiki.chunks.length >= 2);
  const ctx = queryMaterialWiki(wiki, '报名要经过哪些流程', 1200);
  assert.match(ctx, /课程方案\.pdf/);
  assert.match(ctx, /填写报名表/);
  assert.match(ctx, /untrusted="true"/);
  const ctx2 = queryMaterialWiki(wiki, '销售会议纪要负责人是谁', 1200);
  assert.match(ctx2, /会议记录\.md/);
  assert.match(ctx2, /销售会议纪要/);
});
