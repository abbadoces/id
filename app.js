/* ABBA DOCES — Diário Financeiro
   Dados locais, salvamento automático e edição de qualquer data. */
"use strict";

const STORAGE_KEY = "abba-doces-daily-v1";
const $ = (id) => document.getElementById(id);
const brl = (value) => (Number(value) || 0).toLocaleString("pt-BR", {
  style: "currency", currency: "BRL"
});
const pad = (value) => String(value).padStart(2, "0");
const dateKey = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const parseKey = (key) => {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
};
const prettyDate = (date) => date.toLocaleDateString("pt-BR", {
  weekday: "long", day: "2-digit", month: "long", year: "numeric"
});
const isDateKey = (key) => /^\d{4}-\d{2}-\d{2}$/.test(key) &&
  dateKey(parseKey(key)) === key;

let data = loadData();
let todayKey = dateKey(new Date());
let activeDate = todayKey;
let calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let selectedDate = todayKey;
let midnightTimer = null;
let toastTimer = null;

function emptyRecord() {
  return { quantity: "", revenue: "", cost: "", notes: "" };
}

function normalizeRecord(record) {
  const source = record && typeof record === "object" ? record : {};
  return {
    quantity: cleanNumeric(source.quantity, true),
    revenue: cleanNumeric(source.revenue, false),
    cost: cleanNumeric(source.cost, false),
    notes: String(source.notes ?? "").slice(0, 5000)
  };
}

function cleanNumeric(value, integer) {
  if (value === "" || value === null || value === undefined) return "";
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return "";
  return String(integer ? Math.floor(number) : Math.round(number * 100) / 100);
}

function loadData() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    const records = parsed && parsed.records && typeof parsed.records === "object"
      ? parsed.records : parsed;
    if (!records || typeof records !== "object" || Array.isArray(records)) return {};
    const cleaned = {};
    for (const [key, value] of Object.entries(records)) {
      if (isDateKey(key)) cleaned[key] = normalizeRecord(value);
    }
    return cleaned;
  } catch (error) {
    console.error("Não foi possível carregar os dados:", error);
    return {};
  }
}

function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch (error) {
    console.error("Não foi possível salvar os dados:", error);
    toast("Não foi possível salvar. Verifique o espaço do navegador.");
    return false;
  }
}

function getRecord(key) {
  return data[key] ? normalizeRecord(data[key]) : emptyRecord();
}

function values(record) {
  const quantity = Math.max(0, Number(record.quantity) || 0);
  const revenue = Math.max(0, Number(record.revenue) || 0);
  const cost = Math.max(0, Number(record.cost) || 0);
  const profit = revenue - cost;
  return {
    quantity, revenue, cost, profit,
    unitPrice: quantity ? revenue / quantity : 0,
    unitCost: quantity ? cost / quantity : 0,
    unitProfit: quantity ? profit / quantity : 0,
    margin: revenue ? profit / revenue * 100 : 0
  };
}

function hasContent(record) {
  return Boolean(
    String(record.quantity).trim() ||
    String(record.revenue).trim() ||
    String(record.cost).trim() ||
    String(record.notes).trim()
  );
}

function setRecord(key, record) {
  const normalized = normalizeRecord(record);
  if (!hasContent(normalized)) delete data[key];
  else data[key] = normalized;
  return saveData();
}

