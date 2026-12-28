// 웹 푸시 (설치할 패키지 없음). 알림용 키는 ROOM_KEY에서 만들어 재시작해도 같습니다.
const crypto = require('crypto');
const b64 = b => Buffer.from(b).toString('base64url');
const unb = s => Buffer.from(String(s), 'base64url');
// 알려진 푸시 서비스 주소만 받습니다.
const HOSTS = /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
function valid(s) {
  try {
    const u = new URL(s.endpoint);
    return u.protocol === 'https:' && HOSTS.test(u.hostname) && s.endpoint.length < 1000 && unb(s.keys.p256dh).length === 65 && unb(s.keys.auth).length === 16;
  } catch { return false; }
}
function keys(secret) {
  const d = crypto.createHmac('sha256', secret).update('vapid').digest();
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(d);
  const pub = ecdh.getPublicKey();
  const key = crypto.createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', d: b64(d), x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33)) } });
  return { key, pub: b64(pub) };
}
const hkdf = (ikm, salt, info, len) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, len));
// RFC 8291 (aes128gcm)
function encrypt(sub, data) {
  const ua = unb(sub.keys.p256dh), as = crypto.createECDH('prime256v1'), asPub = as.generateKeys();
  const ikm = hkdf(as.computeSecret(ua), unb(sub.keys.auth), Buffer.concat([Buffer.from('WebPush: info\0'), ua, asPub]), 32);
  const salt = crypto.randomBytes(16);
  const c = crypto.createCipheriv('aes-128-gcm', hkdf(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), hkdf(ikm, salt, 'Content-Encoding: nonce\0', 12));
  const body = Buffer.concat([c.update(Buffer.concat([Buffer.from(data), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  return Buffer.concat([salt, Buffer.from([0, 0, 16, 0, asPub.length]), asPub, body]);
}
// 보내고 HTTP 상태 코드를 돌려줍니다. 404/410이면 없어진 구독입니다.
async function send(vapid, sub, message) {
  const head = b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claim = b64(JSON.stringify({ aud: new URL(sub.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: 'https://github.com/homansite/ai-meeting-room' }));
  const sig = b64(crypto.sign('sha256', Buffer.from(head + '.' + claim), { key: vapid.key, dsaEncoding: 'ieee-p1363' }));
  const r = await fetch(sub.endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000), body: encrypt(sub, JSON.stringify(message)),
    headers: { authorization: `vapid t=${head}.${claim}.${sig}, k=${vapid.pub}`, 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '86400', urgency: 'high' } });
  return r.status;
}
module.exports = { keys, send, valid, encrypt };
