'use strict';

const $ = (query, root = document) => root.querySelector(query);
const $$ = (query, root = document) => [...root.querySelectorAll(query)];
const STORAGE = 'js_c_xingce_learning_v1';
const FORMAT = 'jiangsu-c-xingce-standalone';
const RECALL = 'recall-2026';
const PAGE_SIZE = 30;
const chapterMap = new Map(CHAPTERS.map(chapter => [chapter.id, chapter]));
const questionMap = new Map(QUESTIONS.map(question => [question.id, question]));
const articleMap = new Map($$('.book-chapter .exercise').map(node => [node.dataset.qid, node]));
const cardMap = new Map(CARDS.map(card => [card.id, card]));
const graded = QUESTIONS.filter(question => question.answer);
const queues = { practice: 'all', supplement: 'supplement', review: 'review', analysis: 'analysis' };
const initialState = () => ({units: {}, questions: {}, notes: {}, theme: '', fontSize: 17, lastChapter: null, lastTarget: null});

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function link(label, route, className) {
  const anchor = element('a', label, className);
  anchor.href = '#' + route;
  return anchor;
}

function button(label, className, action) {
  const node = element('button', label, className);
  node.type = 'button';
  if (action) node.addEventListener('click', action);
  return node;
}

function textSearch(text, term) {
  return term.toLowerCase().trim().split(/\s+/).every(word => text.toLowerCase().includes(word));
}

function record(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function readState(value) {
  const input = record(value);
  const result = initialState();
  const savedQuestions = record(input.questions);
  const savedUnits = record(input.units);
  const savedNotes = record(input.notes);
  for (const q of QUESTIONS) {
    const item = record(savedQuestions[q.id]);
    const choice = /^[A-D]$/.test(item.choice || '') ? item.choice : '';
    const status = ['review','mastered'].includes(item.status) ? item.status : '';
    if (choice || status || item.everWrong) {
      result.questions[q.id] = {choice, checked: Boolean(item.checked && choice && q.answer), status, everWrong: Boolean(item.everWrong && q.answer)};
    }
    if (typeof savedNotes['q_'+q.id] === 'string') result.notes['q_'+q.id] = savedNotes['q_'+q.id];
  }
  for (const card of CARDS) {
    if (savedUnits[card.id] === true) result.units[card.id] = true;
    if (typeof savedNotes['unit_'+card.id] === 'string') result.notes['unit_'+card.id] = savedNotes['unit_'+card.id];
  }
  if (['light','dark'].includes(input.theme)) result.theme = input.theme;
  if (Number.isFinite(input.fontSize)) result.fontSize = Math.min(23, Math.max(14, input.fontSize));
  if (chapterMap.has(input.lastChapter)) result.lastChapter = input.lastChapter;
  if (typeof input.lastTarget === 'string' && (chapterMap.has(input.lastTarget) || document.getElementById(input.lastTarget))) result.lastTarget = input.lastTarget;
  return result;
}

let state = initialState();
try { state = readState(JSON.parse(localStorage.getItem(STORAGE))); } catch {}
let toastTimer;
let storageWarned = false;
let activeView = 'home';
let focusMode = false;
let activeQueue = 'all';
let practiceOrder = QUESTIONS.map(question => question.id);
let selectedId;
let flashIndex = 0;
let flashFlipped = false;
let tablePage = 0;
let tableSort;
let tableColumns = [];
let tableRows = [];

function toast(message) {
  const note = $('#toast');
  note.textContent = message;
  note.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { note.hidden = true; }, 3100);
}

function save() {
  try {
    localStorage.setItem(STORAGE, JSON.stringify(state));
  } catch {
    if (!storageWarned) toast('浏览器限制了本地保存，可在设置里导出 JSON');
    storageWarned = true;
  }
}

function applySettings() {
  const theme = state.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.setProperty('--reading-font', state.fontSize + 'px');
  $('#themeToggle').textContent = theme === 'dark' ? '浅色' : '深色';
  $('#fontSizeLabel').textContent = state.fontSize + 'px';
}

