const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const {
    buildTencentMarketHeaders,
    createDuhuiClient,
} = require('../server/duhui-convert');

test('Tencent Cloud Market 23731 JSON HMAC-SHA1 Authorization header matches gateway specification', () => {
    const headers = buildTencentMarketHeaders(
        'AKID_TEST_ID',
        'SECRET_TEST_KEY',
        'market',
        'Thu, 17 Dec 2026 05:00:00 GMT'
    );
    const parsed = JSON.parse(headers.Authorization);
    assert.equal(parsed.id, 'AKID_TEST_ID');
    assert.equal(parsed['x-date'], 'Thu, 17 Dec 2026 05:00:00 GMT');
    assert.match(parsed.signature, /^[A-Za-z0-9+/=]+$/);
    assert.ok(headers['request-id']);
});

test('Duhui 23731 client submits async task, polls until Done and downloads converted file', async () => {
    const calls = [];
    let pollStep = 0;
    const mockFetch = async function (url, init) {
        calls.push({ url, method: init.method, headers: init.headers, body: init.body });
        if (url.includes('convert_async')) {
            return {
                ok: true,
                status: 200,
                async text() {
                    return JSON.stringify({ code: 10000, msg: '', result: { token: 'tok-123' } });
                },
            };
        }
        if (url.includes('token=tok-123')) {
            pollStep += 1;
            const payload = pollStep === 1
                ? { code: 10000, result: { status: 'Doing', progress: 0.5 } }
                : { code: 10000, result: { status: 'Done', fileurl: 'https://file.duhuitech.com/o/out.docx', count: 2 } };
            return {
                ok: true,
                status: 200,
                async text() { return JSON.stringify(payload); },
            };
        }
        if (url === 'https://file.duhuitech.com/o/out.docx') {
            return {
                ok: true,
                status: 200,
                headers: new Headers({ 'content-type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }),
                async arrayBuffer() { return Buffer.from('mock-docx-content'); },
            };
        }
        throw new Error('Unexpected URL: ' + url);
    };

    const client = createDuhuiClient({
        secretId: 'AKID_DEMO',
        secretKey: 'KEY_DEMO',
        pollIntervalMs: 10,
        fetchImpl: mockFetch,
    });
    assert.equal(client.isConfigured(), true);
    const output = await client.convert({
        name: '合同扫描.pdf',
        data: Buffer.from('%PDF-1.4').toString('base64'),
        sourceFormat: 'pdf',
        outputFormat: 'docx',
        options: { ocr: true },
    });
    assert.equal(output.provider, 'tencent-market-23731-duhui');
    assert.equal(output.files.length, 1);
    assert.equal(output.files[0].name, '合同扫描.docx');
    assert.equal(output.files[0].extension, 'docx');
    assert.equal(Buffer.from(output.files[0].data, 'base64').toString(), 'mock-docx-content');
    assert.equal(calls.length, 4);
    const authJson = JSON.parse(calls[0].headers.Authorization);
    assert.equal(authJson.id, 'AKID_DEMO');
    assert.match(authJson.signature, /^[A-Za-z0-9+/=]+$/);
    const submittedBody = JSON.parse(calls[0].body);
    assert.equal(submittedBody.options.ocrMode, 'auto');
    assert.equal(submittedBody.options.ocr, undefined);
    assert.equal(submittedBody.type, undefined);
});

test('Duhui 23731 client supports multi-file input array for merge and scan-to-PDF', async () => {
    let sentBody = null;
    const mockFetch = async function (url, init) {
        if (url.includes('convert_async')) {
            sentBody = JSON.parse(init.body);
            return {
                ok: true,
                status: 200,
                async text() {
                    return JSON.stringify({
                        code: 10000,
                        result: { status: 'Done', fileurl: 'https://file.duhuitech.com/o/merged.pdf', count: 2 },
                    });
                },
            };
        }
        return {
            ok: true,
            status: 200,
            headers: new Headers({ 'content-type': 'application/pdf' }),
            async arrayBuffer() { return Buffer.from('%PDF-1.4-merged'); },
        };
    };

    const client = createDuhuiClient({
        secretId: 'AKID_DEMO',
        secretKey: 'KEY_DEMO',
        fetchImpl: mockFetch,
    });
    const result = await client.convert({
        name: '多页扫描',
        files: [
            { name: '1.jpg', data: Buffer.from('img1').toString('base64') },
            { name: '2.jpg', data: Buffer.from('img2').toString('base64') },
        ],
        sourceFormat: 'jpg',
        outputFormat: 'pdf',
    });
    assert.equal(Array.isArray(sentBody.input), true);
    assert.equal(sentBody.input.length, 2);
    assert.equal(sentBody.outputFormat, 'pdf');
    assert.equal(result.files[0].name, '多页扫描.pdf');
});

test('HTTP server exposes health and v1 Duhui convert endpoint without local pdf-lib routes', async () => {
    const { server } = require('../server/server');
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;
    try {
        const health = await (await fetch(base + '/health')).json();
        assert.equal(health.ok, true);
        assert.equal(health.provider, 'tencent-market-23731-duhui');
        assert.equal(typeof health.duhuiConfigured, 'boolean');

        const convertRes = await fetch(base + '/api/v1/pdf/convert', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: 'test.pdf', sourceFormat: 'pdf', outputFormat: 'docx' }),
        });
        const convertJson = await convertRes.json();
        if (health.duhuiConfigured) {
            assert.equal(convertRes.status, 422);
            assert.equal(convertJson.code, 'DUHUI_INPUT_REQUIRED');
        } else {
            assert.equal(convertRes.status, 503);
            assert.equal(convertJson.code, 'DUHUI_NOT_CONFIGURED');
        }
    } finally {
        server.closeAllConnections();
        server.close();
    }
});
