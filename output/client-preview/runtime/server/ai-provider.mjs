const fallbackModel = 'gemini-flash-latest';
const approvedHosts = () => new Set(['inference.hetzner.com', 'api.openai.com',
  ...(process.env.AI_ALLOWED_PROVIDER_HOSTS || '').split(',').map(host => host.trim().toLowerCase()).filter(Boolean)]);

export function allowedProviderUrl(value) {
  const url = URL.parse(value || '');
  if (!url || url.username || url.password || url.search || url.hash || !/\/v1\/?$/.test(url.pathname)) return false;
  const trusted = process.env.AI_OPENAI_COMPAT_BASE_URL || process.env.HETZNER_BASE_URL;
  return Boolean(trusted && url.href.replace(/\/$/, '') === URL.parse(trusted)?.href.replace(/\/$/, '') ||
    url.protocol === 'https:' && (!url.port || url.port === '443') && approvedHosts().has(url.hostname.toLowerCase()));
}

export function redactChatText(value) {
  return value.replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, '[email]').replace(/\+?\d[\d\s().-]{7,}\d/g, '[number]');
}

async function request(provider, config, system, text) {
  const headers = { 'Content-Type': 'application/json' };
  let url, body;
  if (provider === 'gemini') {
    const key = config.geminiKey || process.env.GEMINI_API_KEY;
    if (!key) return '';
    const model = process.env.GEMINI_MODEL || fallbackModel;
    url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
    headers['x-goog-api-key'] = key;
    body = { systemInstruction: { parts: [{ text: system }] },
      contents: [{ parts: [{ text }] }], generationConfig: { temperature: 0.25, maxOutputTokens: 600 } };
  } else {
    const base = config.baseUrl || process.env.AI_OPENAI_COMPAT_BASE_URL || process.env.HETZNER_BASE_URL;
    const model = config.model || process.env.AI_OPENAI_COMPAT_MODEL || process.env.HETZNER_MODEL;
    if (!model || !allowedProviderUrl(base)) return '';
    const key = config.openAiKey || process.env.AI_OPENAI_COMPAT_API_KEY || process.env.HETZNER_API_KEY;
    if (key) headers.Authorization = 'Bearer ' + key;
    url = base.replace(/\/$/, '') + '/chat/completions';
    body = { model, messages: [{ role: 'system', content: system }, { role: 'user', content: text }], temperature: 0.25, max_tokens: 600 };
  }
  const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(10000) });
  if (!response.ok) return '';
  const data = await response.json();
  const answer = provider === 'gemini' ? data.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('') :
    data.choices?.[0]?.message?.content;
  return typeof answer === 'string' ? answer.trim().slice(0, 2000) : '';
}

export async function runStoreProvider(config, system, text) {
  const order = [...new Set([config.primary, config.fallback])].filter(provider => ['gemini', 'openai'].includes(provider));
  for (const provider of order) {
    try {
      const answer = await request(provider, config, system, redactChatText(text));
      if (answer) return answer;
    } catch { /* The configured fallback or built-in replies remain available. */ }
  }
  return '';
}