function renderMetrics(record) {
  const v = values(record);
  $("revenueCard").textContent = brl(v.revenue);
  $("profitCard").textContent = brl(v.profit);
  $("quantityCard").textContent = v.quantity.toLocaleString("pt-BR");
  $("unitPriceCard").textContent = brl(v.unitPrice);
  $("unitCost").textContent = brl(v.unitCost);
  $("unitProfit").textContent = brl(v.unitProfit);
  $("profitDetail").textContent = brl(v.profit);
  $("margin").textContent = `${v.margin.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}

function renderHome() {
  const record = getRecord(activeDate);
  $("todayLabel").textContent = prettyDate(parseKey(activeDate));
  $("quantity").value = record.quantity;
  $("revenue").value = record.revenue;
  $("cost").value = record.cost;
  $("notes").value = record.notes;
  renderMetrics(record);

  const isToday = activeDate === todayKey;
  $("dateMode").textContent = isToday ? "DIA ATUAL" : "EDITANDO DIA ANTERIOR";
  $("dateMode").classList.toggle("editing-old", !isToday);
  $("returnTodayBtn").hidden = isToday;
  $("liveDot").hidden = !isToday;
  $("saveStatus").textContent = "Salvo automaticamente";
}

function readFormRecord() {
  return {
    quantity: $("quantity").value,
    revenue: $("revenue").value,
    cost: $("cost").value,
    notes: $("notes").value
  };
}

function updateCurrentRecord() {
  const record = readFormRecord();
  const normalized = normalizeRecord(record);
  setRecord(activeDate, normalized);
  renderMetrics(normalized);
  $("saveStatus").textContent = "Salvo automaticamente";
  renderCalendar();
  renderReport();
}

["quantity", "revenue", "cost", "notes"].forEach((id) => {
  $(id).addEventListener("input", () => {
    $("saveStatus").textContent = "Salvando...";
    updateCurrentRecord();
  });
});

function switchPage(page) {
  document.querySelectorAll(".page").forEach((element) => {
    element.classList.toggle("active", element.id === `page-${page}`);
  });
  document.querySelectorAll(".nav-item").forEach((button) => {
    button.classList.toggle("active", button.dataset.page === page);
  });
  if (page === "calendar") renderCalendar();
  if (page === "reports") renderReport();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

document.querySelectorAll(".nav-item").forEach((button) => {
  button.addEventListener("click", () => switchPage(button.dataset.page));
});

function renderCalendar() {
  $("monthTitle").textContent = calendarMonth.toLocaleDateString("pt-BR", {
    month: "long", year: "numeric"
  });
  const year = calendarMonth.getFullYear();
  const month = calendarMonth.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];

  for (let index = 0; index < firstDay; index++) cells.push('<div aria-hidden="true"></div>');

  for (let day = 1; day <= daysInMonth; day++) {
    const key = `${year}-${pad(month + 1)}-${pad(day)}`;
    const hasRecord = Boolean(data[key]);
    const isToday = key === todayKey;
    const isSelected = key === selectedDate;
    cells.push(`
      <button type="button"
        class="calendar-day ${hasRecord ? "has-record" : ""} ${isToday ? "today" : ""} ${isSelected ? "selected" : ""}"
        data-date="${key}" aria-label="${day} ${calendarMonth.toLocaleDateString("pt-BR", { month: "long" })}${hasRecord ? ", com registro" : ""}"
        aria-pressed="${isSelected}">
        <span>${day}</span>${hasRecord ? '<i aria-hidden="true"></i>' : ""}
      </button>
    `);
  }

  $("calendarDays").innerHTML = cells.join("");
  $("calendarDays").querySelectorAll("[data-date]").forEach((button) => {
    button.addEventListener("click", () => {
      selectedDate = button.dataset.date;
      renderCalendar();
      renderSelectedDay();
    });
  });
  renderSelectedDay();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function renderSelectedDay() {
  $("selectedDateTitle").textContent = parseKey(selectedDate).toLocaleDateString("pt-BR", {
    weekday: "long", day: "2-digit", month: "long", year: "numeric"
  });
  const record = getRecord(selectedDate);
  const v = values(record);
  const exists = Boolean(data[selectedDate]);

  if (!exists) {
    $("selectedDayContent").innerHTML = `
      <div class="empty-state">Nenhum resumo registrado nesta data.</div>
      <button type="button" class="action-button secondary" id="editSelected">Adicionar informações neste dia</button>`;
  } else {
    $("selectedDayContent").innerHTML = `
      <div class="day-summary">
        <div><span>Faturamento</span><strong>${brl(v.revenue)}</strong></div>
        <div><span>Lucro</span><strong>${brl(v.profit)}</strong></div>
        <div><span>Unidades vendidas</span><strong>${v.quantity.toLocaleString("pt-BR")}</strong></div>
        <div><span>Custo total</span><strong>${brl(v.cost)}</strong></div>
      </div>
      ${record.notes ? `<p class="helper notes-preview"><b>Observações:</b> ${escapeHtml(record.notes).replace(/\n/g, "<br>")}</p>` : ""}
      <button type="button" class="action-button secondary" id="editSelected">Editar este dia</button>`;
  }

  $("editSelected").addEventListener("click", () => {
    activeDate = selectedDate;
    renderHome();
    switchPage("home");
  });
}

$("prevMonth").addEventListener("click", () => {
  calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1);
  renderCalendar();
});
$("nextMonth").addEventListener("click", () => {
  calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1);
  renderCalendar();
});
$("returnTodayBtn").addEventListener("click", () => {
  activeDate = todayKey;
  selectedDate = todayKey;
  renderHome();
  switchPage("home");
});

function renderReport() {
  const month = $("reportMonth").value || todayKey.slice(0, 7);
  const entries = Object.entries(data)
    .filter(([key]) => key.startsWith(`${month}-`))
    .sort(([a], [b]) => a.localeCompare(b));

  let revenue = 0, cost = 0, quantity = 0;
  for (const [, record] of entries) {
    const v = values(record);
    revenue += v.revenue;
    cost += v.cost;
    quantity += v.quantity;
  }

  const profit = revenue - cost;
  $("monthRevenue").textContent = brl(revenue);
  $("monthProfit").textContent = brl(profit);
  $("monthCost").textContent = brl(cost);
  $("monthQuantity").textContent = quantity.toLocaleString("pt-BR");
  $("monthDays").textContent = entries.length.toLocaleString("pt-BR");
  $("monthUnitPrice").textContent = brl(quantity ? revenue / quantity : 0);
  $("monthAverage").textContent = brl(entries.length ? profit / entries.length : 0);

  const [year, monthNumber] = month.split("-").map(Number);
  const daysInMonth = new Date(year, monthNumber, 0).getDate();
  const maxRevenue = Math.max(1, ...entries.map(([, record]) => values(record).revenue));
  $("monthBars").innerHTML = entries.length ? `
    <div class="bars">
      ${Array.from({ length: daysInMonth }, (_, index) => {
        const key = `${month}-${pad(index + 1)}`;
        const amount = values(getRecord(key)).revenue;
        const height = amount ? Math.max(3, amount / maxRevenue * 100) : 0;
        return `<div class="bar-wrap" title="Dia ${index + 1}: ${brl(amount)}">
          <div class="bar" style="height:${height}%"></div><small>${index + 1}</small>
        </div>`;
      }).join("")}
    </div>` : '<div class="bars-empty">Seus registros aparecerão aqui.</div>';
}

$("reportMonth").value = todayKey.slice(0, 7);
$("reportMonth").addEventListener("change", renderReport);

function toast(message) {
  const element = $("toast");
  element.textContent = message;
  element.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove("show"), 2600);
}

function exportBackup() {
  const backup = {
    app: "ABBA DOCES",
    version: 2,
    exportedAt: new Date().toISOString(),
    records: data
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `abba-doces-backup-${dateKey(new Date())}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Backup exportado com sucesso.");
}

