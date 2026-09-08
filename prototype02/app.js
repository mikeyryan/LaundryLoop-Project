(() => {
  "use strict";

  const DEVICE_KEY = "laundryloop-device-id";
  const deviceId = getDeviceId();
  const state = {
    machines: [],
    session: null,
    config: { development: false },
    watched: new Set(),
    selectedId: null,
    filter: "all",
    floor: "all",
    qrToken: null,
    pushEnabled: false
  };

  let countdownTimer = null;
  let refreshTimer = null;
  let toastTimer = null;
  let eventStream = null;
  let cameraStream = null;
  let scanLoop = null;

  const $ = selector => document.querySelector(selector);
  const elements = {
    grid: $("#machine-grid"),
    floorFilter: $("#floor-filter"),
    floorContext: $("#floor-context"),
    availableCount: $("#available-count"),
    busyCount: $("#busy-count"),
    attentionCount: $("#attention-count"),
    detailEmpty: $("#detail-empty"),
    detailContent: $("#detail-content"),
    detailType: $("#detail-type"),
    detailName: $("#detail-name"),
    detailStatus: $("#detail-status"),
    detailLocation: $("#detail-location"),
    statusLabel: $("#status-label"),
    statusValue: $("#status-value"),
    availableActions: $("#available-actions"),
    scanRequired: $("#scan-required"),
    busyActions: $("#busy-actions"),
    finishedActions: $("#finished-actions"),
    issueActions: $("#issue-actions"),
    cycleLength: $("#cycle-length"),
    startSession: $("#start-session"),
    watchMachine: $("#watch-machine"),
    reportIssue: $("#report-issue"),
    issueDialog: $("#issue-dialog"),
    issueForm: $("#issue-form"),
    issueTitle: $("#issue-title"),
    issueType: $("#issue-type"),
    issueNote: $("#issue-note"),
    activeSession: $("#active-session"),
    sessionState: $("#session-state"),
    sessionMachine: $("#session-machine"),
    countdown: $("#countdown"),
    progress: $(".progress"),
    progressFill: $("#progress-fill"),
    progressText: $("#progress-text"),
    finishTime: $("#finish-time"),
    finishDemo: $("#finish-demo"),
    collectLoad: $("#collect-load"),
    quietHours: $("#quiet-hours"),
    quietTitle: $("#quiet-title"),
    quietCopy: $("#quiet-copy"),
    toast: $("#toast"),
    scannerDialog: $("#scanner-dialog"),
    scannerVideo: $("#scanner-video"),
    scannerStatus: $("#scanner-status"),
    qrLink: $("#qr-link")
  };

  function getDeviceId() {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  }

  async function api(path, options = {}) {
    const response = await fetch(path, {
      ...options,
      headers: { "Content-Type": "application/json", ...(options.headers || {}) }
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "LaundryLoop could not complete that request");
    return result;
  }

  function readQrEntry() {
    const params = new URLSearchParams(window.location.search);
    const machineId = (params.get("machine") || "").toUpperCase();
    const token = params.get("token");
    if (/^[WD][123]0[12]$/.test(machineId)) state.selectedId = machineId;
    if (token && token.startsWith("v1.")) state.qrToken = token;
  }

  async function loadData() {
    const [machineData, sessionData, config] = await Promise.all([
      api("/api/machines"),
      api(`/api/session?deviceId=${encodeURIComponent(deviceId)}`),
      api("/api/config")
    ]);
    state.machines = machineData.machines;
    state.session = sessionData.session;
    state.config = config;
  }

  function getMachine(id) {
    return state.machines.find(machine => machine.id === id);
  }

  function statusName(status) {
    return { available: "Available", busy: "In use", finished: "Finished", issue: "Issue reported" }[status] || status;
  }

  function minutesRemaining(machine) {
    return machine.finishAt ? Math.max(0, Math.ceil((machine.finishAt - Date.now()) / 60_000)) : 0;
  }

  function machineStatus(machine) {
    if (machine.status === "available") return "Ready to use";
    if (machine.status === "busy") return `${minutesRemaining(machine)} min remaining`;
    if (machine.status === "finished") return "Estimated finished · Load may be inside";
    return machine.issue || "Unavailable until checked";
  }

  function renderMachines() {
    const visible = state.machines.filter(machine =>
      (state.filter === "all" || machine.type === state.filter) &&
      (state.floor === "all" || machine.floor === state.floor)
    );
    elements.grid.innerHTML = "";
    visible.forEach(machine => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = `machine${state.selectedId === machine.id ? " is-selected" : ""}`;
      card.dataset.status = machine.status;
      card.setAttribute("aria-pressed", String(state.selectedId === machine.id));
      card.setAttribute("aria-label", `${machine.name}, ${machineStatus(machine)}`);
      const ownSession = state.session && state.session.machineId === machine.id;
      card.innerHTML = `
        <span class="machine-top"><span class="machine-icon">${machine.type === "washer" ? "W" : "D"}</span><span class="machine-dot" aria-hidden="true"></span></span>
        <span class="machine-name">${machine.name}</span>
        <span class="machine-status">${machineStatus(machine)}</span>
        <span class="floor-tag">Floor ${machine.floor}</span>
        ${ownSession ? '<span class="machine-owner">Your session</span>' : ""}
      `;
      card.addEventListener("click", () => selectMachine(machine.id));
      elements.grid.appendChild(card);
    });

    elements.availableCount.textContent = state.machines.filter(machine => machine.status === "available").length;
    elements.busyCount.textContent = state.machines.filter(machine => machine.status === "busy").length;
    elements.attentionCount.textContent = state.machines.filter(machine => ["finished", "issue"].includes(machine.status)).length;
  }

  function selectMachine(id, scroll = true) {
    state.selectedId = id;
    const currentQrMachine = new URLSearchParams(window.location.search).get("machine");
    if (currentQrMachine !== id) state.qrToken = null;
    renderMachines();
    renderDetail();
    if (scroll && window.innerWidth <= 820) $("#detail-panel").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function renderDetail() {
    const machine = getMachine(state.selectedId);
    elements.detailEmpty.hidden = Boolean(machine);
    elements.detailContent.hidden = !machine;
    if (!machine) return;

    const scanned = Boolean(state.qrToken) && new URLSearchParams(window.location.search).get("machine") === machine.id;
    elements.detailType.textContent = machine.type;
    elements.detailName.textContent = machine.name;
    elements.detailLocation.textContent = `${machine.capacity} · Floor ${machine.floor}`;
    elements.detailStatus.textContent = statusName(machine.status);
    elements.detailStatus.className = `status-pill ${machine.status}`;
    elements.statusLabel.textContent = machine.status === "issue" ? "Reported problem" : machine.status === "busy" ? "Estimated finish" : "Current status";
    elements.statusValue.textContent = machine.status === "busy" && machine.finishAt
      ? `${formatTime(machine.finishAt)} · ${minutesRemaining(machine)} min remaining`
      : machineStatus(machine);

    elements.availableActions.hidden = machine.status !== "available" || !scanned;
    elements.scanRequired.hidden = machine.status !== "available" || scanned;
    elements.busyActions.hidden = machine.status !== "busy";
    elements.finishedActions.hidden = machine.status !== "finished";
    elements.issueActions.hidden = machine.status !== "issue";
    elements.reportIssue.hidden = machine.status === "issue" || !scanned;
    elements.watchMachine.disabled = state.watched.has(machine.id);
    elements.watchMachine.textContent = state.watched.has(machine.id) ? "Notification requested" : "Notify me when available";
    elements.startSession.disabled = Boolean(state.session);
    elements.startSession.textContent = state.session ? "Collect your current load first" : "Start laundry session";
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
    elements.finishDemo.hidden = session.finished || !state.config.development;
    elements.collectLoad.hidden = !session.finished;
  }

  async function startSession() {
    const machine = getMachine(state.selectedId);
    if (!machine || !state.qrToken || state.session) return;
    try {
      const result = await api("/api/sessions", {
        method: "POST",
        body: JSON.stringify({ machineId: machine.id, token: state.qrToken, deviceId, minutes: Number(elements.cycleLength.value) })
      });
      state.session = result.session;
      const pushReady = await enablePushNotifications().catch(() => false);
      await refreshMachines();
      renderAll();
      elements.activeSession.scrollIntoView({ behavior: "smooth", block: "center" });
      showToast(pushReady
        ? `${machine.name} is connected. Notifications are enabled.`
        : `${machine.name} is connected. Keep LaundryLoop open for alerts.`);
    } catch (error) { showToast(error.message); }
  }

  async function finishDemo() {
    if (!state.session) return;
    try {
      await api(`/api/sessions/${state.session.id}/finish-demo`, { method: "POST", body: JSON.stringify({ deviceId }) });
      await refreshAll();
      showToast("Demo cycle finished. Your laundry is ready.");
    } catch (error) { showToast(error.message); }
  }

  async function collectLoad() {
    if (!state.session) return;
    try {
      await api(`/api/sessions/${state.session.id}/collect`, { method: "POST", body: JSON.stringify({ deviceId }) });
      state.session = null;
      state.qrToken = null;
      history.replaceState({}, "", window.location.pathname);
      await refreshMachines();
      renderAll();
      showToast("Collected. The machine is available for the next student.");
    } catch (error) { showToast(error.message); }
  }

  async function watchMachine() {
    const machine = getMachine(state.selectedId);
    if (!machine) return;
    try {
      await api(`/api/machines/${machine.id}/watch`, { method: "POST", body: JSON.stringify({ deviceId }) });
      state.watched.add(machine.id);
      const pushReady = await enablePushNotifications().catch(() => false);
      renderDetail();
      showToast(pushReady
        ? `This device will notify you when ${machine.name} is available.`
        : `Watching ${machine.name}. Keep LaundryLoop open for the alert.`);
    } catch (error) { showToast(error.message); }
  }

  async function saveIssue(event) {
    event.preventDefault();
    const machine = getMachine(state.selectedId);
    if (!machine || !state.qrToken || !elements.issueType.value) return;
    try {
      await api("/api/reports", {
        method: "POST",
        body: JSON.stringify({ machineId: machine.id, token: state.qrToken, deviceId, problem: elements.issueType.value, note: elements.issueNote.value })
      });
      elements.issueDialog.close();
      await refreshAll();
      showToast("Report sent. Please also tell dorm staff about urgent safety issues.");
    } catch (error) { showToast(error.message); }
  }

  async function refreshMachines() {
    const result = await api("/api/machines");
    state.machines = result.machines;
  }

  async function refreshSession() {
    const result = await api(`/api/session?deviceId=${encodeURIComponent(deviceId)}`);
    state.session = result.session;
  }

  async function refreshAll() {
    await Promise.all([refreshMachines(), refreshSession()]);
    renderAll();
  }

  function connectEvents() {
    if (!("EventSource" in window)) return;
    eventStream?.close();
    eventStream = new EventSource(`/api/events?deviceId=${encodeURIComponent(deviceId)}`);
    eventStream.addEventListener("machines", refreshAll);
    eventStream.addEventListener("session-finished", async event => {
      const detail = JSON.parse(event.data);
      await refreshAll();
      const machine = getMachine(detail.machineId);
      if (!state.pushEnabled) notify("Laundry finished", `${machine ? machine.name : "Your machine"} is ready to collect.`);
      showToast("Your laundry is ready to collect.");
    });
    eventStream.addEventListener("machine-available", async event => {
      const detail = JSON.parse(event.data);
      await refreshMachines();
      renderAll();
      const machine = getMachine(detail.machineId);
      if (!state.pushEnabled) notify("Machine available", `${machine ? machine.name : "A watched machine"} is now available.`);
    });
  }

  function urlBase64ToUint8Array(value) {
    const padding = "=".repeat((4 - value.length % 4) % 4);
    const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
    return Uint8Array.from(atob(base64), character => character.charCodeAt(0));
  }

  async function serviceWorkerRegistration() {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return null;
    await navigator.serviceWorker.register("/service-worker.js");
    return navigator.serviceWorker.ready;
  }

  async function savePushSubscription(subscription) {
    await api("/api/push/subscribe", {
      method: "POST",
      body: JSON.stringify({ deviceId, subscription })
    });
    state.pushEnabled = true;
  }

  async function enablePushNotifications() {
    const registration = await serviceWorkerRegistration();
    if (!registration || !("Notification" in window)) return false;
    const permission = Notification.permission === "default"
      ? await Notification.requestPermission()
      : Notification.permission;
    if (permission !== "granted") return false;

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(state.config.vapidPublicKey)
      });
    }
    await savePushSubscription(subscription);
    return true;
  }

  async function restorePushSubscription() {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const registration = await serviceWorkerRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription) await savePushSubscription(subscription);
  }

  function notify(title, body) {
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification(title, { body, tag: "laundryloop-session" });
    }
  }

  async function openScanner() {
    elements.scannerDialog.showModal();
    elements.scannerStatus.textContent = "Starting camera…";
    if (!("BarcodeDetector" in window) || !navigator.mediaDevices?.getUserMedia) {
      elements.scannerStatus.textContent = "This browser cannot scan inside the page. Use your phone camera or paste the QR link below.";
      return;
    }
    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      elements.scannerVideo.srcObject = cameraStream;
      await elements.scannerVideo.play();
      elements.scannerStatus.textContent = "Looking for a LaundryLoop code…";
      const detector = new BarcodeDetector({ formats: ["qr_code"] });
      const scan = async () => {
        if (!cameraStream) return;
        try {
          const codes = await detector.detect(elements.scannerVideo);
          if (codes[0]?.rawValue && useScannedLink(codes[0].rawValue)) return;
        } catch { /* Continue scanning the next frame. */ }
        scanLoop = window.setTimeout(scan, 250);
      };
      scan();
    } catch {
      elements.scannerStatus.textContent = "Camera access was unavailable. Use your phone camera or paste the QR link below.";
    }
  }

  function closeScanner() {
    if (scanLoop) window.clearTimeout(scanLoop);
    scanLoop = null;
    if (cameraStream) cameraStream.getTracks().forEach(track => track.stop());
    cameraStream = null;
    elements.scannerVideo.srcObject = null;
    if (elements.scannerDialog.open) elements.scannerDialog.close();
  }

  function useScannedLink(value) {
    try {
      const url = new URL(value, window.location.origin);
      const machineId = (url.searchParams.get("machine") || "").toUpperCase();
      const token = url.searchParams.get("token") || "";
      if (url.origin !== window.location.origin || !/^[WD][123]0[12]$/.test(machineId) || !token.startsWith("v1.")) {
        elements.scannerStatus.textContent = "That is not a valid LaundryLoop machine code.";
        return false;
      }
      closeScanner();
      window.location.assign(`${url.pathname}?machine=${encodeURIComponent(machineId)}&token=${encodeURIComponent(token)}`);
      return true;
    } catch {
      elements.scannerStatus.textContent = "The pasted QR link is invalid.";
      return false;
    }
  }

  function renderQuietHours() {
    const hour = new Date().getHours();
    const quiet = hour >= 22 || hour < 7;
    elements.quietHours.classList.toggle("is-quiet", quiet);
    elements.quietTitle.textContent = quiet ? "Quiet hours are active" : "Dorm quiet hours: 10 PM–7 AM";
    elements.quietCopy.textContent = quiet ? "Please wait until 7 AM before starting a new cycle unless your dorm permits it." : "Try to finish your final cycle before 10 PM.";
  }

  function renderAll() {
    renderMachines();
    renderDetail();
    renderSession();
    renderQuietHours();
  }

  function startTimers() {
    countdownTimer = window.setInterval(renderSession, 1000);
    refreshTimer = window.setInterval(refreshAll, 30_000);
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
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => elements.toast.classList.remove("is-visible"), 3200);
  }

  function bindEvents() {
    document.querySelectorAll(".filter").forEach(button => {
      button.addEventListener("click", () => {
        state.filter = button.dataset.filter;
        document.querySelectorAll(".filter").forEach(item => {
          const active = item === button;
          item.classList.toggle("is-active", active);
          item.setAttribute("aria-pressed", String(active));
        });
        renderMachines();
      });
    });
    elements.floorFilter.addEventListener("change", () => {
      state.floor = elements.floorFilter.value;
      elements.floorContext.textContent = state.floor === "all"
        ? "North Dorm · All floors"
        : `North Dorm · Floor ${state.floor}`;
      renderMachines();
    });
    elements.startSession.addEventListener("click", startSession);
    elements.finishDemo.addEventListener("click", finishDemo);
    elements.collectLoad.addEventListener("click", collectLoad);
    elements.watchMachine.addEventListener("click", watchMachine);
    elements.reportIssue.addEventListener("click", () => {
      const machine = getMachine(state.selectedId);
      if (!machine) return;
      elements.issueTitle.textContent = `Report ${machine.name}`;
      elements.issueType.value = "";
      elements.issueNote.value = "";
      elements.issueDialog.showModal();
    });
    elements.issueForm.addEventListener("submit", saveIssue);
    $("#scan-machine").addEventListener("click", openScanner);
    $("#scan-from-detail").addEventListener("click", openScanner);
    $("#close-scanner").addEventListener("click", closeScanner);
    $("#use-qr-link").addEventListener("click", () => useScannedLink(elements.qrLink.value));
    elements.scannerDialog.addEventListener("close", closeScanner);
    window.addEventListener("beforeunload", () => {
      eventStream?.close();
      if (countdownTimer) window.clearInterval(countdownTimer);
      if (refreshTimer) window.clearInterval(refreshTimer);
      closeScanner();
    });
  }

  async function init() {
    readQrEntry();
    bindEvents();
    try {
      await loadData();
      await restorePushSubscription().catch(() => {});
      renderAll();
      connectEvents();
      startTimers();
      if (state.selectedId && getMachine(state.selectedId)) selectMachine(state.selectedId, false);
    } catch (error) {
      showToast("Start LaundryLoop through its server to use shared QR sessions.");
      console.error(error);
    }
  }

  init();
})();