function updateProgress() {
  const learned = CARDS.filter(card => state.units[card.id]).length;
  const attempted = graded.filter(question => state.questions[question.id]?.checked).length;
  $('#learnProgress').textContent = learned + ' / ' + CARDS.length;
  $('#attemptProgress').textContent = attempted + ' / ' + graded.length;
  $('#reviewProgress').textContent = QUESTIONS.filter(question => state.questions[question.id]?.status === 'review').length;
  const resume = $('#resumeBtn');
  resume.hash = state.lastTarget || state.lastChapter || 's3';
  resume.firstChild.textContent = state.lastChapter ? '继续上次学习 ' : '开始学母题 ';
  $$('[data-learn]').forEach(node => {
    const learned = Boolean(state.units[node.dataset.learn]);
    node.setAttribute('aria-pressed', learned);
    node.textContent = learned ? '已学 ✓' : '标记已学';
  });
}

function initializeChapters() {
  for (const chapter of CHAPTERS) {
    const short = chapter.title.split('｜')[0];
    const label = chapter.id === RECALL ? '2026 回忆补充' : short;
    $('#chapterNav').append(link(label, chapter.id));
    if (chapter.units.length) {
      const tile = link('', chapter.id, 'module-link');
      tile.append(element('strong', short), element('small', chapter.units.length + ' 个母题 · ' + chapter.questions.length + ' 道例题'), element('span', '↗'));
      $('#moduleGrid').append(tile);
    }
    const map = $('#map-'+chapter.id);
    for (const id of chapter.units) map.append(link(cardMap.get(id).topic, id));
    if (chapter.id === RECALL) {
      const materials = $$('.shared-material', $('#view-'+chapter.id));
      for (const material of materials) {
        map.append(link($('strong',material).textContent.replace('材料｜',''), material.id));
      }
      map.append(link('跨卷练习', 'q-2026-A-R-119'), link('回忆版辨析', 'q-2026-C-114'));
    }
    if (chapter.questions.length) {
      const option = element('option', label);
      option.value = chapter.id;
      $('#practiceModule').append(option);
    }
  }
  for (const module of new Set(CARDS.map(card => card.module))) {
    const option = element('option', module);
    option.value = module;
    $('#flashModule').append(option);
  }
}

function closeSidebar() {
  $('#sidebar').classList.remove('open');
  $('#mobileCover').hidden = true;
  $('#menuButton').setAttribute('aria-expanded', 'false');
}

function getRoute() {
  try { return decodeURIComponent(location.hash.slice(1)) || 'home'; } catch { return 'home'; }
}

function navigate(route = getRoute()) {
  if (route === 'main') return;
  const directPractice = route.startsWith('practice/') ? questionMap.get(route.slice(9)) : null;
  const anchor = document.getElementById(route);
  const chapter = chapterMap.get(route) || CHAPTERS.find(row => anchor?.closest('#view-'+row.id));
  const practice = directPractice || Object.hasOwn(queues, route);
  const view = practice ? 'practice' : chapter?.id || (document.getElementById('view-'+route) ? route : 'home');
  activeView = view;
  $$('.view').forEach(section => { section.hidden = section.id !== 'view-'+view; });
  $$('#sidebar a').forEach(item => {
    if (item.hash === '#'+view) item.setAttribute('aria-current','page');
    else item.removeAttribute('aria-current');
  });
  closeSidebar();
  if (chapter) {
    state.lastChapter = chapter.id;
    state.lastTarget = route;
    save();
    updateProgress();
  }
  if (practice) {
    const queue = directPractice ? 'all' : queues[route];
    if (directPractice || queue !== activeQueue) {
      $('#practiceStatus').value = 'all';
      $('#practiceModule').value = 'all';
      $('#practiceSearch').value = '';
      selectedId = directPractice?.id;
    }
    activeQueue = queue;
    $$('.practice-tabs button').forEach(node => node.setAttribute('aria-pressed', node.dataset.queue === activeQueue));
    renderPractice();
  }
  if (view === 'flashcards') renderFlash();
  if (view === 'statistics') renderTable();
  document.title = (chapter?.title || $('#view-'+view+' h1')?.textContent || '行测母题') + ' · 江苏省考 C 类';
  requestAnimationFrame(() => {
    if (anchor && chapter) anchor.scrollIntoView();
    else if (directPractice) $('#practiceFocus').scrollIntoView();
    else window.scrollTo({top:0});
  });
}

function openRoute(route) {
  if (getRoute() === route) navigate(route);
  else location.hash = route;
}

