// Expo Dev Course — client behaviour: progress, quizzes, theme, copy, nav.
(function () {
  var KEY = 'edc-progress';
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };
  var progress = store.get(KEY, {});
  var lessonLinks = document.querySelectorAll('.nav-list a[data-lesson]');
  var total = lessonLinks.length;

  function render() {
    var done = 0;
    lessonLinks.forEach(function (a) {
      var d = !!progress[a.dataset.lesson];
      a.classList.toggle('done', d);
      if (d) done++;
    });
    document.querySelectorAll('.module-card[data-lesson]').forEach(function (c) {
      c.classList.toggle('done', !!progress[c.dataset.lesson]);
    });
    var bar = document.querySelector('.progress-bar span');
    if (bar) bar.style.width = (total ? (done / total) * 100 : 0) + '%';
    var txt = document.querySelector('.progress-text');
    if (txt) txt.textContent = done ? done + ' / ' + total + ' complete' : '';
    var btn = document.querySelector('.complete-btn');
    if (btn) {
      var isDone = !!progress[btn.dataset.slug];
      btn.classList.toggle('done', isDone);
      btn.textContent = isDone ? '✓ Completed — click to undo' : 'Mark module complete';
    }
    // resume button on home
    var resume = document.querySelector('.resume');
    if (resume && done && done < total) {
      for (var i = 0; i < lessonLinks.length; i++) {
        if (!progress[lessonLinks[i].dataset.lesson]) {
          resume.href = lessonLinks[i].getAttribute('href');
          resume.textContent = 'Resume: ' + lessonLinks[i].querySelector('.nav-title').textContent;
          resume.hidden = false;
          break;
        }
      }
    }
  }

  var completeBtn = document.querySelector('.complete-btn');
  if (completeBtn) {
    completeBtn.addEventListener('click', function () {
      var s = completeBtn.dataset.slug;
      if (progress[s]) delete progress[s];
      else progress[s] = Date.now();
      store.set(KEY, progress);
      render();
    });
  }
  render();

  // ---- quizzes ----
  document.querySelectorAll('.quiz').forEach(function (quiz) {
    var qs = quiz.querySelectorAll('.quiz-q');
    var answered = 0, right = 0;
    var score = quiz.querySelector('.quiz-score');
    qs.forEach(function (q) {
      var opts = q.querySelectorAll('.quiz-opt');
      opts.forEach(function (opt) {
        opt.addEventListener('click', function () {
          var ok = opt.dataset.correct === '1';
          opts.forEach(function (o) {
            o.disabled = true;
            if (o.dataset.correct === '1') o.classList.add('correct');
          });
          if (!ok) opt.classList.add('wrong');
          var ex = q.querySelector('.quiz-explain');
          if (ex && ex.textContent.trim()) ex.hidden = false;
          answered++;
          if (ok) right++;
          score.textContent = right + ' / ' + qs.length + ' correct';
          if (answered === qs.length && right === qs.length) score.textContent += ' 🎉';
        });
      });
    });
  });

  // ---- copy buttons ----
  document.querySelectorAll('figure.code .copy').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var code = btn.closest('figure').querySelector('code').innerText;
      var done = function () { btn.textContent = 'Copied'; btn.classList.add('ok'); setTimeout(function () { btn.textContent = 'Copy'; btn.classList.remove('ok'); }, 1400); };
      if (navigator.clipboard) navigator.clipboard.writeText(code).then(done, function () {});
    });
  });

  // ---- theme ----
  var themeBtn = document.querySelector('.theme-btn');
  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      var cur = document.documentElement.dataset.theme ||
        (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
      var next = cur === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem('edc-theme', next); } catch (e) {}
    });
  }

  // ---- mobile nav ----
  var menuBtn = document.querySelector('.menu-btn');
  if (menuBtn) {
    menuBtn.addEventListener('click', function () {
      var open = document.body.classList.toggle('nav-open');
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    document.querySelector('main').addEventListener('click', function () {
      document.body.classList.remove('nav-open');
      menuBtn.setAttribute('aria-expanded', 'false');
    });
  }

  // ---- toc scroll spy ----
  var tocLinks = document.querySelectorAll('.toc a');
  if (tocLinks.length && 'IntersectionObserver' in window) {
    var map = {};
    tocLinks.forEach(function (a) { map[a.getAttribute('href').slice(1)] = a; });
    var obs = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          tocLinks.forEach(function (a) { a.classList.remove('active'); });
          var a = map[e.target.id];
          if (a) a.classList.add('active');
        }
      });
    }, { rootMargin: '-80px 0px -70% 0px' });
    Object.keys(map).forEach(function (id) { var el = document.getElementById(id); if (el) obs.observe(el); });
  }

  // keep the current lesson visible in the sidebar
  var cur = document.querySelector('.nav-list a[aria-current="page"]');
  if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'center' });
})();
