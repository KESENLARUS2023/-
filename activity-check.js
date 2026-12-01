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

// 確認済みは当日の記録内容に紐付ける。追加・削除・修正後は自動で再確認する。
const activityBusyDates = new Set();
const activityDrafts = new Map();
function activityDayRows(date) {
  return records.filter(r => r.date === date && !isPlaceholderDate(r)).sort((a, b) => a.id.localeCompare(b.id));
}
function activityFingerprint(rows) {
  return JSON.stringify(rows.map(r => [r.id, r.date, r.name, r.category, r.role || '', r.location || '', r.duration || '', Number(r.amount), r.note || '']).sort((a, b) => a[0].localeCompare(b[0])));
}
function activityReviewed(rows) {
  return rows.length > 0 && rows[0].activityCheckReview?.fingerprint === activityFingerprint(rows);
}
function activitySelect(field, label, options, value) {
  return `<label>${label}<select name="${field}">${options.map(([v, text]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${text}</option>`).join('')}</select></label>`;
}
function activityEditor(r) {
  return `<form class="check-edit-form" data-record-id="${escapeHtml(r.id)}">
    <strong class="check-person">${escapeHtml(r.name)}</strong>
    ${activitySelect('category', '活動区分', [['practice','通常練習'],['weekend','土日祝日活動']], r.category)}
    <div class="check-practice-fields" ${r.category === 'practice' ? '' : 'hidden'}>${activitySelect('role', '役割', [['staff','スタッフ'],['main_coach','メインコーチ']], r.role || 'staff')}</div>
    <div class="check-weekend-fields" ${r.category === 'weekend' ? '' : 'hidden'}>${activitySelect('location', '活動場所', [['in','管内'],['out','管外']], r.location || 'in')}${activitySelect('duration', '拘束時間', [['half','半日'],['full','全日']], r.duration || 'half')}</div>
    <div class="check-save-area"><output class="check-amount">${yen(r.amount)}</output><button type="submit" class="check-save" disabled>変更を保存</button><button type="button" class="check-jump" data-cancel-edit>編集取消</button></div>
    <p class="check-edit-error" role="alert"></p>
  </form>`;
}
function activityPatch(form, original) {
  const values = new FormData(form);
  const category = values.get('category');
  const patch = category === 'practice'
    ? {category, role: values.get('role'), location: '', duration: ''}
    : {category, role: '', location: values.get('location'), duration: values.get('duration')};
  // 一覧で個別調整されている差額は保持する。
  const adjustment = Number(original.amount) - calcUnitAmount(original.category, original);
  patch.amount = calcUnitAmount(category, patch) + adjustment;
  return patch;
}
function renderActivityCheck(targetId, month) {
  const target = document.getElementById(targetId);
  const source = records.filter(r => !month || monthKey(r.date) === month);
  const issues = activityIssues(source);
  const dates = [...new Set(issues.map(i => i.date))];
  const pending = dates.filter(date => !activityReviewed(activityDayRows(date)));
  const reviewed = dates.filter(date => activityReviewed(activityDayRows(date)));
  const pendingIssues = issues.filter(i => pending.includes(i.date));
  const draftDates = [...new Set(source.filter(r => activityDrafts.has(r.id) && activityDrafts.get(r.id).before === activityFingerprint([r])).map(r => r.date))].filter(date => !dates.includes(date));
  target.className = 'activity-check' + (pending.length ? ' has-issues' : '');
  function dayCard(date, done) {
    const rows = activityDayRows(date), busy = activityBusyDates.has(date);
    return `<article class="check-day ${done ? 'check-reviewed' : ''}" data-day="${date}">
      <div class="check-day-header"><strong>${escapeHtml(formatListDate(date, !month))}</strong><span>${done ? '✓ 確認済み（例外日）' : draftDates.includes(date) ? '未保存の変更あり' : '要確認'}</span></div>
      ${issues.filter(i => i.date === date).map(i => `<p class="check-reason">${escapeHtml(i.title)}</p><p class="check-detail">${escapeHtml(i.detail)}</p>`).join('')}
      <details class="check-editor"><summary>この場で修正する</summary><p class="check-edit-hint">役割・活動場所・拘束時間を変更して保存できます。支給額も再計算します（個別の調整差額は保持）。</p>${rows.map(activityEditor).join('')}</details>
      <div class="check-day-actions"><button type="button" class="check-review-button" data-review="${done ? 'undo' : 'ok'}" ${busy || draftDates.includes(date) ? 'disabled' : ''}>${busy ? '保存中…' : done ? '確認済みを取り消す' : '確認OK（例外として扱う）'}</button><button type="button" class="check-jump" data-check-date="${date}">該当行を見る ↓</button></div>
      <p class="check-day-error" role="alert"></p>
    </article>`;
  }
  target.innerHTML = `<div class="check-heading"><div><span class="check-eyebrow">日付ごとの自動チェック</span><h2>${pending.length ? '⚠ 入力内容の確認が必要です' : '✓ 未確認のエラーはありません'}</h2></div><span class="check-count">${pending.length}日・${pendingIssues.length}件</span></div>
    <div class="check-rules"><span>月曜：メイン2人</span><span>水・木・金：メイン1人</span><span>土日：管内外・全半日を統一</span></div>
    <div class="check-days">${[...pending, ...draftDates].map(date => dayCard(date, false)).join('')}</div>
    ${reviewed.length ? `<details class="check-reviewed-list"><summary>確認済みの例外日 ${reviewed.length}日</summary>${reviewed.map(date => dayCard(date, true)).join('')}</details>` : ''}
    <p class="check-footnote">特殊な活動日は「確認OK」で確認済みにできます。記録が追加・削除・変更されると再確認になります。<br>記録のない日・日付不明の回数取込は対象外です。平日の土日祝日活動は人数チェックの対象外です。</p>`;
  target.querySelectorAll('.check-edit-form').forEach(form => {
    const original = records.find(r => r.id === form.dataset.recordId);
    const before = activityFingerprint([original]);
    form.addEventListener('change', () => {
      const practice = form.elements.category.value === 'practice';
      form.querySelector('.check-practice-fields').hidden = !practice;
      form.querySelector('.check-weekend-fields').hidden = practice;
      const patch = activityPatch(form, original);
      const dirty = Object.entries(patch).some(([key, value]) => (original[key] ?? '') !== value);
      form.dataset.dirty = String(dirty);
      if (dirty) activityDrafts.set(original.id, {before, values: Object.fromEntries(new FormData(form))});
      else activityDrafts.delete(original.id);
      form.querySelector('.check-amount').textContent = `${yen(original.amount)} → ${yen(patch.amount)}`;
      form.querySelector('.check-save').disabled = !dirty || activityBusyDates.has(original.date);
      form.closest('.check-day').querySelector('[data-review]').disabled = !!form.closest('.check-day').querySelector('[data-dirty="true"]');
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (activityBusyDates.has(original.date)) return;
      const error = form.querySelector('.check-edit-error');
      const current = records.find(r => r.id === original.id);
      if (!current || activityFingerprint([current]) !== before) {error.textContent = '他の操作で内容が変わりました。画面を更新してから修正してください。'; return;}
      const patch = activityPatch(form, original);
      if (!Number.isFinite(patch.amount) || patch.amount < 0) {error.textContent = '調整差額により支給額がマイナスになります。一覧で金額を確認してください。'; return;}
      activityBusyDates.add(original.date);
      form.querySelector('.check-save').disabled = true;
      error.textContent = '';
      try {
        await window.FirebaseData.updateRecord(original.id, patch);
        activityDrafts.delete(original.id);
        activityBusyDates.delete(original.date);
        rerenderAll();
        showToast('変更を保存しました');
      } catch (err) {
        error.textContent = '保存できませんでした。通信状態を確認して再度お試しください。';
        form.querySelector('.check-save').disabled = false;
      } finally { activityBusyDates.delete(original.date); }
    });
    form.querySelector('[data-cancel-edit]').addEventListener('click', () => { activityDrafts.delete(original.id); rerenderAll(); });
    const draft = activityDrafts.get(original.id);
    if (draft && draft.before === before) {
      Object.entries(draft.values).forEach(([key, value]) => { form.elements[key].value = value; });
      form.dispatchEvent(new Event('change'));
      form.closest('details').open = true;
    } else if (draft) activityDrafts.delete(original.id);
  });
  target.querySelectorAll('[data-review]').forEach(button => button.addEventListener('click', async () => {
    const card = button.closest('.check-day'), date = card.dataset.day;
    if (activityBusyDates.has(date) || card.querySelector('[data-dirty="true"]')) return;
    const rows = activityDayRows(date);
    if (!rows.length) return;
    activityBusyDates.add(date); button.disabled = true;
    const error = card.querySelector('.check-day-error');
    error.textContent = '';
    try {
      await window.FirebaseData.updateRecord(rows[0].id, {activityCheckReview: button.dataset.review === 'ok' ? {fingerprint: activityFingerprint(rows), reviewedAt: new Date().toISOString()} : null});
      activityBusyDates.delete(date);
      rerenderAll();
      showToast(button.dataset.review === 'ok' ? '例外日として確認済みにしました' : '確認済みを取り消しました');
    } catch (err) {
      error.textContent = '確認状態を保存できませんでした。再度お試しください。';
      button.disabled = false;
    } finally { activityBusyDates.delete(date); }
  }));
  target.querySelectorAll('[data-check-date]').forEach(button => button.addEventListener('click', () => {
    document.getElementById('list-name-filter').value = '';
    listMonthFilterTouched = true;
    populateMonthOptions('list-month-filter', monthKey(button.dataset.checkDate), true);
    document.querySelector('[data-tab="list"]').click();
    document.querySelector(`[data-activity-date="${button.dataset.checkDate}"]`)?.scrollIntoView({behavior: 'smooth', block: 'center'});
  }));
  return new Set(pending);
}