function initializeImages(root) {
  for (const image of $$('img[data-image-path]', root)) {
    const bytes = ARCHIVE[image.dataset.imagePath];
    if (!bytes || image.closest('.figure-zoom')) continue;
    image.src = 'data:image/png;base64,' + bytes;
    const zoom = button('', 'figure-zoom');
    zoom.dataset.zoomImage = image.dataset.imagePath;
    zoom.setAttribute('aria-label', '放大：' + image.alt);
    image.before(zoom);
    zoom.append(image, element('small', '放大原图 ↗'));
  }
}

function questionState(id) {
  return state.questions[id] || {};
}

function questionLabel(q) {
  const saved = questionState(q.id);
  if (saved.status === 'review') return '待复习';
  if (saved.status === 'mastered') return '已掌握';
  if (!q.answer) return '辨析题';
  return saved.checked ? (saved.choice === q.answer ? '已答对' : '已答错') : '未核对';
}

function persistQuestion(id, patch, keepAnswer = false) {
  state.questions[id] = {...questionState(id), ...patch};
  save();
  for (const article of $$('.exercise[data-qid="'+id+'"]')) renderAnswerState(article);
  updateProgress();
  if (activeView === 'practice') {
    const list = filteredQuestions();
    if (keepAnswer || list.some(q => q.id === selectedId)) {
      renderPracticeIndex(list);
      updateNeighborControls(list);
    } else {
      renderPractice();
    }
  }
}

function renderAnswerState(article) {
  const q = questionMap.get(article.dataset.qid);
  const saved = questionState(q.id);
  $$('[data-choice]',article).forEach(node => {
    const chosen = node.dataset.choice === saved.choice;
    node.setAttribute('aria-pressed', chosen);
    node.classList.toggle('is-right', Boolean(saved.checked && node.dataset.choice === q.answer));
    node.classList.toggle('is-wrong', Boolean(saved.checked && chosen && saved.choice !== q.answer));
  });
  const feedback = $('.answer-feedback',article);
  if (feedback) {
    feedback.hidden = !saved.checked;
    const correct = saved.choice === q.answer;
    feedback.textContent = correct ? '答对 · '+q.answer : '你的选择 '+saved.choice+' · 参考答案 '+q.answer;
    feedback.classList.toggle('wrong', !correct);
  }
  const review = $('[data-review]',article);
  review.setAttribute('aria-pressed', saved.status === 'review');
  review.textContent = saved.status === 'review' ? '已标待复习 ✓' : '待复习';
  const mastered = $('[data-mastered]',article);
  if (mastered) {
    mastered.setAttribute('aria-pressed', saved.status === 'mastered');
    mastered.textContent = saved.status === 'mastered' ? '已掌握 ✓' : '已掌握';
  }
}

function questionMaterial(q, className = 'question-material') {
  const group = q.group ? document.getElementById(q.group) : null;
  if (!group && !q.context) return null;
  const material = element('section','','question-material');
  material.classList.add(className);
  material.setAttribute('aria-label','本题材料');
  material.append(element('h4','本题材料','question-material-label'));
  const panel = element('div','','shared-material');
  if (group) panel.replaceChildren(...[...group.childNodes].map(node => node.cloneNode(true)));
  else panel.innerHTML = q.context;
  $$('[id]',panel).forEach(node => node.removeAttribute('id'));
  material.append(panel);
  initializeImages(material);
  return material;
}

function questionControls(article) {
  const q = questionMap.get(article.dataset.qid);
  const area = element('div', '', 'interactive');
  const actions = element('div','','question-actions');
  if (q.group || q.context) {
    const material = questionMaterial(q);
    const source = $('p.question-source',article) || $('h3',article);
    if (material) source.after(material);
  }
  if (q.answer) {
    const written = $$('.written-choices li',article);
    if (written.length === 4) {
      written.forEach((option,index) => {
        const choice = button('', 'outline');
        choice.dataset.choice = 'ABCD'[index];
        choice.append(...option.childNodes);
        option.append(choice);
      });
    } else {
      const choices = element('div','','study-choices');
      choices.setAttribute('role','group');
      choices.setAttribute('aria-label','选择答案');
      for (const letter of 'ABCD') {
        const choice = button(letter,'outline');
        choice.dataset.choice = letter;
        choices.append(choice);
      }
      area.append(choices);
    }
    const check = button('核对答案','primary');
    check.dataset.check = '';
    actions.append(check);
    const master = button('已掌握','quiet');
    master.dataset.mastered = '';
    actions.append(master);
  } else {
    area.append(element('p','辨析题 · 可展开解析核对口径','question-source'));
  }
  const review = button('待复习','quiet');
  review.dataset.review = '';
  const note = button('复盘笔记','quiet');
  note.dataset.note = 'q_'+q.id;
  actions.append(review,note);
  area.append(actions);
  if (q.answer) {
    const feedback = element('p','','answer-feedback');
    feedback.setAttribute('role','status');
    feedback.hidden = true;
    area.append(feedback);
  }
  article.insertBefore(area, $('.callout.answer',article));
  renderAnswerState(article);
}

