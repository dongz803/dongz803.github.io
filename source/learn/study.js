import { plans } from './catalog.js?v=3';
import { projects } from './plans.js?v=2';

const root = document.querySelector('#study');
const $ = selector => root.querySelector(selector);
const view = $('#study-panel');
const key = 'keep-learning.study.v1';
const tabs = [...root.querySelectorAll('[data-page]')];
const escapeText = value => String(value).replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
}[c]));
const planList = Object.entries(plans);
const weeks = planList.flatMap(([,p]) => p.weeks);
const lookup = new Map(weeks.map(w => [w.id, w]));
const lesson = lookup.get(root.dataset.lesson);
// Keep the retired lessons out of the syllabus without discarding old backups.
const archive = new Map([['jacobian','原控制计划 · 第 1 周'], ['servo','原控制计划 · 第 2 周']]);
const initial = () => ({
  version: 3, plan: 'rl',
  at: Object.fromEntries(planList.map(([id,p]) => [id,p.weeks[0].id])),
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
  const legacy = data?.version === 1;
  check([1, 2, 3].includes(data?.version) && typeof data.plan === 'string' && Object.hasOwn(plans,data.plan));
  const combined = data.version < 3;
  clean.plan = legacy ? 'rl' : data.plan;
  for (const [id] of planList) {
    if ((legacy && id === 'rl') || (combined && id === 'vla')) continue;
    const at = data.at?.[id];
    // Earlier versions had one bookmark for both the RL lab and VLA.
    if (combined && id === 'long' && lookup.get(at)?.plan === 'vla') {
      clean.at.vla = at;
      if (data.plan === 'long') clean.plan = 'vla';
      continue;
    }
    if (id === 'control' && archive.has(at)) continue;
    check(lookup.get(at)?.plan === id);
    clean.at[id] = at;
  }
  check(data.entries && typeof data.entries === 'object' && !Array.isArray(data.entries));
  for (const [id, e] of Object.entries(data.entries)) {
    const w = lookup.get(id);
    check((w || archive.has(id)) && typeof e?.note === 'string' && Number.isSafeInteger(e.edited) && e.edited >= 0 && e.edited < 8640000000000000);
    check(Array.isArray(e.extra) && Array.isArray(e.done));
    const ids = new Set((w?.tasks || [0,1,2]).map((_,i) => 't'+i));
    const extra = e.extra.map(t => {
      check(typeof t?.id === 'string' && /^u[a-z0-9-]{1,65}$/.test(t.id) && !ids.has(t.id));
      check(typeof t.title === 'string' && t.title.trim() && t.title.length <= 150);
      ids.add(t.id);
      return {id:t.id, title:t.title};
    });
    check(e.done.every(t => ids.has(t)));
    clean.entries[id] = {extra, note:e.note, edited:e.edited, done:[...new Set(e.done)]};
  }
  // Recover the other route from the last edited note, or the last practiced unit.
  if (combined) {
    const other = lookup.get(data.at.long).plan === 'vla' ? 'long' : 'vla';
    const candidates = plans[other].weeks.filter(w => {
      const e = clean.entries[w.id];
      return e && (e.note.trim() || e.done.length || e.extra.length);
    });
    const recent = candidates.sort((a,b) => clean.entries[a.id].edited - clean.entries[b.id].edited).pop();
    if (recent) clean.at[other] = recent.id;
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

const jump = (w, text) => `<a href="${w.url}" class="jump">${text} →</a>`;
const external = (url, text) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${text} <span aria-hidden="true">↗</span></a>`;
const repoLink = id => external('https://github.com/'+projects[id][1], projects[id][0]);
function updateDirectory() {
  for (const a of root.querySelectorAll('[data-row]')) {
    const w = lookup.get(a.dataset.row);
    const record = state.entries[w.id];
    const finished = record && record.done.length === w.tasks.length + record.extra.length;
    a.classList.toggle('finished', Boolean(finished));
    a.setAttribute('aria-label', w.label + ' ' + w.short + (finished ? ' 已完成' : ''));
  }
  const start = $('#start');
  if (start) {
    const next = lookup.get(state.at[root.dataset.plan]);
    start.href = next.url;
    start.textContent = (state.entries[next.id] ? '继续学习 · ' : '开始') + next.label + ' →';
  }
}
function saveLesson() {
  state.plan = lesson.plan;
  state.at[lesson.plan] = lesson.id;
  persist();
}
function renderTasks() {
  const e = entry(lesson);
  const list = tasks(lesson);
  $('#week-count').textContent = e.done.length + ' / ' + list.length + ' 项';
  $('.task-list').innerHTML = list.map(t =>
    `<div class="task"><label><input type="checkbox" data-task="${t.id}" ${e.done.includes(t.id)?'checked':''}><span>${escapeText(t.title)}</span></label>
    ${t.id.startsWith('u')?`<button type="button" class="remove-task" data-remove="${t.id}" aria-label="删除个人任务">×</button>`:''}</div>`).join('');
  updateDirectory();
}
function renderLesson() {
  const e = entry(lesson);
  renderTasks();
  $('.repo-pills').innerHTML = lesson.refs.map(repoLink).join('');
  $('.task-list').onchange = event => {
    const box = event.target;
    if (!box.matches('input[data-task]')) return;
    const done = new Set(e.done);
    if (box.checked) done.add(box.dataset.task);
    else done.delete(box.dataset.task);
    e.done = [...done];
    saveLesson();
    $('#week-count').textContent = e.done.length + ' / ' + tasks(lesson).length + ' 项';
    updateDirectory();
  };
  $('.task-list').onclick = event => {
    const id = event.target.closest('[data-remove]')?.dataset.remove;
    if (!id || !window.confirm('删除这一项个人任务及其完成记录？')) return;
    e.extra = e.extra.filter(t => t.id !== id);
    e.done = e.done.filter(t => t !== id);
    saveLesson();
    renderTasks();
  };
  $('#personal-form').onsubmit = event => {
    event.preventDefault();
    const input = $('#personal-task');
    const title = input.value.trim();
    if (!title) { input.focus(); return; }
    e.extra.push({id:'u'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2), title});
    input.value = '';
    saveLesson();
    renderTasks();
  };
  const note = $('#week-note');
  note.value = e.note;
  const status = () => $('#save-state').textContent = alertBox.hidden
    ? (e.edited ? '已保存到本机 · '+ date(e.edited) : '自动保存在本机') : '仅本页临时记录';
  status();
  note.oninput = () => {
    e.note = note.value;
    e.edited = Date.now();
    saveLesson();
    status();
  };
}

function searchBox(placeholder) {
  return `<input type="search" class="study-search" aria-label="${placeholder}" placeholder="${placeholder}">`;
}
function routeFilter() {
  return `<select id="route-filter" aria-label="按学习路线筛选">
    <option value="">全部路线</option>${planList.map(([id,p]) => `<option value="${id}">${p.short}</option>`).join('')}</select>`;
}
function renderProjects() {
  const groups = [...new Set(Object.values(projects).map(p => p[2]))];
  view.innerHTML = `<div class="filters">${searchBox('搜索项目、技术或用途')}${routeFilter()}<select id="study-group" aria-label="项目分类">
    <option value="">全部方向</option>${groups.map(group=>`<option>${group}</option>`).join('')}</select></div>
    <div class="list-meta" role="status"></div><div class="repo-grid"></div>`;
  function apply() {
    const query = $('.study-search').value.trim().toLowerCase();
    const category = $('#study-group').value;
    const route = $('#route-filter').value;
    const matches = Object.entries(projects).filter(([id,p]) =>
      (!route || plans[route].weeks.some(w => w.refs.includes(id))) &&
      (!category || p[2] === category) && p.join(' ').toLowerCase().includes(query));
    $('.list-meta').textContent = matches.length + ' 个开源项目';
    $('.repo-grid').innerHTML = matches.map(([id,[name,repo,group,summary]]) => {
      const related = weeks.filter(w => w.refs.includes(id));
      const refs = planList.map(([p]) => {
        if (route && route !== p) return '';
        const found = related.filter(w=>w.plan===p);
        if (!found.length) return '';
        const target = found.find(w => w.id === state.at[p]) || found[0];
        return jump(target, ({rl:'教材', control:'车臂', long:'强化学习', vla:'VLA'})[p]+' · '+target.label);
      });
      return `<article class="repo-item"><div class="subhead"><h3>${repoLink(id)}</h3><span>${group}</span></div>
        <div class="origin-name">${repo}</div><p>${summary}</p><div class="actions">${refs.join('')}</div></article>`;
    }).join('') || '<div class="no-records">没有找到匹配的项目，请换个关键词。</div>';
  }
  $('.study-search').oninput = apply;
  $('#route-filter').onchange = apply;
  $('#study-group').onchange = apply;
  apply();
}
function renderNotes() {
  view.innerHTML = `<div class="filters">${searchBox('搜索章节和每周笔记')}${routeFilter()}<a class="primary" id="write-note">写笔记</a></div>
    <div class="list-meta" role="status"></div><div id="note-results"></div><div id="old-notes"></div>`;
  function apply() {
    const query = $('.study-search').value.trim().toLowerCase();
    const route = $('#route-filter').value;
    const current = (lesson && (!route || route === lesson.plan)) ? lesson : lookup.get(state.at[route || root.dataset.plan]);
    $('#write-note').href = current.url + '#week-note';
    const found = weeks.filter(w => (!route || w.plan === route) && state.entries[w.id]?.note.trim() &&
      [plans[w.plan].title,w.title,w.short,w.label,entry(w).note].join(' ').toLowerCase().includes(query))
      .sort((a,b) => entry(b).edited-entry(a).edited);
    const retired = route && route !== 'control' ? [] : [...archive].filter(([id,name]) => {
      const e = state.entries[id];
      return e && (e.note.trim() || e.extra.length || e.done.length) &&
        [name, e.note, ...e.extra.map(t=>t.title)].join(' ').toLowerCase().includes(query);
    });
    $('.list-meta').textContent = found.length + ' 篇笔记' + (retired.length ? ' · '+retired.length+' 条历史记录' : '');
    $('#note-results').innerHTML = found.map(w => `<a class="note-result" data-note="${w.id}" href="${w.url}#week-note">
      <span class="subhead"><span>${plans[w.plan].title} · ${w.label}</span><span>${date(entry(w).edited)}</span></span>
      <strong>${w.title}</strong><span class="excerpt">${escapeText(entry(w).note)}</span></a>`).join('')
      || (retired.length ? '' : `<div class="no-records">${query ? '没有匹配的笔记。' : '在任意章节或实践周写下笔记，就能在这里按最近编辑时间查看。'}</div>`);
    $('#old-notes').innerHTML = retired.map(([id,name]) => {
      const e = state.entries[id];
      return `<details class="archive"><summary>${name} · 历史记录</summary>
        <p>已完成 ${e.done.length} 项</p>${e.extra.map(t=>`<p>${e.done.includes(t.id)?'✓':'○'} ${escapeText(t.title)}</p>`).join('')}
        <p class="archived-text">${escapeText(e.note)}</p></details>`;
    }).join('');
  }
  $('.study-search').oninput = apply;
  $('#route-filter').onchange = apply;
  apply();
}
function render() {
  tabs.forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.page === page)));
  $('#study-view').hidden = page !== 'weeks';
  view.hidden = page === 'weeks';
  if (page === 'repos') renderProjects();
  if (page === 'notes') renderNotes();
  if (page === 'weeks') {
    if (lesson) renderLesson();
    else updateDirectory();
  }
}
tabs.forEach(tab => tab.onclick = () => {
  page = tab.dataset.page;
  render();
});
function focusNote() {
  if (location.hash !== '#week-note' || !lesson) return;
  page = 'weeks';
  render();
  $('#week-note').focus({preventScroll:true});
  $('#week-note').scrollIntoView({block:'center'});
}
root.addEventListener('click', event => {
  const link = event.target.closest('a');
  if (link?.hash === '#week-note' && link.pathname === location.pathname && location.hash === link.hash) {
    focusNote();
  }
});
window.addEventListener('hashchange', focusNote);
// On mobile, keep the chapter contents one tap away without burying the lesson.
const directory = $('.directory');
let compact;
new ResizeObserver(([size]) => {
  const small = size.contentRect.width < 636;
  if (small !== compact) {
    compact = small;
    directory.open = !small;
  }
}).observe(root);

if ($('#align-demo')) {
  const cells = [...root.querySelectorAll('.track span')];
  const moves = [...root.querySelectorAll('[data-move]')];
  let position, steps, score;
  function move(dx) {
    position += dx;
    const outside = Math.abs(position) > 6;
    const reward = -1 + (position === 0 ? 10 : outside ? -10 : 0);
    if (dx) {
      steps++;
      score += reward;
    }
    const end = position === 0 ? '已对中' : outside ? '越界' : steps === 15 ? '已超时' : '';
    cells.forEach((cell,i) => cell.classList.toggle('here', i === position + 6));
    moves.forEach(button => button.disabled = Boolean(end));
    const offset = (position < 0 ? '+' : '') + (-position);
    $('#demo-status').textContent = (end || '偏差 '+offset)+' · '+steps+' 步'+(dx?' · 本步 '+reward:'')+' · 回报 '+score;
  }
  const reset = () => { position = -3; steps = score = 0; move(0); };
  moves.forEach(button => button.onclick = () => move(Number(button.dataset.move)));
  $('#restart').onclick = reset;
  reset();
  $('#align-demo').hidden = false;
}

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
    const e = state.entries[w.id];
    if (e?.note.trim()) lines.push('## '+plans[w.plan].title+' · '+w.label+' '+w.title, date(e.edited),e.note);
  }
  for (const [id,name] of archive) {
    const e = state.entries[id];
    if (e?.note.trim()) lines.push('## '+name, date(e.edited),e.note);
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
    info.textContent = `备份内有 ${taskCount(parsed)} 项已完成、${extraCount(parsed)} 项个人任务、${noteCount(parsed)} 篇笔记。恢复会替换当前浏览器里的全部学习记录，建议先导出原有备份。`;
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
if (lesson && (state.at[lesson.plan] !== lesson.id || state.plan !== lesson.plan)) saveLesson();
if (location.hash === '#week-note') requestAnimationFrame(focusNote);
