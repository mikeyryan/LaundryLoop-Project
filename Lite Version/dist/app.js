(() => {
  const machines = [1, 2, 3].flatMap(floor => [
    { id: `W${floor}01`, name: "Washer 01", type: "Washer", floor },
    { id: `W${floor}02`, name: "Washer 02", type: "Washer", floor },
    { id: `D${floor}01`, name: "Dryer 01", type: "Dryer", floor },
    { id: `D${floor}02`, name: "Dryer 02", type: "Dryer", floor }
  ]);

  const $ = selector => document.querySelector(selector);
  const storedSessions = JSON.parse(localStorage.getItem("laundryloop-pilot-sessions") || "[]");
  const legacySession = JSON.parse(localStorage.getItem("laundryloop-pilot-session") || "null");
  const state = {
    floor: "1",
    selected: null,
    minutes: 30,
    sessions: Array.isArray(storedSessions) && storedSessions.length ? storedSessions.slice(0, 2) : legacySession ? [legacySession] : []
  };
  let cameraStream = null;
  let scanTimer = null;
  let tickTimer = null;
  let toastTimer = null;

  function machineStatus(machine) {
    const session = state.sessions.find(item => item.machineId === machine.id);
    if (!session) return "available";
    return session.endsAt > Date.now() ? "in-progress" : "finished";
  }

  function saveSessions() {
    localStorage.setItem("laundryloop-pilot-sessions", JSON.stringify(state.sessions));
    localStorage.removeItem("laundryloop-pilot-session");
  }

  function renderMachines() {
    const grid = $("#machine-grid");
    grid.innerHTML = "";
    machines.filter(machine => String(machine.floor) === state.floor).forEach(machine => {
      const status = machineStatus(machine);
      const statusLabel = status === "in-progress" ? "In progress" : status === "finished" ? "Finished" : "Available";
      const button = document.createElement("button");
      button.type = "button";
      button.className = `machine-card${state.selected?.id === machine.id ? " is-selected" : ""}`;
      button.setAttribute("aria-pressed", String(state.selected?.id === machine.id));
      button.innerHTML = `<span class="machine-letter">${machine.type[0]}</span><strong>${machine.name}</strong><small class="${status}">${statusLabel}</small>`;
      button.addEventListener("click", () => selectMachine(machine));
      grid.appendChild(button);
    });
  }

  function selectMachine(machine, scroll = true) {
    state.selected = machine;
    renderMachines();
    $("#empty-detail").hidden = true;
    $("#machine-detail").hidden = false;
    $("#detail-letter").textContent = machine.type[0];
    $("#detail-type").textContent = machine.type;
    $("#detail-name").textContent = machine.name;
    $("#detail-location").textContent = `Floor ${machine.floor} · Standard capacity`;
    renderDetailStatus();
    if (scroll && innerWidth <= 820) $("#detail-panel").scrollIntoView({ behavior: "smooth" });
  }

  function renderDetailStatus() {
    if (!state.selected) return;
    const status = machineStatus(state.selected);
    const label = status === "in-progress" ? "In progress" : status === "finished" ? "Finished" : "Available";
    $("#detail-status").className = `status ${status}`;
    $("#detail-status").innerHTML = `<i></i> ${label}`;
  }

  function startSession(source) {
    if (!state.selected) { showToast("Choose a machine first."); return false; }
    if (state.sessions.some(item => item.machineId === state.selected.id)) { showToast("You already started this machine."); return false; }
    if (state.sessions.length >= 2) { showToast("Two-machine limit reached. Finish one load before starting another."); return false; }
    state.sessions.push({
      machineId: state.selected.id,
      name: state.selected.name,
      floor: state.selected.floor,
      startedAt: Date.now(),
      endsAt: Date.now() + state.minutes * 60_000,
      minutes: state.minutes
    });
    saveSessions();
    renderMachines();
    renderDetailStatus();
    renderSessions();
    showToast(`${state.selected.name} started ${source}.`);
    $("#session-list").scrollIntoView({ behavior: "smooth", block: "center" });
    return true;
  }

  function renderSessions() {
    const list = $("#session-list");
    list.hidden = state.sessions.length === 0;
    list.innerHTML = state.sessions.map(session => {
      const remaining = Math.max(0, session.endsAt - Date.now());
      const seconds = Math.ceil(remaining / 1000);
      const elapsed = Date.now() - session.startedAt;
      const percent = Math.min(100, Math.max(0, Math.round(elapsed / (session.minutes * 60_000) * 100)));
      const timer = remaining ? `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}` : "Done";
      const finish = remaining ? `Estimated finish ${new Date(session.endsAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "Your laundry should be ready.";
      return `<article class="session-card"><div><p class="eyebrow">${remaining ? "Your active load" : "Ready to collect"}</p><h2>${session.name} · Floor ${session.floor}</h2><p class="finish-time">${finish}</p></div><div class="timer-wrap"><strong class="timer">${timer}</strong><div class="progress" role="progressbar" aria-label="${session.name} cycle progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"><i style="width:${percent}%"></i></div></div><button class="text-button" type="button" data-end-session="${session.machineId}">Finish test session</button></article>`;
    }).join("");
    list.querySelectorAll("[data-end-session]").forEach(button => button.addEventListener("click", () => endSession(button.dataset.endSession)));
    renderMachines();
    renderDetailStatus();
  }

  function endSession(machineId) {
    state.sessions = state.sessions.filter(session => session.machineId !== machineId);
    saveSessions();
    renderSessions();
    showToast("Test session finished.");
  }

  async function openScanner() {
    const dialog = $("#scanner-dialog");
    dialog.showModal();
    if (!("BarcodeDetector" in window) || !navigator.mediaDevices?.getUserMedia) {
      $("#scanner-status").textContent = "Use your phone’s Camera app to scan the machine label.";
      return;
    }
    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
      $("#scanner-video").srcObject = cameraStream;
      await $("#scanner-video").play();
      const detector = new BarcodeDetector({ formats: ["qr_code"] });
      $("#scanner-status").textContent = "Looking for a LaundryLoop code…";
      const scan = async () => {
        if (!cameraStream) return;
        const codes = await detector.detect($("#scanner-video")).catch(() => []);
        if (codes[0]?.rawValue && useQr(codes[0].rawValue)) return;
        scanTimer = setTimeout(scan, 300);
      };
      scan();
    } catch {
      $("#scanner-status").textContent = "Camera permission was unavailable. Use your phone’s Camera app instead.";
    }
  }

  function useQr(value) {
    try {
      const url = new URL(value);
      const machine = machines.find(item => item.id === url.searchParams.get("machine")?.toUpperCase());
      if (!machine) return false;
      closeScanner();
      state.floor = String(machine.floor);
      $("#floor-filter").value = state.floor;
      selectMachine(machine, false);
      startSession("from QR");
      history.replaceState({}, "", `?machine=${machine.id}`);
      return true;
    } catch { return false; }
  }

  function closeScanner() {
    clearTimeout(scanTimer);
    cameraStream?.getTracks().forEach(track => track.stop());
    cameraStream = null;
    $("#scanner-video").srcObject = null;
    if ($("#scanner-dialog").open) $("#scanner-dialog").close();
  }

  function showToast(message) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2800);
  }

  function registerWebMcp() {
    if (!document.modelContext?.registerTool) return;
    document.modelContext.registerTool({
      name: "start_laundry_timer",
      title: "Start laundry timer",
      description: "Start a LaundryLoop pilot timer for one dorm machine.",
      inputSchema: {
        type: "object",
        properties: {
          machineId: { type: "string", pattern: "^[WD][123]0[12]$" },
          minutes: { type: "integer", enum: [30, 45, 60] }
        },
        required: ["machineId", "minutes"],
        additionalProperties: false
      },
      annotations: { readOnlyHint: false, untrustedContentHint: false },
      execute(input) {
        const machine = machines.find(item => item.id === input?.machineId?.toUpperCase());
        if (!machine || ![30, 45, 60].includes(input?.minutes)) throw new Error("Choose a valid machine and cycle length.");
        state.floor = String(machine.floor);
        state.minutes = input.minutes;
        $("#floor-filter").value = state.floor;
        selectMachine(machine, false);
        if (!startSession("manually")) throw new Error("The timer could not start.");
        return { machineId: machine.id, minutes: input.minutes, status: "started" };
      }
    });
  }

  $("#floor-filter").addEventListener("change", event => { state.floor = event.target.value; state.selected = null; $("#empty-detail").hidden = false; $("#machine-detail").hidden = true; renderMachines(); });
  $("#manual-option").addEventListener("click", () => $("#machines").scrollIntoView({ behavior: "smooth" }));
  $("#scan-option").addEventListener("click", openScanner);
  $("#close-scanner").addEventListener("click", closeScanner);
  $("#scanner-dialog").addEventListener("close", closeScanner);
  $("#manual-start").addEventListener("click", () => startSession("manually"));
  $("#cycle-options").addEventListener("click", event => {
    const button = event.target.closest("button[data-minutes]");
    if (!button) return;
    state.minutes = Number(button.dataset.minutes);
    $("#cycle-options").querySelectorAll("button").forEach(item => item.classList.toggle("is-selected", item === button));
  });

  const machineId = new URLSearchParams(location.search).get("machine")?.toUpperCase();
  const linkedMachine = machines.find(machine => machine.id === machineId);
  if (linkedMachine) { state.floor = String(linkedMachine.floor); $("#floor-filter").value = state.floor; selectMachine(linkedMachine, false); }
  renderMachines();
  saveSessions();
  renderSessions();
  registerWebMcp();
  tickTimer = setInterval(renderSessions, 1000);
  addEventListener("beforeunload", () => { clearInterval(tickTimer); closeScanner(); });
})();