function toggleNote(trigger) {
  let box = $('.rep-note',trigger.parentElement.parentElement);
  if (!box || box.dataset.key !== trigger.dataset.note) {
    box = element('label','记下首步、错因或下次检查动作','rep-note');
    box.dataset.key = trigger.dataset.note;
    const input = element('textarea');
    input.rows = 3;
    input.value = state.notes[trigger.dataset.note] || '';
    input.addEventListener('input', () => {
      state.notes[trigger.dataset.note] = input.value;
      save();
    });
    box.append(input);
    const area = trigger.closest('.question-actions,.unit-actions');
    area.after(box);
  } else {
    box.hidden = !box.hidden;
    if (!box.hidden) $('textarea',box).value = state.notes[trigger.dataset.note] || '';
  }
  trigger.setAttribute('aria-expanded', String(!box.hidden));
  if (!box.hidden) $('textarea',box).focus();
}

function filteredQuestions() {
  const section = $('#practiceModule').value;
  const status = $('#practiceStatus').value;
  const term = $('#practiceSearch').value;
  return practiceOrder.map(id => questionMap.get(id)).filter(q => {
    const saved = questionState(q.id);
    if (activeQueue === 'supplement' && q.chapter !== RECALL) return false;
    if (activeQueue === 'review' && saved.status !== 'review') return false;
    if (activeQueue === 'analysis' && q.answer) return false;
    if (section !== 'all' && q.chapter !== section) return false;
    if (status === 'new' && (saved.checked || !q.answer)) return false;
    if (status === 'wrong' && !saved.everWrong) return false;
    if (status === 'mastered' && saved.status !== 'mastered') return false;
    return textSearch(q.id+' '+q.text,term);
  });
}

function renderPracticeIndex(list) {
  $('#practiceCount').textContent = list.length + ' 道题';
  const index = $('#practiceList');
  const x = index.scrollLeft;
  const y = index.scrollTop;
  index.replaceChildren(...list.map(q => {
    const node = button('', 'practice-item', () => {
      selectedId = q.id;
      renderPractice();
      if (matchMedia('(max-width: 555px)').matches) $('#practiceFocus').scrollIntoView();
    });
    node.append(element('strong',q.id), element('small',questionLabel(q)));
    if (q.id === selectedId) node.setAttribute('aria-current','true');
    return node;
  }));
  index.scrollTo({left:x, top:y});
}

function practiceMaterial(q) {
  return questionMaterial(q,'practice-material');
}

function renderPractice() {
  const list = filteredQuestions();
  const selected = list.find(q => q.id === selectedId) || list[0];
  selectedId = selected?.id;
  renderPracticeIndex(list);
  const focus = $('#practiceFocus');
  if (!selected) {
    focus.replaceChildren(element('p','当前筛选没有题目。','empty'));
    return;
  }
  const material = practiceMaterial(selected);
  const article = articleMap.get(selected.id).cloneNode(true);
  article.id = 'practice-copy-'+selected.id;
  $$('.callout',article).forEach(detail => { detail.open = false; });
  $$('.rep-note,.material-jump,.question-material',article).forEach(note => note.remove());
  $$('[aria-expanded]',article).forEach(node => node.removeAttribute('aria-expanded'));
  initializeImages(article);
  renderAnswerState(article);
  const controls = element('div','','page-actions practice-bottom');
  const prev = button('← 上一题','outline', () => chooseNeighbor(-1));
  const next = button('下一题 →','outline', () => chooseNeighbor(1));
  prev.dataset.direction = '-1';
  next.dataset.direction = '1';
  controls.append(prev, link('回手册原题', 'q-'+selected.id), next);
  const desk = element('div','','practice-desk');
  desk.append(...[material,article].filter(Boolean));
  focus.replaceChildren(desk,controls);
  updateNeighborControls(list);
}