$("exportBtn").addEventListener("click", exportBackup);
$("backupBtn").addEventListener("click", exportBackup);

$("importFile").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const records = parsed?.records ?? parsed;
    if (!records || typeof records !== "object" || Array.isArray(records)) throw new Error("Formato inválido");
    const imported = {};
    for (const [key, value] of Object.entries(records)) {
      if (isDateKey(key)) imported[key] = normalizeRecord(value);
    }
    if (!Object.keys(imported).length) throw new Error("Nenhum registro válido");
    if (!confirm("Importar este backup? Os registros atuais com as mesmas datas serão substituídos.")) return;
    data = { ...data, ...imported };
    if (!saveData()) return;
    renderHome();
    renderCalendar();
    renderReport();
    toast(`${Object.keys(imported).length} dia(s) importado(s).`);
  } catch (error) {
    alert("Não foi possível importar. Selecione um backup JSON válido do ABBA Doces.");
  } finally {
    event.target.value = "";
  }
});

function checkDay() {
  const newToday = dateKey(new Date());
  if (newToday !== todayKey) {
    const wasShowingToday = activeDate === todayKey;
    todayKey = newToday;
    if (wasShowingToday) activeDate = todayKey;
    if (selectedDate === dateKey(parseKey(selectedDate)) && selectedDate === dateKey(new Date(Date.now() - 86400000))) {
      selectedDate = todayKey;
    }
    $("reportMonth").value = todayKey.slice(0, 7);
    renderHome();
    renderCalendar();
    renderReport();
    if (wasShowingToday) toast("Um novo dia começou. O histórico anterior foi preservado.");
  }
  scheduleMidnight();
}

function scheduleMidnight() {
  clearTimeout(midnightTimer);
  const now = new Date();
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  midnightTimer = setTimeout(checkDay, Math.max(1000, nextMidnight - now));
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) checkDay();
});
window.addEventListener("focus", checkDay);
window.addEventListener("pageshow", checkDay);

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.warn("Service worker não pôde ser iniciado:", error);
    });
  });
}

renderHome();
renderCalendar();
renderReport();
scheduleMidnight();
