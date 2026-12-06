const NAV = [
  ['home', '⌂', '首页总览'], ['tasks', '☑', '今日任务'],
  ['english', 'A', '英语计划'], ['diet', '◉', '饮食计划'],
  ['exercise', '◇', '运动计划'], ['weight', '◌', '体重记录'],
  ['summary', '▤', '一日总结']
];
const MEALS = [['breakfast','早餐','☀'], ['lunch','午餐','◐'], ['dinner','晚餐','☾']];
const FOOD_LIBRARY = {rice: ['米饭', 116], egg: ['鸡蛋', 144], milk: ['牛奶', 54], oats: ['燕麦', 389], chicken: ['鸡胸肉', 165], vegetables: ['蔬菜', 25], fruit: ['水果', 60], noodles: ['面条', 138], bread: ['面包', 265]};
const ACTIVITY_LIBRARY = {walk: ['步行', 3.5], run: ['慢跑', 8.3], cycle: ['骑行', 6.8], stretch: ['拉伸', 2.3], yoga: ['瑜伽', 2.5], strength: ['力量训练', 5], other: ['其他运动', 4]};
let page = 'home';
let state = null;
let saving = false;
let editing = null;
let wordQuery = '';
let wordFilter = 'all';
let toastTimer;
const dateInput = document.getElementById('date-input');
const content = document.getElementById('app-content');
const dialog = document.getElementById('editor-dialog');
const form = document.getElementById('editor-form');
const mealPhotoInput = document.getElementById('meal-photo-input');
const workoutPhotoInput = document.getElementById('workout-photo-input');
const restoreInput = document.getElementById('restore-input');
const dataDialog = document.getElementById('data-dialog');
const cameraDialog = document.getElementById('camera-dialog');
const cameraVideo = document.getElementById('camera-video');
let cameraStream = null;
let cameraMeal = null;
function localDate(now = new Date()) {return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;}
function blankDay() {return {tasks: [], englishGoal: 30, englishFocus: '', english: [], meals: {breakfast: {plan: '', actual: '', photo: '', foods: []}, lunch: {plan: '', actual: '', photo: '', foods: []}, dinner: {plan: '', actual: '', photo: '', foods: []}}, exerciseWeight: null, workouts: [], summary: ''};}
function escapeHtml(value) {return String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));}
function selectedDay() {return state.days[dateInput.value] || blankDay();}
function editableDay() {return state.days[dateInput.value] ?? (state.days[dateInput.value] = blankDay());}
function heading(title, subtitle = '', action = '') {return `<div class="page-heading"><div><span class="eyebrow">${dateInput.value}</span><h1>${title}</h1><p>${subtitle}</p></div>${action}</div>`;}
function field(label, name, value = '', options = {}) {
  const attrs = `name="${name}" ${options.required ? 'required' : ''}`;
  const control = options.textarea ? `<textarea ${attrs}>${escapeHtml(value)}</textarea>` : options.items ? `<select ${attrs}>${options.items.map(item => {const choice = typeof item === 'string' ? {value: item, label: item} : item; return `<option value="${escapeHtml(choice.value)}" ${choice.value === value ? 'selected' : ''}>${escapeHtml(choice.label)}</option>`;}).join('')}</select>` : `<input ${attrs} type="${options.type || 'text'}" value="${escapeHtml(value)}" ${options.min !== undefined ? `min="${options.min}"` : ''} ${options.max !== undefined ? `max="${options.max}"` : ''} ${options.step !== undefined ? `step="${options.step}"` : ''}>`;
  return `<label class="field"><span>${label}</span>${control}</label>`;
}
function nextId() {
  const ids = [...state.words.map(x => x.id)];
  for (const day of Object.values(state.days)) ids.push(...day.tasks.map(x => x.id), ...day.english.map(x => x.id), ...day.workouts.map(x => x.id), ...Object.values(day.meals).flatMap(meal => meal.foods.map(x => x.id)));
  if (window.XIAOLI_MOBILE) {
    const used = new Set(ids);
    let id;
    do {const parts = crypto.getRandomValues(new Uint32Array(2)); id = 0x10000000000000 + (parts[0] & 0xfffff) * 0x100000000 + parts[1];} while (used.has(id));
    return id;
  }
  return Math.max(0, ...ids) + 1;
}
function toast(message) {
  const element = document.getElementById('toast');
  element.textContent = message;
  element.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove('show'), 2300);
}
function shiftMonth(date, amount) {const [year, month] = date.split('-').map(Number); return localDate(new Date(year, month - 1 + amount, 1));}
function calendarDays(date) {const [year, month] = date.split('-').map(Number); const offset = (new Date(year, month - 1, 1).getDay() + 6) % 7; return [...Array(offset).fill(null), ...Array.from({length: new Date(year, month, 0).getDate()}, (_, i) => `${year}-${String(month).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`)];}
function calendar() {
  const date = dateInput.value, today = localDate(), [year, month] = date.split('-').map(Number);
  return `<section class="card calendar-card"><div class="card-title"><div><h2>${year}年${month}月</h2><p class="muted-small">选择日期查看当日记录 · 过去日期显示为已完成</p></div><div class="calendar-controls"><button class="button small" data-action="previous-month" aria-label="上个月">‹</button><button class="button small" data-action="next-month" aria-label="下个月">›</button></div></div><div class="calendar-grid">${['一','二','三','四','五','六','日'].map(x => `<span class="calendar-weekday">周${x}</span>`).join('')}${calendarDays(date).map(day => day ? `<button class="calendar-day ${day < today ? 'complete' : day === today ? 'today' : 'future'} ${day === date ? 'selected' : ''}" data-date="${day}"><strong>${Number(day.slice(-2))}</strong><small>${day < today ? '✓ 已完成' : day === today ? '今天' : '待开始'}</small></button>` : '<span class="calendar-spacer"></span>').join('')}</div></section>`;
}
function foodCalories(food) {return Math.round(food.grams * food.per100 / 100);}
function mealCalories(meal) {return meal.foods.reduce((sum, food) => sum + foodCalories(food), 0);}
function dietCalories(day) {return MEALS.reduce((sum, [key]) => sum + mealCalories(day.meals[key]), 0);}
function dietPage() {
  const day = selectedDay();
  return `<div class="content">${heading('饮食计划', '按餐次安排，也记录实际吃了什么。')}${calendar()}<div class="plan-banner"><div><h3>${dateInput.value} 的饮食记录</h3><p>照片用于回顾；热量按食物和份量估算。</p></div><div class="metric">${MEALS.filter(([key]) => day.meals[key].actual.trim()).length}<span> / 3 餐</span></div></div><div class="grid">${MEALS.map(([key, name, icon]) => {const meal = day.meals[key]; return `<section class="card meal-card"><span class="meal-icon">${icon}</span><h2>${name}</h2><p>计划吃什么</p><div class="meal-value">${escapeHtml(meal.plan || '尚未安排')}</div><p style="margin-top:16px">实际吃了什么</p><div class="meal-value">${escapeHtml(meal.actual || '尚未记录')}</div><div class="card-footer"><span class="pill ${meal.actual ? '' : 'orange'}">${meal.actual ? '已记录' : '待记录'}</span><button class="text-button" data-action="edit-meal" data-meal="${key}">编辑这餐 →</button></div><div class="meal-photo">${meal.photo ? `<img src="${escapeHtml(meal.photo)}" alt="${name}照片">` : '<div class="photo-placeholder">暂无照片</div>'}<div class="photo-actions"><button class="button small" data-action="capture-meal-photo" data-meal="${key}">拍照</button><button class="button small" data-action="import-meal-photo" data-meal="${key}">导入照片</button></div></div><div class="calorie-head"><strong>估算热量 · ${mealCalories(meal)} 千卡</strong><button class="text-button" data-action="add-food" data-meal="${key}">＋ 添加食物</button></div>${meal.foods.length ? meal.foods.map(food => `<div class="food-row"><span>${escapeHtml(food.name)} · ${food.grams} 克</span><strong>${foodCalories(food)} 千卡</strong><button data-action="edit-food" data-meal="${key}" data-id="${food.id}">编辑</button><button data-action="delete-food" data-meal="${key}" data-id="${food.id}" aria-label="删除食物">×</button></div>`).join('') : '<p class="muted-small">添加食物和份量后显示估算热量。</p>'}</section>`;}).join('')}</div><p class="muted-small" style="margin-top:15px">当日估算摄入：${dietCalories(day)} 千卡</p></div>`;
}
function weightSeries(records, throughDate) {return Object.entries(records).filter(([day]) => day <= throughDate).sort(([a], [b]) => a.localeCompare(b)).map(([day, item]) => ({day, kg: Number(item.kg), note: item.note || ''}));}
function weightChange(series) {return series.length > 1 ? Math.round((series.at(-1).kg - series.at(-2).kg) * 10) / 10 : null;}
function chartPoints(series, width = 700, height = 220) {
  if (!series.length) return [];
  const values = series.map(item => item.kg), low = Math.min(...values) - .5, high = Math.max(...values) + .5;
  return series.map((item, index) => ({...item, x: series.length === 1 ? width / 2 : 38 + index * (width - 58) / (series.length - 1), y: 20 + (high - item.kg) * (height - 55) / (high - low)}));
}
function weightPage() {
  const series = weightSeries(state.weights, dateInput.value), latest = series.at(-1), change = weightChange(series), points = chartPoints(series.slice(-14));
  const polyline = points.map(point => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');
  const chart = points.length ? `<svg class="weight-chart" viewBox="0 0 700 220" role="img" aria-label="最近 ${points.length} 次体重变化折线图"><line x1="38" y1="185" x2="680" y2="185" stroke="#e2e9e3"/><polyline points="${polyline}" fill="none" stroke="#287d68" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${points.map(point => `<circle cx="${point.x}" cy="${point.y}" r="5" fill="#fff" stroke="#287d68" stroke-width="3"><title>${point.day}：${point.kg} 千克</title></circle>`).join('')}<text x="38" y="210" fill="#849188" font-size="11">${points[0].day.slice(5)}</text><text x="650" y="210" fill="#849188" font-size="11">${points.at(-1).day.slice(5)}</text></svg>` : '<div class="empty"><strong>还没有体重记录</strong>添加一条记录后会出现变化图。</div>';
  return `<div class="content">${heading('体重记录', '记录每一次测量，看看体重如何变化。', `<button class="button primary" data-action="edit-weight">${state.weights[dateInput.value] ? '编辑当天体重' : '＋ 记录当天体重'}</button>`)}<div class="big-stat-row"><div class="stat-card"><div class="label">最近一次体重</div><strong>${latest ? latest.kg : '—'}</strong><small>${latest ? '千克' : ''}</small></div><div class="stat-card"><div class="label">与上次相比</div><strong>${change === null ? '—' : `${change > 0 ? '+' : ''}${change}`}</strong><small>${change === null ? '' : '千克'}</small></div><div class="stat-card"><div class="label">已有记录</div><strong>${series.length}</strong><small>次</small></div></div><section class="card"><div class="card-title"><h2>体重变化</h2><span class="muted-small">最近最多 14 次记录 · 截至 ${dateInput.value}</span></div>${chart}</section><section class="card" style="margin-top:20px"><div class="card-title"><h2>测量记录</h2><span class="muted-small">顶部选择日期后可添加或修改</span></div>${series.length ? [...series].reverse().map(item => `<div class="record-row"><div class="row-main"><div class="row-title">${item.day}</div><div class="row-meta">${escapeHtml(item.note || '没有备注')}</div></div><strong>${item.kg} 千克</strong><div class="row-actions"><button data-date="${item.day}">查看</button><button data-action="delete-weight" data-day="${item.day}">删除</button></div></div>`).join('') : '<div class="empty">暂无记录</div>'}</section></div>`;
}
function effectiveWeight(weights, date, manual = null) {
  const dated = weightSeries(weights, date).at(-1);
  return dated ? {kg: dated.kg, source: dated.day === date ? '当天体重记录' : `最近体重记录（${dated.day}）`} : manual != null ? {kg: Number(manual), source: '本日估算体重'} : null;
}
function workoutCalories(workout, kg) {return kg == null ? null : Math.round(ACTIVITY_LIBRARY[workout.activity][1] * kg * workout.actual / 60);}
function exerciseCalories(day, kg) {return kg == null && day.workouts.some(item => item.actual > 0) ? null : day.workouts.reduce((sum, item) => sum + (workoutCalories(item, kg) || 0), 0);}
function exercisePage() {
  const day = selectedDay(), weight = effectiveWeight(state.weights, dateInput.value, day.exerciseWeight), actual = day.workouts.reduce((sum, item) => sum + item.actual, 0), planned = day.workouts.reduce((sum, item) => sum + item.minutes, 0), kcal = exerciseCalories(day, weight?.kg);
  return `<div class="content">${heading('运动计划', '安排运动，完成后记录实际时长与感受。', '<button class="button primary" data-action="add-workout">＋ 添加运动</button>')}${calendar()}<div class="big-stat-row"><div class="stat-card"><div class="label">计划运动</div><strong>${planned}</strong><small>分钟</small></div><div class="stat-card"><div class="label">实际运动</div><strong>${actual}</strong><small>分钟</small></div><div class="stat-card"><div class="label">估算消耗</div><strong>${kcal == null ? '—' : kcal}</strong><small>${kcal == null ? '待填写体重' : '千卡'}</small></div></div><div class="plan-banner"><div><h3>按运动类型、实际时长和体重估算</h3><p>${weight ? `当前按 ${weight.kg} 千克计算，来源：${weight.source}。照片只用于记录。` : '请先记录体重或填写本日估算体重；照片不参与自动识别。'}</p></div>${weight && weight.source !== '本日估算体重' ? '<button class="text-button" data-page="weight">查看体重</button>' : '<button class="text-button" data-action="edit-exercise-weight">填写估算体重</button>'}</div><section class="card"><div class="card-title"><h2>${dateInput.value} 的运动安排</h2><div class="workout-list-actions"><span class="muted-small">完成 ${day.workouts.filter(item => item.actual > 0).length} / ${day.workouts.length} 项</span><button class="button primary small" data-action="add-workout">＋ 添加运动</button></div></div>${day.workouts.length ? day.workouts.map(item => `<div class="workout-row"><span class="workout-icon">↗</span><div class="row-main"><div class="row-title">${escapeHtml(item.title)}</div><div class="row-meta">${ACTIVITY_LIBRARY[item.activity][0]} · 计划 ${item.minutes} 分钟 · ${item.actual ? `实际 ${item.actual} 分钟${item.feeling ? ` · ${escapeHtml(item.feeling)}` : ''}` : '尚未记录实际情况'}</div>${item.photo ? `<img class="workout-photo" src="${escapeHtml(item.photo)}" alt="${escapeHtml(item.title)}照片">` : ''}<div><button class="text-button" data-action="import-workout-photo" data-id="${item.id}">${item.photo ? '更换照片' : '导入照片'}</button></div></div><span class="pill ${item.actual ? '' : 'orange'}">${item.actual ? weight ? `${workoutCalories(item, weight.kg)} 千卡` : '待填写体重' : '待完成'}</span><div class="row-actions"><button data-action="edit-workout" data-id="${item.id}">编辑</button><button data-action="delete-workout" data-id="${item.id}">删除</button></div></div>`).join('') : '<div class="empty"><strong>今天还没有运动安排</strong>点击右上角添加。</div>'}</section></div>`;
}
function homeMetrics(day, kg) {return {tasksDone: day.tasks.filter(item => item.done).length, tasksTotal: day.tasks.length, mealsDone: MEALS.filter(([key]) => day.meals[key].actual.trim()).length, workoutsDone: day.workouts.filter(item => item.actual > 0).length, workoutsTotal: day.workouts.length, studyMinutes: day.english.reduce((sum, item) => sum + item.minutes, 0), intake: dietCalories(day), burned: exerciseCalories(day, kg)};}
function homePage() {
  const day = selectedDay(), weight = effectiveWeight(state.weights, dateInput.value, day.exerciseWeight), data = homeMetrics(day, weight?.kg), next = day.tasks.filter(item => !item.done).slice(0, 3);
  return `<div class="content"><section class="hero"><span class="eyebrow">${dateInput.value} · 每日总览</span><h1>把这一天过得清楚一点。</h1><p>先看眼前最重要的事，再按自己的节奏完成。</p><div class="hero-stats"><span class="hero-stat"><b>${data.tasksDone}/${data.tasksTotal}</b>任务完成</span><span class="hero-stat"><b>${data.mealsDone}/3</b>餐次记录</span><span class="hero-stat"><b>${data.workoutsDone}/${data.workoutsTotal}</b>运动完成</span></div></section><div class="grid calorie-grid"><section class="card calorie-card intake"><div><span class="eyebrow">估算热量</span><h2>当日总摄入</h2><div class="metric">${data.intake}<span> 千卡</span></div><p>按食物和份量计算</p></div><button class="text-button" data-page="diet">查看饮食 →</button></section><section class="card calorie-card burned"><div><span class="eyebrow">估算热量</span><h2>当日运动消耗</h2><div class="metric">${data.burned == null ? '—' : data.burned}<span> ${data.burned == null ? '待填写体重' : '千卡'}</span></div><p>按类型、实际时长和体重计算</p></div><button class="text-button" data-page="exercise">查看运动 →</button></section></div><div class="grid two-one"><section class="card"><div class="card-title"><h2>今日任务</h2><button class="text-button" data-page="tasks">查看详情 →</button></div>${next.length ? next.map(item => `<div class="task-row"><div class="row-main"><div class="row-title">${escapeHtml(item.title)}</div><div class="row-meta">${escapeHtml(item.priority)}任务</div></div></div>`).join('') : '<div class="empty">没有待完成任务</div>'}<div class="progress-row"><span class="subtle">已完成 ${data.tasksDone} 项，共 ${data.tasksTotal} 项</span><strong>${data.tasksTotal ? Math.round(data.tasksDone / data.tasksTotal * 100) : 0}%</strong></div><div class="progress-track"><div class="progress-fill" style="width:${data.tasksTotal ? Math.round(data.tasksDone / data.tasksTotal * 100) : 0}%"></div></div></section><section class="card"><div class="card-title"><h2>饮食计划</h2><button class="text-button" data-page="diet">查看详情 →</button></div><div class="meal-list">${MEALS.map(([key, name, icon]) => `<div class="meal-line"><span class="meal-icon">${icon}</span><div class="row-main"><div class="meal-name">${name}</div><div class="meal-food">${escapeHtml(day.meals[key].plan || '尚未安排')}</div></div><span class="pill ${day.meals[key].actual ? '' : 'orange'}">${day.meals[key].actual ? '已记录' : '待记录'}</span></div>`).join('')}</div></section><section class="card"><div class="card-title"><h2>运动计划</h2><button class="text-button" data-page="exercise">查看详情 →</button></div>${day.workouts.length ? day.workouts.map(item => `<div class="record-row"><div class="row-main"><div class="row-title">${escapeHtml(item.title)}</div><div class="row-meta">计划 ${item.minutes} 分钟</div></div><span class="pill ${item.actual ? '' : 'orange'}">${item.actual ? `完成 ${item.actual} 分钟` : '待完成'}</span></div>`).join('') : '<div class="empty">今天还没有运动安排</div>'}</section><section class="card"><div class="card-title"><h2>英语学习</h2><button class="text-button" data-page="english">查看详情 →</button></div><div class="metric">${data.studyMinutes}<span> / ${day.englishGoal} 分钟</span></div><p class="metric-caption">已学时长 / 今日目标</p><div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, Math.round(data.studyMinutes / day.englishGoal * 100))}%"></div></div><p class="section-intro" style="margin-top:18px;margin-bottom:0">${escapeHtml(day.englishFocus || '还没有设定学习重点')}</p></section></div><div class="summary-actions"><span class="muted-small">${dateInput.value} 的计划进展</span><button class="text-button" data-page="summary">写一日总结 →</button></div></div>`;
}
function summaryPage() {
  const day = selectedDay(), weight = effectiveWeight(state.weights, dateInput.value, day.exerciseWeight), data = homeMetrics(day, weight?.kg), actualMinutes = day.workouts.reduce((sum, item) => sum + item.actual, 0);
  return `<div class="content">${heading('一日总结', '先看这一天做了什么，再留下自己的想法。')}<section class="summary-box"><h2>当日自动汇总</h2><div class="summary-highlights"><div class="highlight"><small>任务完成</small><strong>${data.tasksDone} / ${data.tasksTotal}</strong></div><div class="highlight"><small>英语学习</small><strong>${data.studyMinutes} 分钟</strong></div><div class="highlight"><small>饮食记录</small><strong>${data.mealsDone} / 3 餐</strong></div><div class="highlight"><small>实际运动</small><strong>${actualMinutes} 分钟</strong></div></div><div class="plan-banner" style="margin:0"><div><h3>这一天的进展</h3><p>完成 ${data.tasksDone} 项任务，学习 ${data.studyMinutes} 分钟英语，记录 ${data.mealsDone} 餐，运动 ${actualMinutes} 分钟。</p></div></div></section><section class="summary-box" style="margin-top:20px"><h2>写给这一天的自己</h2><textarea id="summary-input" class="summary-editor" placeholder="今天做得怎样？明天想调整什么？">${escapeHtml(day.summary)}</textarea><div class="summary-actions"><span class="muted-small">保存后留在这台电脑上</span><button class="button primary" data-action="save-summary">保存总结</button></div></section></div>`;
}
function taskPage() {
  const tasks = selectedDay().tasks, done = tasks.filter(item => item.done).length;
  return `<div class="content">${heading('今日任务', '把要做的事列清楚，一件件完成。', '<button class="button primary" data-action="add-task">＋ 添加任务</button>')}<div class="big-stat-row"><div class="stat-card"><div class="label">全部任务</div><strong>${tasks.length}</strong><small>项</small></div><div class="stat-card"><div class="label">已完成</div><strong>${done}</strong><small>项</small></div><div class="stat-card"><div class="label">待完成</div><strong>${tasks.length - done}</strong><small>项</small></div></div><section class="card"><div class="card-title"><h2>任务清单</h2><span class="muted-small">未完成任务优先</span></div>${tasks.length ? [...tasks].sort((a,b) => Number(a.done)-Number(b.done)).map(item => `<div class="task-row ${item.done ? 'done' : ''}"><input class="check" type="checkbox" data-task-check="${item.id}" aria-label="完成${escapeHtml(item.title)}" ${item.done ? 'checked' : ''}><div class="row-main"><div class="row-title">${escapeHtml(item.title)}</div><div class="row-meta">${escapeHtml(item.priority)}任务</div></div><span class="pill ${item.priority === '重要' ? 'orange' : ''}">${escapeHtml(item.priority)}</span><div class="row-actions"><button data-action="edit-task" data-id="${item.id}">编辑</button><button data-action="delete-task" data-id="${item.id}">删除</button></div></div>`).join('') : '<div class="empty"><strong>今天还没有任务</strong>点击右上角添加。</div>'}</section></div>`;
}
function filteredWords() {
  const query = wordQuery.trim().toLocaleLowerCase();
  return state.words.filter(item => (wordFilter === 'all' || item.status === wordFilter) && (!query || `${item.word} ${item.meaning}`.toLocaleLowerCase().includes(query)));
}
function wordList() {
  const words = filteredWords();
  return words.length ? words.map(item => `<div class="word-row"><div class="word-main"><div class="word-spelling">${escapeHtml(item.word)}</div><div class="word-meaning">${escapeHtml(item.meaning)}</div>${item.example ? `<div class="word-example">例句：${escapeHtml(item.example)}</div>` : ''}${item.note ? `<div class="word-example">备注：${escapeHtml(item.note)}</div>` : ''}</div><span class="pill ${item.status === 'pending' ? 'orange' : ''}">${item.status === 'pending' ? '待复习' : '已掌握'}</span><div class="word-actions"><button class="text-button" data-action="toggle-word" data-id="${item.id}">${item.status === 'pending' ? '标记已掌握' : '标记待复习'}</button><button class="text-button" data-action="edit-word" data-id="${item.id}">编辑</button><button class="text-button danger" data-action="delete-word" data-id="${item.id}">删除</button></div></div>`).join('') : '<div class="empty"><strong>没有符合条件的单词</strong>可更换搜索词或收录单词。</div>';
}
function englishPage() {
  const day = selectedDay(), studied = day.english.reduce((sum, item) => sum + item.minutes, 0), pending = state.words.filter(item => item.status === 'pending').length;
  return `<div class="content">${heading('英语计划', '先设今天的目标，再记录每一次真实学习。', '<button class="button primary" data-action="add-study">＋ 记录学习</button>')}<div class="grid two-one"><section class="card"><div class="card-title"><h2>今天的学习目标</h2><button class="text-button" data-action="edit-goal">调整目标</button></div><div class="metric">${studied}<span> / ${day.englishGoal} 分钟</span></div><p class="metric-caption">已学习 / 今日目标</p><div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, Math.round(studied / day.englishGoal * 100))}%"></div></div><div class="plan-banner" style="margin:22px 0 0"><div><h3>今日学习重点</h3><p>${escapeHtml(day.englishFocus || '还没有设置')}</p></div></div></section><section class="card"><div class="card-title"><h2>学习记录</h2><span class="muted-small">${day.english.length} 次学习</span></div>${day.english.length ? day.english.map(item => `<div class="record-row"><div class="row-main"><div class="row-title">${escapeHtml(item.title)}</div><div class="row-meta">${escapeHtml(item.note || '没有备注')}</div></div><span class="pill blue">${item.minutes} 分钟</span><div class="row-actions"><button data-action="edit-study" data-id="${item.id}">编辑</button><button data-action="delete-study" data-id="${item.id}">删除</button></div></div>`).join('') : '<div class="empty"><strong>还没有学习记录</strong>学习后记下内容和时长。</div>'}</section></div><section class="card word-card"><div class="card-title"><div><h2>易忘词本</h2><p class="muted-small">${state.words.length} 个单词 · ${pending} 个待复习</p></div><button class="button primary" data-action="add-word">＋ 收录单词</button></div><div class="word-toolbar"><label class="word-search"><span class="sr-only">搜索单词或中文释义</span><input id="word-search" type="search" value="${escapeHtml(wordQuery)}" placeholder="搜索单词或中文释义……"></label><div class="word-filters">${[['all','全部'],['pending','待复习'],['known','已掌握']].map(([key,label]) => `<button class="word-filter ${wordFilter === key ? 'active' : ''}" data-word-filter="${key}" aria-pressed="${wordFilter === key}">${label}</button>`).join('')}</div></div><div id="word-list">${wordList()}</div></section></div>`;
}
function placeholderPage(key) {
  const day = selectedDay();
  const title = NAV.find(item => item[0] === key)[2];
  const descriptions = {home: `当天有 ${day.tasks.length} 项任务`, diet: '三餐记录', exercise: `${day.workouts.length} 项运动`, weight: `${Object.keys(state.weights).length} 次体重记录`, summary: day.summary ? '已写总结' : '尚未填写总结'};
  return `<div class="content">${heading(title, descriptions[key])}<section class="card"><p class="section-intro">此页面正在接入本地数据功能。</p></section></div>`;
}
dateInput.value = localDate();

function render() {
  document.getElementById('navigation').innerHTML = NAV.map(([key, icon, title]) => `<button class="nav-item ${page === key ? 'active' : ''}" data-page="${key}" ${page === key ? 'aria-current="page"' : ''}><span class="nav-icon">${icon}</span>${title}</button>`).join('');
  document.getElementById('breadcrumb-title').textContent = NAV.find(item => item[0] === page)[2];
  if (!state) {content.innerHTML = '<div class="content"><div class="empty">正在读取本机数据……</div></div>'; return;}
  content.innerHTML = page === 'home' ? homePage() : page === 'tasks' ? taskPage() : page === 'english' ? englishPage() : page === 'diet' ? dietPage() : page === 'weight' ? weightPage() : page === 'exercise' ? exercisePage() : page === 'summary' ? summaryPage() : placeholderPage(page);
}
async function persist(change) {
  if (!state || saving) return false;
  const previous = structuredClone(state);
  saving = true;
  try {
    change();
    const response = await fetch('/api/state', {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(state)});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || '保存失败');
    state = result;
    render();
    toast('已保存到本机');
    return true;
  } catch (error) {
    state = previous;
    render();
    content.insertAdjacentHTML('afterbegin', `<div class="demo-banner"><strong>保存失败</strong><span>${escapeHtml(error.message)}</span></div>`);
    return false;
  } finally {saving = false;}
}
async function load() {
  try {
    const response = await fetch('/api/state', {cache: 'no-store'});
    if (!response.ok) throw new Error('无法读取本地数据');
    state = await response.json();
    render();
  } catch (error) {content.innerHTML = `<div class="content"><div class="empty"><strong>无法打开本地数据</strong>${escapeHtml(error.message)}</div></div>`;}
}
async function openData() {
  dataDialog.showModal();
  try {
    const response = await fetch('/api/info');
    if (!response.ok) throw new Error('无法读取数据目录');
    document.getElementById('data-path').textContent = (await response.json()).dataDir;
  } catch (error) {document.getElementById('data-path').textContent = error.message;}
}
async function downloadBackup() {
  try {
    const response = await fetch('/api/backup');
    if (!response.ok) throw new Error((await response.json()).error || '备份失败');
    const blob = await response.blob(), name = `xiaoli-${localDate()}.xldbackup`;
    if (window.showSaveFilePicker) {
      const handle = await window.showSaveFilePicker({suggestedName: name, types: [{description: '小李的日常备份', accept: {'application/octet-stream': ['.xldbackup']}}]});
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      toast('备份已保存到选择的位置');
    } else {
      const url = URL.createObjectURL(blob), anchor = document.createElement('a');
      anchor.href = url; anchor.download = name; anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('备份已开始下载，请查看浏览器下载位置');
    }
  } catch (error) {if (error.name !== 'AbortError') window.alert(`备份失败：${error.message}`);}
}
async function restoreFile(file) {
  if (!file || !window.confirm('恢复会替换当前记录。系统会先保存现有数据的安全副本，确定继续吗？')) return;
  try {
    const response = await fetch('/api/restore', {method: 'POST', body: file});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || '恢复失败');
    dataDialog.close();
    await load();
    content.insertAdjacentHTML('afterbegin', `<div class="demo-banner"><strong>恢复完成</strong><span>原数据安全副本：${escapeHtml(result.safetyPath)}</span></div>`);
    toast('数据已恢复');
  } catch (error) {window.alert(`恢复失败：${error.message}`);}
}
function openEditor(kind, id = null, mealKey = null) {
  const day = selectedDay();
  editing = {kind, id, mealKey, date: dateInput.value};
  let title, fields;
  if (kind === 'task') {const item = day.tasks.find(x => x.id === id) || {title: '', priority: '普通'}; title = id ? '编辑任务' : '添加任务'; fields = field('任务内容', 'title', item.title, {required: true}) + field('重要程度', 'priority', item.priority, {items: ['普通','重要']});}
  if (kind === 'goal') {title = '调整英语目标'; fields = field('目标时长（分钟）', 'goal', day.englishGoal, {type: 'number', min: 1, max: 1440, required: true}) + field('今日学习重点', 'focus', day.englishFocus, {textarea: true});}
  if (kind === 'study') {const item = day.english.find(x => x.id === id) || {title: '', minutes: 20, note: ''}; title = id ? '编辑学习记录' : '记录一次学习'; fields = field('学习内容', 'title', item.title, {required: true}) + field('学习时长（分钟）', 'minutes', item.minutes, {type: 'number', min: 1, max: 1440, required: true}) + field('备注', 'note', item.note, {textarea: true});}
  if (kind === 'word') {const item = state.words.find(x => x.id === id) || {word: '', meaning: '', example: '', note: ''}; title = id ? '编辑单词' : '收录单词'; fields = field('英文单词', 'word', item.word, {required: true}) + field('中文释义', 'meaning', item.meaning, {required: true}) + field('例句', 'example', item.example, {textarea: true}) + field('备注', 'note', item.note, {textarea: true});}
  if (kind === 'meal') {const meal = day.meals[mealKey]; title = `编辑${MEALS.find(([key]) => key === mealKey)[1]}`; fields = field('计划吃什么', 'plan', meal.plan, {textarea: true}) + field('实际吃了什么', 'actual', meal.actual, {textarea: true});}
  if (kind === 'food') {
    const item = day.meals[mealKey].foods.find(x => x.id === id);
    const preset = item && Object.entries(FOOD_LIBRARY).find(([, [name, per100]]) => item.name === name && item.per100 === per100);
    title = id ? '编辑食物' : '添加食物和份量';
    fields = field('食物', 'foodKey', preset?.[0] || (item ? 'custom' : 'rice'), {items: [...Object.entries(FOOD_LIBRARY).map(([key, [name, per100]]) => ({value: key, label: `${name}（每 100 克 ${per100} 千卡）`})), {value: 'custom', label: '其他（自填）'}]}) + field('重量（克）', 'grams', item?.grams || 100, {type: 'number', min: 1, max: 10000, step: .1, required: true}) + field('自填食物名称（选“其他”时填写）', 'customName', preset ? '' : item?.name || '') + field('自填每 100 克热量（千卡）', 'customPer100', preset ? '' : item?.per100 || '', {type: 'number', min: 1, max: 2000, step: .1});
  }
  if (kind === 'weight') {const item = state.weights[dateInput.value]; title = item ? '编辑当天体重' : '记录当天体重'; fields = field('体重（千克）', 'weight', item?.kg || '', {type: 'number', min: 20, max: 500, step: .1, required: true}) + field('备注', 'note', item?.note || '', {textarea: true});}
  if (kind === 'exerciseWeight') {title = '填写本日估算体重'; fields = field('体重（千克）', 'weight', day.exerciseWeight || '', {type: 'number', min: 20, max: 500, step: .1, required: true});}
  if (kind === 'workout') {const item = day.workouts.find(x => x.id === id) || {title: '', activity: 'walk', minutes: 30, actual: 0, feeling: ''}; title = id ? '编辑运动' : '添加运动'; fields = field('运动项目', 'title', item.title, {required: true}) + field('运动类型（用于估算消耗）', 'activity', item.activity, {items: Object.entries(ACTIVITY_LIBRARY).map(([key, [name, met]]) => ({value: key, label: `${name}（MET ${met}）`}))}) + field('计划时长（分钟）', 'minutes', item.minutes, {type: 'number', min: 1, max: 1440, required: true}) + field('实际时长（分钟）', 'actual', item.actual, {type: 'number', min: 0, max: 1440, required: true}) + field('运动感受', 'feeling', item.feeling, {textarea: true});}
  document.getElementById('dialog-title').textContent = title;
  document.getElementById('dialog-fields').innerHTML = fields;
  dialog.showModal();
  form.querySelector('input,textarea,select')?.focus();
}
async function saveEditor() {
  if (!editing || editing.date !== dateInput.value) return;
  const data = Object.fromEntries(new FormData(form)), {kind, id, mealKey} = editing;
  if ((kind === 'task' || kind === 'study' || kind === 'workout') && !data.title.trim() || kind === 'word' && (!data.word.trim() || !data.meaning.trim())) {window.alert('请填写必填内容'); return;}
  if (kind === 'food' && data.foodKey === 'custom' && (!data.customName.trim() || !Number(data.customPer100))) {window.alert('请填写自定义食物名称和每 100 克热量'); return;}
  const saved = await persist(() => {
    const day = editableDay();
    if (kind === 'task') {const item = day.tasks.find(x => x.id === id); if (item) Object.assign(item, {title: data.title.trim(), priority: data.priority}); else day.tasks.push({id: nextId(), title: data.title.trim(), priority: data.priority, done: false});}
    if (kind === 'goal') {day.englishGoal = Number(data.goal); day.englishFocus = data.focus.trim();}
    if (kind === 'study') {const item = day.english.find(x => x.id === id), value = {title: data.title.trim(), minutes: Number(data.minutes), note: data.note.trim()}; if (item) Object.assign(item, value); else day.english.push({id: nextId(), ...value});}
    if (kind === 'word') {const item = state.words.find(x => x.id === id), value = {word: data.word.trim(), meaning: data.meaning.trim(), example: data.example.trim(), note: data.note.trim()}; if (item) Object.assign(item, value); else state.words.push({id: nextId(), ...value, status: 'pending'});}
    if (kind === 'meal') Object.assign(day.meals[mealKey], {plan: data.plan.trim(), actual: data.actual.trim()});
    if (kind === 'food') {
      const item = day.meals[mealKey].foods.find(x => x.id === id);
      const [name, per100] = data.foodKey === 'custom' ? [data.customName.trim(), Number(data.customPer100)] : FOOD_LIBRARY[data.foodKey];
      const value = {name, grams: Number(data.grams), per100};
      if (item) Object.assign(item, value); else day.meals[mealKey].foods.push({id: nextId(), ...value});
    }
    if (kind === 'weight') state.weights[dateInput.value] = {kg: Number(data.weight), note: data.note.trim()};
    if (kind === 'exerciseWeight') day.exerciseWeight = Number(data.weight);
    if (kind === 'workout') {const item = day.workouts.find(x => x.id === id), value = {title: data.title.trim(), activity: data.activity, minutes: Number(data.minutes), actual: Number(data.actual), feeling: data.feeling.trim()}; if (item) Object.assign(item, value); else day.workouts.push({id: nextId(), ...value, photo: ''});}
  });
  if (saved) dialog.close();
}
document.addEventListener('click', async event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.page) {page = button.dataset.page; render(); return;}
  if (button.dataset.date) {dateInput.value = button.dataset.date; render(); return;}
  if (button.dataset.wordFilter) {wordFilter = button.dataset.wordFilter; render(); return;}
  const action = button.dataset.action, id = Number(button.dataset.id);
  if (action === 'previous-month' || action === 'next-month') {dateInput.value = shiftMonth(dateInput.value, action === 'previous-month' ? -1 : 1); render(); return;}
  if (action === 'close-dialog') {dialog.close(); return;}
  if (action === 'open-data') return openData();
  if (action === 'close-data') {dataDialog.close(); return;}
  if (action === 'download-backup') return downloadBackup();
  if (action === 'choose-restore') {restoreInput.value = ''; restoreInput.click(); return;}
  if (action === 'add-task') return openEditor('task');
  if (action === 'edit-task') return openEditor('task', id);
  if (action === 'edit-goal') return openEditor('goal');
  if (action === 'add-study') return openEditor('study');
  if (action === 'edit-study') return openEditor('study', id);
  if (action === 'add-word') return openEditor('word');
  if (action === 'edit-word') return openEditor('word', id);
  if (action === 'edit-meal') return openEditor('meal', null, button.dataset.meal);
  if (action === 'add-food') return openEditor('food', null, button.dataset.meal);
  if (action === 'edit-food') return openEditor('food', id, button.dataset.meal);
  if (action === 'edit-weight') return openEditor('weight');
  if (action === 'edit-exercise-weight') return openEditor('exerciseWeight');
  if (action === 'save-summary') {const note = document.getElementById('summary-input').value; return persist(() => {editableDay().summary = note;});}
  if (action === 'add-workout') return openEditor('workout');
  if (action === 'edit-workout') return openEditor('workout', id);
  if (action === 'delete-workout') {if (!window.confirm('确定删除这项运动？')) return; return persist(() => {editableDay().workouts = editableDay().workouts.filter(x => x.id !== id);});}
  if (action === 'import-workout-photo') {workoutPhotoInput.dataset.id = String(id); workoutPhotoInput.dataset.date = dateInput.value; workoutPhotoInput.value = ''; workoutPhotoInput.click(); return;}
  if (action === 'delete-weight') {if (!window.confirm('确定删除这条体重记录？')) return; return persist(() => {delete state.weights[button.dataset.day];});}
  if (action === 'delete-food') {if (!window.confirm('确定删除这项食物？')) return; return persist(() => {const meal = editableDay().meals[button.dataset.meal]; meal.foods = meal.foods.filter(x => x.id !== id);});}
  if (action === 'import-meal-photo') {mealPhotoInput.dataset.meal = button.dataset.meal; mealPhotoInput.dataset.date = dateInput.value; mealPhotoInput.value = ''; mealPhotoInput.click(); return;}
  if (action === 'capture-meal-photo') return startCamera(button.dataset.meal);
  if (action === 'take-meal-photo') return takePhoto();
  if (action === 'close-camera') return stopCamera();
  if (action === 'toggle-word') return persist(() => {const item = state.words.find(x => x.id === id); if (item) item.status = item.status === 'pending' ? 'known' : 'pending';});
  if (['delete-task','delete-study','delete-word'].includes(action)) {
    if (!window.confirm('确定删除这条记录？')) return;
    return persist(() => {
      if (action === 'delete-task') editableDay().tasks = editableDay().tasks.filter(x => x.id !== id);
      if (action === 'delete-study') editableDay().english = editableDay().english.filter(x => x.id !== id);
      if (action === 'delete-word') state.words = state.words.filter(x => x.id !== id);
    });
  }
});
document.addEventListener('change', async event => {
  if (event.target.dataset.taskCheck) {
    const id = Number(event.target.dataset.taskCheck), checked = event.target.checked;
    await persist(() => {const item = editableDay().tasks.find(x => x.id === id); if (item) item.done = checked;});
  }
});
document.addEventListener('input', event => {
  if (event.target.id === 'word-search') {wordQuery = event.target.value; document.getElementById('word-list').innerHTML = wordList();}
});
async function uploadPhoto(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 8 * 1024 * 1024) throw new Error('请选择不超过 8 MB 的 JPG、PNG 或 WebP 照片');
  const response = await fetch('/api/photos', {method: 'POST', headers: {'Content-Type': file.type}, body: file});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '照片保存失败');
  return result.path;
}
async function attachMealPhoto(file, mealKey, day) {
  try {
    const photo = await uploadPhoto(file);
    if (dateInput.value !== day) {toast('日期已切换，请在目标日期重试'); return;}
    await persist(() => {editableDay().meals[mealKey].photo = photo;});
  } catch (error) {toast(error.message);}
}
mealPhotoInput.addEventListener('change', () => {
  const file = mealPhotoInput.files?.[0];
  if (file) return attachMealPhoto(file, mealPhotoInput.dataset.meal, mealPhotoInput.dataset.date);
});
workoutPhotoInput.addEventListener('change', async () => {
  const file = workoutPhotoInput.files?.[0]; if (!file) return;
  try {
    const photo = await uploadPhoto(file);
    if (dateInput.value !== workoutPhotoInput.dataset.date) {toast('日期已切换，请重试'); return;}
    await persist(() => {const workout = editableDay().workouts.find(x => x.id === Number(workoutPhotoInput.dataset.id)); if (workout) workout.photo = photo;});
  } catch (error) {toast(error.message);}
});
restoreInput.addEventListener('change', () => restoreFile(restoreInput.files?.[0]));
async function startCamera(mealKey) {
  if (!navigator.mediaDevices?.getUserMedia) {toast('无法调用相机，请使用导入照片'); return;}
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'environment'}, audio: false});
    cameraMeal = {key: mealKey, date: dateInput.value};
    cameraVideo.srcObject = cameraStream;
    cameraDialog.showModal();
    await cameraVideo.play();
  } catch {stopCamera(); toast('无法打开相机，请检查权限或导入照片');}
}
function stopCamera() {cameraStream?.getTracks().forEach(track => track.stop()); cameraStream = null; cameraVideo.srcObject = null; if (cameraDialog.open) cameraDialog.close(); cameraMeal = null;}
async function takePhoto() {
  if (!cameraStream || !cameraMeal || !cameraVideo.videoWidth) {toast('相机还未准备好'); return;}
  const target = cameraMeal;
  const canvas = document.createElement('canvas'); canvas.width = cameraVideo.videoWidth; canvas.height = cameraVideo.videoHeight;
  canvas.getContext('2d').drawImage(cameraVideo, 0, 0);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .85));
  stopCamera();
  if (blob) await attachMealPhoto(blob, target.key, target.date);
}
form.addEventListener('submit', event => {event.preventDefault(); if (form.reportValidity()) return saveEditor();});
dateInput.addEventListener('change', render);
render();
load();

if (typeof module !== 'undefined') module.exports = {localDate, blankDay, escapeHtml, shiftMonth, calendarDays, foodCalories, mealCalories, dietCalories, weightSeries, weightChange, chartPoints, effectiveWeight, workoutCalories, exerciseCalories, homeMetrics};