function updateNeighborControls(list) {
  const index = list.findIndex(q => q.id === selectedId);
  const prev = $('#practiceFocus [data-direction="-1"]');
  const next = $('#practiceFocus [data-direction="1"]');
  if (prev) prev.disabled = index <= 0;
  if (next) next.disabled = index >= list.length-1;
}

function chooseNeighbor(direction) {
  const list = filteredQuestions();
  const index = list.findIndex(q => q.id === selectedId);
  const q = list[index+direction];
  if (!q) return;
  selectedId = q.id;
  renderPractice();
  $('#practiceFocus').scrollIntoView();
}

function renderFlash() {
  const module = $('#flashModule').value;
  const deck = CARDS.filter(card => module === 'all' || card.module === module);
  flashIndex = ((flashIndex % deck.length) + deck.length) % deck.length;
  const card = deck[flashIndex];
  $('#flashCounter').textContent = (flashIndex+1)+' / '+deck.length+' · '+card.module+(flashFlipped ? ' · 解法边界' : ' · 点击翻面');
  $('#flashTopic').textContent = card.topic;
  $('#flashPrompt').textContent = flashFlipped ? '首步：'+card.front+' 边界：'+card.back : '从什么题面信号出发，第一步怎么做？';
  $('#flashCard').setAttribute('aria-pressed', flashFlipped);
  $('#flashOpenLesson').hash = card.id;
}

function shuffle(list) {
  for (let index = list.length-1; index > 0; index--) {
    const other = Math.floor(Math.random()*(index+1));
    [list[index], list[other]] = [list[other], list[index]];
  }
}

function bytes(name) {
  return Uint8Array.from(atob(ARCHIVE[name]), letter => letter.charCodeAt(0));
}

