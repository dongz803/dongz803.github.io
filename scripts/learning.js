// Hexo builds bookmarkable study pages and a small index for private browser notes.
const path = require('node:path');

hexo.extend.generator.register('learning', function (locals) {
  const { learning, hrl, workshops } = locals.data;
  const plans = Object.entries(learning).map(([id, plan]) => {
    const items = id === 'rl' ? hrl : workshops[id];
    const lessons = items.map((item, index) => ({
      ...item, plan: id, index, label: '第 ' + (index + 1) + ' ' + plan.unit,
      url: plan.path + (id === 'rl' ? 'rl/' + item.id.slice(3) : item.id) + '/'
    }));
    const groups = plan.groups.map(([start, name, title, goal], i) => {
      const end = (plan.groups[i + 1]?.[0] ?? (lessons.length + 1)) - 1;
      return { name, title, goal, range: (start === end ? start : start + '–' + end) + ' ' + plan.unit,
        items: lessons.slice(start - 1, end) };
    });
    return { ...plan, id, lessons, groups };
  });
  const template = path.join(this.source_dir, '_study.ejs');
  const catalog = {};
  const pages = [];
  for (const plan of plans) {
    catalog[plan.id] = {
      title: plan.title, short: plan.short, path: plan.path,
      weeks: plan.lessons.map(({id, plan, short, title, label, url, tasks, refs}) =>
        ({id, plan, short, title, label, url, tasks, refs}))
    };
    // NexT links the parent of /learn/rl/01/ in its breadcrumbs.
    const routes = [plan.path, ...plan.lessons.map(item => item.url)];
    if (plan.id === 'rl') routes.push('/learn/rl/');
    for (const url of routes) {
      const lesson = plan.lessons.find(item => item.url === url);
      const contents = url === '/learn/rl/';
      const title = contents ? '全书目录 · ' + plan.title : lesson ? lesson.label + ' ' + lesson.title + ' · ' + plan.title : plan.title + ' · 学习空间';
      const content = this.render.renderSync({path: template}, {plans, plan, lesson, contents});
      pages.push({path: url.slice(1) + 'index.html', layout: ['page'], data: {
        __page: true, title, description: lesson ? lesson.goal : plan.intro, content,
        permalink: this.config.url + url, comments: false, header: false, toc: {enable: false}
      }});
    }
  }
  pages.push({path: 'learn/catalog.js', data: 'export const plans = ' + JSON.stringify(catalog) + ';\n'});
  return pages;
});
