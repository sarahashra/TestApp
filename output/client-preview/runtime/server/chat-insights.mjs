const stopWords = new Set([
  'the', 'and', 'are', 'for', 'from', 'your', 'you', 'with', 'this', 'that', 'what',
  'please', 'have', 'can', 'could', 'want', 'some', 'about', 'would', 'like', 'how',
  'على', 'انا', 'أنا', 'إلى', 'الى', 'ممكن', 'عشان', 'علي', 'ايه', 'هاي', 'شكرا',
]);

function count(map, key, text = key) {
  const previous = map.get(key);
  map.set(key, { text: previous?.text ?? text, count: (previous?.count ?? 0) + 1 });
}

function leading(map, limit) {
  return [...map.values()].sort((a, b) => b.count - a.count).slice(0, limit);
}

export function chatInsights(sessions) {
  const questions = new Map();
  const words = new Map();
  let userMessages = 0;
  let questionsFound = 0;
  for (const chat of sessions) {
    for (const message of chat.messages) {
      if (message.role !== 'customer' && message.role !== 'user') continue;
      userMessages++;
      const content = message.content.normalize('NFKC');
      for (const question of content.match(/[^.!?؟\n]+[?؟]+/gu) ?? []) {
        const text = question.trim().replace(/\s+/gu, ' ');
        if (text.length < 4) continue;
        questionsFound++;
        count(questions, text.toLocaleLowerCase().replace(/[?؟]+$/u, '').trim(), text);
      }
      for (const word of content.toLocaleLowerCase().match(/[\p{L}\p{M}]+/gu) ?? []) {
        const key = word.replace(/\p{M}/gu, '').replace(/ـ/gu, '');
        if (key.length >= 3 && !stopWords.has(key)) count(words, key, word.replace(/ـ/gu, ''));
      }
    }
  }
  return { analyzedSessions: sessions.length, userMessages, questionsFound,
    questions: leading(questions, 10), words: leading(words, 18) };
}
