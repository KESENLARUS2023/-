'use strict';

// 日付不明の月別取込は曜日によるチェックに使わない。
function activityIssues(source) {
  const days = new Map();
  source.filter(r => !isPlaceholderDate(r)).forEach(r => {
    if (!days.has(r.date)) days.set(r.date, []);
    days.get(r.date).push(r);
  });
  const issues = [];
  [...days].sort(([a], [b]) => a.localeCompare(b)).forEach(([date, rows]) => {
    const weekday = new Date(date + 'T12:00:00').getDay();
    const expected = weekday === 1 ? 2 : [3, 4, 5].includes(weekday) ? 1 : null;
    const practice = rows.filter(r => r.category === 'practice');
    if (expected !== null && practice.length) {
      const count = new Set(practice.filter(r => r.role === 'main_coach').map(r => r.name)).size;
      if (count !== expected) issues.push({date, title: `メインコーチが${count}人です（基本は${expected}人）`, detail: practice.map(r => `${r.name}：${r.role === 'main_coach' ? 'メイン' : 'スタッフ'}`).join(' ／ ')});
    }
    if ([0, 6].includes(weekday)) {
      const weekend = rows.filter(r => r.category === 'weekend');
      const placeDiff = new Set(weekend.map(r => r.location)).size > 1;
      const timeDiff = new Set(weekend.map(r => r.duration)).size > 1;
      if (placeDiff || timeDiff) issues.push({date, title: [placeDiff ? '管内・管外' : '', timeDiff ? '全日・半日' : ''].filter(Boolean).join('と') + 'が揃っていません', detail: weekend.map(r => `${r.name}：${r.location === 'in' ? '管内' : '管外'}・${r.duration === 'half' ? '半日' : '全日'}`).join(' ／ ')});
      if (practice.length) issues.push({date, title: '土日に「通常練習」の記録があります', detail: practice.map(r => r.name).join('・') + 'の活動区分を確認してください。'});
    }
  });
  return issues;
}

function renderActivityCheck(targetId, month) {
  const target = document.getElementById(targetId);
  const source = records.filter(r => !month || monthKey(r.date) === month);
  const issues = activityIssues(source);
  const days = new Set(issues.map(i => i.date));
  target.className = 'activity-check' + (issues.length ? ' has-issues' : '');
  target.innerHTML = `<div class="check-heading"><div><span class="check-eyebrow">日付ごとの自動チェック</span><h2>${issues.length ? `⚠ 入力内容の確認が必要です` : '✓ 入力内容に不一致はありません'}</h2></div><span class="check-count">${days.size}日・${issues.length}件</span></div>
    <div class="check-rules"><span>月曜：メイン2人</span><span>水・木・金：メイン1人</span><span>土日：管内外・全半日を統一</span></div>
    ${issues.length ? `<div class="check-items">${issues.map(i => `<div class="check-item"><div class="check-date">${escapeHtml(formatListDate(i.date, !month))}</div><div class="check-message"><strong>${escapeHtml(i.title)}</strong><p>${escapeHtml(i.detail)}</p></div><button type="button" class="check-jump" data-check-date="${escapeHtml(i.date)}">該当行を見る ↓</button></div>`).join('')}</div>` : ''}
    <p class="check-footnote">登録済みの参加者全員を確認します。入力途中・例外日は内容をご確認ください。保存はできます。<br>記録のない日・日付不明の回数取込は対象外です。平日の土日祝日活動は人数チェックの対象外です。</p>`;
  target.querySelectorAll('[data-check-date]').forEach(button => button.addEventListener('click', () => {
    document.getElementById('list-name-filter').value = '';
    listMonthFilterTouched = true;
    populateMonthOptions('list-month-filter', monthKey(button.dataset.checkDate), true);
    document.querySelector('[data-tab="list"]').click();
    document.querySelector(`[data-activity-date="${button.dataset.checkDate}"]`)?.scrollIntoView({behavior: 'smooth', block: 'center'});
  }));
  return days;
}
