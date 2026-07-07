/* MediBridge AI SPA — dependency-free. */
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const esc = (s) => { const d = document.createElement("div"); d.textContent = s ?? ""; return d.innerHTML; };
  const state = {
    token: localStorage.getItem("mb_token"),
    role: localStorage.getItem("mb_role"),
    name: localStorage.getItem("mb_name"),
    sessionId: crypto.randomUUID(),
    history: [],
  };

  const api = async (path, { method = "GET", json, form } = {}) => {
    const headers = {};
    if (state.token) headers.Authorization = `Bearer ${state.token}`;
    if (json) headers["Content-Type"] = "application/json";
    const res = await fetch(path, { method, headers, body: json ? JSON.stringify(json) : form });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && state.token) { logout(); throw new Error("Session expired — please log in again."); }
    if (!res.ok) throw new Error(data.detail || `Request failed (${res.status})`);
    return data;
  };

  /* ================= AUTH ================= */
  const showApp = (session) => {
    if (session) {
      state.token = session.token; state.role = session.role; state.name = session.name;
      localStorage.setItem("mb_token", session.token);
      localStorage.setItem("mb_role", session.role);
      localStorage.setItem("mb_name", session.name);
      if (session.role === "patient" && !session.ai_disclosure_acknowledged)
        $("disclosure").hidden = false;
    }
    $("authScreen").hidden = true;
    $("appShell").hidden = false;
    $("whoami").textContent = `${state.name} · ${state.role}`;
    buildNav();
    refreshHealth();
  };

  const logout = () => {
    if (state.token) api("/api/auth/logout", { method: "POST" }).catch(() => {});
    localStorage.removeItem("mb_token"); localStorage.removeItem("mb_role"); localStorage.removeItem("mb_name");
    state.token = null; state.role = null; state.name = null; state.history = [];
    $("disclosure").hidden = true;          // never leave the modal open over the login screen
    $("appShell").hidden = true; $("authScreen").hidden = false;
  };
  $("logoutBtn").addEventListener("click", logout);
  $("disclosureLink").addEventListener("click", () => { $("disclosure").hidden = false; });  // FR-107: reachable from settings

  document.querySelectorAll(".auth-tab").forEach((tab) =>
    tab.addEventListener("click", () => {
      document.querySelectorAll(".auth-tab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      $("loginForm").hidden = tab.dataset.auth !== "login";
      $("registerForm").hidden = tab.dataset.auth !== "register";
    }));

  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("loginError").textContent = "";
    try {
      showApp(await api("/api/auth/login", { method: "POST", json: {
        username: $("loginUser").value, password: $("loginPass").value } }));
    } catch (err) { $("loginError").textContent = err.message; }
  });

  document.querySelectorAll(".chip[data-demo]").forEach((chip) =>
    chip.addEventListener("click", async () => {
      try {
        showApp(await api("/api/auth/login", { method: "POST", json: {
          username: chip.dataset.demo, password: "demo123" } }));
      } catch (err) { $("loginError").textContent = err.message; }
    }));

  $("registerForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("regError").textContent = "";
    try {
      showApp(await api("/api/auth/register", { method: "POST", json: {
        username: $("regUser").value, password: $("regPass").value,
        role: $("regRole").value, name: $("regName").value,
        age: $("regAge").value ? Number($("regAge").value) : null,
        phone: $("regPhone").value, address: $("regAddress").value } }));
    } catch (err) { $("regError").textContent = err.message; }
  });

  $("discOk").addEventListener("click", () => {
    // Closing the modal is the ONLY thing this button must reliably do.
    $("disclosure").hidden = true;
    // Best-effort persistence — only attempt it if we actually have a session,
    // and never let its outcome affect the user. A missing/stale token here
    // must not trigger the global 401 handler or any loop.
    if (state.token) {
      fetch("/api/me/acknowledge-disclosure", {
        method: "POST",
        headers: { Authorization: `Bearer ${state.token}` },
      }).catch(() => {});
    }
  });

  /* ================= NAV / VIEWS ================= */
  const NAV = {
    patient: [
      ["companion", "💬", "Companion"], ["uploads", "📷", "Uploads"],
      ["manual", "🛠", "Manual tools"], ["records", "📈", "My records"],
      ["donor", "🩸", "Blood donor"], ["tele", "🎥", "Telemedicine"],
      ["audit", "🧾", "Audit trail"]],
    doctor: [["doctor", "🩺", "Patients"]],
  };
  const VIEW_LOADERS = {
    records: loadRecords, audit: loadAudit, doctor: loadDoctor, donor: loadDonorProfile,
  };

  const buildNav = () => {
    const nav = $("sidenav");
    nav.innerHTML = "";
    (NAV[state.role] || NAV.patient).forEach(([id, icon, label], i) => {
      const btn = document.createElement("button");
      btn.className = "nav-item" + (i === 0 ? " active" : "");
      btn.innerHTML = `<span class="nav-icon">${icon}</span><span>${label}</span>`;
      btn.addEventListener("click", () => switchView(id, btn));
      nav.appendChild(btn);
    });
    const first = (NAV[state.role] || NAV.patient)[0][0];
    switchView(first, nav.firstChild);
  };

  const switchView = (id, btn) => {
    document.querySelectorAll(".view").forEach((v) => (v.hidden = true));
    document.querySelectorAll(".nav-item").forEach((n) => n.classList.remove("active"));
    $(`view-${id}`).hidden = false;
    if (btn) btn.classList.add("active");
    if (VIEW_LOADERS[id]) VIEW_LOADERS[id]().catch(() => {});
  };

  const refreshHealth = async () => {
    try {
      const h = await api("/api/health");
      $("providerName").textContent = h.providers.join(" → ");
      $("statusDot").classList.toggle("demo", !h.live_ai);
      if (!h.live_ai) $("providerName").textContent += "  ·  Demo Mode";
    } catch { $("providerName").textContent = "offline"; }
  };

  /* ================= SHARED: verdicts & trail ================= */
  const verdictChip = (v) => `<span class="verdict-chip ${v}">${v} · rule-verified</span>`;
  const setVerdictBand = (verdict, source) => {
    $("verdictBand").className = `verdict-band ${verdict}`;
    $("verdictBandValue").textContent = `${verdict.toUpperCase()} — from ${source} (deterministic)`;
  };
  const addTrail = (call) => {
    const trail = $("trail");
    trail.querySelector(".trail-empty")?.remove();
    const verdict = call.result.verdict || call.result.overall || call.result.level || "";
    const li = document.createElement("li");
    li.className = `trail-item ${verdict}`;
    li.innerHTML = `<div class="t-name">${esc(call.tool_name)}()</div>
      <div class="t-meta">→ ${esc(JSON.stringify(call.result).slice(0, 220))}</div>`;
    trail.prepend(li);
    if (["red", "orange", "yellow", "green"].includes(verdict)) setVerdictBand(verdict, call.tool_name);
  };

  /* ================= COMPANION ================= */
  const addMessage = (who, html, degraded = false) => {
    const el = document.createElement("div");
    el.className = `msg ${who}${degraded ? " degraded" : ""}`;
    el.innerHTML = html;
    $("chatScroll").appendChild(el);
    $("chatScroll").scrollTop = $("chatScroll").scrollHeight;
    return el;
  };

  const sendChat = async (text) => {
    addMessage("patient", esc(text));
    state.history.push({ role: "user", content: text });
    $("sendBtn").disabled = true;
    const thinking = addMessage("companion", "<em>Consulting the rule engine…</em>");
    try {
      const reply = await api("/api/companion/chat", { method: "POST", json: {
        patient_id: "self", session_id: state.sessionId, messages: state.history } });
      state.history.push({ role: "assistant", content: reply.text });
      let html = esc(reply.text).replace(/\n/g, "<br/>");
      const verdictCall = (reply.tool_calls || []).find((c) => c.result.verdict);
      if (verdictCall) html += `<br/>${verdictChip(verdictCall.result.verdict)}`;
      thinking.innerHTML = html;
      thinking.classList.toggle("degraded", reply.degraded);
      (reply.tool_calls || []).forEach(addTrail);
    } catch (err) {
      thinking.innerHTML = esc(err.message) + " You can also use the Manual tools.";
      thinking.classList.add("degraded");
    } finally { $("sendBtn").disabled = false; $("chatInput").focus(); }
  };

  $("composer").addEventListener("submit", (e) => {
    e.preventDefault();
    const text = $("chatInput").value.trim();
    if (!text) return;
    $("chatInput").value = "";
    sendChat(text);
  });

  /* ---- voice (MediaRecorder → /api/voice/transcribe) ---- */
  let recorder = null, chunks = [];
  $("micBtn").addEventListener("click", async () => {
    if (recorder && recorder.state === "recording") { recorder.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunks = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = async () => {
        $("micBtn").classList.remove("recording");
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: "audio/webm" });
        const form = new FormData();
        form.append("file", blob, "voice.webm");
        const note = addMessage("companion", "<em>Transcribing voice note…</em>");
        try {
          const r = await api("/api/voice/transcribe", { method: "POST", form });
          if (r.text.startsWith("[Demo Mode]")) note.innerHTML = esc(r.text);
          else { note.remove(); $("chatInput").value = r.text; sendChat(r.text); }
        } catch (err) { note.innerHTML = esc(err.message); note.classList.add("degraded"); }
      };
      recorder.start();
      $("micBtn").classList.add("recording");
    } catch { addMessage("companion", "Microphone access was blocked — please type instead.", true); }
  });

  /* ================= UPLOADS (extract → confirm) ================= */
  const wireUpload = (dropId, fileId, endpoint, renderConfirm) => {
    const drop = $(dropId), input = $(fileId);
    drop.addEventListener("click", () => input.click());
    input.addEventListener("change", async () => {
      if (!input.files.length) return;
      drop.querySelector("p").textContent = "Reading image…";
      const form = new FormData();
      form.append("file", input.files[0]);
      try {
        const r = await api(endpoint, { method: "POST", form });
        renderConfirm(r);
      } catch (err) {
        drop.querySelector("p").textContent = err.message;
      } finally { input.value = ""; }
    });
  };

  const demoBadge = (on) => on
    ? `<p class="demo-note">Demo Mode extraction — live Gemini/Claude vision connects the moment an API key is funded. The confirm-and-save flow below is the real production flow.</p>` : "";

  wireUpload("rxDrop", "rxFile", "/api/prescriptions/extract", (r) => {
    $("rxDrop").querySelector("p").textContent = "📄 Tap to choose a prescription image";
    const meds = r.extraction.medicines || [];
    $("rxConfirm").hidden = false;
    $("rxConfirm").innerHTML = demoBadge(r.demo_mode) +
      `<h4>Confirm what was read (edit if wrong):</h4>` +
      meds.map((m, i) => `
        <div class="row confirm-row">
          <label>Medicine <input data-rx="name" data-i="${i}" value="${esc(m.name)}" /></label>
          <label>Dosage <input data-rx="dosage" data-i="${i}" value="${esc(m.dosage || "")}" /></label>
          <label>Frequency <input data-rx="frequency" data-i="${i}" value="${esc(m.frequency || "")}" /></label>
        </div>`).join("") +
      `<button class="primary" id="rxConfirmBtn">Confirm & save</button>`;
    $("rxConfirmBtn").addEventListener("click", async () => {
      const rows = {};
      $("rxConfirm").querySelectorAll("input[data-rx]").forEach((inp) => {
        const i = inp.dataset.i;
        rows[i] = rows[i] || {};
        rows[i][inp.dataset.rx] = inp.value;
      });
      try {
        const saved = await api("/api/prescriptions/confirm", { method: "POST",
          json: { medicines: Object.values(rows) } });
        $("rxConfirm").hidden = true;
        $("rxResult").innerHTML = saved.medicines.map((m) => {
          const ind = m.indication;
          return `<div class="med-card"><strong>${esc(ind.generic_name)}</strong>
            <span class="fine">${esc(m.dosage || "")} ${esc(m.frequency || "")}</span>
            ${ind.found
              ? `<p>Commonly used for: ${ind.commonly_used_for.map(esc).join(", ")}</p>
                 <p class="fine">⚠ ${ind.common_cautions.map(esc).join(" · ")}</p>`
              : `<p class="fine">Not in the vetted reference — ask a pharmacist.</p>`}</div>`;
        }).join("") + `<p class="fine">Saved to your records · audit log ${esc(saved.log_id.slice(0, 8))}…</p>`;
      } catch (err) { $("rxResult").textContent = err.message; }
    });
  });

  wireUpload("labDrop", "labFile", "/api/labs/extract-image", (r) => {
    $("labDrop").querySelector("p").textContent = "🧪 Tap to choose a lab report image";
    const values = r.extraction.values || {};
    $("labConfirm").hidden = false;
    $("labConfirm").innerHTML = demoBadge(r.demo_mode) +
      `<h4>Confirm the extracted values:</h4>` +
      Object.entries(values).map(([k, v]) => `
        <label class="confirm-row">${esc(k)} <input data-lab="${esc(k)}" type="number" step="0.1" value="${v}" /></label>`).join("") +
      `<button class="primary" id="labConfirmBtn">Confirm & check urgency</button>`;
    $("labConfirmBtn").addEventListener("click", async () => {
      const vals = {};
      $("labConfirm").querySelectorAll("input[data-lab]").forEach((inp) => {
        if (inp.value !== "") vals[inp.dataset.lab] = Number(inp.value);
      });
      try {
        const res = await api("/api/labs/confirm", { method: "POST", json: { values: vals } });
        addTrail({ tool_name: "calculate_lab_urgency", result: res });
        $("labConfirm").hidden = true;
        $("labImgResult").innerHTML = `<strong>Overall: ${esc(res.overall)}</strong><ul>` +
          res.findings.map((f) => `<li><strong>${esc(f.test_code)}</strong>: ${f.value} ${esc(f.unit)} — ${esc(f.urgency)} (range ${f.reference_range[0]}–${f.reference_range[1]})</li>`).join("") +
          `</ul><p class="fine">Saved · audit log ${esc(res.log_id.slice(0, 8))}…</p>`;
      } catch (err) { $("labImgResult").textContent = err.message; }
    });
  });

  /* ================= MANUAL TOOLS ================= */
  document.querySelectorAll(".tab").forEach((tab) =>
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
      document.querySelectorAll(".tabpane").forEach((p) => p.classList.remove("active"));
      tab.classList.add("active");
      $(`pane-${tab.dataset.tab}`).classList.add("active");
    }));

  const num = (id) => ($(id).value === "" ? null : Number($(id).value));
  const runners = {
    triage: async () => {
      const symptoms = $("triageSymptoms").value.split(",").map((s) => s.trim()).filter(Boolean);
      const r = await api("/api/triage/manual", { method: "POST", json: {
        symptoms, age: num("triageAge") ?? 30, duration_hours: num("triageDuration") ?? 0 } });
      addTrail({ tool_name: "calculate_triage", result: r });
      return `${verdictChip(r.verdict)}<ul>${r.explanation_facts.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>`;
    },
    labs: async () => {
      const values = {};
      for (const [id, code] of [["labGlucose", "glucose_fasting"], ["labHb", "hemoglobin"], ["labK", "potassium"], ["labCr", "creatinine"]]) {
        const v = num(id); if (v !== null) values[code] = v;
      }
      const r = await api("/api/labs/manual", { method: "POST", json: { values } });
      addTrail({ tool_name: "calculate_lab_urgency", result: r });
      return `<strong>Overall: ${esc(r.overall)}</strong><ul>` +
        (r.findings.map((f) => `<li><strong>${esc(f.test_code)}</strong>: ${f.value} ${esc(f.unit)} — ${esc(f.urgency)}</li>`).join("") || "<li>Enter at least one value.</li>") + "</ul>";
    },
    vitals: async () => {
      const r = await api("/api/collapse-risk/manual", { method: "POST", json: {
        spo2: num("vSpo2"), heart_rate: num("vHr"), systolic_bp: num("vBp"), temperature_c: num("vTemp") } });
      addTrail({ tool_name: "calculate_collapse_risk", result: r });
      const parts = [`<strong>Risk: ${esc(r.level)} (score ${r.score})</strong>`];
      if (r.contributing_factors.length) parts.push(`<ul>${r.contributing_factors.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>`);
      if (r.clarifying_questions.length) parts.push(`<p><em>Worth checking:</em></p><ul>${r.clarifying_questions.map((q) => `<li>${esc(q)}</li>`).join("")}</ul>`);
      return parts.join("");
    },
    drug: async () => {
      const r = await api(`/api/drugs/${encodeURIComponent($("drugName").value.trim())}`);
      if (!r.found) return `<strong>${esc(r.generic_name)}</strong> is not in the vetted reference table — ask a pharmacist or doctor.`;
      return `<strong>${esc(r.generic_name)}</strong>
        <p>Commonly used for:</p><ul>${r.commonly_used_for.map((u) => `<li>${esc(u)}</li>`).join("")}</ul>
        <p>Cautions:</p><ul>${r.common_cautions.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>`;
    },
  };
  document.querySelectorAll(".run").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const target = $(`result-${btn.dataset.run}`);
      target.innerHTML = "<em>Running…</em>";
      try { target.innerHTML = await runners[btn.dataset.run](); }
      catch (err) { target.textContent = err.message; }
    }));

  /* ================= RECORDS ================= */
  async function loadRecords() {
    const [tl, nd] = await Promise.all([api("/api/me/timeline"), api("/api/me/nudges")]);
    const entries = [
      ...tl.triage.map((t) => ({ at: t.at, html: `${verdictChip(t.verdict)} Symptom triage · rules ${t.rules.join(", ")}` })),
      ...tl.labs.map((l) => ({ at: l.at, html: `<strong>Lab check:</strong> ${esc(l.overall)} (${l.findings.length} values)` })),
      ...tl.collapse.map((c) => ({ at: c.at, html: `<strong>Collapse-risk:</strong> ${esc(c.level)} (score ${c.score})` })),
      ...tl.prescriptions.map((p) => ({ at: p.at, html: `<strong>Prescription saved:</strong> ${p.medicines.map((m) => esc(m.name)).join(", ")}` })),
    ].sort((a, b) => b.at.localeCompare(a.at));
    $("timeline").innerHTML = entries.length
      ? entries.map((e) => `<div class="tl-item"><span class="tl-date">${esc(e.at.slice(0, 16).replace("T", " "))}</span><div>${e.html}</div></div>`).join("")
      : `<p class="fine">No records yet — talk to the Companion or run a manual check.</p>`;
    $("nudges").innerHTML = nd.nudges.map((n) =>
      `<div class="nudge"><span class="nudge-trigger">${esc(n.trigger)}</span><p>${esc(n.message)}</p></div>`).join("");
  }

  /* ================= DONOR ================= */
  async function loadDonorProfile() {
    try {
      const r = await api("/api/donors/me");
      if (r.profile) $("donorMyProfile").innerHTML =
        `<p>✅ Registered: <strong>${esc(r.profile.blood_group)}</strong> in ${esc(r.profile.area)} · ${r.profile.available ? "available" : "paused"}</p>`;
    } catch { /* not registered yet */ }
  }
  $("donorRegisterBtn").addEventListener("click", async () => {
    try {
      const r = await api("/api/donors/register", { method: "POST", json: {
        blood_group: $("donorGroup").value, area: $("donorArea").value || "Unknown",
        available: $("donorAvailable").checked } });
      $("donorMyProfile").innerHTML = `<p>✅ Saved: <strong>${esc(r.blood_group)}</strong> in ${esc(r.area)}</p>`;
    } catch (err) { $("donorMyProfile").textContent = err.message; }
  });
  $("donorMatchBtn").addEventListener("click", async () => {
    $("donorMatches").innerHTML = "<em>Searching…</em>";
    try {
      const r = await api("/api/donors/match", { method: "POST", json: {
        needed_group: $("needGroup").value, area: $("needArea").value || null } });
      $("donorMatches").innerHTML = r.donors.length
        ? r.donors.map((d) => `<div class="donor-card"><strong>${esc(d.blood_group)}</strong>
            <span>${esc(d.area)}</span><span class="fine">${esc(d.contact)}</span></div>`).join("")
        : `<p class="fine">No compatible donors registered yet.</p>`;
    } catch (err) { $("donorMatches").textContent = err.message; }
  });

  /* ================= TELEMEDICINE ================= */
  $("teleBtn").addEventListener("click", async () => {
    try {
      const r = await api("/api/telemedicine/room", { method: "POST" });
      $("teleResult").innerHTML = `<p>Room ready:</p>
        <a class="tele-link" href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.url)}</a>
        <p class="fine">${esc(r.note)}</p>`;
    } catch (err) { $("teleResult").textContent = err.message; }
  });

  /* ================= AUDIT ================= */
  async function loadAudit() {
    const r = await api("/api/me/audit");
    $("auditList").innerHTML = r.logs.length ? r.logs.map((log) => `
      <div class="audit-item">
        <div class="audit-head">
          <span class="mono">${esc(log.created_at.slice(0, 19).replace("T", " "))}</span>
          <span class="badge">${esc(log.provider_used)}</span>
          <span class="badge ${log.pii_scrub_passed ? "ok" : "bad"}">PII scrub ${log.pii_scrub_passed ? "passed" : "FAILED"}</span>
        </div>
        ${log.tool_calls.map((c) => `<div class="audit-call mono">${esc(c.tool_name)}(${esc(JSON.stringify(c.arguments).slice(0, 120))}) → ${esc(JSON.stringify(c.result).slice(0, 160))}</div>`).join("") || '<div class="fine">conversation only — no tools invoked</div>'}
      </div>`).join("")
      : `<p class="fine">No AI exchanges logged yet.</p>`;
  }

  /* ================= DOCTOR PORTAL ================= */
  async function loadDoctor() {
    const r = await api("/api/doctor/patients");
    $("doctorPatients").innerHTML = r.patients.map((p) =>
      `<button class="patient-row" data-pid="${esc(p.id)}">${esc(p.name)}${p.age ? ` · ${p.age}` : ""}</button>`).join("");
    document.querySelectorAll(".patient-row").forEach((row) =>
      row.addEventListener("click", async () => {
        document.querySelectorAll(".patient-row").forEach((x) => x.classList.remove("active"));
        row.classList.add("active");
        $("doctorSummary").innerHTML = "<em>Composing summary…</em>";
        try {
          const s = await api(`/api/doctor/patients/${row.dataset.pid}/summary`);
          const f = s.structured_facts;
          $("doctorSummary").innerHTML =
            `<p>${esc(s.summary).replace(/\n/g, "<br/>")}</p>
             <h4>Structured facts (the only inputs to the narration):</h4>
             <ul>
               <li>Recent triage: ${f.recent_triage_verdicts.map((v) => verdictChip(v)).join(" ") || "—"}</li>
               <li>Lab urgency history: ${f.recent_lab_overall.map(esc).join(", ") || "—"}</li>
               <li>Abnormal findings: ${f.abnormal_lab_findings.map((x) => esc(x.test_code)).join(", ") || "none"}</li>
               <li>Collapse-risk history: ${f.recent_collapse_levels.map(esc).join(", ") || "—"}</li>
               <li>Active prescriptions: ${f.active_prescriptions.map(esc).join(", ") || "none"}</li>
             </ul>
             <p class="fine">Summary log ${esc(s.log_id.slice(0, 8))}… · patient referenced only by pseudonymous ID</p>`;
        } catch (err) { $("doctorSummary").textContent = err.message; }
      }));
  }

  /* ================= BOOT ================= */
  if (state.token) {
    // Validate against an AUTHENTICATED endpoint, not /api/health (which is
    // public and would always return 200 even for a dead token).
    api("/api/auth/me")
      .then((session) => showApp({ token: state.token, ...session }))
      .catch(() => logout());
  }
})();