function decode(name) {
  return new TextDecoder().decode(bytes(name));
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const anchor = element('a');
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadSource(name) {
  download(new Blob([bytes(name)]),name.split('/').at(-1));
}

function readTable() {
  const raw = decode($('#dataSource').value).trimEnd();
  const rows = raw.split(/\r?\n/).map(line => line.split('\t'));
  tableColumns = rows.shift();
  tableRows = rows;
  tableSort = undefined;
  tablePage = 0;
  renderTable();
}

function renderTable() {
  const term = $('#dataSearch').value;
  const rows = tableRows.filter(row => textSearch(row.join(' '),term));
  if (tableSort) {
    const {column, ascending} = tableSort;
    rows.sort((a,b) => {
      const x = a[column] || '';
      const y = b[column] || '';
      return x.localeCompare(y,'zh-CN',{numeric:true}) * (ascending ? 1 : -1);
    });
  }
  const pages = Math.max(1,Math.ceil(rows.length/PAGE_SIZE));
  tablePage = Math.max(0,Math.min(tablePage,pages-1));
  const header = element('tr');
  tableColumns.forEach((name,column) => {
    const cell = element('th');
    cell.scope = 'col';
    if (tableSort?.column === column) cell.setAttribute('aria-sort',tableSort.ascending ? 'ascending' : 'descending');
    cell.append(button(name,'',() => {
      tableSort = {column, ascending: tableSort?.column === column ? !tableSort.ascending : true};
      tablePage = 0;
      renderTable();
      $$('th button',$('#dataTable'))[column].focus();
    }));
    header.append(cell);
  });
  $('#dataTable thead').replaceChildren(header);
  $('#dataTable tbody').replaceChildren(...rows.slice(tablePage*PAGE_SIZE,(tablePage+1)*PAGE_SIZE).map(row => {
    const tr = element('tr');
    tableColumns.forEach((_,col) => tr.append(element('td',row[col] || '')));
    return tr;
  }));
  $('#tableStatus').textContent = rows.length.toLocaleString()+' 条匹配 / '+tableRows.length.toLocaleString()+' 条';
  $('#tablePage').textContent = (tablePage+1)+' / '+pages;
  $('#tablePrev').disabled = tablePage === 0;
  $('#tableNext').disabled = tablePage >= pages-1;
}

function initializeArchive() {
  const names = Object.keys(ARCHIVE);
  const select = $('#dataSource');
  for (const name of names.filter(name => name.endsWith('.tsv'))) {
    const option = element('option',name.split('/').at(-1));
    option.value = name;
    select.append(option);
  }
  select.value = '统计/2026回忆版补充台账.tsv';
  readTable();
  const archive = $('#archiveList');
  for (const name of names) {
    const row = element('div','','archive-row');
    row.append(element('div',name));
    const actions = element('div','','page-actions');
    if (name.endsWith('.md') || name.endsWith('.png')) {
      actions.append(button('预览','quiet',() => {
        const target = $('#archivePreview');
        const content = element(name.endsWith('.png') ? 'img' : 'pre');
        if (content.tagName === 'IMG') {
          content.src = 'data:image/png;base64,'+ARCHIVE[name];
          content.alt = name;
        } else content.textContent = decode(name);
        target.replaceChildren(element('h2',name.split('/').at(-1)),content);
        target.scrollIntoView();
      }));
    }
    actions.append(button('下载','outline',() => downloadSource(name)));
    row.append(actions);
    archive.append(row);
  }
}

const searchEntries = [
  ...CARDS.map(card => {
    const lesson = document.getElementById(card.id);
    const description = [...lesson.children].filter(node => ['P','ASIDE','UL'].includes(node.tagName)).map(node => node.textContent).join(' ');
    return {route:card.id, label:card.topic, text:card.front+' '+card.back+' '+description};
  }),
  ...QUESTIONS.map(q => ({route:'q-'+q.id, label:q.id, text:q.text})),
  ...CHAPTERS.map(chapter => ({route:chapter.id, label:chapter.title, text:chapter.title})),
];

function renderSearch() {
  const term = $('#globalSearch').value.trim();
  const results = $('#searchResults');
  if (!term) { results.replaceChildren(); return; }
  const relevance = entry => entry.label.toLowerCase() === term.toLowerCase() ? 0 :
    textSearch(entry.label,term) ? 1 : 2;
  const hits = searchEntries.filter(entry => textSearch(entry.label+' '+entry.text,term))
    .sort((a,b) => relevance(a)-relevance(b)).slice(0,50);
  results.replaceChildren(...hits.map(entry => {
    const result = link('',entry.route,'search-result');
    const start = Math.max(0, entry.text.toLowerCase().indexOf(term.toLowerCase().split(/\s+/)[0])-24);
    const preview = entry.text.replace(/\s+/g,' ').trim().slice(start,start+112);
    result.append(element('strong',entry.label),element('small',(start ? '…' : '')+preview));
    return result;
  }));
  if (!hits.length) results.append(element('p','未找到匹配项。','empty'));
}

function openSearch() {
  const dialog = $('#searchModal');
  if (!dialog.open) dialog.showModal();
  $('#globalSearch').focus();
}

function refreshState() {
  applySettings();
  updateProgress();
  $$('.exercise').forEach(renderAnswerState);
  $$('.rep-note').forEach(node => { $('textarea',node).value = state.notes[node.dataset.key] || ''; });
  if (activeView === 'practice') renderPractice();
}

function bind() {
  window.addEventListener('hashchange', () => navigate());
  document.addEventListener('click', event => {
    const anchor = event.target.closest('a[href^="#"]');
    if (anchor) {
      if ($('#searchModal').open) $('#searchModal').close();
      if (anchor.hash !== '#main' && anchor.hash === location.hash) navigate();
      return;
    }
    const control = event.target.closest('button');
    if (!control) return;
    if (control.hasAttribute('data-zoom-image')) {
      const source = $('img',control);
      const zoom = $('#zoomedImage');
      zoom.src = source.src;
      zoom.alt = source.alt;
      $('#imageViewport').classList.remove('zoomed');
      $('#imageZoom').setAttribute('aria-pressed','false');
      $('#imageZoom').textContent = '放大';
      $('#imageModal').showModal();
      return;
    }
    if (control.hasAttribute('data-queue')) {
      openRoute(control.dataset.queue === 'all' ? 'practice' : control.dataset.queue);
      return;
    }
    if (control.hasAttribute('data-learn')) {
      state.units[control.dataset.learn] = !state.units[control.dataset.learn];
      save();
      updateProgress();
      return;
    }
    if (control.hasAttribute('data-note')) { toggleNote(control); return; }
    const article = control.closest('.exercise');
    if (!article) return;
    const q = questionMap.get(article.dataset.qid);
    const current = questionState(q.id);
    if (control.hasAttribute('data-choice')) persistQuestion(q.id, {choice:control.dataset.choice,checked:false});
    if (control.hasAttribute('data-check')) {
      if (!current.choice) { toast('先选择 A–D'); return; }
      const wrong = current.choice !== q.answer;
      persistQuestion(q.id,{checked:true, everWrong:Boolean(current.everWrong || wrong), status:wrong ? 'review' : current.status}, true);
      $('.callout.answer',article).open = true;
    }
    if (control.hasAttribute('data-review')) persistQuestion(q.id,{status:current.status === 'review' ? '' : 'review'});
    if (control.hasAttribute('data-mastered')) persistQuestion(q.id,{status:current.status === 'mastered' ? '' : 'mastered'});
  });
  $('#menuButton').addEventListener('click', () => {
    const isOpen = $('#sidebar').classList.toggle('open');
    $('#mobileCover').hidden = !isOpen;
    $('#menuButton').setAttribute('aria-expanded',String(isOpen));
  });
  $('#mobileCover').addEventListener('click', closeSidebar);
  $('#imageZoom').addEventListener('click', () => {
    const enlarged = $('#imageViewport').classList.toggle('zoomed');
    $('#imageZoom').setAttribute('aria-pressed',String(enlarged));
    $('#imageZoom').textContent = enlarged ? '适合窗口' : '放大';
  });
  $('#focusToggle').addEventListener('click', () => {
    focusMode = !focusMode;
    document.body.classList.toggle('focus-mode',focusMode);
    $('#focusToggle').setAttribute('aria-pressed',String(focusMode));
    $('#focusToggle').textContent = focusMode ? '退出专注阅读' : '开启专注阅读';
    closeSidebar();
  });
  $('#searchOpen').addEventListener('click', openSearch);
  $('#globalSearch').addEventListener('input', renderSearch);
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      openSearch();
    }
    if (event.key === 'Escape') closeSidebar();
  });
  $('#themeToggle').addEventListener('click', () => {
    state.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    save();
    applySettings();
  });
  for (const [name, delta] of [['fontDown',-1],['fontUp',1]]) {
    $('#'+name).addEventListener('click', () => {
      state.fontSize = Math.max(14,Math.min(23,state.fontSize+delta));
      save();
      applySettings();
    });
  }
  for (const name of ['practiceModule','practiceStatus','practiceSearch']) {
    $('#'+name).addEventListener(name === 'practiceSearch' ? 'input' : 'change', renderPractice);
  }
  $('#shufflePractice').addEventListener('click', () => {
    shuffle(practiceOrder);
    selectedId = undefined;
    renderPractice();
  });
  $('#flashModule').addEventListener('change', () => { flashIndex=0; flashFlipped=false; renderFlash(); });
  $('#flashRandom').addEventListener('click', () => {
    const length = CARDS.filter(card => $('#flashModule').value === 'all' || card.module === $('#flashModule').value).length;
    flashIndex = Math.floor(Math.random()*length);
    flashFlipped = false;
    renderFlash();
  });
  $('#flashPrev').addEventListener('click', () => { flashIndex--; flashFlipped=false; renderFlash(); });
  $('#flashNext').addEventListener('click', () => { flashIndex++; flashFlipped=false; renderFlash(); });
  $('#flashCard').addEventListener('click', () => { flashFlipped=!flashFlipped; renderFlash(); });
  $('#dataSource').addEventListener('change', readTable);
  $('#dataSearch').addEventListener('input', () => { tablePage=0; renderTable(); });
  $('#tablePrev').addEventListener('click', () => { tablePage--; renderTable(); });
  $('#tableNext').addEventListener('click', () => { tablePage++; renderTable(); });
  $('#downloadTable').addEventListener('click', () => downloadSource($('#dataSource').value));
  $('#exportState').addEventListener('click', () => {
    const payload = {format:FORMAT,version:1,exportedAt:new Date().toISOString(),state};
    download(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}),'江苏省考C类行测_学习记录.json');
  });
  $('#importState').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      const input = JSON.parse(await file.text());
      if (input.format !== FORMAT || input.version !== 1 || record(input.state) !== input.state) throw new Error('Invalid backup');
      if (!confirm('导入将覆盖当前学习记录，是否继续？')) return;
      state = readState(input.state);
      save();
      refreshState();
      toast('已导入学习记录');
    } catch {
      toast('无法读取这份学习记录');
    }
  });
  $('#resetState').addEventListener('click', () => {
    if (!confirm('清除当前浏览器保存的学习记录？')) return;
    state = initialState();
    save();
    refreshState();
    toast('已清除学习记录');
  });
}

initializeChapters();
initializeImages(document);
articleMap.forEach(questionControls);
initializeArchive();
bind();
refreshState();
navigate();
