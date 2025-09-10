(() => {
  const els = {
    startScreen: document.getElementById('start-screen'),
    quizScreen: document.getElementById('quiz-screen'),
    resultScreen: document.getElementById('result-screen'),
    dataWarning: document.getElementById('data-warning'),

    startForm: document.getElementById('start-form'),
    useTimer: document.getElementById('use-timer'),
    timerConfig: document.getElementById('timer-config'),
    timerMinutes: document.getElementById('timer-minutes'),
    shuffle: document.getElementById('shuffle'),

    progressBar: document.getElementById('progress-bar'),
    qCounter: document.getElementById('q-counter'),
    score: document.getElementById('score'),
    timer: document.getElementById('timer'),

    questionText: document.getElementById('question-text'),
    options: document.getElementById('options'),
    feedback: document.getElementById('feedback'),
    explanation: document.getElementById('explanation'),

    prevBtn: document.getElementById('prev-btn'),
    nextBtn: document.getElementById('next-btn'),
    submitBtn: document.getElementById('submit-btn'),

    resultSummary: document.getElementById('result-summary'),
    reviewList: document.getElementById('review-list'),
    restartBtn: document.getElementById('restart-btn'),
  };

  // Helper to display a user-friendly data warning with actionable steps
  function showDataWarning(message) {
    if (!els.dataWarning) return;
    const hint = `\nIf you're opening files directly (file://), fetch() will fail. Start a local HTTP server in the project folder and reload the page.\n
PowerShell examples:\npython -m http.server 8000\n# or\nnpx http-server -p 8000\n\nThen open: http://localhost:8000`;
    els.dataWarning.innerHTML = `<strong>${message}</strong><pre style="white-space:pre-wrap;margin-top:8px">${hint}</pre><button id="data-warning-retry" style="margin-top:8px">Retry</button>`;
    els.dataWarning.hidden = false;
    // attach retry handler
    const btn = document.getElementById('data-warning-retry');
    if (btn) btn.addEventListener('click', () => location.reload());
  }

  // State
  const state = {
    questions: [],
    index: 0,
    score: 0,
    // answers: array of selected option indices, or null
    answers: [],
    started: false,
    timerEnabled: false,
    timerTotalSec: 0,
    timerLeftSec: 0,
    timerInterval: null,
    submitted: false,
  currentSetInfo: null, // {label, desc, range}
  qStartTime: null, // timestamp when current question shown
  };

  // Utils
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const formatTime = (sec) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  };

  function updateProgress() {
    const total = state.questions.length || 1;
    const pct = ((state.index) / total) * 100;
    els.progressBar.style.width = `${pct}%`;
    els.qCounter.textContent = `Q ${state.index + 1} / ${total}`;
    els.score.textContent = `Score: ${state.score}`;
  }

  function renderQuestion() {
    const q = state.questions[state.index];
    if (!q) return;
    els.questionText.textContent = q.text;
  state.qStartTime = performance.now();

    // Clear options
    els.options.innerHTML = '';
    els.feedback.textContent = '';
    els.feedback.className = 'feedback';
    els.explanation.hidden = true;
    els.explanation.textContent = '';

    // Build options
    q.options.forEach((opt, i) => {
      const li = document.createElement('li');
      li.role = 'listitem';
      const btn = document.createElement('button');
      btn.className = 'option';
      btn.type = 'button';
      btn.dataset.index = String(i);
      btn.setAttribute('aria-label', `Option ${String.fromCharCode(97 + i)}: ${opt}`);
      btn.innerHTML = `<strong>(${String.fromCharCode(97 + i)})</strong> ${opt}`;
      btn.addEventListener('click', onSelectOption);
      li.appendChild(btn);
      els.options.appendChild(li);
    });

    // If already answered, reflect selection and feedback
    const selected = state.answers[state.index];
    if (typeof selected === 'number') {
      // Disable all and show verdict
      Array.from(els.options.querySelectorAll('.option')).forEach((b) => b.disabled = true);
      applyAnswerFeedback(selected);
    }

    // Nav buttons
    els.prevBtn.disabled = state.index === 0;
    els.nextBtn.disabled = (typeof state.answers[state.index] !== 'number') || (state.index === state.questions.length - 1);
    els.submitBtn.disabled = !canSubmit();

    updateProgress();
  }

  function onSelectOption(e) {
    if (state.submitted) return;
    const btn = e.currentTarget;
    const selected = Number(btn.dataset.index);
    // Prevent re-answering
    if (typeof state.answers[state.index] === 'number') return;

    state.answers[state.index] = selected;

    // Scoring: add if correct (only once)
    const q = state.questions[state.index];
    if (selected === q.answerIndex) {
      state.score += 1;
    }

    // Disable all options after selection
    Array.from(els.options.querySelectorAll('.option')).forEach((b) => b.disabled = true);

    applyAnswerFeedback(selected);

    // Analytics tracking (per question attempts / correct / streak / avg time)
    try {
      // Derive stable key: prefer q.id else hash of text
      const q = state.questions[state.index];
      let key = (q && (q.id || q.qid)) ? ('id:' + (q.id || q.qid)) : null;
      if (!key && q && q.text) {
        // simple hash
        let h = 0; const t = q.text; for (let i=0;i<t.length;i++){h=(h*31 + t.charCodeAt(i))|0;} key = 'tx:' + h;
      }
      if (key) {
        const raw = localStorage.getItem('quiz.analytics') || '{}';
        const stats = JSON.parse(raw);
        if (!stats[key]) stats[key] = { attempts:0, correct:0, text: (q && q.text ? q.text.slice(0,140) : ''), streak:0, maxStreak:0, totalTimeMs:0 };
        stats[key].attempts += 1;
        const correctNow = selected === q.answerIndex;
        if (correctNow) {
          stats[key].correct += 1;
          stats[key].streak = (stats[key].streak || 0) + 1;
          if ((stats[key].streak||0) > (stats[key].maxStreak||0)) stats[key].maxStreak = stats[key].streak;
        } else {
          stats[key].streak = 0; // reset current streak
        }
        // time taken
        if (state.qStartTime) {
          const dt = performance.now() - state.qStartTime;
          stats[key].totalTimeMs += dt;
        }
        localStorage.setItem('quiz.analytics', JSON.stringify(stats));
      }
    } catch (err) { /* ignore */ }

    // Update nav
    els.nextBtn.disabled = state.index === state.questions.length - 1 ? true : false;
    els.submitBtn.disabled = !canSubmit();

    updateProgress();
  }

  function applyAnswerFeedback(selectedIndex) {
    const q = state.questions[state.index];
    const buttons = Array.from(els.options.querySelectorAll('.option'));
    buttons.forEach((b) => {
      const idx = Number(b.dataset.index);
      if (idx === q.answerIndex) {
        b.classList.add('correct');
      }
      if (idx === selectedIndex && idx !== q.answerIndex) {
        b.classList.add('incorrect');
      }
    });

    const correct = selectedIndex === q.answerIndex;
    els.feedback.textContent = correct ? 'Correct!' : `Incorrect. Correct answer: (${String.fromCharCode(97 + q.answerIndex)}) ${q.options[q.answerIndex]}`;
    els.feedback.className = 'feedback ' + (correct ? 'ok' : 'bad');

    if (q.explanation) {
      els.explanation.hidden = false;
      els.explanation.textContent = q.explanation;
    }
  }

  function canSubmit() {
    // Allow submit if all questions answered or timer expired
    const allAnswered = state.answers.filter(a => typeof a === 'number').length === state.questions.length;
    return allAnswered || (state.timerEnabled && state.timerLeftSec <= 0);
  }

  function goto(delta) {
    const next = clamp(state.index + delta, 0, state.questions.length - 1);
    if (next !== state.index) {
      state.index = next;
      renderQuestion();
    }
  }

  function startTimer(totalMinutes) {
    state.timerEnabled = true;
    state.timerTotalSec = totalMinutes * 60 | 0;
    state.timerLeftSec = state.timerTotalSec;
    els.timer.hidden = false;
    els.timer.textContent = formatTime(state.timerLeftSec);

    clearInterval(state.timerInterval);
    state.timerInterval = setInterval(() => {
      state.timerLeftSec -= 1;
      if (state.timerLeftSec < 0) {
        state.timerLeftSec = 0;
      }
      els.timer.textContent = formatTime(state.timerLeftSec);

      if (state.timerLeftSec <= 0) {
        clearInterval(state.timerInterval);
        finalize(true); // auto-submit on timeout
      }
    }, 1000);
  }

  function stopTimer() {
    clearInterval(state.timerInterval);
    state.timerInterval = null;
  }

  function startQuiz({ timerEnabled, minutes, shuffle }) {
    state.started = true;
    state.index = 0;
    state.score = 0;
    state.submitted = false;
    state.answers = Array(state.questions.length).fill(null);

    if (shuffle === 'yes') {
      // Fisher–Yates shuffle
      for (let i = state.questions.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [state.questions[i], state.questions[j]] = [state.questions[j], state.questions[i]];
      }
    }

    // UI
    els.startScreen.classList.add('hidden');
    els.resultScreen.classList.add('hidden');
    els.quizScreen.classList.remove('hidden');

    // Render set info banner if available and mode is sets
    const setInfoEl = document.getElementById('set-info');
    const mode = document.documentElement.getAttribute('data-mode');
    if (setInfoEl) {
      if (mode === 'sets' && state.currentSetInfo) {
        const { label, desc, range } = state.currentSetInfo;
        setInfoEl.innerHTML = `<span class="tag">SET</span><strong>${label}</strong>${desc ? ` — ${desc}` : ''}${range ? ` <span style='opacity:.6'>(${range})</span>` : ''}`;
        setInfoEl.hidden = false;
      } else {
        setInfoEl.hidden = true;
      }
    }

    if (timerEnabled) {
      startTimer(minutes);
    } else {
      state.timerEnabled = false;
      els.timer.hidden = true;
    }

    renderQuestion();
  }

  function finalize(auto = false) {
    if (state.submitted) return;
    state.submitted = true;
    stopTimer();

    // Ensure all questions are marked (no score change, just to build review)
    state.answers = state.answers.map((a, idx) => typeof a === 'number' ? a : null);

    // Build result
    const total = state.questions.length;
    const percent = Math.round((state.score / total) * 100);

    // Lifetime aggregate accuracy from analytics
    let lifetimeLine = '';
    try {
      const a = JSON.parse(localStorage.getItem('quiz.analytics') || '{}');
      let att=0, cor=0;
      Object.values(a).forEach(v => { att += v.attempts||0; cor += v.correct||0; });
      if (att>0) {
        const lp = Math.round((cor/att)*100);
        lifetimeLine = ` Lifetime accuracy: ${cor}/${att} (${lp}%).`;
      }
    } catch(e) {}
    els.resultSummary.textContent = `You scored ${state.score}/${total} (${percent}%).${auto ? " (Auto-submitted on time up)" : ""}${lifetimeLine}`;

    // Build review
    els.reviewList.innerHTML = '';
  // Load analytics map once
  let analytics = {};
  try { analytics = JSON.parse(localStorage.getItem('quiz.analytics') || '{}'); } catch(e) {}

  state.questions.forEach((q, i) => {
      const wrap = document.createElement('div');
      wrap.className = 'review-item';
      const your = state.answers[i];
      const correct = q.answerIndex;

      const title = document.createElement('div');
      title.innerHTML = `<strong>Q${i+1}.</strong> ${q.text}`;
      wrap.appendChild(title);

      const yourLine = document.createElement('div');
      yourLine.innerHTML = `Your answer: ${typeof your === 'number' ? `(${String.fromCharCode(97 + your)}) ${q.options[your]}` : '<em>Not answered</em>'}`;
      yourLine.style.color = (typeof your === 'number' && your === correct) ? 'var(--accent)' : 'var(--danger)';
      wrap.appendChild(yourLine);

      const correctLine = document.createElement('div');
      correctLine.textContent = `Correct: (${String.fromCharCode(97 + correct)}) ${q.options[correct]}`;
      wrap.appendChild(correctLine);

    // Analytics snippet per question
      try {
        let key = (q && (q.id || q.qid)) ? ('id:' + (q.id || q.qid)) : null;
        if (!key && q && q.text) {
          let h = 0; const t = q.text; for (let j=0;j<t.length;j++){h=(h*31 + t.charCodeAt(j))|0;} key = 'tx:' + h;
        }
        const stat = key ? analytics[key] : null;
        if (stat && stat.attempts > 0) {
      const acc = Math.round((stat.correct / stat.attempts) * 100);
      const avgMs = stat.attempts ? Math.round(stat.totalTimeMs / stat.attempts) : 0;
      const meta = document.createElement('div');
      meta.style.fontSize = '.7rem';
      meta.style.opacity = .7;
      meta.textContent = `History: ${stat.correct}/${stat.attempts} (${acc}%) • Avg time: ${avgMs} ms • Best streak: ${stat.maxStreak||0}`;
      wrap.appendChild(meta);
        }
      } catch(e) {}

      if (q.explanation) {
        const expl = document.createElement('div');
        expl.className = 'explanation';
        expl.textContent = q.explanation;
        wrap.appendChild(expl);
      }

      els.reviewList.appendChild(wrap);
    });

    // Switch screens
    els.quizScreen.classList.add('hidden');
    els.resultScreen.classList.remove('hidden');
  }

  // Events
  // --- multi-subject and range helpers ---
  // Load questions JSON from a given path (returns data or null)
  async function loadQuestionsFile(path) {
    try {
      const res = await fetch(path, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const result = { meta: data.meta || {}, arrays: {} };
      // If top-level 'questions' array exists, include it under the key 'questions'
      if (Array.isArray(data.questions)) {
        result.arrays['questions'] = data.questions;
      }
      // Collect any other array properties that look like questions (questions1, questions2,...)
      Object.keys(data || {}).forEach((k) => {
        if (Array.isArray(data[k]) && k.toLowerCase().includes('question')) {
          result.arrays[k] = data[k];
        }
      });
      // If still empty, try to find any first array
      if (Object.keys(result.arrays).length === 0) {
        for (const k of Object.keys(data || {})) {
          if (Array.isArray(data[k])) {
            result.arrays[k] = data[k];
            break;
          }
        }
      }
      return result;
    } catch (err) {
      console.error('Failed to load', path, err);
      return null;
    }
  }

  // Populate ranges based on total count (blocks of `blockSize` questions)
  function buildRanges(total, blockSize = 40) {
    const ranges = [];
    for (let start = 1; start <= total; start += blockSize) {
      const end = Math.min(start + blockSize - 1, total);
      ranges.push({ start, end, label: `${start} - ${end}` });
    }
    return ranges;
  }

  // UI elements added for subject/range selection
  const examSelect = document.getElementById('exam-select');
  const subjectSelect = document.getElementById('subject-select');
  const modeSelect = document.getElementById('mode-select');
  const modeSegmented = document.getElementById('mode-segmented');
  const setsPane = document.getElementById('sets-pane');
  const rangeRow = document.getElementById('range-row');
  const rangeSelect = document.getElementById('range-select');
  const customizer = document.getElementById('customizer');
  const customizerList = document.getElementById('customizer-list');
  const totalCustom = document.getElementById('total-custom');
  const customizeRandomize = document.getElementById('customize-randomize');

  let METADATA = null;

  // Load metadata.json and populate exam list
  (async () => {
    const meta = await loadQuestionsFile('./metadata.json');
    if (meta && meta.meta === null) {
      // our loadQuestionsFile expects arrays; fallback to fetch raw JSON
      try {
        const res = await fetch('./metadata.json');
        METADATA = await res.json();
      } catch (e) {
        console.error('Failed to load metadata.json', e);
        METADATA = null;
      }
    } else {
      // convert result into METADATA if possible
      try {
        const res = await fetch('./metadata.json');
        METADATA = await res.json();
      } catch (e) {
        METADATA = null;
      }
    }

    // populate examSelect
    if (examSelect && METADATA && METADATA.exams) {
      examSelect.innerHTML = '';
      Object.keys(METADATA.exams).forEach((k) => {
        const opt = document.createElement('option');
        opt.value = k;
        opt.textContent = `${k} — ${METADATA.exams[k].title || ''}`;
        examSelect.appendChild(opt);
      });
      // trigger subject populate for first exam
      examSelect.dispatchEvent(new Event('change'));
      // apply persisted mode if available
      try {
        const saved = localStorage.getItem('quiz.mode');
        if (saved) {
          if (modeSegmented) {
            const btn = Array.from(modeSegmented.querySelectorAll('.seg-btn')).find(b => b.dataset.mode === saved);
            if (btn) { Array.from(modeSegmented.querySelectorAll('.seg-btn')).forEach(x=>x.classList.remove('active')); btn.classList.add('active'); }
          }
          applyMode(saved);
        }
      } catch (e) {}
    }
  })();

  // IB ACIO syllabus subjects mapping -> preferred JSON filenames (fallbacks used if file missing)
  const syllabusSubjects = [
    { name: 'Reasoning', file: 'reasoning.json' },
    { name: 'English Language', file: 'english.json' },
    { name: 'Quantitative Aptitude', file: 'quant.json' },
  { name: 'General Awareness', file: 'GAquestions.json' },
  { name: 'General Knowledge', file: 'GKquestions.json' },
    { name: 'General Science', file: 'GSquestions.json' }
  ];

  // Populate subjectSelect based on selected exam
  if (examSelect && subjectSelect) {
  examSelect.addEventListener('change', (e) => {
      const examKey = e.target.value;
      subjectSelect.innerHTML = '';
      if (METADATA && METADATA.exams && METADATA.exams[examKey]) {
        const subjects = METADATA.exams[examKey].subjects || {};
        Object.keys(subjects).forEach((sName) => {
          const opt = document.createElement('option');
          opt.value = subjects[sName].file;
          opt.textContent = `${sName} (${subjects[sName].count || '?'} Qs)`;
          opt.dataset.subject = sName;
          subjectSelect.appendChild(opt);
        });
        // For exam mode we leave customizer hidden by default; only show if user later requests it.
        // Populate customizer list data (hidden) so it's ready if user enables customization.
        customizerList.innerHTML = '';
        Object.keys(subjects).forEach((sName) => {
          const row = document.createElement('div');
          row.className = 'form-row';
          row.innerHTML = `<label>${sName}</label><input type="number" min="0" max="${subjects[sName].count || 4040}" value="0" data-file="${subjects[sName].file}" data-subject="${sName}" class="custom-count" />`;
          customizerList.appendChild(row);
        });
        // Re-apply current mode to show/hide customizer appropriately
        const currentMode = modeSegmented ? (modeSegmented.querySelector('.seg-btn.active')?.dataset.mode || 'exam') : (modeSelect ? modeSelect.value : 'exam');
        applyMode(currentMode);
      } else {
        // fallback to syllabusSubjects if metadata missing
        subjectSelect.innerHTML = '';
        syllabusSubjects.forEach((s) => {
          const opt = document.createElement('option');
          opt.value = s.file;
          opt.textContent = s.name;
          subjectSelect.appendChild(opt);
        });
      }

      // Trigger change to populate ranges for first subject
      subjectSelect.dispatchEvent(new Event('change'));
    });

    // Mode switch handling: keep hidden select for compatibility but prefer segmented UI
    function applyMode(mode) {
        // set an attribute on <html> so CSS can handle visibility
        try { document.documentElement.setAttribute('data-mode', mode); } catch (e) {}
        
        // Exam selection is visible in both modes now
        examSelect.parentElement.style.display = '';
        
        if (mode === 'sets') {
          if (setsPane) setsPane.style.display = '';
          if (customizer) customizer.classList.add('hidden');
          document.getElementById('app-subtitle').textContent = 'Choose Subject and Set you wanna practice';
        } else {
          // Exam mode: show customizer if IB ACIO is selected
          if (setsPane) setsPane.style.display = 'none';
          const examKey = examSelect ? examSelect.value : null;
          if (examKey === 'IB ACIO' && customizer) {
            customizer.classList.remove('hidden');
          } else if (customizer) {
            customizer.classList.add('hidden');
          }
          document.getElementById('app-subtitle').textContent = 'Exam mode: choose exam and customize';
        }
  if (modeSelect) modeSelect.value = mode; // keep hidden select in sync
  try { localStorage.setItem('quiz.mode', mode); } catch (e) {}
    }

    if (modeSegmented) {
      // wire segmented buttons
      Array.from(modeSegmented.querySelectorAll('.seg-btn')).forEach((b) => {
        b.addEventListener('click', () => {
          Array.from(modeSegmented.querySelectorAll('.seg-btn')).forEach(x => x.classList.remove('active'));
          b.classList.add('active');
          const mode = b.dataset.mode || 'exam';
          applyMode(mode);
        });
      });
      // restore mode from persistence
      try {
        const saved = localStorage.getItem('quiz.mode');
        if (saved) {
          const btn = Array.from(modeSegmented.querySelectorAll('.seg-btn')).find(b => b.dataset.mode === saved);
          if (btn) {
            Array.from(modeSegmented.querySelectorAll('.seg-btn')).forEach(x => x.classList.remove('active'));
            btn.classList.add('active');
          }
        }
      } catch (e) {}
      // keyboard navigation for segmented
      modeSegmented.querySelectorAll('.seg-btn').forEach((b, i, arr) => {
        b.tabIndex = 0;
        b.setAttribute('role', 'tab');
        b.addEventListener('keydown', (ev) => {
          if (ev.key === 'ArrowRight') {
            ev.preventDefault(); const next = arr[(i+1) % arr.length]; next.focus(); next.click();
          }
          if (ev.key === 'ArrowLeft') {
            ev.preventDefault(); const prev = arr[(i-1+arr.length) % arr.length]; prev.focus(); prev.click();
          }
        });
      });
      // initial state
      const active = modeSegmented.querySelector('.seg-btn.active');
      applyMode(active ? (active.dataset.mode || 'exam') : 'exam');
    } else if (modeSelect) {
      modeSelect.addEventListener('change', (ev) => applyMode(ev.target.value));
      modeSelect.dispatchEvent(new Event('change'));
    }

    // When a subject is selected, reuse previous logic by dispatching change
    subjectSelect.addEventListener('change', async (e) => {
      const path = e.target.value || 'questions.json';
      const data = await loadQuestionsFile('./' + path);
      if (data && Object.keys(data.arrays).length) {
        // Build options: each array becomes a selectable set; also add 'All'
        rangeSelect.innerHTML = '';
        if (setsPane) setsPane.innerHTML = '';
        let total = 0;
        const entries = Object.entries(data.arrays);
        // Map of key->title from subject JSON meta.categories if present
        let categoryTitleMap = {};
        try {
          if (state._loadedPreviewMeta && Array.isArray(state._loadedPreviewMeta.categories)) {
            state._loadedPreviewMeta.categories.forEach(cat => { if (cat.key && cat.title) categoryTitleMap[cat.key] = cat.title; });
          } else if (data.meta && Array.isArray(data.meta.categories)) {
            data.meta.categories.forEach(cat => { if (cat.key && cat.title) categoryTitleMap[cat.key] = cat.title; });
          }
        } catch (e) {}
        entries.forEach(([key, arr]) => {
          const firstId = (arr[0] && typeof arr[0].id === 'number') ? arr[0].id : 1;
            const lastId = (arr[arr.length-1] && typeof arr[arr.length-1].id === 'number') ? arr[arr.length-1].id : (firstId + arr.length - 1);
            const numericLabel = `${firstId} - ${lastId}`;
            const titleLabel = categoryTitleMap[key] || (arr[0] && arr[0].setTitle) || (arr[0] && arr[0].title) || numericLabel;
            // Try to find description from categories meta
            let description = '';
            if (state._loadedPreviewMeta && Array.isArray(state._loadedPreviewMeta.categories)) {
              const cat = state._loadedPreviewMeta.categories.find(c => c.key === key);
              if (cat && cat.description) description = cat.description;
            } else if (data.meta && Array.isArray(data.meta.categories)) {
              const cat = data.meta.categories.find(c => c.key === key);
              if (cat && cat.description) description = cat.description;
            }
            const value = JSON.stringify({ type: 'chunk', key, path, start: firstId, end: lastId, label: titleLabel, desc: description });
            const opt = document.createElement('option');
            opt.value = value;
            opt.textContent = titleLabel;
            opt.title = numericLabel;
            rangeSelect.appendChild(opt);
            if (setsPane) {
              const btn = document.createElement('button');
              btn.type = 'button';
              btn.className = 'set-btn';
              btn.dataset.value = value;
              btn.textContent = titleLabel;
              btn.title = numericLabel;
              btn.addEventListener('click', () => {
                Array.from(setsPane.querySelectorAll('.set-btn')).forEach(x => x.classList.remove('active'));
                btn.classList.add('active');
                rangeSelect.value = btn.dataset.value;
                try { localStorage.setItem('quiz.lastRange', btn.dataset.value); } catch (e) {}
              });
              btn.tabIndex = 0;
              btn.setAttribute('role', 'button');
              btn.setAttribute('aria-label', `Select set ${titleLabel}, questions ${numericLabel} (${arr.length} questions)`);
              btn.addEventListener('keydown', (ev) => {
                if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); btn.click(); }
              });
              setsPane.appendChild(btn);
            }
            total += arr.length;
        });
        // Add combined 'All' option
        const allOpt = document.createElement('option');
        allOpt.value = JSON.stringify({ type: 'all', path });
        allOpt.textContent = `All (${total} questions)`;
        rangeSelect.insertBefore(allOpt, rangeSelect.firstChild);

        // Only show range/sets when mode is 'sets'
        const currentMode = modeSegmented ? (modeSegmented.querySelector('.seg-btn.active')?.dataset.mode || (modeSelect ? modeSelect.value : 'exam')) : (modeSelect ? modeSelect.value : 'exam');
        if (currentMode === 'sets') {
          rangeRow.hidden = false;
        } else {
          rangeRow.hidden = true;
        }
        const title = (data.meta && data.meta.title) ? data.meta.title : path;
        document.getElementById('app-title').textContent = title;
        document.getElementById('app-subtitle').textContent = `${total} Questions • Choose range • Optional Timer`;
        els.dataWarning.hidden = true;
        state._loadedPreview = data.arrays;
        // If mode is sets, reveal sets pane
        if (modeSegmented) {
          const active = modeSegmented.querySelector('.seg-btn.active');
          if (active && active.dataset.mode === 'sets' && setsPane) setsPane.style.display = '';
          else if (setsPane) setsPane.style.display = 'none';
        }
        // Restore last selected range if available
        try {
          const last = localStorage.getItem('quiz.lastRange');
          if (last) {
            const opt = Array.from(rangeSelect.options).find(o => o.value === last);
            if (opt) {
              rangeSelect.value = last;
              // mark corresponding button active
              if (setsPane) {
                Array.from(setsPane.querySelectorAll('.set-btn')).forEach(x => x.classList.remove('active'));
                const btn = Array.from(setsPane.querySelectorAll('.set-btn')).find(b => b.dataset.value === last);
                if (btn) btn.classList.add('active');
              }
            }
          }
        } catch (e) {}
      } else {
        rangeSelect.innerHTML = '';
        rangeRow.hidden = true;
        showDataWarning('Failed to load subject data.');
        state._loadedPreview = {};
      }
    });

    // Trigger initial population using the existing examSelect if present
    if (examSelect) examSelect.dispatchEvent(new Event('change'));
  }

  // When subject changes, load its metadata and populate ranges
  if (subjectSelect) {
    subjectSelect.addEventListener('change', async (e) => {
      const path = e.target.value || 'questions.json';
      const data = await loadQuestionsFile('./' + path);
      if (data && Object.keys(data.arrays).length) {
        // Build options: each array becomes a selectable set; also add 'All'
        rangeSelect.innerHTML = '';
        let total = 0;
        const entries = Object.entries(data.arrays);
        let categoryTitleMap = {};
        try {
          if (data.meta && Array.isArray(data.meta.categories)) {
            data.meta.categories.forEach(cat => { if (cat.key && cat.title) categoryTitleMap[cat.key] = cat.title; });
          }
        } catch (e) {}
        entries.forEach(([key, arr]) => {
          const firstId = (arr[0] && typeof arr[0].id === 'number') ? arr[0].id : 1;
          const lastId = (arr[arr.length-1] && typeof arr[arr.length-1].id === 'number') ? arr[arr.length-1].id : (firstId + arr.length - 1);
          const numericLabel = `${firstId} - ${lastId}`;
          const titleLabel = categoryTitleMap[key] || (arr[0] && arr[0].setTitle) || (arr[0] && arr[0].title) || numericLabel;
          let description = '';
          if (data.meta && Array.isArray(data.meta.categories)) {
            const cat = data.meta.categories.find(c => c.key === key);
            if (cat && cat.description) description = cat.description;
          }
          const opt = document.createElement('option');
          opt.value = JSON.stringify({ type: 'chunk', key, path, start: firstId, end: lastId, label: titleLabel, desc: description });
          opt.textContent = titleLabel;
          opt.title = numericLabel;
          rangeSelect.appendChild(opt);
          total += arr.length;
        });
        // Add combined 'All' option
        const allOpt = document.createElement('option');
        allOpt.value = JSON.stringify({ type: 'all', path });
        allOpt.textContent = `All (${total} questions)`;
        rangeSelect.insertBefore(allOpt, rangeSelect.firstChild);

        // Only show range/sets when mode is 'sets'
        const currentMode = modeSegmented ? (modeSegmented.querySelector('.seg-btn.active')?.dataset.mode || (modeSelect ? modeSelect.value : 'exam')) : (modeSelect ? modeSelect.value : 'exam');
        if (currentMode === 'sets') {
          rangeRow.hidden = false;
        } else {
          rangeRow.hidden = true;
        }
        const title = (data.meta && data.meta.title) ? data.meta.title : path;
        document.getElementById('app-title').textContent = title;
        document.getElementById('app-subtitle').textContent = `${total} Questions • Choose range • Optional Timer`;
        els.dataWarning.hidden = true;
        state._loadedPreview = data.arrays;
      } else {
        rangeSelect.innerHTML = '';
        rangeRow.hidden = true;
        els.dataWarning.hidden = false;
        state._loadedPreview = {};
      }
    });

    // Trigger initial population for the default selected subject
    subjectSelect.dispatchEvent(new Event('change'));
  }
  els.useTimer.addEventListener('change', () => {
    const enabled = els.useTimer.checked;
    els.timerConfig.hidden = !enabled;
  });

  els.startForm.addEventListener('submit', (e) => {
    e.preventDefault();
    // determine selected range and subject
    const sel = (() => {
      const rs = document.getElementById('range-select');
      return rs && rs.value ? JSON.parse(rs.value) : null;
    })();
    const timerEnabled = els.useTimer.checked;
    const minutes = clamp(Number(els.timerMinutes.value) || 40, 5, 180);
    const shuffle = els.shuffle.value;
    (async () => {
  const examKey = examSelect ? examSelect.value : null;
      const mode = modeSegmented ? (modeSegmented.querySelector('.seg-btn.active')?.dataset.mode || 'exam') : (modeSelect ? modeSelect.value : 'exam');

      // Helper: sample n items randomly from array (without mutating original extensively)
      function sampleRandom(arr, n) {
        if (n >= arr.length) return arr.slice();
        // Partial Fisher–Yates for first n
        const a = arr.slice();
        for (let i = 0; i < n; i++) {
          const j = i + Math.floor(Math.random() * (a.length - i));
          [a[i], a[j]] = [a[j], a[i]];
        }
        return a.slice(0, n);
      }

      // --- EXAM MODE (selective loading) ---
      if (mode === 'exam' && METADATA && METADATA.exams && METADATA.exams[examKey]) {
        const subs = METADATA.exams[examKey].subjects || {};
        const submitBtn = els.startForm.querySelector('button[type="submit"]');
        if (submitBtn) { submitBtn.disabled = true; submitBtn.dataset._origText = submitBtn.textContent; submitBtn.textContent = 'Building exam...'; }

        try {
          let combined = [];
          // If customizer visible (IB ACIO) gather user desired counts
            const customVisible = customizer && !customizer.classList.contains('hidden') && examKey === 'IB ACIO';
            let selections = [];
            let totalRequested = Number(totalCustom?.value) || 40;
            if (customVisible) {
              const inputs = Array.from(document.querySelectorAll('.custom-count'));
              inputs.forEach(inp => {
                const cnt = Number(inp.value) || 0;
                const file = inp.dataset.file;
                const subj = inp.dataset.subject;
                if (cnt > 0 && file) selections.push({ file, subj, cnt });
              });
            }

            if (!selections.length) {
              // Even distribution across subjects (avoid loading entire dataset)
              const subjectKeys = Object.keys(subs);
              const per = Math.max(1, Math.floor(totalRequested / Math.max(1, subjectKeys.length)));
              let remainder = totalRequested - per * subjectKeys.length;
              selections = subjectKeys.map(k => {
                const file = subs[k].file; return { file, subj: k, cnt: per + (remainder-- > 0 ? 1 : 0) }; });
            } else {
              // Normalize counts to match totalRequested if needed
              const sum = selections.reduce((s, it) => s + it.cnt, 0);
              if (sum !== totalRequested) {
                const factor = totalRequested / Math.max(1, sum);
                selections.forEach(it => { it.cnt = Math.max(1, Math.floor(it.cnt * factor)); });
              }
            }

            for (const selSub of selections) {
              const data = await loadQuestionsFile('./' + selSub.file);
              if (!data || !Object.keys(data.arrays).length) continue;
              // flatten arrays for this subject
              let pool = [];
              Object.values(data.arrays).forEach(arr => pool = pool.concat(arr));
              if (!pool.length) continue;
              const picked = sampleRandom(pool, selSub.cnt);
              combined = combined.concat(picked);
            }

            if (!combined.length) {
              showDataWarning('Failed to build exam test (no questions loaded).');
              return;
            }

            // If combined slightly differs from totalRequested (due to shortages), that's acceptable. Trim if excessive.
            if (combined.length >  (Number(totalCustom?.value) || combined.length)) {
              combined = combined.slice(0, Number(totalCustom?.value) || combined.length);
            }

            // Optional extra shuffle if customizeRandomize checked
            if ((examKey === 'IB ACIO' && customizeRandomize?.checked) || shuffle === 'yes') {
              for (let i = combined.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [combined[i], combined[j]] = [combined[j], combined[i]];
              }
            }

            state.questions = combined;
            state.answers = Array(state.questions.length).fill(null);
            startQuiz({ timerEnabled, minutes, shuffle: 'no' }); // already randomized above if requested
            return;        
        } finally {
          if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = submitBtn.dataset._origText || 'Start'; }
        }
      } else if (mode === 'exam') {
        showDataWarning('No metadata found for selected exam.');
        return;
      }

      // --- SETS / SINGLE SUBJECT MODE (unchanged logic) ---
  const subjectPath = sel && sel.path ? './' + sel.path : './questions.json';
      const data = await loadQuestionsFile(subjectPath);
      if (!data || !data.arrays || Object.keys(data.arrays).length === 0) {
        showDataWarning('Failed to load subject data.');
        return;
      }

      let questionsArray = [];
      if (sel && sel.type === 'chunk' && sel.key) {
        questionsArray = data.arrays[sel.key] || [];
        // store set info for banner
        try {
          const parsed = sel; // already parsed object
          state.currentSetInfo = {
            label: parsed.label || `${parsed.start}-${parsed.end}`,
            desc: parsed.desc || '',
            range: `${parsed.start}-${parsed.end}`
          };
        } catch (e) { state.currentSetInfo = null; }
      } else if (sel && sel.type === 'all') {
        Object.values(data.arrays).forEach((arr) => { questionsArray = questionsArray.concat(arr); });
        state.currentSetInfo = { label: 'All Sets', desc: '', range: `${questionsArray.length} Qs` };
      } else {
        const firstKey = Object.keys(data.arrays)[0];
        questionsArray = data.arrays[firstKey] || [];
        state.currentSetInfo = null;
      }

      if (!questionsArray.length) {
        showDataWarning('No questions found in selected subject.');
        return;
      }

      state.questions = questionsArray;
      state.answers = Array(state.questions.length).fill(null);
  startQuiz({ timerEnabled, minutes, shuffle });
    })();
  });

  els.prevBtn.addEventListener('click', () => goto(-1));
  els.nextBtn.addEventListener('click', () => goto(1));
  els.submitBtn.addEventListener('click', () => finalize(false));
  els.restartBtn.addEventListener('click', () => {
    // Reset UI
    els.resultScreen.classList.add('hidden');
    els.startScreen.classList.remove('hidden');
    // Reset progress bar
    els.progressBar.style.width = '0%';
    els.score.textContent = 'Score: 0';
    els.timer.textContent = '';
  });

  // Start New Test: go back to start screen and reset any custom inputs
  const newTestBtn = document.getElementById('new-test-btn');
  if (newTestBtn) newTestBtn.addEventListener('click', () => {
    els.resultScreen.classList.add('hidden');
    els.startScreen.classList.remove('hidden');
    // reset customizer counts
    Array.from(document.querySelectorAll('.custom-count')).forEach(i => i.value = 0);
    if (totalCustom) totalCustom.value = 40;
    // reset range to first
    if (rangeSelect && rangeSelect.options.length) rangeSelect.selectedIndex = 0;
  });

  // Start Next Set: if user took a chunk range, attempt to start the next chunk in sequence
  const nextSetBtn = document.getElementById('next-set-btn');
  if (nextSetBtn) nextSetBtn.addEventListener('click', async () => {
    // try to parse current selection
    const rs = document.getElementById('range-select');
    if (!rs || !rs.value) {
      // no range; go back to start
      els.resultScreen.classList.add('hidden');
      els.startScreen.classList.remove('hidden');
      return;
    }
    let sel;
    try { sel = JSON.parse(rs.value); } catch (e) { sel = null; }
    if (!sel || sel.type !== 'chunk') {
      // nothing to advance; go back
      els.resultScreen.classList.add('hidden');
      els.startScreen.classList.remove('hidden');
      return;
    }

    // compute next range by reading ranges list
    const opts = Array.from(rs.options).map(o => ({ val: o.value, text: o.textContent }));
    const idx = opts.findIndex(o => o.val === rs.value);
    const next = opts[idx + 1];
    if (!next) {
      // wrap or notify
      showDataWarning('No further ranges available for this subject.');
      return;
    }
    // select next and submit form programmatically
    rs.value = next.val;
    // hide result and start quiz using existing flow
    els.resultScreen.classList.add('hidden');
    // trigger submit
    document.getElementById('start-form').dispatchEvent(new Event('submit'));
  });

  // Keyboard navigation for accessibility
  document.addEventListener('keydown', (e) => {
    if (!state.started || state.submitted) return;
    if (e.key === 'ArrowRight') goto(1);
    if (e.key === 'ArrowLeft') goto(-1);
  });

  // Load questions JSON
  async function loadQuestions() {
    try {
      const res = await fetch('./questions.json', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data || !Array.isArray(data.questions)) throw new Error('Malformed questions.json');
      state.questions = data.questions;
      state.answers = Array(state.questions.length).fill(null);
      // show count in start screen subtitle maybe? (already in header)
    } catch (err) {
      console.error('Failed to load questions.json', err);
      els.dataWarning.hidden = false;
      // Provide minimal fallback in case user still wants to try:
      state.questions = [];
    }
  }

  // Initialize
  loadQuestions();
  // Ensure persisted mode visibility after DOM ready
  document.addEventListener('DOMContentLoaded', () => {
    try {
      const saved = localStorage.getItem('quiz.mode');
      if (saved) applyMode(saved);
    } catch (e) {}

    // Enhance number inputs with +/- controls
    document.querySelectorAll('.number-group').forEach(group => {
      const input = group.querySelector('input[type=number]');
      const dec = group.querySelector('.num-dec');
      const inc = group.querySelector('.num-inc');
      if (!input) return;
      function clampInput() {
        const min = input.hasAttribute('min') ? Number(input.getAttribute('min')) : -Infinity;
        const max = input.hasAttribute('max') ? Number(input.getAttribute('max')) : Infinity;
        let val = Number(input.value) || 0;
        if (val < min) val = min; if (val > max) val = max;
        input.value = val;
        if (dec) dec.disabled = val <= min;
        if (inc) inc.disabled = val >= max;
      }
      clampInput();
      if (dec) dec.addEventListener('click', () => { input.stepDown(); input.dispatchEvent(new Event('change')); clampInput(); });
      if (inc) inc.addEventListener('click', () => { input.stepUp(); input.dispatchEvent(new Event('change')); clampInput(); });
      input.addEventListener('change', clampInput);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowUp') { e.preventDefault(); if (inc && !inc.disabled) inc.click(); }
        if (e.key === 'ArrowDown') { e.preventDefault(); if (dec && !dec.disabled) dec.click(); }
      });
    });

    // Analytics controls logic
    const exportBtn = document.getElementById('export-analytics');
    const importBtn = document.getElementById('import-analytics');
    const resetBtn = document.getElementById('reset-analytics');
    const importFile = document.getElementById('import-file');
    const analyticsMeta = document.getElementById('analytics-meta');

    function refreshAnalyticsMeta(){
      try {
        const a = JSON.parse(localStorage.getItem('quiz.analytics') || '{}');
        let att=0, cor=0; Object.values(a).forEach(v=>{att+=v.attempts||0; cor+=v.correct||0});
        if (analyticsMeta) analyticsMeta.textContent = att>0 ? `Tracked: ${att} attempts • Accuracy ${(cor/att*100).toFixed(1)}%` : 'No performance data yet.';
      } catch(e){ if (analyticsMeta) analyticsMeta.textContent='Performance data unavailable.' }
    }
    refreshAnalyticsMeta();

    if (exportBtn) exportBtn.addEventListener('click', () => {
      try {
        const data = localStorage.getItem('quiz.analytics') || '{}';
        const blob = new Blob([data], {type:'application/json'});
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'quiz-analytics.json'; a.click();
        setTimeout(()=>URL.revokeObjectURL(url), 1000);
      } catch(e) { alert('Export failed'); }
    });
    if (importBtn) importBtn.addEventListener('click', () => { if (importFile) importFile.click(); });
    if (importFile) importFile.addEventListener('change', (ev) => {
      const file = ev.target.files && ev.target.files[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const incoming = JSON.parse(reader.result || '{}');
          const existing = JSON.parse(localStorage.getItem('quiz.analytics') || '{}');
          // merge: sum numeric fields; keep max for maxStreak; concat text if missing
          Object.keys(incoming).forEach(k => {
            const src = incoming[k];
            if (!existing[k]) { existing[k] = src; }
            else {
              existing[k].attempts = (existing[k].attempts||0) + (src.attempts||0);
              existing[k].correct = (existing[k].correct||0) + (src.correct||0);
              existing[k].totalTimeMs = (existing[k].totalTimeMs||0) + (src.totalTimeMs||0);
              existing[k].maxStreak = Math.max(existing[k].maxStreak||0, src.maxStreak||0);
              // streak not merged (session only)
              if (!existing[k].text && src.text) existing[k].text = src.text;
            }
          });
          localStorage.setItem('quiz.analytics', JSON.stringify(existing));
          refreshAnalyticsMeta();
          alert('Import complete');
        } catch(err){ alert('Import failed'); }
      };
      reader.readAsText(file);
      ev.target.value='';
    });
    if (resetBtn) resetBtn.addEventListener('click', () => {
      if (confirm('Reset all stored performance analytics?')) {
        localStorage.removeItem('quiz.analytics');
        refreshAnalyticsMeta();
      }
    });

    // Optional: Prewarm cache of key JSON after service worker ready
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready.then(reg => {
        // fetch metadata then message SW with file list
        fetch('./metadata.json').then(r=>r.json()).then(meta => {
          try {
            const files = [];
            if (meta && meta.exams) {
              Object.values(meta.exams).forEach(ex => {
                if (ex.subjects) Object.values(ex.subjects).forEach(s => { if (s.file) files.push('./'+s.file); });
              });
            }
            reg.active && reg.active.postMessage({ type:'PREWARM', files: Array.from(new Set(files)) });
          } catch(e) {}
        }).catch(()=>{});
      });
    }
  });
})();