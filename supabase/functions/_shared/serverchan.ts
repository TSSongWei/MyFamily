// @ts-nocheck
// 家序 · Server酱（ServerChan）推送
// SendKey 只存在于服务端环境变量，不写入前端。

export async function sendServerChan(sendKey: string, title: string, desp: string): Promise<any> {
  const url = `https://sctapi.ftqq.com/${encodeURIComponent(sendKey)}.send`;
  const body = new URLSearchParams({ title, desp });
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const text = await response.text();
  let data: any = null;
  try { data = JSON.parse(text); } catch { /* noop */ }
  if (!response.ok || !data || data.code !== 0) {
    throw new Error('SERVERCHAN_SEND_FAILED: ' + (data?.message || text.slice(0, 200)));
  }
  return data;
}
