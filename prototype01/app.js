(() => {
  "use strict";

  const STORAGE_KEY = "laundryloop-demo-v1";

  const defaultMachines = [
    { id: "W01", name: "Washer 01", type: "washer", status: "available", capacity: "Standard capacity", floor: "Ground floor" },
    { id: "W02", name: "Washer 02", type: "washer", status: "busy", remainingMinutes: 18, capacity: "Standard capacity", floor: "Ground floor" },
    { id: "W03", name: "Washer 03", type: "washer", status: "available", capacity: "Large capacity", floor: "Ground floor" },
    { id: "D01", name: "Dryer 01", type: "dryer", status: "finished", capacity: "Standard capacity", floor: "Ground floor" },
    { id: "D02", name: "Dryer 02", type: "dryer", status: "busy", remainingMinutes: 32, capacity: "Standard capacity", floor: "Ground floor" },
    { id: "D03", name: "Dryer 03", type: "dryer", status: "available", capacity: "Large capacity", floor: "Ground floor" },
    { id: "W04", name: "Washer 04", type: "washer", status: "issue", issue: "Door will not open", capacity: "Standard capacity", floor: "Ground floor" },
    { id: "D04", name: "Dryer 04", type: "dryer", status: "available", capacity: "Large capacity", floor: "Ground floor" }
  ];

  const state = loadState();
  let selectedId = machineFromUrl() || null;
  let filter = "all";
  let timerId = null;
  let toastId = null;

  const elements = {
    grid: document.querySelector("#machine-grid"),
    availableCount: document.querySelector("#available-count"),
    busyCount: document.querySelector("#busy-count"),
    attentionCount: document.querySelector("#attention-count"),
    detailEmpty: document.querySelector("#detail-empty"),
    detailContent: document.querySelector("#detail-content"),
    detailType: document.querySelector("#detail-type"),
    detailName: document.querySelector("#detail-name"),
    detailStatus: document.querySelector("#detail-status"),
    detailLocation: document.querySelector("#detail-location"),
    statusLabel: document.querySelector("#status-label"),
    statusValue: document.querySelector("#status-value"),
    availableActions: document.querySelector("#available-actions"),
    busyActions: document.querySelector("#busy-actions"),
    finishedActions: document.querySelector("#finished-actions"),
    issueActions: document.querySelector("#issue-actions"),
    cycleLength: document.querySelector("#cycle-length"),
    startSession: document.querySelector("#start-session"),
    watchMachine: document.querySelector("#watch-machine"),
    reportIssue: document.querySelector("#report-issue"),
    issueDialog: document.querySelector("#issue-dialog"),
    issueForm: document.querySelector("#issue-form"),
    issueType: document.querySelector("#issue-type"),
    issueNote: document.querySelector("#issue-note"),
    activeSession: document.querySelector("#active-session"),
    sessionState: document.querySelector("#session-state"),
    sessionMachine: document.querySelector("#session-machine"),
    countdown: document.querySelector("#countdown"),
    progress: document.querySelector(".progress"),
    progressFill: document.querySelector("#progress-fill"),
    progressText: document.querySelector("#progress-text"),
    finishTime: document.querySelector("#finish-time"),
    finishDemo: document.querySelector("#finish-demo"),
    collectLoad: document.querySelector("#collect-load"),
    quietHours: document.querySelector("#quiet-hours"),
    quietTitle: document.querySelector("#quiet-title"),
    quietCopy: document.querySelector("#quiet-copy"),
    toast: document.querySelector("#toast")
  };

  function cloneDefaults() {
    const now = Date.now();
    return defaultMachines.map(machine => ({
      ...machine,
      finishAt: machine.status === "busy" ? now + machine.remainingMinutes * 60_000 : null
    }));
  }

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved && Array.isArray(saved.machines)) {
        return {
          machines: saved.machines,
          session: saved.session || null,
          watched: Array.isArray(saved.watched) ? saved.watched : []
        };
      }
    } catch (error) {
      console.warn("LaundryLoop could not read its saved demo state.", error);
    }
    return { machines: cloneDefaults(), session: null, watched: [] };
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function machineFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const id = (params.get("machine") || "").toUpperCase();
    return defaultMachines.some(machine => machine.id === id) ? id : null;
  }

  function getMachine(id) {
    return state.machines.find(machine => machine.id === id);
  }

  function statusName(status) {
    return { available: "Available", busy: "In use", finished: "Finished", issue: "Issue reported" }[status];
  }

  function minutesRemaining(machine) {
    if (!machine.finishAt) return machine.remainingMinutes || 0;
    return Math.max(0, Math.ceil((machine.finishAt - Date.now()) / 60_000));
  }

  function statusDescription(machine) {
    if (machine.status === "available") return "Ready to use";
    if (machine.status === "busy") return `${minutesRemaining(machine)} min remaining`;
    if (machine.status === "finished") return "Estimated finished · Load may be inside";
    return machine.issue || "Unavailable until checked";
  }

  function updateTimeBasedStates() {
    let changed = false;
    state.machines.forEach(machine => {
      if (machine.status === "busy" && machine.finishAt && machine.finishAt <= Date.now()) {
        machine.status = "finished";
        changed = true;
      }
    });
    if (state.session && !state.session.finished && state.session.finishAt <= Date.now()) {
      state.session.finished = true;
      const machine = getMachine(state.session.machineId);
      if (machine) machine.status = "finished";
      changed = true;
      sendNotification("Laundry finished", `${machine ? machine.name : "Your machine"} is ready to collect.`);
    }
    if (changed) saveState();
  }

  function renderMachines() {
    updateTimeBasedStates();
    const visible = state.machines.filter(machine => filter === "all" || machine.type === filter);
    elements.grid.innerHTML = "";

    visible.forEach(machine => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `machine${selectedId === machine.id ? " is-selected" : ""}`;
      button.dataset.status = machine.status;
      button.dataset.id = machine.id;
      button.setAttribute("aria-pressed", String(selectedId === machine.id));
      button.setAttribute("aria-label", `${machine.name}, ${statusDescription(machine)}`);
      const ownSession = state.session && state.session.machineId === machine.id;
      button.innerHTML = `
        <span class="machine-top">
          <span class="machine-icon">${machine.type === "washer" ? "W" : "D"}</span>
          <span class="machine-dot" aria-hidden="true"></span>
        </span>
        <span class="machine-name">${machine.name}</span>
        <span class="machine-status">${statusDescription(machine)}</span>
        ${ownSession ? '<span class="machine-owner">Your session</span>' : ""}
      `;
      button.addEventListener("click", () => selectMachine(machine.id));
      elements.grid.appendChild(button);
    });

    elements.availableCount.textContent = state.machines.filter(machine => machine.status === "available").length;
    elements.busyCount.textContent = state.machines.filter(machine => machine.status === "busy").length;
    elements.attentionCount.textContent = state.machines.filter(machine => ["finished", "issue"].includes(machine.status)).length;
  }

  function selectMachine(id, scroll = true) {
    selectedId = id;
    renderMachines();
    renderDetail();

    const url = new URL(window.location.href);
    url.searchParams.set("machine", id);
    history.replaceState({}, "", url);

    if (scroll && window.innerWidth <= 820) {
      document.querySelector("#detail-panel").scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function renderDetail() {
    const machine = getMachine(selectedId);
    elements.detailEmpty.hidden = Boolean(machine);
    elements.detailContent.hidden = !machine;
    if (!machine) return;

    elements.detailType.textContent = machine.type;
    elements.detailName.textContent = machine.name;
    elements.detailLocation.textContent = `${machine.capacity} · ${machine.floor}`;
    elements.detailStatus.textContent = statusName(machine.status);
    elements.detailStatus.className = `status-pill ${machine.status}`;
    elements.statusLabel.textContent = machine.status === "issue" ? "Reported problem" : machine.status === "busy" ? "Estimated finish" : "Current status";
    elements.statusValue.textContent = machine.status === "busy" && machine.finishAt
      ? `${formatTime(machine.finishAt)} · ${minutesRemaining(machine)} min remaining`
      : statusDescription(machine);

    elements.availableActions.hidden = machine.status !== "available";
    elements.busyActions.hidden = machine.status !== "busy";
    elements.finishedActions.hidden = machine.status !== "finished";
    elements.issueActions.hidden = machine.status !== "issue";
    elements.reportIssue.hidden = machine.status === "issue";

    const watched = state.watched.includes(machine.id);
    elements.watchMachine.textContent = watched ? "Notification requested" : "Notify me when available";
    elements.watchMachine.disabled = watched;
    elements.startSession.disabled = Boolean(state.session);
    if (state.session && machine.status === "available") {
      elements.startSession.textContent = "Collect your current load first";
    } else {
      elements.startSession.textContent = "Start laundry session";
    }
  }

  function renderSession() {
    const session = state.session;
    elements.activeSession.hidden = !session;
    if (!session) return;

    const machine = getMachine(session.machineId);
    const secondsLeft = Math.max(0, Math.ceil((session.finishAt - Date.now()) / 1000));
    const elapsed = Math.min(session.totalSeconds, session.totalSeconds - secondsLeft);
    const percent = session.finished ? 100 : Math.max(0, Math.round(elapsed / session.totalSeconds * 100));

    elements.sessionMachine.textContent = machine ? machine.name : "Laundry machine";
    elements.sessionState.textContent = session.finished ? "Ready to collect" : "Your cycle is running";
    elements.countdown.textContent = session.finished ? "Done" : formatCountdown(secondsLeft);
    elements.progressFill.style.width = `${percent}%`;
    elements.progress.setAttribute("aria-valuenow", String(percent));
    elements.progressText.textContent = session.finished ? "Cycle complete" : percent < 2 ? "Just started" : `${percent}% complete`;
    elements.finishTime.textContent = `Estimated finish ${formatTime(session.finishAt)}`;
    elements.finishDemo.hidden = session.finished;
    elements.collectLoad.hidden = !session.finished;
  }

  function startSession() {
    const machine = getMachine(selectedId);
    if (!machine || machine.status !== "available" || state.session) return;

    const minutes = Number(elements.cycleLength.value);
    const totalSeconds = minutes * 60;
    state.session = {
      machineId: machine.id,
      startedAt: Date.now(),
      finishAt: Date.now() + totalSeconds * 1000,
      totalSeconds,
      finished: false
    };
    machine.status = "busy";
    machine.finishAt = state.session.finishAt;
    machine.remainingMinutes = minutes;
    saveState();
    renderAll();
    startTimer();
    elements.activeSession.scrollIntoView({ behavior: "smooth", block: "center" });
    showToast(`${machine.name} timer started. It will survive a page refresh.`);
  }

  function finishDemoSession() {
    if (!state.session) return;
    state.session.finished = true;
    const machine = getMachine(state.session.machineId);
    if (machine) machine.status = "finished";
    saveState();
    renderAll();
    stopTimer();
    showToast("Cycle finished. Your laundry is ready to collect.");
    sendNotification("Laundry finished", `${machine ? machine.name : "Your machine"} is ready.`);
  }

  function collectLoad() {
    if (!state.session) return;
    const machine = getMachine(state.session.machineId);
    if (machine) {
      machine.status = "available";
      machine.finishAt = null;
      delete machine.remainingMinutes;
      notifyWatchers(machine);
    }
    state.session = null;
    saveState();
    stopTimer();
    renderAll();
    showToast(`${machine ? machine.name : "Machine"} is available again. Thank you for collecting promptly.`);
  }

  async function watchMachine() {
    const machine = getMachine(selectedId);
    if (!machine || machine.status !== "busy") return;
    if (!state.watched.includes(machine.id)) state.watched.push(machine.id);
    saveState();

    if ("Notification" in window && Notification.permission === "default") {
      try { await Notification.requestPermission(); } catch (error) { console.warn(error); }
    }
    renderDetail();
    showToast(`We'll watch ${machine.name} on this device.`);
  }

  function notifyWatchers(machine) {
    if (!state.watched.includes(machine.id)) return;
    state.watched = state.watched.filter(id => id !== machine.id);
    sendNotification("Machine available", `${machine.name} is now available.`);
  }

  function sendNotification(title, body) {
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(title, { body, tag: "laundryloop" });
    }
  }

  function openIssueDialog() {
    const machine = getMachine(selectedId);
    if (!machine) return;
    elements.issueTitle = document.querySelector("#issue-title");
    elements.issueTitle.textContent = `Report ${machine.name}`;
    elements.issueType.value = "";
    elements.issueNote.value = "";
    elements.issueDialog.showModal();
  }

  function saveIssue(event) {
    event.preventDefault();
    const machine = getMachine(selectedId);
    if (!machine || !elements.issueType.value) {
      elements.issueType.focus();
      return;
    }

    machine.status = "issue";
    machine.issue = elements.issueType.value;
    machine.issueNote = elements.issueNote.value.trim();
    machine.finishAt = null;
    if (state.session && state.session.machineId === machine.id) state.session = null;
    saveState();
    stopTimer();
    elements.issueDialog.close();
    renderAll();
    showToast("Report saved on this prototype. In production, dorm staff would receive it.");
  }

  function updateQuietHours() {
    const hour = new Date().getHours();
    const quiet = hour >= 22 || hour < 7;
    elements.quietHours.classList.toggle("is-quiet", quiet);
    elements.quietTitle.textContent = quiet ? "Quiet hours are active" : "Dorm quiet hours: 10 PM–7 AM";
    elements.quietCopy.textContent = quiet
      ? "Please wait until 7 AM before starting a new cycle unless your dorm permits it."
      : "Try to finish your final cycle before 10 PM.";
  }

  function startTimer() {
    stopTimer();
    if (!state.session || state.session.finished) return;
    timerId = window.setInterval(() => {
      updateTimeBasedStates();
      renderSession();
      renderMachines();
      if (selectedId) renderDetail();
      if (!state.session || state.session.finished) stopTimer();
    }, 1000);
  }

  function stopTimer() {
    if (timerId) window.clearInterval(timerId);
    timerId = null;
  }

  function formatCountdown(totalSeconds) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  function formatTime(timestamp) {
    return new Date(timestamp).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }

  function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add("is-visible");
    window.clearTimeout(toastId);
    toastId = window.setTimeout(() => elements.toast.classList.remove("is-visible"), 3200);
  }

  function renderAll() {
    updateTimeBasedStates();
    renderMachines();
    renderDetail();
    renderSession();
    updateQuietHours();
  }

  document.querySelectorAll(".filter").forEach(button => {
    button.addEventListener("click", () => {
      filter = button.dataset.filter;
      document.querySelectorAll(".filter").forEach(item => {
        const active = item === button;
        item.classList.toggle("is-active", active);
        item.setAttribute("aria-pressed", String(active));
      });
      renderMachines();
    });
  });

  elements.startSession.addEventListener("click", startSession);
  elements.finishDemo.addEventListener("click", finishDemoSession);
  elements.collectLoad.addEventListener("click", collectLoad);
  elements.watchMachine.addEventListener("click", watchMachine);
  elements.reportIssue.addEventListener("click", openIssueDialog);
  elements.issueForm.addEventListener("submit", saveIssue);

  renderAll();
  startTimer();
  if (selectedId) selectMachine(selectedId, false);
})();
