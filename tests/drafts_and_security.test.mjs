import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import WebSocket from 'ws';

const TEST_PORT = 3105;
const STRONG_SECRET = 'b1e9c2d3f4a5061728394a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d';
const STRONG_ADMIN = 'FicgProdAdmin#2026!';
// Minimal valid 1x1 PNG buffer (magic bytes verified by saveUploadedMedia)
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2Z0AAAAASUVORK5CYII=',
  'base64'
);

async function waitForHealth(baseUrl, getLogs) {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return await res.json();
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Isolated test server failed to start:\n${getLogs()}`);
}

async function api(baseUrl, endpoint, {method = 'GET', body, token} = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // non-json response
  }
  return {status: res.status, json, text};
}

async function uploadBinaryPng(baseUrl, token) {
  const res = await fetch(`${baseUrl}/api/media/upload-binary`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'image/png',
      'X-Media-Mime': 'image/png',
      'X-Asset-Purpose': 'video',
    },
    body: TINY_PNG,
  });
  const text = await res.text();
  return {status: res.status, json: JSON.parse(text), text};
}

function openWsAndCollect(url, options, onOpenSend = []) {
  return new Promise((resolve, reject) => {
    const messages = [];
    const ws = new WebSocket(url, options);
    const timer = setTimeout(() => {
      try {
        ws.close();
      } catch {
        // ignore
      }
      resolve(messages);
    }, 800);

    ws.on('open', () => {
      for (const payload of onOpenSend) {
        ws.send(JSON.stringify(payload));
      }
    });
    ws.on('message', (data) => {
      try {
        messages.push(JSON.parse(data.toString()));
      } catch {
        // ignore
      }
    });
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

const HAS_SQLITE_BACKUP = fs.existsSync('backups') && fs.readdirSync('backups').some((f) => f.endsWith('.db'));

test('video drafts ownership, media permissions, unauthenticated rejection, and WebSocket auth hardening', {skip: !HAS_SQLITE_BACKUP}, async () => {
  const testRoot = `/tmp/ficg_drafts_test_${Date.now()}`;
  fs.mkdirSync(path.join(testRoot, 'uploads'), {recursive: true});
  const backupFiles = fs
    .readdirSync('backups')
    .filter((f) => f.endsWith('.db'))
    .sort();
  assert.ok(backupFiles.length > 0, 'Expected at least one SQLite backup in backups/');
  fs.copyFileSync(path.join('backups', backupFiles[backupFiles.length - 1]), path.join(testRoot, 'ficg.db'));

  let logs = '';
  const srv = spawn('./node_modules/.bin/tsx', ['server.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(TEST_PORT),
      PERSISTENT_DATA_DIR: testRoot,
      SESSION_SECRET: STRONG_SECRET,
      ADMIN_PASSCODE: STRONG_ADMIN,
    },
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  srv.stdout.on('data', (d) => {
    logs += d.toString();
  });
  srv.stderr.on('data', (d) => {
    logs += d.toString();
  });

  try {
    const baseUrl = `http://127.0.0.1:${TEST_PORT}`;
    const wsBase = `ws://127.0.0.1:${TEST_PORT}`;
    const health = await waitForHealth(baseUrl, () => logs);
    assert.equal(health.status, 'ok');

    // 0. Unauthenticated requests to draft endpoints must return 401
    assert.equal((await api(baseUrl, '/api/creator/studio')).status, 401);
    assert.equal(
      (await api(baseUrl, '/api/drafts', {method: 'POST', body: {title: 'Anon'}})).status,
      401
    );
    assert.equal(
      (await api(baseUrl, '/api/drafts/draft-nonexistent', {method: 'DELETE'})).status,
      401
    );

    const regA = await api(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        username: 'draft_owner_a',
        displayName: 'Draft Owner A',
        password: 'Password123!',
        age: 23,
        email: 'draft_a@example.com',
      },
    });
    assert.equal(regA.status, 201, regA.text);
    const tokenA = regA.json.token;
    const idA = regA.json.user.id;

    const regB = await api(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        username: 'draft_attacker_b',
        displayName: 'Draft Attacker B',
        password: 'Password123!',
        age: 24,
        email: 'draft_b@example.com',
      },
    });
    assert.equal(regB.status, 201, regB.text);
    const tokenB = regB.json.token;
    const idB = regB.json.user.id;

    // 1. User A uploads media and creates a draft referencing it
    const upA = await uploadBinaryPng(baseUrl, tokenA);
    assert.equal(upA.status, 201, upA.text);
    const mediaUrlA = upA.json.url;
    assert.ok(mediaUrlA.startsWith('/uploads/'));

    // Forged userId in POST /api/drafts body must be ignored (draft stays owned by session user A)
    const createA = await api(baseUrl, '/api/drafts', {
      method: 'POST',
      token: tokenA,
      body: {
        userId: idB,
        title: 'Owner Secret Clip',
        caption: 'My private draft caption',
        gameId: 'gta6',
        serverMediaUrl: mediaUrlA,
        storageLocation: 'server',
      },
    });
    assert.equal(createA.status, 201, createA.text);
    const draftIdA = createA.json.id;
    assert.ok(draftIdA.startsWith('draft-'));

    // 2. Draft media access control: owner A -> 200, stranger B -> 403, anonymous -> 403
    const fetchOwnerMedia = await fetch(`${baseUrl}${mediaUrlA}`, {
      headers: {Authorization: `Bearer ${tokenA}`},
    });
    assert.equal(fetchOwnerMedia.status, 200);
    const fetchOtherMedia = await fetch(`${baseUrl}${mediaUrlA}`, {
      headers: {Authorization: `Bearer ${tokenB}`},
    });
    assert.equal(fetchOtherMedia.status, 403);
    const fetchAnonMedia = await fetch(`${baseUrl}${mediaUrlA}`);
    assert.equal(fetchAnonMedia.status, 403);

    // 3. User B cannot attach User A's uploaded media URL to User B's draft
    const stealMediaDraft = await api(baseUrl, '/api/drafts', {
      method: 'POST',
      token: tokenB,
      body: {
        title: 'Stolen Media Draft',
        serverMediaUrl: mediaUrlA,
        storageLocation: 'server',
      },
    });
    assert.equal(stealMediaDraft.status, 403);

    // 4. User B cannot see A's draft in studio (even though forged userId: idB was sent)
    const studioB = await api(baseUrl, '/api/creator/studio', {token: tokenB});
    assert.equal(studioB.status, 200);
    assert.equal(studioB.json.drafts.some((d) => d.id === draftIdA), false);

    // 5. User B tries to overwrite/hijack User A's draft via POST /api/drafts with A's draft ID
    const hijackB = await api(baseUrl, '/api/drafts', {
      method: 'POST',
      token: tokenB,
      body: {
        id: draftIdA,
        title: 'HIJACKED BY B',
        caption: 'Overwritten',
        gameId: 'gta6',
      },
    });
    assert.equal(hijackB.status, 403, `Expected 403 on cross-user draft overwrite, got ${hijackB.status}: ${hijackB.text}`);

    // 6. User B tries to forge a non-existent custom draft ID
    const forgeB = await api(baseUrl, '/api/drafts', {
      method: 'POST',
      token: tokenB,
      body: {
        id: 'draft-custom-forged-id-999',
        title: 'Forged',
      },
    });
    assert.equal(forgeB.status, 404);

    // 7. User B tries to delete User A's draft
    const delB = await api(baseUrl, `/api/drafts/${encodeURIComponent(draftIdA)}`, {
      method: 'DELETE',
      token: tokenB,
    });
    assert.equal(delB.status, 403);

    // 8. Verify User A's draft is intact, then User A updates and deletes it legitimately
    const studioA1 = await api(baseUrl, '/api/creator/studio', {token: tokenA});
    assert.equal(studioA1.status, 200);
    const foundA = studioA1.json.drafts.find((d) => d.id === draftIdA);
    assert.ok(foundA);
    assert.equal(foundA.user_id, idA);
    assert.equal(foundA.title, 'Owner Secret Clip');
    assert.equal(foundA.caption, 'My private draft caption');

    const updateA = await api(baseUrl, '/api/drafts', {
      method: 'POST',
      token: tokenA,
      body: {
        id: draftIdA,
        title: 'Updated By Owner',
        caption: 'Updated caption',
        gameId: 'gta6',
        serverMediaUrl: mediaUrlA,
      },
    });
    assert.equal(updateA.status, 200, updateA.text);

    const studioA2 = await api(baseUrl, '/api/creator/studio', {token: tokenA});
    assert.equal(studioA2.json.drafts.find((d) => d.id === draftIdA)?.title, 'Updated By Owner');

    const delA = await api(baseUrl, `/api/drafts/${encodeURIComponent(draftIdA)}`, {
      method: 'DELETE',
      token: tokenA,
    });
    assert.equal(delA.status, 200);
    assert.equal((await api(baseUrl, `/api/drafts/${encodeURIComponent(draftIdA)}`, {method: 'DELETE', token: tokenA})).status, 404);

    // 9. WebSocket auth hardening: ?token= query param is ignored; Authorization header and auth frame work
    const wsQueryOnlyMsgs = await openWsAndCollect(
      `${wsBase}/ws/chat?token=${encodeURIComponent(tokenA)}`,
      {},
      [{type: 'live:join', roomId: 'room-test'}]
    );
    assert.equal(wsQueryOnlyMsgs.some((m) => m.type === 'ws:connected'), false);
    assert.equal(wsQueryOnlyMsgs.some((m) => m.type === 'chat:error' && m.errorCode === 'ERR_INVALID_LOGIN'), true);

    const wsHeaderMsgs = await openWsAndCollect(
      `${wsBase}/ws/chat`,
      {headers: {Authorization: `Bearer ${tokenA}`}}
    );
    assert.equal(wsHeaderMsgs.some((m) => m.type === 'ws:connected' && m.userId === idA), true);

    const wsFrameMsgs = await openWsAndCollect(
      `${wsBase}/ws/chat`,
      {},
      [{type: 'auth', token: tokenA}]
    );
    assert.equal(wsFrameMsgs.some((m) => m.type === 'ws:connected' && m.userId === idA), true);
  } finally {
    try {
      if (srv.pid) process.kill(-srv.pid, 'SIGTERM');
    } catch {
      // ignore if already exited
    }
    fs.rmSync(testRoot, {recursive: true, force: true});
  }
});

