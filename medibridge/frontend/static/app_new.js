/* MediBridge AI frontend — full v6 system. Dependency-free. */
(() => {
  "use strict";

  const state = {
    patientId: null,
    sessionId: crypto.randomUUID(),
    history: [],
    imageConsent: false,
    pendingUpload: null, // retried after consent
  };
  const $ = (id) => document.getElementById(id);
  const esc = (s) => { const d = document.createElement("div"); d.textContent = s; return d.innerHTML; };

  const api = async (path, options = {}) => {
    const res = await fetch(path, options.body instanceof FormData
      ? options
      : { headers: { "Content-Type": "application/json" }, ...options });
    if (!res.ok) throw new Error(`${res.status}`);
    return res.json();
  };

  /* ================= navigation ================= */
  document.querySelectorAll(".navlink").forEach((link) =>
    link.addEventListener("click", () => {
      document.querySelectorAll(".navlink").forEach((l) => l.classList.remove("active"));
      document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
      link.classList.add("active");
      $(`view-${link.dataset.view}`).classList.add("active");
    })
  );

  /* ================= boot ================= */
  const boot = async () => {
    try {
      const health = await api("/api/health");
      $("providerName").textContent = health.providers.join(" → ");
    } catch { $("providerName").textContent = "offline"; }
    try {
      const session = await api("/api/session/demo", { method: "POST" });
      state.patientId = session.patient_id;
      if (!session.ai_disclosure_acknowledged) $("disclosure").hidden = false;
      const consent = await api(`/api/patients/${state.patientId}/consent`);
      state.imageConsent = !!consent.consents.image_ai;
    } catch {
      addMessage("companion", "Could not reach the server. Start the backend and reload.", true);
    }
    const groups = (await api("/api/donors/blood-groups").catch(() => ({ groups: [] }))).groups;
    for (const sel of [$("searchGroup"), $("regGroup")])
      sel.innerHTML = groups.map((g) => `<option>${g}</option>`).join("");
  };

  $("discOk").addEventListener("click", () => {
    $("disclosure").hidden = true;
    if (state.patientId)
      api(`/api/patients/${state.patientId}/acknowledge-disclosure`, { method: "POST" }).catch(() => {});
  });

  /* ================= shared: chat, trail, verdict band ================= */
  const addMessage = (who, html, degraded = false) => {
    const el = document.createElement("div");
    el.className = `msg ${who}${degraded ? " degraded" : ""}`;
    el.innerHTML = html;
    $("chatScroll").appendChild(el);
    $("chatScroll").scrollTop = $("chatScroll").scrollHeight;
    return el;
  };

  const verdictChip = (verdict) =>
    `<span class="verdict-chip ${verdict}">${verdict} verdict · rule-verified</span>`;

  const setVerdictBand = (verdict, source) => {
    $("verdictBand").className = `verdict-band ${verdict}`;
    $("verdictBandValue").textContent = `${verdict.toUpperCase()} — from ${source} (deterministic)`;
  };

  const addTrail = (call) => {
    const trail = $("trail");
    const empty = trail.querySelector(".trail-empty");
    if (empty) empty.remove();
    const verdict = call.result.verdict || call.result.overall || call.result.level || "";
    const li = document.createElement("li");
    li.className = `trail-item ${verdict}`;
    li.innerHTML =
      `<div class="t-name">${esc(call.tool_name)}()</div>` +
      `<div class="t-meta">→ ${esc(JSON.stringify(call.result).slice(0, 220))}</div>`;
    trail.prepend(li);
    if (["red", "orange", "yellow", "green"].includes(verdict))
      setVerdictBand(verdict, call.tool_name);
  };

  /* ================= companion chat ================= */
  const sendChat = async (text) => {
    addMessage("patient", esc(text));
    state.history.push({ role: "user", content: text });
    $("sendBtn").disabled = true;
    const thinking = addMessage("companion", "<em>Consulting the rule engine…</em>");
    try {
      const reply = await api("/api/companion/chat", {
        method: "POST",
        body: JSON.stringify({ patient_id: state.patientId, session_id: state.sessionId, messages: state.history }),
      });
      state.history.push({ role: "assistant", content: reply.text });
      let html = esc(reply.text).replace(/\n/g, "<br/>");
      const verdictCall = (reply.tool_calls || []).find((c) => c.result.verdict);
      if (verdictCall) html += `<br/>${verdictChip(verdictCall.result.verdict)}`;
      thinking.innerHTML = html;
      thinking.classList.toggle("degraded", reply.degraded);
      (reply.tool_calls || []).forEach(addTrail);
    } catch {
      thinking.innerHTML = "The Companion is unavailable right now. Please retry, or use the manual tools below.";
      thinking.classList.add("degraded");
    } finally {
      $("sendBtn").disabled = false;
    }
  };

  $("composer").addEventListener("submit", (event) => {
    event.preventDefault();
    const text = $("chatInput").value.trim();
    if (!text || !state.patientId) return;
    $("chatInput").value = "";
    sendChat(text);
  });

  /* ================= voice input (Whisper) ================= */
  let recorder = null;
  $("micBtn").addEventListener("click", async () => {
    if (recorder && recorder.state === "recording") { recorder.stop(); return; }
    if (!navigator.mediaDevices?.getUserMedia) {
      addMessage("companion", "Voice input isn't supported in this browser — please type instead.", true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        $("micBtn").classList.remove("recording");
        const blob = new Blob(chunks, { type: "audio/webm" });
        const note = addMessage("companion", "<em>Transcribing…</em>");
        const form = new FormData();
        form.append("patient_id", state.patientId);
        form.append("language", "bn");
        form.append("audio", blob, "symptoms.webm");
        try {
          const r = await api("/api/companion/voice", { method: "POST", body: form });
          note.remove();
          if (r.ok) { $("chatInput").value = r.transcript; sendChat(r.transcript); $("chatInput").value = ""; }
          else addMessage("companion", esc(r.error), true);
        } catch { note.innerHTML = "Transcription failed — please type your symptoms."; note.classList.add("degraded"); }
      };
      recorder.start();
      $("micBtn").classList.add("recording");
      setTimeout(() => { if (recorder.state === "recording") recorder.stop(); }, 15000);
    } catch {
      addMessage("companion", "Microphone permission was declined — you can type your symptoms instead.", true);
    }
  });

  /* ================= image consent gate ================= */
  const ensureImageConsent = () => new Promise((resolve) => {
    if (state.imageConsent) { resolve(true); return; }
    $("imgConsent").hidden = false;
    $("imgcOk").onclick = async () => {
      $("imgConsent").hidden = true;
      await api(`/api/patients/${state.patientId}/consent`, {
        method: "POST", body: JSON.stringify({ consent_type: "image_ai", granted: true }),
      }).catch(() => {});
      state.imageConsent = true;
      resolve(true);
    };
    $("imgcNo").onclick = () => { $("imgConsent").hidden = true; resolve(false); };
  });

  /* ================= uploads: prescription ================= */
  const wireDropzone = (zoneId, fileId, handler) => {
    $(zoneId).addEventListener("click", () => $(fileId).click());
    $(fileId).addEventListener("change", async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      if (!(await ensureImageConsent())) return;
      handler(file);
    });
  };

  wireDropzone("rxDrop", "rxFile", async (file) => {
    $("rxExtract").innerHTML = "<em>Reading prescription…</em>";
    $("rxResult").innerHTML = "";
    const form = new FormData();
    form.append("patient_id", state.patientId);
    form.append("image", file);
    try {
      const r = await api("/api/prescriptions/extract", { method: "POST", body: form });
      if (!r.ok) { $("rxExtract").innerHTML = esc(r.error); return; }
      const badge = r.demo ? '<span class="demo-badge">demo extraction</span>' : "";
      $("rxExtract").innerHTML =
        `<div class="confirm-card"><h4>Check the extracted medicines ${badge}</h4>` +
        r.medicines.map((m, i) =>
          `<div class="kv"><input type="text" id="rxm${i}" value="${esc(m.name)}" />` +
          `<span class="fine">${esc(m.dose || "")} ${esc(m.frequency || "")}</span></div>`).join("") +
        (r.doctor_notes ? `<p class="fine">Notes on slip: ${esc(r.doctor_notes)}</p>` : "") +
        `<p class="fine">${esc(r.confirm_note)}</p>` +
        `<button class="run" id="rxConfirmBtn">Looks right — explain these medicines</button></div>`;
      $("rxConfirmBtn").onclick = async () => {
        const names = r.medicines.map((_, i) => $(`rxm${i}`).value.trim()).filter(Boolean);
        const conf = await api("/api/prescriptions/confirm", {
          method: "POST",
          body: JSON.stringify({ patient_id: state.patientId, medicine_names: names }),
        });
        conf.indications.forEach((ind) => addTrail({ tool_name: "lookup_drug_indication", result: ind }));
        $("rxResult").innerHTML = conf.indications.map((d) => d.found
          ? `<div class="confirm-card" style="border-left-color: var(--v-green)"><h4>${esc(d.generic_name)}</h4>` +
            `<p class="fine">Commonly used for: ${d.commonly_used_for.map(esc).join(", ")}</p>` +
            `<p class="fine">Cautions: ${d.common_cautions.map(esc).join(" · ")}</p></div>`
          : `<div class="confirm-card" style="border-left-color: var(--v-orange)"><h4>${esc(d.generic_name)}</h4>` +
            `<p class="fine">Not in the vetted reference table — ask a pharmacist or doctor. The AI is not allowed to guess.</p></div>`
        ).join("") + `<p class="fine">Traced in the audit log · id ${esc(conf.conversation_log_id)}</p>`;
      };
    } catch { $("rxExtract").innerHTML = "Upload failed — check the server and retry."; }
  });

  /* ================= uploads: lab report ================= */
  wireDropzone("labDrop", "labFile", async (file) => {
    $("labExtract").innerHTML = "<em>Reading lab report…</em>";
    $("labResult").innerHTML = "";
    const form = new FormData();
    form.append("patient_id", state.patientId);
    form.append("image", file);
    try {
      const r = await api("/api/labs/extract", { method: "POST", body: form });
      if (!r.ok) { $("labExtract").innerHTML = esc(r.error); return; }
      const badge = r.demo ? '<span class="demo-badge">demo extraction</span>' : "";
      const codes = Object.keys(r.values);
      $("labExtract").innerHTML =
        `<div class="confirm-card"><h4>Verify the extracted values ${badge}</h4>` +
        codes.map((c) =>
          `<div class="kv"><label style="margin:0">${esc(c)}</label>` +
          `<input type="number" step="0.1" id="labv_${esc(c)}" value="${r.values[c]}" /></div>`).join("") +
        `<p class="fine">${esc(r.confirm_note)}</p>` +
        `<button class="run" id="labConfirmBtn">Values are correct — check urgency</button></div>`;
      $("labConfirmBtn").onclick = async () => {
        const values = {};
        codes.forEach((c) => { const v = $(`labv_${c}`).value; if (v !== "") values[c] = Number(v); });
        const conf = await api("/api/labs/confirm", {
          method: "POST", body: JSON.stringify({ patient_id: state.patientId, values }),
        });
        addTrail({ tool_name: "calculate_lab_urgency", result: conf });
        const rows = conf.findings.map((f) =>
          `<li><strong>${esc(f.test_code)}</strong>: ${f.value} ${esc(f.unit)} — ${esc(f.urgency)} (range ${f.reference_range[0]}–${f.reference_range[1]})</li>`).join("");
        $("labResult").innerHTML =
          `<strong>Overall: ${esc(conf.overall)}</strong><ul>${rows}</ul>` +
          `<p class="fine">Classified by the deterministic reference-range engine · audit id ${esc(conf.conversation_log_id)}</p>`;
      };
    } catch { $("labExtract").innerHTML = "Upload failed — check the server and retry."; }
  });

  /* ================= donors ================= */
  $("donorSearchBtn").addEventListener("click", async () => {
    const out = $("donorResults");
    out.innerHTML = "<em>Searching…</em>";
    try {
      const r = await api("/api/donors/search", {
        method: "POST",
        body: JSON.stringify({ blood_group: $("searchGroup").value, area: $("searchArea").value.trim() }),
      });
      if (!r.ok) { out.innerHTML = esc(r.error); return; }
      out.innerHTML =
        `<p class="fine">Compatible donor groups: ${r.compatible_groups.join(", ")}</p>` +
        (r.matches.length
          ? r.matches.map((m) =>
              `<div class="donor-card"><span class="bg">${esc(m.blood_group)}</span>` +
              `<div class="meta">${esc(m.display_name)}<span>${esc(m.area)} · contact ${esc(m.contact_masked)}</span></div>` +
              `<span class="dist">~${m.distance_km} km</span></div>`).join("")
          : "<p>No compatible donors within range yet — try a wider area or register donors.</p>") +
        `<p class="fine">${esc(r.privacy_note)}</p>`;
    } catch { out.innerHTML = "Search failed — check the server and retry."; }
  });

  $("donorRegBtn").addEventListener("click", async () => {
    const out = $("regResult");
    out.innerHTML = "<em>Registering…</em>";
    try {
      const r = await api("/api/donors/register", {
        method: "POST",
        body: JSON.stringify({
          display_name: $("regName").value, blood_group: $("regGroup").value,
          area: $("regArea").value, phone: $("regPhone").value,
        }),
      });
      out.innerHTML = r.ok
        ? `✓ Registered as a donor in ${esc(r.area_resolved)}. Thank you — you may save a life.`
        : esc(r.error);
    } catch { out.innerHTML = "Registration failed — check the server and retry."; }
  });

  /* ================= telemedicine ================= */
  $("startCallBtn").addEventListener("click", async () => {
    const info = $("telemedInfo");
    info.innerHTML = "<em>Creating room…</em>";
    try {
      const r = await api("/api/telemedicine/session", {
        method: "POST",
        body: JSON.stringify({ patient_id: state.patientId,
                               record_sharing_consented: $("recordConsent").checked }),
      });
      info.innerHTML =
        `<div class="copyline"><span>${esc(r.url)}</span>` +
        `<button class="run secondary" id="copyLink" style="padding:6px 12px">Copy</button></div>` +
        `<p class="fine">Record sharing: ${r.record_sharing_consented ? "consented" : "not shared"} · share this link with your doctor.</p>`;
      $("copyLink").onclick = () => navigator.clipboard?.writeText(r.url);
      $("videoFrame").innerHTML =
        `<iframe src="${esc(r.url)}#config.prejoinConfig.enabled=true" allow="camera; microphone; fullscreen; display-capture" title="Telemedicine video call"></iframe>`;
    } catch { info.innerHTML = "Could not create a session — check the server and retry."; }
  });

  /* ================= doctor view ================= */
  $("summaryBtn").addEventListener("click", async () => {
    $("summaryOut").textContent = "Generating…";
    try {
      const r = await api(`/api/patients/${state.patientId}/doctor-summary`);
      $("summaryOut").textContent = r.summary + `\n\n(composed by: ${r.provider_used} — from recorded events only)`;
    } catch { $("summaryOut").textContent = "Could not generate — check the server."; }
  });

  $("nudgeBtn").addEventListener("click", async () => {
    $("nudgeOut").innerHTML = "<em>Generating…</em>";
    try {
      const r = await api(`/api/patients/${state.patientId}/nudges`);
      $("nudgeOut").innerHTML = `<ul>${r.nudges.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>`;
    } catch { $("nudgeOut").innerHTML = "Could not generate — check the server."; }
  });

  $("auditBtn").addEventListener("click", async () => {
    const list = $("auditList");
    list.innerHTML = "<li class='trail-empty'>Loading…</li>";
    try {
      const r = await api(`/api/patients/${state.patientId}/audit`);
      list.innerHTML = r.logs.length ? "" : "<li class='trail-empty'>No AI exchanges logged yet.</li>";
      r.logs.forEach((log) => {
        const li = document.createElement("li");
        li.className = "trail-item";
        li.innerHTML =
          `<div class="t-name">${esc(log.created_at)} · ${esc(log.provider_used)} · PII scrub: ${log.pii_scrub_passed ? "passed" : "FAILED"}</div>` +
          `<div class="t-meta">${log.tool_calls.map((c) => `${esc(c.tool_name)} → ${esc(JSON.stringify(c.result).slice(0, 120))}`).join("<br/>") || "conversation only (no tools called)"}</div>`;
        list.appendChild(li);
      });
    } catch { list.innerHTML = "<li class='trail-empty'>Could not load the audit trail.</li>"; }
  });

  /* ================= tabs + manual tools (unchanged behavior) ================= */
  document.querySelectorAll(".tab").forEach((tab) =>
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
      document.querySelectorAll(".tabpane").forEach((p) => p.classList.remove("active"));
      tab.classList.add("active");
      $(`pane-${tab.dataset.tab}`).classList.add("active");
    })
  );

  const num = (id) => { const v = $(id).value; return v === "" ? null : Number(v); };

  const runners = {
    triage: async () => {
      const symptoms = $("triageSymptoms").value.split(",").map((s) => s.trim()).filter(Boolean);
      const r = await api("/api/triage/manual", {
        method: "POST",
        body: JSON.stringify({ symptoms, age: num("triageAge") ?? 30, duration_hours: num("triageDuration") ?? 0 }),
      });
      setVerdictBand(r.verdict, "calculate_triage");
      addTrail({ tool_name: "calculate_triage", result: r });
      return `${verdictChip(r.verdict)}<ul>${r.explanation_facts.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>`;
    },
    labs: async () => {
      const values = {};
      for (const [id, code] of [["labGlucose", "glucose_fasting"], ["labHb", "hemoglobin"], ["labK", "potassium"], ["labCr", "creatinine"]]) {
        const v = num(id); if (v !== null) values[code] = v;
      }
      const r = await api("/api/labs/manual", { method: "POST", body: JSON.stringify({ values }) });
      addTrail({ tool_name: "calculate_lab_urgency", result: r });
      const rows = r.findings.map((f) =>
        `<li><strong>${esc(f.test_code)}</strong>: ${f.value} ${esc(f.unit)} — ${esc(f.urgency)} (range ${f.reference_range[0]}–${f.reference_range[1]})</li>`).join("");
      return `<strong>Overall: ${esc(r.overall)}</strong><ul>${rows || "<li>Enter at least one value.</li>"}</ul>`;
    },
    vitals: async () => {
      const r = await api("/api/collapse-risk/manual", {
        method: "POST",
        body: JSON.stringify({ spo2: num("vSpo2"), heart_rate: num("vHr"), systolic_bp: num("vBp"), temperature_c: num("vTemp") }),
      });
      addTrail({ tool_name: "calculate_collapse_risk", result: r });
      const parts = [`<strong>Risk: ${esc(r.level)} (score ${r.score})</strong>`];
      if (r.contributing_factors.length) parts.push(`<ul>${r.contributing_factors.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>`);
      if (r.clarifying_questions.length) parts.push(`<p><em>Worth checking:</em></p><ul>${r.clarifying_questions.map((q) => `<li>${esc(q)}</li>`).join("")}</ul>`);
      return parts.join("");
    },
    drug: async () => {
      const r = await api(`/api/drugs/${encodeURIComponent($("drugName").value.trim())}`);
      addTrail({ tool_name: "lookup_drug_indication", result: r });
      if (!r.found) return `<strong>${esc(r.generic_name)}</strong> is not in the vetted reference table — ask a pharmacist or doctor.`;
      return `<strong>${esc(r.generic_name)}</strong>` +
        `<p>Commonly used for:</p><ul>${r.commonly_used_for.map((u) => `<li>${esc(u)}</li>`).join("")}</ul>` +
        `<p>Cautions:</p><ul>${r.common_cautions.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>`;
    },
  };

  document.querySelectorAll(".run[data-run]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const kind = btn.dataset.run;
      const target = $(`result-${kind}`);
      target.innerHTML = "<em>Running…</em>";
      try { target.innerHTML = await runners[kind](); }
      catch { target.innerHTML = "Could not reach the rule engine. Check the server and retry."; }
    })
  );

  boot();
})();
