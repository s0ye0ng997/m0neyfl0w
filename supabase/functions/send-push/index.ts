// M0NEY FL0W 푸시 알림 보내기 (Supabase Edge Function)
// - pg_cron이 5분마다 부릅니다(supabase/push.sql). 호출 비밀 값이 맞을 때만 동작해요.
// - 보낼 차례인 알림을 push_claim_due()로 꺼내 Web Push로 보내요. 같은 알림은 하루 한 번만 꺼내져요.
// - 문구에는 금액·분류를 넣지 않아요. 서버는 내역을 모르고, 잠금 화면에 보여도 안전하게요.
//
// 배포: verify_jwt 끄기(pg_cron은 로그인 토큰 없이 부름)
//   Supabase에는 이름 ‘quick-function’으로 배포돼 있어요(push.sql의 호출 주소와 같아야 해요)
//   supabase functions deploy quick-function --no-verify-jwt
// 비밀 값(Edge Function Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';

const MESSAGES: Record<string, { title: string; body: string; tag: string; ttl: number }> = {
  remind: { title: '오늘 쓴 돈, 적으셨나요? ✍️', body: '적어야 산다! 잊기 전에 1분만 기록해 두세요.', tag: 'remind', ttl: 4 * 3600 },
  pay: { title: '오늘은 월급날이에요 🎉', body: '이번 달 자금 계획을 세워 볼까요? 고정지출부터 확인해 보세요.', tag: 'pay', ttl: 6 * 3600 },
  bill: { title: '내일 빠져나갈 돈이 있어요 💳', body: '고정지출·적금 이체 전에 통장 잔액을 확인해 보세요.', tag: 'bill', ttl: 6 * 3600 },
};

Deno.serve(async req => {
  if (req.method !== 'POST') return new Response('method', { status: 405 });
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  const secret = req.headers.get('x-cron-secret') || '';
  if (!/^[0-9a-f]{64}$/.test(secret)) return new Response('forbidden', { status: 403 });
  const { data: ok } = await sb.rpc('push_cron_ok', { p_secret: secret });
  if (ok !== true) return new Response('forbidden', { status: 403 });

  const pub = Deno.env.get('VAPID_PUBLIC_KEY'), priv = Deno.env.get('VAPID_PRIVATE_KEY');
  if (!pub || !priv) return new Response('vapid keys missing', { status: 500 });
  webpush.setVapidDetails('https://www.m0neyfl0w.com', pub, priv);

  const { data: due, error } = await sb.rpc('push_claim_due');
  if (error) return new Response('claim failed: ' + error.message, { status: 500 });
  const list = (due || []) as { endpoint: string; p256dh: string; auth: string; kind: string }[];

  let sent = 0, gone = 0, failed = 0;
  for (let i = 0; i < list.length; i += 50) {
    await Promise.all(list.slice(i, i + 50).map(async n => {
      const m = MESSAGES[n.kind]; if (!m) return;
      try {
        await webpush.sendNotification({ endpoint: n.endpoint, keys: { p256dh: n.p256dh, auth: n.auth } },
          JSON.stringify({ title: m.title, body: m.body, tag: m.tag, url: '/' }), { TTL: m.ttl, urgency: 'normal' });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        const isGone = code === 404 || code === 410;
        if (isGone) gone++; else failed++;
        await sb.rpc('push_report', { p_endpoint: n.endpoint, p_gone: isGone });
      }
    }));
  }
  return Response.json({ due: list.length, sent, gone, failed });
});
