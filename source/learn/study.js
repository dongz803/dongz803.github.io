import { plans, projects } from './plans.js';

const root = document.querySelector('#study');
const $ = selector => root.querySelector(selector);
const view = $('#study-view');
const key = 'keep-learning.study.v1';
const tabs = [...root.querySelectorAll('[data-page]')];
const escapeText = value => String(value).replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
}[c]));
const planList = Object.entries(plans);
const weeks = planList.flatMap(([plan, {weeks}]) => weeks.map(
  ([id, short, title, goal, tasks, refs, reading], index) =>
    ({id, short, title, goal, tasks, refs, reading, plan, index})
));
const lookup = new Map(weeks.map(w => [w.id, w]));
const currentWeeks = () => weeks.filter(w => w.plan === state.plan);
const currentWeek = () => lookup.get(state.at[state.plan]);
const initial = () => ({
  version: 1, plan: 'control',
  at: Object.fromEntries(planList.map(([id,p]) => [id,p.weeks[0][0]])),
  entries: {}
});
const blank = () => ({done:[], extra:[], note:'', edited:0});
const entry = w => state.entries[w.id] ??= blank();
const tasks = w => w.tasks.map((title,i) => ({id:'t'+i, title})).concat(entry(w).extra);
const date = t => new Date(t).toLocaleDateString('zh-CN', {year:'numeric',month:'short',day:'numeric'});
const taskCount = s => Object.values(s.entries).reduce((n,e) => n + e.done.length, 0);
const noteCount = s => Object.values(s.entries).filter(e => e.note.trim()).length;
const extraCount = s => Object.values(s.entries).reduce((n,e) => n + e.extra.length, 0);

// Parse only known plan and week IDs. Never restore arbitrary markup, links or scripts.
function validate(data) {
  function check(ok) { if (!ok) throw new Error('备份内容不完整或版本不兼容。'); }
  const clean = initial();
  check(data?.version === 1 && Object.hasOwn(plans,data.plan) && typeof data.plan === 'string');
  clean.plan = data.plan;
  for (const [id] of planList) {
    check(lookup.get(data.at?.[id])?.plan === id);
    clean.at[id] = data.at[id];
  }
  check(data.entries && typeof data.entries === 'object' && !Array.isArray(data.entries));
  for (const [id, e] of Object.entries(data.entries)) {
    const w = lookup.get(id);
    check(w && typeof e?.note === 'string' && Number.isSafeInteger(e.edited) && e.edited >= 0 && e.edited < 8640000000000000);
    check(Array.isArray(e.extra) && Array.isArray(e.done));
    const ids = new Set(w.tasks.map((_,i) => 't'+i));
    const extra = e.extra.map(t => {
      check(typeof t?.id === 'string' && /^u[a-z0-9-]{1,65}$/.test(t.id) && !ids.has(t.id));
      check(typeof t.title === 'string' && t.title.trim() && t.title.length <= 150);
      ids.add(t.id);
      return {id:t.id, title:t.title};
    });
    check(e.done.every(t => ids.has(t)));
    clean.entries[id] = {extra, note:e.note, edited:e.edited, done:[...new Set(e.done)]};
  }
  return clean;
}

let state = initial();
let page = 'weeks';
let saved = null;
let locked = false;
const alertBox = $('#study-message');
function warn(text) {
  alertBox.hidden = !text;
  alertBox.textContent = text;
  if (text && $('#save-state')) $('#save-state').textContent = '仅本页临时记录';
}
try {
  saved = localStorage.getItem(key);
  if (saved !== null) state = validate(JSON.parse(saved));
} catch {
  locked = true;
  warn('无法读取本地记录。新内容只在本页临时保留，请及时导出备份。');
}
function persist(replace = false) {
  if (locked && !replace) return false;
  try {
    if (!replace && localStorage.getItem(key) !== saved) {
      locked = true;
      warn('其他窗口更新了记录。本页已暂停保存，请先导出本页备份，再刷新查看最新内容。');
      return false;
    }
    const json = JSON.stringify(state);
    localStorage.setItem(key, json);
    saved = json;
    locked = false;
    warn('');
    return true;
  } catch {
    warn('浏览器无法保存。请在离开页面前导出完整备份。');
    return false;
  }
}
window.addEventListener('storage', event => {
  if ((event.key === key || event.key === null) && !locked && event.newValue !== saved) {
    if (document.activeElement?.matches('#week-note, #personal-task') || $('#study-dialog').open) {
      locked = true;
      warn('另一窗口更新了记录。为避免覆盖，本页已暂停保存。请导出备份后刷新。');
      return;
    }
    try {
      state = event.newValue === null ? initial() : validate(JSON.parse(event.newValue));
      saved = event.newValue;
      render();
    } catch {
      locked = true;
      warn('其他窗口写入了无法读取的记录。请先导出本页备份。');
    }
  }
});