test('android and web security configuration invariants hold', () => {
  const manifest = fs.readFileSync('android_ficg/app/src/main/AndroidManifest.xml', 'utf8');
  assert.match(manifest, /android:usesCleartextTraffic="false"/);
  assert.match(manifest, /android:networkSecurityConfig="@xml\/network_security_config"/);
  assert.match(manifest, /android:allowBackup="false"/);

  const prodNetSec = fs.readFileSync('android_ficg/app/src/main/res/xml/network_security_config.xml', 'utf8');
  assert.match(prodNetSec, /cleartextTrafficPermitted="false"/);
  assert.doesNotMatch(prodNetSec, /cleartextTrafficPermitted="true"/);

  const gradle = fs.readFileSync('android_ficg/app/build.gradle.kts', 'utf8');
  assert.match(gradle, /"DEFAULT_BASE_URL",\\s*"\\\\"https:\\/\\/ais-dev-n5sy25ucnd3vdvqcc3qwwt-1015787591101\\.europe-west2\\.run\\.app\\\\""/);

  const tokenStore = fs.readFileSync(
    'android_ficg/app/src/main/java/com/faceintel/ficg/data/SecureTokenStore.kt',
    'utf8'
  );
  assert.match(tokenStore, /AndroidKeyStore/);
  assert.match(tokenStore, /throw SecurityException\(/);
  assert.match(tokenStore, /PRODUCTION_ORIGIN = "https:\\/\\/ais-dev-n5sy25ucnd3vdvqcc3qwwt-1015787591101\\.europe-west2\\.run\\.app"/);
  assert.match(tokenStore, /DECIMAL_OR_SHORT_IPV4_REGEX/);
  assert.match(tokenStore, /bare\.contains\(":"\)/);
  assert.match(tokenStore, /storage\.remove\(KEY_TOKEN\)/);

  const apiClient = fs.readFileSync(
    'android_ficg/app/src/main/java/com/faceintel/ficg/data/FicgApiClient.kt',
    'utf8'
  );
  assert.match(apiClient, /SCHEME_PREFIX_REGEX/);
  assert.match(apiClient, /ERR_REGISTER_TOKEN_STORAGE/);
  assert.doesNotMatch(apiClient, /\/ws\/chat\?token=/);

  const stringsKt = fs.readFileSync(
    'android_ficg/app/src/main/java/com/faceintel/ficg/i18n/FicgStrings.kt',
    'utf8'
  );
  assert.match(stringsKt, /ERR_REGISTER_TOKEN_STORAGE/);

  const authScreen = fs.readFileSync(
    'android_ficg/app/src/main/java/com/faceintel/ficg/ui/screens/ProfileAuthScreen.kt',
    'utf8'
  );
  assert.match(authScreen, /ERR_REGISTER_TOKEN_STORAGE/);

  const chatSocket = fs.readFileSync('src/services/chatSocket.ts', 'utf8');
  assert.doesNotMatch(chatSocket, /\?token=/);

  const serverSrc = fs.readFileSync('server.ts', 'utf8');
  assert.doesNotMatch(serverSrc, /reqUrl\.searchParams\.get\('token'\)/);

  const androidTest = fs.readFileSync(
    'android_ficg/app/src/test/java/com/faceintel/ficg/SecureTokenStoreSecurityTest.kt',
    'utf8'
  );
  assert.match(androidTest, /corruptedEncryptedTokenIsPurgedOnRead/);
  assert.match(androidTest, /serverUrlPolicyRejectsAllIpv6AndNonDecimalIpv4BypassForms/);
  assert.match(androidTest, /productionRestrictsToOfficialBackendOriginAndRejectsOtherDomains/);
});