const label = w => '第 ' + (w.index + 1) + ' 周';
const jump = (w, text) => `<button type="button" data-week="${w.id}" class="jump">${text} ↗</button>`;
const external = (url, text) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${text} <span aria-hidden="true">↗</span></a>`;
const repoLink = id => external('https://github.com/'+projects[id][1], projects[id][0]);
const counter = w => entry(w).done.length + ' / ' + tasks(w).length;

$('#study-plan').innerHTML = planList.map(([id,p]) =>
  `<option value="${id}">${p.title} · ${p.weeks.length} 周</option>`).join('');
$('#study-plan').onchange = e => {
  state.plan = e.target.value;
  persist();
  page = 'weeks';
  render();
};
function stats() {
  const list = currentWeeks();
  const count = list.reduce((n,w) => n + entry(w).done.length,0);
  const total = list.reduce((n,w) => n + tasks(w).length,0);
  $('#study-pct').textContent = (count === total ? 100 : Math.floor(100*count/total)) + '%';
  $('#study-progress').textContent = count + ' / ' + total + ' 项已完成';
  $('#study-bar').max = total;
  $('#study-bar').value = count;
  if (page !== 'weeks') return;
  const current = currentWeek();
  $('#week-count').textContent = counter(current) + ' 项';
  for (const w of list) {
    const btn = view.querySelector('[data-row="' + w.id + '"]');
    btn.classList.toggle('finished', entry(w).done.length === tasks(w).length);
    btn.querySelector('small').textContent = counter(w);
    btn.setAttribute('aria-label', label(w)+' '+w.short+' 已完成 '+counter(w));
  }
  $('#week-picker').innerHTML = list.map(w =>
    `<option value="${w.id}">${label(w)} · ${w.short}（${counter(w)}）</option>`).join('');
  $('#week-picker').value = current.id;
}

function go(id, focusNote = false) {
  const w = lookup.get(id);
  state.plan = w.plan;
  state.at[w.plan] = w.id;
  page = 'weeks';
  persist();
  render();
  if (focusNote) {
    $('#week-note').focus({preventScroll:true});
    $('#week-note').scrollIntoView({block:'center'});
  } else {
    const anchor = $('.study-nav');
    if (anchor.getBoundingClientRect().top < 0) anchor.scrollIntoView({block:'start'});
    $('#week-heading').focus({preventScroll:true});
  }
}

function renderWeek() {
  const w = currentWeek();
  const e = entry(w);
  const list = currentWeeks();
  const weekButton = (i, title) => `<button class="arrow" type="button" ${list[i] ? 'data-week="'+list[i].id+'"' : 'disabled'} aria-label="${title}">${i<w.index?'←':'→'}</button>`;
  view.innerHTML = `<div class="week-layout">
    <aside class="week-rail">
      <div class="rail-title">每周安排</div>
      <div class="week-rows">${list.map(item => `<button type="button" data-row="${item.id}" data-week="${item.id}" ${w===item?'aria-current="step"':''}>
        <span class="week-no">${String(item.index+1).padStart(2,'0')}</span><span>${item.short}</span><small></small></button>`).join('')}</div>
    </aside>
    <div class="week-main">
      <div class="week-jump">
        <span class="week-label">${label(w)}<span> / ${list.length}</span></span>
        <select id="week-picker" aria-label="选择周次"></select>
        <div class="actions">${weekButton(w.index-1,'上一周')}${weekButton(w.index+1,'下一周')}</div>
      </div>
      <h2 id="week-heading" tabindex="-1">${w.title}</h2>
      <p class="goal">${w.goal}</p>
      <div class="subhead"><h3>本周任务</h3><span id="week-count"></span></div>
      <div class="task-list">${tasks(w).map(t =>
        `<div class="task"><label><input type="checkbox" data-task="${t.id}" ${e.done.includes(t.id)?'checked':''}><span>${escapeText(t.title)}</span></label>
        ${t.id.startsWith('u')?`<button type="button" class="remove-task" data-remove="${t.id}" aria-label="删除个人任务">×</button>`:''}</div>`).join('')}</div>
      <details class="add-task"><summary>＋ 添加任务</summary>
        <form id="personal-form"><input type="text" id="personal-task" autocomplete="off" placeholder="写下要补充的任务" aria-label="新任务" maxlength="150" required><button type="submit" class="primary">添加</button></form>
      </details>
      <div class="resources">
        <div class="subhead"><h3>相关开源项目</h3>${w.reading ? external(w.reading[1],w.reading[0]):''}</div>
        <div class="repo-pills">${w.refs.map(repoLink).join('')}</div>
      </div>
      <div class="subhead"><h3><label for="week-note">本周笔记</label></h3><span id="save-state" role="status"></span></div>
      <textarea id="week-note" rows="5" placeholder="记录学到的方法、实验结果和下一步想解决的问题…" spellcheck="false"></textarea>
    </div></div>`;
  $('#week-picker').onchange = event => go(event.target.value);
  $('#personal-form').onsubmit = event => {
    event.preventDefault();
    const input = $('#personal-task');
    const title = input.value.trim();
    if (!title) { input.focus(); return; }
    e.extra.push({id:'u'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2), title});
    persist();
    render();
  };
  const note = $('#week-note');
  note.value = e.note;
  const status = () => $('#save-state').textContent = alertBox.hidden
    ? (e.edited ? '已保存到本机 · '+ date(e.edited) : '自动保存在本机') : '仅本页临时记录';
  status();
  note.oninput = () => {
    e.note = note.value;
    e.edited = Date.now();
    persist();
    status();
  };
}

function searchBox(placeholder) {
  return `<input type="search" class="study-search" aria-label="${placeholder}" placeholder="${placeholder}">`;
}
function renderProjects() {
  const groups = [...new Set(Object.values(projects).map(p => p[2]))];
  view.innerHTML = `<div class="filters">${searchBox('搜索项目、技术或用途')}<select id="study-group" aria-label="项目分类">
    <option value="">全部方向</option>${groups.map(group=>`<option>${group}</option>`).join('')}</select></div>
    <div class="list-meta" role="status"></div><div class="repo-grid"></div>`;
  function apply() {
    const query = $('.study-search').value.trim().toLowerCase();
    const category = $('#study-group').value;
    const matches = Object.entries(projects).filter(([,p]) =>
      (!category || p[2] === category) && p.join(' ').toLowerCase().includes(query));
    $('.list-meta').textContent = matches.length + ' 个开源项目';
    $('.repo-grid').innerHTML = matches.map(([id,[name,repo,group,summary]]) => {
      const related = weeks.filter(w => w.refs.includes(id));
      const refs = planList.map(([p]) => {
        const found = related.filter(w=>w.plan===p);
        if (!found.length) return '';
        const target = found.find(w => w.id === state.at[p]) || found[0];
        return jump(target, (p==='control'?'近期':'长期')+' · '+label(target));
      });
      return `<article class="repo-item"><div class="subhead"><h3>${repoLink(id)}</h3><span>${group}</span></div>
        <div class="origin-name">${repo}</div><p>${summary}</p><div class="actions">${refs.join('')}</div></article>`;
    }).join('') || '<div class="no-records">没有找到匹配的项目，请换个关键词。</div>';
  }
  $('.study-search').oninput = apply;
  $('#study-group').onchange = apply;
  apply();
}
function renderNotes() {
  view.innerHTML = `<div class="filters">${searchBox('搜索两套计划的笔记')}<button class="primary" id="write-note">写本周笔记</button></div>
    <div class="list-meta" role="status"></div><div id="note-results"></div>`;
  $('#write-note').onclick = () => go(currentWeek().id, true);
  function apply() {
    const query = $('.study-search').value.trim().toLowerCase();
    const found = weeks.filter(w => entry(w).note.trim() &&
      [plans[w.plan].title,w.title,w.short,entry(w).note].join(' ').toLowerCase().includes(query))
      .sort((a,b) => entry(b).edited-entry(a).edited);
    $('.list-meta').textContent = found.length + ' 篇周笔记';
    $('#note-results').innerHTML = found.map(w => `<button class="note-result" data-note="${w.id}">
      <span class="subhead"><span>${plans[w.plan].title} · ${label(w)}</span><span>${date(entry(w).edited)}</span></span>
      <strong>${w.title}</strong><span class="excerpt">${escapeText(entry(w).note)}</span></button>`).join('')
      || `<div class="no-records">${query ? '没有匹配的笔记。' : '每周的笔记会按最近编辑时间汇总在这里。'}</div>`;
  }
  $('.study-search').oninput = apply;
  apply();
}
function render() {
  $('#study-plan').value = state.plan;
  tabs.forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.page === page)));
  if (page === 'weeks') renderWeek();
  if (page === 'repos') renderProjects();
  if (page === 'notes') renderNotes();
  stats();
  if (page === 'weeks') {
    const rail = $('.week-rows');
    const row = rail.querySelector('[aria-current]');
    if (row && rail.scrollHeight > rail.clientHeight) {
      rail.scrollTop = row.getBoundingClientRect().top - rail.getBoundingClientRect().top - (rail.clientHeight - row.offsetHeight)/2;
    }
  }
}
tabs.forEach(tab => tab.onclick = () => {
  page = tab.dataset.page;
  render();
});
view.onchange = event => {
  if (!event.target.matches('input[data-task]')) return;
  const box = event.target;
  const e = entry(currentWeek());
  const done = new Set(e.done);
  if (box.checked) done.add(box.dataset.task);
  else done.delete(box.dataset.task);
  e.done = [...done];
  persist();
  stats();
};
view.onclick = event => {
  const b = event.target.closest('button');
  if (!b) return;
  if (b.dataset.week) go(b.dataset.week);
  if (b.dataset.note) go(b.dataset.note, true);
  if (b.dataset.remove && window.confirm('删除这一项个人任务及其完成记录？')) {
    const e = entry(currentWeek());
    e.extra = e.extra.filter(t => t.id !== b.dataset.remove);
    e.done = e.done.filter(id => id !== b.dataset.remove);
    persist();
    render();
  }
};

function download(text, extension) {
  const blob = new Blob([text], {type:(extension === 'json' ? 'application/json':'text/markdown')+';charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = '学习空间-'+ new Date().toLocaleDateString('sv-SE') +'.'+extension;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

const dialog = $('#study-dialog');
const info = $('#read-info');
const confirmImport = $('#restore-json');
const reader = $('#read-json');
let pending;
$('#study-backup').onclick = () => {
  pending = null;
  reader.value = '';
  info.textContent = '';
  confirmImport.hidden = true;
  $('#save-md').disabled = noteCount(state) === 0;
  dialog.showModal();
};
$('#close-dialog').onclick = () => dialog.close();
$('#save-json').onclick = () => download(JSON.stringify(state,null,2),'json');
$('#save-md').onclick = () => {
  const lines = ['# 学习笔记'];
  for (const w of weeks) {
    const e = entry(w);
    if (e.note.trim()) lines.push('## '+plans[w.plan].title+' · '+label(w)+' '+w.title, date(e.edited),e.note);
  }
  download(lines.join('\n\n')+'\n','md');
};
reader.onchange = async () => {
  pending = null;
  confirmImport.hidden = true;
  info.textContent = '';
  const file = reader.files[0];
  if (!file) return;
  try {
    if (file.size > 16 * 1024 * 1024) throw new Error();
    const parsed = validate(JSON.parse(await file.text()));
    if (file !== reader.files[0]) return;
    pending = parsed;
    info.textContent = `备份内有 ${taskCount(parsed)} 项已完成、${extraCount(parsed)} 项个人任务、${noteCount(parsed)} 篇笔记。恢复会替换当前浏览器里的两套记录，建议先导出原有备份。`;
    confirmImport.hidden = false;
  } catch {
    info.textContent = '无法读取。请选择由学习空间导出的有效 JSON 备份（最大 16 MB）。本地记录未改变。';
  }
};
confirmImport.onclick = () => {
  if (!pending) return;
  const previous = state;
  state = pending;
  if (!persist(true)) {
    state = previous;
    info.textContent = '恢复失败，原记录已保留。请检查浏览器存储空间。';
    return;
  }
  page = 'weeks';
  render();
  dialog.close();
};
render();
