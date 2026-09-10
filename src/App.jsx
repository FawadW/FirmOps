import React, { useState, useMemo, useEffect, useCallback } from "react";

// ---------- Design tokens ----------
// Ink navy #14213D, slate #46516B, brass #B08D57, forest #1F4D3D,
// paper #EDEDE7, paper-dark #E2E0D8, danger #7A2E2E

const fmtMoney = (n) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const fmtDate = (d) =>
  new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

const uid = () => Math.random().toString(36).slice(2, 9);

// ---------- Seed data ----------
const seedClients = [
  {
    id: "c1",
    name: "Harrow Bros. Holdings",
    number: "AC-1042",
    billingGuidelines: {
      rateCap: 550,
      blockBillingProhibited: true,
      minNarrativeWords: 4,
      costItemCap: 500,
      approvalThreshold: 10000,
    },
    matters: [
      {
        id: "m1",
        number: "1042-001",
        title: "Asset Purchase — Meridian Tooling",
        rate: 485,
        billingMethod: "Hourly",
        trustBalance: 25000,
        trustTx: [
          { id: uid(), date: "2026-06-02", type: "deposit", amount: 25000, memo: "Initial retainer" },
        ],
        time: [
          { id: uid(), date: "2026-06-10", biller: "F. Wahabzada", hours: 3.2, desc: "Draft APA schedules", billed: false },
          { id: uid(), date: "2026-06-14", biller: "S. Reyes", hours: 1.5, desc: "Call w/ opposing counsel", billed: false },
        ],
        costs: [
          { id: uid(), date: "2026-06-11", category: "Filing fee", desc: "State UCC filing", amount: 125, billable: true, billed: false },
        ],
      },
      {
        id: "m2",
        number: "1042-002",
        title: "Employment Advisory — RIF Planning",
        rate: 450,
        billingMethod: "Hourly",
        trustBalance: 4000,
        trustTx: [{ id: uid(), date: "2026-05-20", type: "deposit", amount: 4000, memo: "Retainer" }],
        time: [{ id: uid(), date: "2026-06-22", biller: "J. Patel", hours: 1.0, desc: "RIF selection criteria review", billed: false }],
        costs: [],
      },
    ],
  },
  {
    id: "c2",
    name: "Coastal Regional Medical Group",
    number: "AC-1077",
    billingGuidelines: {
      rateCap: 400,
      blockBillingProhibited: false,
      minNarrativeWords: 3,
      costItemCap: 250,
      approvalThreshold: 5000,
    },
    matters: [
      {
        id: "m3",
        number: "1077-001",
        title: "Regulatory Compliance Review",
        rate: 395,
        billingMethod: "Flat Fee",
        trustBalance: 1200,
        trustTx: [
          { id: uid(), date: "2026-06-01", type: "deposit", amount: 5000, memo: "Retainer" },
          { id: uid(), date: "2026-06-18", type: "disbursement", amount: 3800, memo: "Invoice INV-0031 applied" },
        ],
        time: [{ id: uid(), date: "2026-07-01", biller: "J. Patel", hours: 2.0, desc: "HIPAA policy review", billed: false }],
        costs: [{ id: uid(), date: "2026-07-02", category: "Courier", desc: "Overnight delivery to regulator", amount: 48, billable: true, billed: false }],
      },
    ],
  },
];

const COST_CATEGORIES = ["Filing fee", "Courier", "Travel", "Expert/vendor", "Court reporter", "Printing", "Other"];
const TIMEKEEPERS = ["F. Wahabzada", "S. Reyes", "J. Patel"];
const BILLING_METHODS = ["Hourly", "Flat Fee", "Contingency", "Blended Rate"];
const PAGE_KEYS = ["dashboard", "reporting", "entry", "clients", "trust", "subledger", "gl", "billing"];

// ---------- Date helpers (for the Dashboard day view + calendar) ----------
const isoDate = (d) => {
  const r = new Date(d);
  r.setMinutes(r.getMinutes() - r.getTimezoneOffset());
  return r.toISOString().slice(0, 10);
};
const addDays = (d, n) => { const r = new Date(d); r.setDate(r.getDate() + n); return r; };
const startOfWeek = (d) => { const r = new Date(d); const day = (r.getDay() + 6) % 7; r.setDate(r.getDate() - day); r.setHours(0, 0, 0, 0); return r; };
const fmtWeekday = (d) => d.toLocaleDateString("en-US", { weekday: "long" });
const fmtDayLabel = (d) => d.toLocaleDateString("en-US", { weekday: "short" });
const fmtMonDay = (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });

const EVENT_TYPES = [
  { key: "meeting", label: "Meetings", dot: "#5B8DD9" },
  { key: "due", label: "Due Dates", dot: "#9A9284" },
  { key: "myPto", label: "My PTO", dot: "#4FA187" },
  { key: "teamPto", label: "Team PTO", dot: "#9B7FC7" },
  { key: "holiday", label: "Holiday", dot: "#D9A24F" },
  { key: "note", label: "Note", dot: "#5BC0D9" },
];
const eventStyle = (type) => {
  const map = {
    meeting: { bg: "#E4ECFA", text: "#28477A" },
    due: { bg: "#EDEAE0", text: "#5B5546" },
    myPto: { bg: "#E3F0EA", text: "#1F4D3D" },
    teamPto: { bg: "#F0E7F8", text: "#523B72" },
    holiday: { bg: "#F8EEDC", text: "#7A5722" },
    note: { bg: "#E2F1F5", text: "#1D5A72" },
  };
  return map[type] || map.note;
};

const seedInvoices = [
  { id: "inv1", number: "INV-0031", clientId: "c2", matterId: "m3", amount: 3800, timeAmount: 3800, costAmount: 0, status: "paid", date: "2026-06-15", history: [] },
];

// Chart of accounts. normal: "debit" accounts increase with a debit (Assets),
// "credit" accounts increase with a credit (Liabilities, Revenue).
const ACCOUNTS = [
  { code: "1000", name: "Operating Cash", type: "Asset", normal: "debit" },
  { code: "1010", name: "Trust Cash", type: "Asset", normal: "debit" },
  { code: "1200", name: "Accounts Receivable", type: "Asset", normal: "debit" },
  { code: "2000", name: "Trust Liability", type: "Liability", normal: "credit" },
  { code: "4000", name: "Fee Revenue", type: "Revenue", normal: "credit" },
  { code: "4010", name: "Cost Recovery Revenue", type: "Revenue", normal: "credit" },
];

// Seed journal — mirrors the seed trust and invoice activity above so the
// General Ledger and Sub Ledger reconcile to it from the first load.
const seedGL = [
  {
    id: "gl1", date: "2026-05-20", source: "Trust", ref: "1042-002", clientId: "c1", matterId: "m2",
    memo: "Retainer deposit — RIF Planning",
    lines: [{ account: "1010", debit: 4000, credit: 0 }, { account: "2000", debit: 0, credit: 4000 }],
  },
  {
    id: "gl2", date: "2026-06-01", source: "Trust", ref: "1077-001", clientId: "c2", matterId: "m3",
    memo: "Retainer deposit — Regulatory Compliance Review",
    lines: [{ account: "1010", debit: 5000, credit: 0 }, { account: "2000", debit: 0, credit: 5000 }],
  },
  {
    id: "gl3", date: "2026-06-02", source: "Trust", ref: "1042-001", clientId: "c1", matterId: "m1",
    memo: "Initial retainer — Asset Purchase",
    lines: [{ account: "1010", debit: 25000, credit: 0 }, { account: "2000", debit: 0, credit: 25000 }],
  },
  {
    id: "gl4", date: "2026-06-15", source: "Billing", ref: "INV-0031", clientId: "c2", matterId: "m3",
    memo: "Invoice generated — Regulatory Compliance Review",
    lines: [{ account: "1200", debit: 3800, credit: 0 }, { account: "4000", debit: 0, credit: 3800 }],
  },
  {
    id: "gl5", date: "2026-06-18", source: "Trust", ref: "1077-001", clientId: "c2", matterId: "m3",
    memo: "Trust applied to INV-0031",
    lines: [{ account: "2000", debit: 3800, credit: 0 }, { account: "1010", debit: 0, credit: 3800 }],
  },
  {
    id: "gl6", date: "2026-06-18", source: "Billing", ref: "INV-0031", clientId: "c2", matterId: "m3",
    memo: "INV-0031 paid via trust",
    lines: [{ account: "1000", debit: 3800, credit: 0 }, { account: "1200", debit: 0, credit: 3800 }],
  },
];

// ---------- Small UI atoms ----------
// ---------- Sidebar nav icons (inline SVG, no dependency) ----------
function NavIcon({ name, className = "w-5 h-5" }) {
  const common = { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round", strokeLinejoin: "round" };
  switch (name) {
    case "dashboard":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="7" height="9" rx="1" /><rect x="14" y="3" width="7" height="5" rx="1" />
          <rect x="14" y="12" width="7" height="9" rx="1" /><rect x="3" y="16" width="7" height="5" rx="1" />
        </svg>
      );
    case "reporting":
      return (
        <svg {...common}>
          <path d="M4 20V10" /><path d="M11 20V4" /><path d="M18 20v-7" />
        </svg>
      );
    case "entry":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" />
        </svg>
      );
    case "clients":
      return (
        <svg {...common}>
          <rect x="3" y="7" width="18" height="13" rx="1.5" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
        </svg>
      );
    case "trust":
      return (
        <svg {...common}>
          <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />
        </svg>
      );
    case "subledger":
      return (
        <svg {...common}>
          <path d="M5 3h11l3 3v15H5z" /><path d="M16 3v3h3" /><path d="M9 11h6" /><path d="M9 15h6" />
        </svg>
      );
    case "gl":
      return (
        <svg {...common}>
          <path d="M4 5a2 2 0 0 1 2-2h13v18H6a2 2 0 0 1-2-2z" /><path d="M19 17H6a2 2 0 0 0 0 4" />
        </svg>
      );
    case "billing":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" /><path d="M9 15s.75 1.5 3 1.5 3-1 3-2.25S13.5 12 12 12s-3-.75-3-2.25S10.5 8.5 12 8.5s3 1.5 3 1.5" />
          <path d="M12 6.5v1" /><path d="M12 16.5v1" />
        </svg>
      );
    default:
      return null;
  }
}

function Stamp({ children, tone = "forest" }) {
  const tones = {
    forest: "border-[#1F4D3D] text-[#1F4D3D]",
    danger: "border-[#7A2E2E] text-[#7A2E2E]",
    brass: "border-[#B08D57] text-[#B08D57]",
  };
  return (
    <span
      className={`inline-block px-2 py-0.5 border-2 rounded-sm text-[10px] tracking-widest uppercase font-semibold ${tones[tone]}`}
      style={{ transform: "rotate(-1deg)", fontFamily: "'IBM Plex Mono', monospace" }}
    >
      {children}
    </span>
  );
}

function Card({ children, className = "" }) {
  return (
    <div className={`bg-white border border-[#E2E0D8] rounded-sm ${className}`}>{children}</div>
  );
}

function SectionLabel({ children }) {
  return (
    <div className="text-[11px] tracking-[0.15em] uppercase text-[#8A8477] font-semibold mb-2">
      {children}
    </div>
  );
}

function GLReview({ lines, onConfirm, onCancel, confirmLabel = "Post" }) {
  const accountName = (code) => ACCOUNTS.find((a) => a.code === code)?.name || code;
  return (
    <div className="border border-[#B08D57] rounded-sm p-3 bg-[#FBF8F1] mt-3">
      <div className="text-[11px] tracking-[0.1em] uppercase text-[#8A8477] font-semibold mb-2">
        Chart of accounts review
      </div>
      <table>
        <thead><tr><th>Account</th><th>Debit</th><th>Credit</th></tr></thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i}>
              <td className="mono">{l.account} · {accountName(l.account)}</td>
              <td className="mono">{l.debit ? fmtMoney(l.debit) : ""}</td>
              <td className="mono">{l.credit ? fmtMoney(l.credit) : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex gap-2 mt-3">
        <button
          type="button"
          onClick={onConfirm}
          className="flex-1 bg-[#1F4D3D] text-white text-sm font-semibold py-2 rounded-sm hover:bg-[#173B2F]"
        >
          {confirmLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="text-sm px-3 py-2 text-[#8A8477] hover:text-[#5B5546]"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

function EntryReview({ label, rows, onConfirm, onCancel, confirmLabel = "Post" }) {
  return (
    <div className="border border-[#14213D] rounded-sm p-3 bg-[#F7F6F2] mt-3">
      <div className="text-[11px] tracking-[0.1em] uppercase text-[#8A8477] font-semibold mb-2">{label}</div>
      {rows.map(([k, v], i) => (
        <div key={i} className="flex justify-between text-sm mb-1">
          <span className="text-[#5B5546]">{k}</span>
          <span className="mono">{v}</span>
        </div>
      ))}
      <div className="text-[11px] text-[#8A8477] mt-2 mb-3">No General Ledger postings — held as unbilled WIP until invoiced.</div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onConfirm}
          className="flex-1 bg-[#14213D] text-white text-sm font-semibold py-2 rounded-sm hover:bg-[#1F2E4D]"
        >
          {confirmLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="text-sm px-3 py-2 text-[#8A8477] hover:text-[#5B5546]"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

// ---------- Skills library (canned quick-actions, styled after the reference app) ----------
const BILLING_SKILL_GROUPS = [
  {
    id: "generate",
    label: "Generate Invoices",
    skills: [
      { id: "bg1", label: "Generate invoice for a matter", prompt: "generate invoice for " },
      { id: "bg2", label: "Generate invoice for a client", prompt: "generate invoice for client " },
    ],
  },
  {
    id: "search",
    label: "Search Invoices",
    skills: [
      { id: "bs1", label: "Find unpaid invoices", prompt: "unpaid invoices" },
      { id: "bs2", label: "Search invoices by client", prompt: "invoices for " },
      { id: "bs3", label: "Find invoices over an amount", prompt: "invoices over 1000" },
      { id: "bs8", label: "Show draft invoices", prompt: "draft invoices" },
    ],
  },
  {
    id: "edit",
    label: "Edit & Payments",
    skills: [
      { id: "bs4", label: "Mark an invoice paid", prompt: "mark INV-0031 paid" },
      { id: "bs5", label: "Adjust an invoice amount", prompt: "set amount to  on INV-" },
      { id: "bs6", label: "Add a note to an invoice", prompt: "note on INV-: " },
    ],
  },
  {
    id: "compliance",
    label: "Compliance",
    skills: [
      { id: "bs7", label: "Check billing guideline compliance", prompt: "INV-" },
    ],
  },
];

const TIME_COST_SKILL_GROUPS = [
  {
    id: "time",
    label: "Time",
    skills: [
      { id: "ts1", label: "Client call (0.5 hr)", tab: "time", hours: 0.5, desc: "Client call" },
      { id: "ts2", label: "Draft correspondence (0.3 hr)", tab: "time", hours: 0.3, desc: "Draft correspondence" },
      { id: "ts3", label: "Document review (1.5 hr)", tab: "time", hours: 1.5, desc: "Document review" },
      { id: "ts4", label: "Court appearance (2 hr)", tab: "time", hours: 2, desc: "Court appearance" },
    ],
  },
  {
    id: "cost",
    label: "Costs",
    skills: [
      { id: "ts5", label: "Filing fee", tab: "cost", category: "Filing fee", amount: 125, desc: "Court filing fee" },
      { id: "ts6", label: "Courier / overnight delivery", tab: "cost", category: "Courier", amount: 45, desc: "Overnight delivery" },
      { id: "ts7", label: "Travel expense", tab: "cost", category: "Travel", amount: 200, desc: "Travel to client site" },
      { id: "ts8", label: "Expert / vendor fee", tab: "cost", category: "Expert/vendor", amount: 350, desc: "Vendor engagement fee" },
    ],
  },
];

function Wordmark({ tagline }) {
  return (
    <div className="text-center mb-4">
      <div className="serif text-3xl font-semibold text-[#14213D] tracking-tight">
        FirmOps <span className="text-[#B08D57]">↵</span>
      </div>
      <div className="text-[11px] tracking-[0.15em] uppercase text-[#8A8477] font-semibold mt-1">{tagline}</div>
    </div>
  );
}

function EncryptedBadge() {
  return (
    <div className="flex justify-center mt-3">
      <div className="inline-flex items-center gap-2 text-[11px] text-[#8A8477] border border-[#E2E0D8] rounded-full px-3 py-1.5">
        <span>🔒</span> Client data is encrypted, secure, and private
      </div>
    </div>
  );
}

function SkillsPanel({ title, groups, query, setQuery, onPick, openGroups, toggleGroup }) {
  const q = query.toLowerCase();
  const filteredGroups = groups
    .map((g) => ({ ...g, skills: g.skills.filter((s) => s.label.toLowerCase().includes(q)) }))
    .filter((g) => g.skills.length > 0);
  return (
    <Card className="p-0 flex flex-col" style={{ maxHeight: "560px" }}>
      <div className="px-4 py-3 border-b border-[#E2E0D8]">
        <div className="text-sm font-semibold text-[#14213D] mb-2">{title}</div>
        <input
          type="text"
          placeholder="Search skills…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full border border-[#E2E0D8] rounded-sm px-3 py-1.5 text-[12px]"
        />
      </div>
      <div className="flex-1 overflow-y-auto">
        {filteredGroups.map((g) => {
          const isOpen = query ? true : openGroups[g.id] !== false;
          return (
            <div key={g.id} className="border-b border-[#F1EFE7]">
              <button
                onClick={() => toggleGroup(g.id)}
                className="w-full flex items-center justify-between px-4 py-2 text-[11px] tracking-[0.1em] uppercase text-[#8A8477] font-semibold hover:bg-[#F7F6F2]"
              >
                <span>{g.label}</span>
                <span className={`transition-transform ${isOpen ? "rotate-90" : ""}`}>›</span>
              </button>
              {isOpen &&
                g.skills.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => onPick(s)}
                    className="w-full text-left px-4 py-2 pl-6 text-[13px] text-[#14213D] hover:bg-[#F7F6F2]"
                  >
                    {s.label}
                  </button>
                ))}
            </div>
          );
        })}
        {filteredGroups.length === 0 && <div className="px-4 py-4 text-[12px] text-[#8A8477]">No skills found.</div>}
      </div>
    </Card>
  );
}

// ---------- Main App ----------
export default function LegalAccountPlatform() {
  const [clients, setClients] = useState(seedClients);
  const [invoices, setInvoices] = useState(seedInvoices);
  const [glEntries, setGlEntries] = useState(seedGL);
  const [view, setView] = useState(() => {
    const h = (typeof window !== "undefined" ? window.location.hash : "").replace("#/", "");
    return PAGE_KEYS.includes(h) ? h : "dashboard";
  });
  const [selectedClientId, setSelectedClientId] = useState(clients[0].id);
  const [selectedMatterId, setSelectedMatterId] = useState(clients[0].matters[0].id);
  const [showNewClient, setShowNewClient] = useState(false);
  const [showNewMatter, setShowNewMatter] = useState(false);
  const [trustForm, setTrustForm] = useState({ type: "deposit", amount: "", memo: "" });
  const [timeForm, setTimeForm] = useState({ hours: "", desc: "", biller: TIMEKEEPERS[0] });
  const [costForm, setCostForm] = useState({ category: COST_CATEGORIES[0], desc: "", amount: "", billable: true });
  const [entryTab, setEntryTab] = useState("time");
  const [toast, setToast] = useState(null);
  const [pendingTrust, setPendingTrust] = useState(null);
  const [pendingTime, setPendingTime] = useState(null);
  const [pendingCost, setPendingCost] = useState(null);
  const [pendingInvoice, setPendingInvoice] = useState(null);
  const [pendingPayment, setPendingPayment] = useState(null);
  const [chatMessages, setChatMessages] = useState([
    { id: "m0", role: "assistant", text: "Ask me to generate an invoice, find invoices, or propose an edit — e.g. \"generate invoice for Meridian Tooling\" or \"unpaid invoices for Coastal\".", matches: [], edit: null },
  ]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatPendingEdit, setChatPendingEdit] = useState(null);
  const [billingSkillQuery, setBillingSkillQuery] = useState("");
  const [timeCostSkillQuery, setTimeCostSkillQuery] = useState("");
  const [billingScope, setBillingScope] = useState("all");
  const [billingSkillGroupsOpen, setBillingSkillGroupsOpen] = useState({ generate: true, search: false, edit: false, compliance: false });
  const [timeCostSkillGroupsOpen, setTimeCostSkillGroupsOpen] = useState({ time: true, cost: false });
  const [recentQueries, setRecentQueries] = useState([]);

  // ---- Dashboard: day view, close tasks, calendar ----
  const [today] = useState(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; });
  const [dayData, setDayData] = useState(() => {
    const d2 = isoDate(addDays(today, -2));
    const d1 = isoDate(addDays(today, -1));
    const d0 = isoDate(today);
    return {
      [d2]: {
        meetings: [
          { id: uid(), label: "AP Check-In", time: "11:00 AM", done: true },
          { id: uid(), label: "Team Check-In", time: "11:30 AM", done: true },
          { id: uid(), label: "Finance Check-In", time: "2:00 PM", done: true },
        ],
        focus: [{ id: uid(), label: "Trust Reconciliation Review", tag: "Close", done: true }],
      },
      [d1]: {
        meetings: [{ id: uid(), label: "Client Intake Call", time: "10:00 AM", done: true }],
        focus: [{ id: uid(), label: "GL Trial Balance Review", tag: "Close", done: true }],
      },
      [d0]: {
        meetings: [
          { id: uid(), label: "Morning Brief", time: "9:00 AM", done: false },
          { id: uid(), label: "Systems Status", time: "11:00 AM", done: false },
        ],
        focus: [{ id: uid(), label: "Billing Guideline Exceptions", tag: "Close", done: false }],
      },
    };
  });
  const [newFocusFor, setNewFocusFor] = useState(null);
  const [newFocusText, setNewFocusText] = useState("");

  const [closeTasks, setCloseTasks] = useState([
    { id: uid(), label: "All matters invoiced through cutoff", done: true },
    { id: uid(), label: "Trust sub-ledgers tie to GL", done: true },
    { id: uid(), label: "Trial balance in balance", done: true },
    { id: uid(), label: "Billing guideline exceptions cleared", done: false },
    { id: uid(), label: "WIP write-offs reviewed", done: false },
    { id: uid(), label: "Partner billing review complete", done: false },
  ]);

  const [calendarEvents, setCalendarEvents] = useState(() => {
    const d2 = isoDate(addDays(today, -2));
    const d1 = isoDate(addDays(today, -1));
    const d0 = isoDate(today);
    const nextWeekTue = isoDate(addDays(startOfWeek(today), 8));
    return [
      { id: uid(), date: d2, type: "meeting", label: "Financial Review" },
      { id: uid(), date: d1, type: "meeting", label: "Sarah · Jon Check-In" },
      { id: uid(), date: d0, type: "meeting", label: "Morning Brief" },
      { id: uid(), date: d0, type: "meeting", label: "Systems Status" },
      { id: uid(), date: d0, type: "teamPto", label: "Sarah — PTO" },
      { id: uid(), date: d1, type: "teamPto", label: "Sam — PTO" },
      { id: uid(), date: nextWeekTue, type: "meeting", label: "Project Sync" },
      { id: uid(), date: isoDate(addDays(startOfWeek(today), 9)), type: "teamPto", label: "Sam — PTO" },
    ];
  });
  const [weekOffset, setWeekOffset] = useState(0);
  const [reportFrom, setReportFrom] = useState("2026-05-01");
  const [reportTo, setReportTo] = useState(isoDate(new Date()));
  const [reportClientId, setReportClientId] = useState("all");
  const [expandedTimekeeper, setExpandedTimekeeper] = useState(null);
  const [addingEventFor, setAddingEventFor] = useState(null);
  const [newEventDraft, setNewEventDraft] = useState({ type: "note", label: "" });

  function toggleMeeting(dateKey, id) {
    setDayData((prev) => ({
      ...prev,
      [dateKey]: { ...prev[dateKey], meetings: prev[dateKey].meetings.map((m) => (m.id === id ? { ...m, done: !m.done } : m)) },
    }));
  }
  function toggleFocus(dateKey, id) {
    setDayData((prev) => ({
      ...prev,
      [dateKey]: { ...prev[dateKey], focus: prev[dateKey].focus.map((f) => (f.id === id ? { ...f, done: !f.done } : f)) },
    }));
  }
  function addFocusItem(dateKey) {
    if (!newFocusText.trim()) { setNewFocusFor(null); return; }
    setDayData((prev) => ({
      ...prev,
      [dateKey]: { ...(prev[dateKey] || { meetings: [], focus: [] }), focus: [...(prev[dateKey]?.focus || []), { id: uid(), label: newFocusText.trim(), tag: null, done: false }] },
    }));
    setNewFocusText("");
    setNewFocusFor(null);
  }
  function toggleCloseTask(id) {
    setCloseTasks((prev) => prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  }
  function addCalendarEvent(dateKey) {
    if (!newEventDraft.label.trim()) { setAddingEventFor(null); return; }
    setCalendarEvents((prev) => [...prev, { id: uid(), date: dateKey, type: newEventDraft.type, label: newEventDraft.label.trim() }]);
    setNewEventDraft({ type: "note", label: "" });
    setAddingEventFor(null);
  }

  const selectedClient = clients.find((c) => c.id === selectedClientId) || clients[0];
  const selectedMatter =
    selectedClient?.matters.find((m) => m.id === selectedMatterId) || selectedClient?.matters[0];

  const navigate = useCallback((key) => {
    setView(key);
    if (typeof window !== "undefined") window.location.hash = `/${key}`;
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") window.location.hash = `/${view}`;
    const onHashChange = () => {
      const h = window.location.hash.replace("#/", "");
      if (PAGE_KEYS.includes(h)) setView(h);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flash = (msg, tone = "forest") => {
    setToast({ msg, tone });
    setTimeout(() => setToast(null), 2600);
  };

  const totals = useMemo(() => {
    let trust = 0,
      ar = 0,
      activeMatters = 0;
    clients.forEach((c) =>
      c.matters.forEach((m) => {
        trust += m.trustBalance;
        activeMatters += 1;
        ar += m.time.filter((t) => !t.billed).reduce((s, t) => s + t.hours * m.rate, 0);
        ar += (m.costs || []).filter((c) => !c.billed && c.billable).reduce((s, c) => s + c.amount, 0);
      })
    );
    return { trust, ar, activeMatters, clientCount: clients.length };
  }, [clients]);

  const accountName = (code) => ACCOUNTS.find((a) => a.code === code)?.name || code;

  const glBalances = useMemo(() => {
    const sums = {};
    ACCOUNTS.forEach((a) => (sums[a.code] = { debit: 0, credit: 0 }));
    glEntries.forEach((e) =>
      e.lines.forEach((l) => {
        sums[l.account].debit += l.debit;
        sums[l.account].credit += l.credit;
      })
    );
    return ACCOUNTS.map((a) => ({
      ...a,
      debit: sums[a.code].debit,
      credit: sums[a.code].credit,
      balance: a.normal === "debit" ? sums[a.code].debit - sums[a.code].credit : sums[a.code].credit - sums[a.code].debit,
    }));
  }, [glEntries]);

  const trialTotals = useMemo(() => {
    let debit = 0, credit = 0;
    glEntries.forEach((e) => e.lines.forEach((l) => { debit += l.debit; credit += l.credit; }));
    return { debit, credit };
  }, [glEntries]);

  const trustControlCheck = useMemo(() => {
    const glTrust = glBalances.find((a) => a.code === "2000")?.balance || 0;
    const subledgerTrust = clients.reduce((s, c) => s + c.matters.reduce((s2, m) => s2 + m.trustBalance, 0), 0);
    return { glTrust, subledgerTrust, tied: Math.abs(glTrust - subledgerTrust) < 0.005 };
  }, [glBalances, clients]);

  const dayCards = useMemo(() => [addDays(today, -2), addDays(today, -1), today], [today]);

  const invoiceDueEvents = useMemo(
    () => invoices.filter((i) => i.status !== "paid").map((i) => ({ id: `due-${i.id}`, date: i.date, type: "due", label: `${i.number} due` })),
    [invoices]
  );
  const allCalendarEvents = useMemo(() => [...calendarEvents, ...invoiceDueEvents], [calendarEvents, invoiceDueEvents]);

  const weekBlocks = useMemo(() => {
    const w1Start = addDays(startOfWeek(today), weekOffset * 7);
    const w2Start = addDays(w1Start, 7);
    const buildWeek = (start) => Array.from({ length: 5 }, (_, i) => addDays(start, i));
    return [buildWeek(w1Start), buildWeek(w2Start)];
  }, [today, weekOffset]);

  const closeProgress = useMemo(() => {
    const done = closeTasks.filter((t) => t.done).length;
    return { done, total: closeTasks.length, pct: closeTasks.length ? Math.round((done / closeTasks.length) * 100) : 0 };
  }, [closeTasks]);

  const pendingProgress = useMemo(() => {
    const focusTotal = Object.values(dayData).reduce((s, d) => s + d.focus.length, 0);
    const focusDone = Object.values(dayData).reduce((s, d) => s + d.focus.filter((f) => f.done).length, 0);
    const total = closeProgress.total + focusTotal;
    const done = closeProgress.done + focusDone;
    return { done, total };
  }, [dayData, closeProgress]);

  // Reporting perimeter: aggregates every time entry within the selected
  // date range and client scope, grouped by timekeeper.
  const userReport = useMemo(() => {
    const byUser = {};
    TIMEKEEPERS.forEach((tk) => { byUser[tk] = { hours: 0, fees: 0, entries: 0, billed: 0, unbilled: 0, matters: new Set(), rows: [] }; });
    clients.forEach((c) => {
      if (reportClientId !== "all" && c.id !== reportClientId) return;
      c.matters.forEach((m) => {
        m.time.forEach((t) => {
          if (t.date < reportFrom || t.date > reportTo) return;
          const bucket = byUser[t.biller] || (byUser[t.biller] = { hours: 0, fees: 0, entries: 0, billed: 0, unbilled: 0, matters: new Set(), rows: [] });
          const fee = t.hours * m.rate;
          bucket.hours += t.hours;
          bucket.fees += fee;
          bucket.entries += 1;
          bucket.billed += t.billed ? fee : 0;
          bucket.unbilled += t.billed ? 0 : fee;
          bucket.matters.add(m.title);
          bucket.rows.push({ ...t, matter: m.title, client: c.name, fee });
        });
      });
    });
    const totals = Object.values(byUser).reduce((s, u) => ({ hours: s.hours + u.hours, fees: s.fees + u.fees, entries: s.entries + u.entries }), { hours: 0, fees: 0, entries: 0 });
    return { byUser, totals };
  }, [clients, reportFrom, reportTo, reportClientId]);

  // Finds the client/matter behind an invoice and the exact time/cost lines
  // that were billed onto it, then checks them against that client's
  // billing guidelines.
  function checkInvoiceCompliance(invoice) {
    const client = clients.find((c) => c.id === invoice.clientId);
    const matter = client?.matters.find((m) => m.id === invoice.matterId);
    if (!client || !matter) return { violations: [], notes: [], guidelines: null };
    const g = client.billingGuidelines || {};
    const violations = [];
    const notes = [];

    if (g.rateCap && matter.rate > g.rateCap) {
      violations.push(`Matter rate ${fmtMoney(matter.rate)}/hr exceeds ${client.name}'s rate cap of ${fmtMoney(g.rateCap)}/hr.`);
    }

    const timeLines = matter.time.filter((t) => t.invoiceId === invoice.number);
    if (g.minNarrativeWords) {
      timeLines.forEach((t) => {
        if (t.desc.trim().split(/\s+/).length < g.minNarrativeWords) {
          violations.push(`Time entry "${t.desc}" (${fmtDate(t.date)}) is below the ${g.minNarrativeWords}-word narrative minimum.`);
        }
      });
    }
    if (g.blockBillingProhibited) {
      timeLines.forEach((t) => {
        if (/;| and .* and |,.*,/.test(t.desc)) {
          notes.push(`Possible block billing on "${t.desc}" — client prohibits combined-task entries.`);
        }
      });
    }

    const costLines = (matter.costs || []).filter((c) => c.invoiceId === invoice.number);
    if (g.costItemCap) {
      costLines.forEach((c) => {
        if (c.amount > g.costItemCap) {
          violations.push(`Cost item "${c.desc}" (${fmtMoney(c.amount)}) exceeds the ${fmtMoney(g.costItemCap)} per-item cap.`);
        }
      });
    }

    if (g.approvalThreshold && invoice.amount > g.approvalThreshold) {
      notes.push(`Invoice total exceeds ${fmtMoney(g.approvalThreshold)} — requires manager approval before sending.`);
    }

    return { violations, notes, guidelines: g, client, matter };
  }

  function updateMatter(clientId, matterId, fn) {
    setClients((prev) =>
      prev.map((c) =>
        c.id !== clientId
          ? c
          : { ...c, matters: c.matters.map((m) => (m.id !== matterId ? m : fn(m))) }
      )
    );
  }

  function postGL({ date, source, ref, clientId, matterId, memo, lines }) {
    setGlEntries((prev) => [{ id: uid(), date, source, ref, clientId, matterId, memo, lines }, ...prev]);
  }

  // Every GL-affecting transaction must resolve cleanly against the chart of
  // accounts before it's allowed to post.
  function validateLines(lines) {
    const missing = lines.filter((l) => !ACCOUNTS.some((a) => a.code === l.account)).map((l) => l.account);
    const balanced = Math.abs(lines.reduce((s, l) => s + l.debit - l.credit, 0)) < 0.005;
    return { ok: missing.length === 0 && balanced, missing, balanced };
  }

  function reviewTrustTx(e) {
    e.preventDefault();
    const amount = parseFloat(trustForm.amount);
    if (!amount || amount <= 0) return flash("Enter an amount greater than zero.", "danger");
    if (trustForm.type === "disbursement" && amount > selectedMatter.trustBalance) {
      return flash("Disbursement exceeds trust balance — blocked.", "danger");
    }
    const lines = trustForm.type === "deposit"
      ? [{ account: "1010", debit: amount, credit: 0 }, { account: "2000", debit: 0, credit: amount }]
      : [{ account: "2000", debit: amount, credit: 0 }, { account: "1010", debit: 0, credit: amount }];
    const check = validateLines(lines);
    if (!check.ok) return flash("Transaction does not resolve to the chart of accounts.", "danger");
    setPendingTrust({ type: trustForm.type, amount, memo: trustForm.memo, lines });
  }

  function confirmTrustTx() {
    if (!pendingTrust) return;
    const { type, amount, memo, lines } = pendingTrust;
    updateMatter(selectedClient.id, selectedMatter.id, (m) => ({
      ...m,
      trustBalance: type === "deposit" ? m.trustBalance + amount : m.trustBalance - amount,
      trustTx: [
        { id: uid(), date: new Date().toISOString().slice(0, 10), type, amount, memo: memo || "—" },
        ...m.trustTx,
      ],
    }));
    postGL({
      date: new Date().toISOString().slice(0, 10), source: "Trust", ref: selectedMatter.number,
      clientId: selectedClient.id, matterId: selectedMatter.id,
      memo: memo || (type === "deposit" ? "Trust deposit" : "Trust disbursement"),
      lines,
    });
    setTrustForm({ type: "deposit", amount: "", memo: "" });
    setPendingTrust(null);
    flash(type === "deposit" ? "Deposit posted." : "Disbursement posted.");
  }

  function applyTimeCostSkill(skill) {
    setEntryTab(skill.tab);
    if (skill.tab === "time") {
      setTimeForm((f) => ({ hours: String(skill.hours), desc: skill.desc, biller: f.biller || TIMEKEEPERS[0] }));
    } else {
      setCostForm({ category: skill.category, desc: skill.desc, amount: String(skill.amount), billable: true });
    }
  }

  function applyBillingSkill(skill) {
    setChatInput(skill.prompt);
  }

  function toggleBillingSkillGroup(id) {
    setBillingSkillGroupsOpen((prev) => ({ ...prev, [id]: !prev[id] }));
  }
  function toggleTimeCostSkillGroup(id) {
    setTimeCostSkillGroupsOpen((prev) => ({ ...prev, [id]: !prev[id] }));
  }
  function startNewBillingChat() {
    setChatMessages([
      { id: uid(), role: "assistant", text: "Ask me to generate an invoice, find invoices, or propose an edit — e.g. \"generate invoice for Meridian Tooling\" or \"unpaid invoices for Coastal\".", matches: [], edit: null },
    ]);
    setChatInput("");
  }

  function reviewTimeEntry(e) {
    e.preventDefault();
    const hours = parseFloat(timeForm.hours);
    if (!hours || hours <= 0 || !timeForm.desc.trim()) return flash("Enter hours and a description.", "danger");
    setPendingTime({ hours, desc: timeForm.desc, biller: timeForm.biller || TIMEKEEPERS[0] });
  }

  function confirmTimeEntry() {
    if (!pendingTime) return;
    const { hours, desc, biller } = pendingTime;
    updateMatter(selectedClient.id, selectedMatter.id, (m) => ({
      ...m,
      time: [
        { id: uid(), date: new Date().toISOString().slice(0, 10), biller, hours, desc, billed: false },
        ...m.time,
      ],
    }));
    setTimeForm({ hours: "", desc: "", biller: timeForm.biller || TIMEKEEPERS[0] });
    setPendingTime(null);
    flash("Time entry posted.");
  }

  function reviewCostEntry(e) {
    e.preventDefault();
    const amount = parseFloat(costForm.amount);
    if (!amount || amount <= 0 || !costForm.desc.trim()) return flash("Enter an amount and a description.", "danger");
    setPendingCost({ category: costForm.category, desc: costForm.desc, amount, billable: costForm.billable });
  }

  function confirmCostEntry() {
    if (!pendingCost) return;
    const { category, desc, amount, billable } = pendingCost;
    updateMatter(selectedClient.id, selectedMatter.id, (m) => ({
      ...m,
      costs: [
        { id: uid(), date: new Date().toISOString().slice(0, 10), category, desc, amount, billable, billed: false },
        ...(m.costs || []),
      ],
    }));
    setCostForm({ category: COST_CATEGORIES[0], desc: "", amount: "", billable: true });
    setPendingCost(null);
    flash("Cost entry posted.");
  }

  function reviewInvoice(matter) {
    const { timeAmount, costAmount, amount, lines, hasUnbilled } = computeInvoiceLines(matter);
    if (!hasUnbilled) return flash("No unbilled time or costs on this matter.", "danger");
    const check = validateLines(lines);
    if (!check.ok) return flash("Invoice does not resolve to the chart of accounts.", "danger");
    setPendingInvoice({ matter, timeAmount, costAmount, amount, lines });
  }

  function confirmInvoice() {
    if (!pendingInvoice) return;
    const { matter, timeAmount, costAmount, amount, lines } = pendingInvoice;
    const number = `INV-${(1000 + invoices.length + 33).toString().slice(-4)}`;
    const today = new Date().toISOString().slice(0, 10);
    setInvoices((prev) => [
      { id: uid(), number, clientId: selectedClient.id, matterId: matter.id, amount, timeAmount, costAmount, status: "draft", date: today, history: [] },
      ...prev,
    ]);
    updateMatter(selectedClient.id, matter.id, (m) => ({
      ...m,
      time: m.time.map((t) => (t.billed ? t : { ...t, billed: true, invoiceId: number })),
      costs: (m.costs || []).map((c) => (c.billed || !c.billable ? c : { ...c, billed: true, invoiceId: number })),
    }));
    postGL({
      date: today, source: "Billing", ref: number, clientId: selectedClient.id, matterId: matter.id,
      memo: `Invoice generated — ${matter.title}`,
      lines,
    });
    setPendingInvoice(null);
    flash(`${number} generated for ${fmtMoney(amount)}.`);
  }

  function reviewPayment(invoice) {
    if (invoice.status === "paid") return;
    const lines = [{ account: "1000", debit: invoice.amount, credit: 0 }, { account: "1200", debit: 0, credit: invoice.amount }];
    const check = validateLines(lines);
    if (!check.ok) return flash("Payment does not resolve to the chart of accounts.", "danger");
    setPendingPayment({ invoice, lines });
  }

  function confirmPayment() {
    if (!pendingPayment) return;
    const { invoice, lines } = pendingPayment;
    setInvoices((prev) => prev.map((i) => (i.id === invoice.id ? { ...i, status: "paid" } : i)));
    postGL({
      date: new Date().toISOString().slice(0, 10), source: "Billing", ref: invoice.number,
      clientId: invoice.clientId, matterId: invoice.matterId,
      memo: `${invoice.number} paid`,
      lines,
    });
    setPendingPayment(null);
    flash(`${invoice.number} marked paid.`);
  }

  // Applies a chat-approved invoice edit. Amount changes post an adjusting
  // journal entry rather than rewriting history; status/note changes are
  // logged to the invoice's own audit trail.
  function applyInvoiceEdit(invoice, field, value, reason) {
    const today = new Date().toISOString().slice(0, 10);
    if (field === "amount") {
      const newAmount = parseFloat(value);
      if (!newAmount || newAmount <= 0) return flash("Invalid amount.", "danger");
      const delta = newAmount - invoice.amount;
      setInvoices((prev) =>
        prev.map((i) =>
          i.id === invoice.id
            ? { ...i, amount: newAmount, history: [...(i.history || []), { date: today, change: `Amount ${fmtMoney(i.amount)} → ${fmtMoney(newAmount)}`, reason: reason || "—" }] }
            : i
        )
      );
      if (Math.abs(delta) > 0.005) {
        postGL({
          date: today, source: "Billing", ref: invoice.number, clientId: invoice.clientId, matterId: invoice.matterId,
          memo: `${invoice.number} adjustment — ${reason || "manual edit"}`,
          lines: delta > 0
            ? [{ account: "1200", debit: delta, credit: 0 }, { account: "4000", debit: 0, credit: delta }]
            : [{ account: "4000", debit: -delta, credit: 0 }, { account: "1200", debit: 0, credit: -delta }],
        });
      }
      flash(`${invoice.number} amount updated.`);
    } else if (field === "status") {
      const wasUnpaid = invoice.status !== "paid";
      setInvoices((prev) =>
        prev.map((i) =>
          i.id === invoice.id
            ? { ...i, status: value, history: [...(i.history || []), { date: today, change: `Status → ${value}`, reason: reason || "—" }] }
            : i
        )
      );
      if (value === "paid" && wasUnpaid) {
        postGL({
          date: today, source: "Billing", ref: invoice.number, clientId: invoice.clientId, matterId: invoice.matterId,
          memo: `${invoice.number} paid`,
          lines: [{ account: "1000", debit: invoice.amount, credit: 0 }, { account: "1200", debit: 0, credit: invoice.amount }],
        });
      }
      flash(`${invoice.number} status set to ${value}.`);
    } else if (field === "note") {
      setInvoices((prev) =>
        prev.map((i) =>
          i.id === invoice.id
            ? { ...i, note: value, history: [...(i.history || []), { date: today, change: "Note added", reason: value }] }
            : i
        )
      );
      flash(`${invoice.number} noted.`);
    }
  }

  // ---- Billing assistant (chat) ----
  function computeInvoiceLines(matter) {
    const unbilledTime = matter.time.filter((t) => !t.billed);
    const unbilledCosts = (matter.costs || []).filter((c) => !c.billed && c.billable);
    const timeAmount = unbilledTime.reduce((s, t) => s + t.hours * matter.rate, 0);
    const costAmount = unbilledCosts.reduce((s, c) => s + c.amount, 0);
    const amount = timeAmount + costAmount;
    const lines = [
      { account: "1200", debit: amount, credit: 0 },
      ...(timeAmount > 0 ? [{ account: "4000", debit: 0, credit: timeAmount }] : []),
      ...(costAmount > 0 ? [{ account: "4010", debit: 0, credit: costAmount }] : []),
    ];
    return { timeAmount, costAmount, amount, lines, hasUnbilled: unbilledTime.length > 0 || unbilledCosts.length > 0 };
  }

  // Finds a client/matter mentioned in free text — by matter number, matter
  // title, or client name (preferring a matter with unbilled work).
  function findMatterMatch(text) {
    const t = text.toLowerCase();
    for (const c of clients) {
      for (const m of c.matters) {
        if (t.includes(m.number.toLowerCase()) || (m.title.length > 3 && t.includes(m.title.toLowerCase()))) {
          return { client: c, matter: m };
        }
      }
    }
    for (const c of clients) {
      if (t.includes(c.name.toLowerCase()) || t.includes(c.name.split(" ")[0].toLowerCase())) {
        const withUnbilled = c.matters.find((m) => computeInvoiceLines(m).hasUnbilled);
        if (withUnbilled) return { client: c, matter: withUnbilled };
        if (c.matters.length === 1) return { client: c, matter: c.matters[0] };
      }
    }
    return null;
  }

  // Generates an invoice straight from an approved chat proposal — the
  // proposal card in the thread IS the review step, same as a chat-approved edit.
  function generateInvoiceFromChat(clientId, matterId) {
    const client = clients.find((c) => c.id === clientId);
    const matter = client?.matters.find((m) => m.id === matterId);
    if (!client || !matter) { flash("Matter not found.", "danger"); return null; }
    const { timeAmount, costAmount, amount, lines, hasUnbilled } = computeInvoiceLines(matter);
    if (!hasUnbilled) { flash("No unbilled time or costs on this matter anymore.", "danger"); return null; }
    const check = validateLines(lines);
    if (!check.ok) { flash("Invoice does not resolve to the chart of accounts.", "danger"); return null; }
    const number = `INV-${(1000 + invoices.length + 33).toString().slice(-4)}`;
    const today = new Date().toISOString().slice(0, 10);
    setInvoices((prev) => [
      { id: uid(), number, clientId: client.id, matterId: matter.id, amount, timeAmount, costAmount, status: "draft", date: today, history: [] },
      ...prev,
    ]);
    updateMatter(client.id, matter.id, (m) => ({
      ...m,
      time: m.time.map((t) => (t.billed ? t : { ...t, billed: true, invoiceId: number })),
      costs: (m.costs || []).map((c) => (c.billed || !c.billable ? c : { ...c, billed: true, invoiceId: number })),
    }));
    postGL({
      date: today, source: "Billing", ref: number, clientId: client.id, matterId: matter.id,
      memo: `Invoice generated — ${matter.title}`,
      lines,
    });
    flash(`${number} generated for ${fmtMoney(amount)}.`);
    return number;
  }

  function localAssistant(text) {
    const t = text.toLowerCase();
    const invoiceMatch = text.match(/INV-\d{3,5}/i);
    const client = clients.find((c) => t.includes(c.name.toLowerCase()) || t.includes(c.name.split(" ")[0].toLowerCase()));
    let status = null;
    if (/\bunpaid\b/.test(t)) status = "unpaid";
    else if (/\bpaid\b/.test(t)) status = "paid";
    else if (/\bdraft\b/.test(t)) status = "draft";
    else if (/\bsent\b/.test(t)) status = "sent";
    const overMatch = t.match(/(?:over|above|more than)\s*\$?([\d,]+)/);
    const underMatch = t.match(/(?:under|below|less than)\s*\$?([\d,]+)/);

    let editField = null, editValue = null;
    const amountEditMatch = t.match(/(?:set|change|update).*amount.*?to\s*\$?([\d,.]+)/);
    if (amountEditMatch) { editField = "amount"; editValue = amountEditMatch[1].replace(/,/g, ""); }
    else if (/mark.*paid/.test(t)) { editField = "status"; editValue = "paid"; }
    else if (/mark.*sent/.test(t)) { editField = "status"; editValue = "sent"; }
    else if (/mark.*draft/.test(t)) { editField = "status"; editValue = "draft"; }
    const noteMatch = text.match(/note[:\-]\s*(.+)$/i);
    if (noteMatch) { editField = "note"; editValue = noteMatch[1].trim(); }

    // Invoice generation intent — "generate/create/draft an invoice for X" or "bill X"
    let generate = null;
    if (!invoiceMatch && (/\b(generate|create|draft)\b[\s\S]*\binvoice\b/.test(t) || /\bbill\b[\s\S]*\bfor\b/.test(t))) {
      const found = findMatterMatch(text);
      if (found) generate = { clientId: found.client.id, matterId: found.matter.id };
    }

    const filter = {
      invoiceNumber: invoiceMatch ? invoiceMatch[0].toUpperCase() : null,
      clientId: client ? client.id : null,
      status,
      minAmount: overMatch ? parseFloat(overMatch[1].replace(/,/g, "")) : null,
      maxAmount: underMatch ? parseFloat(underMatch[1].replace(/,/g, "")) : null,
    };
    const edit = editField && invoiceMatch ? { invoiceNumber: invoiceMatch[0].toUpperCase(), field: editField, value: editValue, reason: "Requested via billing assistant" } : null;

    let reply;
    if (generate) {
      const c = clients.find((c) => c.id === generate.clientId);
      const m = c?.matters.find((m) => m.id === generate.matterId);
      reply = `Here's a draft invoice for ${m?.title} — review the unbilled time and costs before generating.`;
    } else if (/\b(generate|create|draft)\b[\s\S]*\binvoice\b/.test(t) || /\bbill\b[\s\S]*\bfor\b/.test(t)) {
      reply = "I couldn't find a matching client or matter — try including the client or matter name.";
    } else if (edit) reply = `Here's the proposed change to ${edit.invoiceNumber} — review it against the client's billing guidelines below before applying.`;
    else if (filter.invoiceNumber) reply = `Here's ${filter.invoiceNumber}.`;
    else if (filter.clientId || filter.status || filter.minAmount || filter.maxAmount) reply = "Here's what matches.";
    else reply = "I can search invoices, propose an edit, or generate a new invoice — try \"unpaid invoices for Coastal\" or \"generate invoice for Meridian Tooling\".";

    return { reply, filter, edit, generate };
  }

  async function sendChatMessage(text) {
    if (!text.trim()) return;
    const userMsg = { id: uid(), role: "user", text };
    setChatMessages((prev) => [...prev, userMsg]);
    setChatInput("");
    setChatLoading(true);
    setRecentQueries((prev) => [text, ...prev.filter((q) => q !== text)].slice(0, 5));

    const context = {
      invoices: invoices.map((i) => {
        const c = clients.find((c) => c.id === i.clientId);
        const m = c?.matters.find((m) => m.id === i.matterId);
        return { number: i.number, client: c?.name, matter: m?.title, amount: i.amount, status: i.status, date: i.date };
      }),
      billingGuidelines: clients.map((c) => ({ client: c.name, ...c.billingGuidelines })),
    };

    let result;
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-6",
          max_tokens: 500,
          messages: [
            {
              role: "user",
              content: `You are the FirmOps billing assistant. Data: ${JSON.stringify(context)}\n\nUser: "${text}"\n\nRespond ONLY with JSON, no preamble, no markdown fences: {"reply": string, "filter": {"invoiceNumber": string|null, "clientName": string|null, "status": "paid"|"unpaid"|"draft"|"sent"|null, "minAmount": number|null, "maxAmount": number|null}, "edit": {"invoiceNumber": string, "field": "amount"|"status"|"note", "value": string, "reason": string} | null, "generate": {"clientName": string, "matterName": string} | null}`,
            },
          ],
        }),
      });
      const data = await res.json();
      const raw = (data.content || []).map((b) => b.text || "").join("").replace(/```json|```/g, "").trim();
      const parsed = JSON.parse(raw);
      const client = parsed.filter?.clientName ? clients.find((c) => c.name.toLowerCase().includes(parsed.filter.clientName.toLowerCase())) : null;
      let generate = null;
      if (parsed.generate?.clientName) {
        const genClient = clients.find((c) => c.name.toLowerCase().includes(parsed.generate.clientName.toLowerCase()));
        const genMatter = genClient?.matters.find((m) => m.title.toLowerCase().includes((parsed.generate.matterName || "").toLowerCase())) || genClient?.matters.find((m) => computeInvoiceLines(m).hasUnbilled);
        if (genClient && genMatter) generate = { clientId: genClient.id, matterId: genMatter.id };
      }
      result = {
        reply: parsed.reply,
        filter: {
          invoiceNumber: parsed.filter?.invoiceNumber || null,
          clientId: client ? client.id : null,
          status: parsed.filter?.status || null,
          minAmount: parsed.filter?.minAmount || null,
          maxAmount: parsed.filter?.maxAmount || null,
        },
        edit: parsed.edit || null,
        generate,
      };
    } catch (err) {
      result = localAssistant(text);
    }

    const matches = invoices.filter((i) => {
      const f = result.filter;
      if (f.invoiceNumber && i.number !== f.invoiceNumber) return false;
      if (f.clientId && i.clientId !== f.clientId) return false;
      if (f.status === "unpaid" && i.status === "paid") return false;
      if (f.status && f.status !== "unpaid" && i.status !== f.status) return false;
      if (f.minAmount && i.amount < f.minAmount) return false;
      if (f.maxAmount && i.amount > f.maxAmount) return false;
      if (billingScope !== "all" && i.clientId !== billingScope) return false;
      return true;
    });

    setChatMessages((prev) => [
      ...prev,
      { id: uid(), role: "assistant", text: result.reply, matches: matches.map((m) => m.id), edit: result.edit, generate: result.generate || null },
    ]);
    setChatLoading(false);
  }

  function addClient(name) {
    const id = uid();
    const number = `AC-${1100 + clients.length}`;
    setClients((prev) => [
      ...prev,
      {
        id, name, number, matters: [],
        billingGuidelines: { rateCap: 500, blockBillingProhibited: true, minNarrativeWords: 4, costItemCap: 500, approvalThreshold: 10000 },
      },
    ]);
    setSelectedClientId(id);
    setSelectedMatterId(null);
    setShowNewClient(false);
    flash("Client account created.");
  }

  function addMatter(title, billingMethod) {
    const id = uid();
    const number = `${selectedClient.number.replace("AC-", "")}-${String(selectedClient.matters.length + 1).padStart(3, "0")}`;
    setClients((prev) =>
      prev.map((c) =>
        c.id !== selectedClient.id
          ? c
          : { ...c, matters: [...c.matters, { id, number, title, rate: 450, billingMethod, trustBalance: 0, trustTx: [], time: [], costs: [] }] }
      )
    );
    setSelectedMatterId(id);
    setShowNewMatter(false);
    flash("Matter opened.");
  }

  const nav = [
    { key: "dashboard", label: "Dashboard", icon: "dashboard" },
    { key: "reporting", label: "Reporting", icon: "reporting" },
    { key: "entry", label: "Time & Cost Entry", icon: "entry" },
    { key: "clients", label: "Clients & Matters", icon: "clients" },
    { key: "trust", label: "Trust Ledger", icon: "trust" },
    { key: "subledger", label: "Sub Ledger", icon: "subledger" },
    { key: "gl", label: "General Ledger", icon: "gl" },
    { key: "billing", label: "Billing", icon: "billing" },
  ];

  const currentLabel = nav.find((n) => n.key === view)?.label || "Dashboard";

  return (
    <div
      className="min-h-screen w-full flex flex-col text-[#14213D]"
      style={{ background: "#EDEDE7", fontFamily: "'IBM Plex Sans', sans-serif" }}
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Lora:wght@500;600;700&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap');
        .serif { font-family: 'Lora', serif; }
        .mono { font-family: 'IBM Plex Mono', monospace; }
        table { border-collapse: collapse; width: 100%; }
        th, td { text-align: left; padding: 8px 10px; font-size: 13px; }
        th { font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: #8A8477; border-bottom: 1px solid #E2E0D8; font-weight: 600; }
        tr:not(:last-child) td { border-bottom: 1px solid #F1F0EA; }
      `}</style>

      {/* Address bar */}
      <div className="flex items-center gap-2 px-5 py-2 bg-white border-b border-[#E2E0D8] text-[12px] text-[#8A8477] shrink-0">
        <span className="mono">firmops.app</span>
        <span>/</span>
        <span className="mono text-[#14213D]">{view}</span>
        <span className="ml-auto text-[11px]">{currentLabel}</span>
      </div>

      <div className="flex flex-1 min-h-0">
      {/* Sidebar */}
      <aside className="w-20 shrink-0 bg-[#14213D] text-[#EDEDE7] flex flex-col items-center py-6">
        <div className="mb-6 text-center">
          <div className="serif text-sm font-semibold leading-tight">FO</div>
        </div>
        <nav className="flex flex-col gap-2">
          {nav.map((n) => (
            <button
              key={n.key}
              onClick={() => navigate(n.key)}
              title={n.label}
              aria-label={n.label}
              className={`w-11 h-11 flex items-center justify-center rounded-sm transition ${
                view === n.key ? "bg-[#EDEDE7] text-[#14213D]" : "text-[#C7CEDD] hover:bg-[#1F2E4D]"
              }`}
            >
              <NavIcon name={n.icon} />
            </button>
          ))}
        </nav>
        <div className="mt-auto px-2 pt-6 text-[9px] text-[#7C88A3] text-center leading-tight">
          Trust guarded
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 p-8 max-w-6xl overflow-y-auto">
        {toast && (
          <div className="fixed top-6 right-6 z-50">
            <Stamp tone={toast.tone}>{toast.msg}</Stamp>
          </div>
        )}

        {view === "dashboard" && (
          <div>
            <style>{`
              .dash-check { accent-color: #14213D; }
            `}</style>

            <div className="flex items-baseline gap-3 mb-1 flex-wrap">
              <h1 className="serif text-2xl font-semibold text-[#14213D]">
                Good {(() => { const h = new Date().getHours(); return h < 12 ? "morning" : h < 18 ? "afternoon" : "evening"; })()}, Fawad
              </h1>
              <span className="text-sm text-[#8A8477]">{fmtWeekday(today)}, {fmtMonDay(today)}</span>
            </div>
            <SectionLabel>Day View</SectionLabel>

            <div className="grid grid-cols-1 md:grid-cols-[repeat(3,1fr)_260px] gap-4 mb-6 mt-2">
              {dayCards.map((d, idx) => {
                const key = isoDate(d);
                const data = dayData[key] || { meetings: [], focus: [] };
                const isToday = idx === 2;
                return (
                  <Card key={key} className="p-4">
                    <div className="flex items-center justify-between mb-1">
                      <div className="font-semibold text-[#14213D]">{fmtWeekday(d)}</div>
                      {isToday && <span className="text-[10px] px-2 py-0.5 rounded-sm bg-[#14213D] text-[#EDEDE7] font-semibold">Today</span>}
                    </div>
                    <div className="text-[12px] text-[#8A8477] mb-3">{fmtMonDay(d)}</div>

                    {data.meetings.length > 0 && (
                      <>
                        <SectionLabel>Meetings</SectionLabel>
                        <div className="flex flex-col gap-1 mb-3">
                          {data.meetings.map((m) => (
                            <label key={m.id} className="flex items-center justify-between text-[13px] text-[#14213D] cursor-pointer gap-2">
                              <span className="flex items-center gap-2">
                                <input type="checkbox" className="dash-check" checked={m.done} onChange={() => toggleMeeting(key, m.id)} />
                                <span className={m.done ? "line-through text-[#8A8477]" : ""}>{m.label}</span>
                              </span>
                              <span className="text-[11px] text-[#8A8477] mono shrink-0">{m.time}</span>
                            </label>
                          ))}
                        </div>
                      </>
                    )}

                    <SectionLabel>Focus</SectionLabel>
                    <div className="flex flex-col gap-1 mb-2">
                      {data.focus.map((f) => (
                        <label key={f.id} className="flex items-center gap-2 text-[13px] text-[#14213D] cursor-pointer">
                          <input type="checkbox" className="dash-check" checked={f.done} onChange={() => toggleFocus(key, f.id)} />
                          <span className={f.done ? "line-through text-[#8A8477]" : ""}>{f.label}</span>
                          {f.tag && <span className="text-[9px] px-1.5 py-0.5 rounded-sm bg-[#F0E7F8] text-[#523B72]">{f.tag}</span>}
                        </label>
                      ))}
                    </div>

                    {newFocusFor === key ? (
                      <div className="flex gap-1 mt-1">
                        <input
                          autoFocus
                          value={newFocusText}
                          onChange={(e) => setNewFocusText(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && addFocusItem(key)}
                          className="flex-1 border border-[#E2E0D8] rounded-sm px-2 py-1 text-[12px] text-[#14213D]"
                          placeholder="Focus item…"
                        />
                        <button onClick={() => addFocusItem(key)} className="text-[11px] px-2 py-1 bg-[#14213D] text-white rounded-sm font-semibold">
                          Add
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => { setNewFocusFor(key); setNewFocusText(""); }}
                        className="text-[11px] text-[#8A8477] hover:text-[#5B5546] mt-1 text-left"
                      >
                        + Add focus item
                      </button>
                    )}
                  </Card>
                );
              })}

              <div className="flex flex-col gap-4">
                <Card className="p-4">
                  <SectionLabel>
                    {today.toLocaleDateString("en-US", { month: "long" }).toUpperCase()} {today.getFullYear()} CLOSE
                  </SectionLabel>
                  <div className="text-3xl font-semibold text-[#1F4D3D] mono mb-1">{closeProgress.done}/{closeProgress.total}</div>
                  <div className="text-[11px] text-[#8A8477] mb-2">{closeProgress.pct}% complete</div>
                  <div className="h-1.5 bg-[#EDEDE7] rounded-full overflow-hidden mb-3">
                    <div className="h-full bg-[#1F4D3D]" style={{ width: `${closeProgress.pct}%` }} />
                  </div>
                  <div className="flex flex-col gap-1">
                    {closeTasks.map((t) => (
                      <label key={t.id} className="flex items-center gap-2 text-[12px] text-[#14213D] cursor-pointer">
                        <input type="checkbox" className="dash-check" checked={t.done} onChange={() => toggleCloseTask(t.id)} />
                        <span className={t.done ? "line-through text-[#8A8477]" : ""}>{t.label}</span>
                      </label>
                    ))}
                  </div>
                </Card>

                <Card className="p-4">
                  <SectionLabel>Pending Tasks</SectionLabel>
                  <div className="h-1.5 bg-[#EDEDE7] rounded-full overflow-hidden mb-2">
                    <div
                      className="h-full bg-[#B08D57]"
                      style={{ width: `${pendingProgress.total ? (pendingProgress.done / pendingProgress.total) * 100 : 0}%` }}
                    />
                  </div>
                  <div className="text-[12px] text-[#8A8477] mono text-right">{pendingProgress.done}/{pendingProgress.total}</div>
                </Card>
              </div>
            </div>

            <Card className="p-4">
              <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                <SectionLabel>Calendar</SectionLabel>
                <div className="flex items-center gap-3">
                  <button onClick={() => setWeekOffset(0)} className="text-[11px] text-[#5B5546] hover:text-[#14213D]">Today</button>
                  <button onClick={() => setWeekOffset((w) => w - 1)} className="text-[#5B5546] hover:text-[#14213D] px-1">‹</button>
                  <button onClick={() => setWeekOffset((w) => w + 1)} className="text-[#5B5546] hover:text-[#14213D] px-1">›</button>
                </div>
              </div>
              <div className="flex items-center gap-4 mb-3 flex-wrap">
                {EVENT_TYPES.map((e) => (
                  <div key={e.key} className="flex items-center gap-1.5 text-[11px] text-[#5B5546]">
                    <span className="w-2 h-2 rounded-full" style={{ background: e.dot }} />
                    {e.label}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-5 gap-2 mb-1">
                {["MON", "TUE", "WED", "THU", "FRI"].map((d) => (
                  <div key={d} className="text-[10px] tracking-[0.1em] text-[#8A8477] font-semibold text-center">{d}</div>
                ))}
              </div>

              {weekBlocks.map((week, wi) => (
                <div key={wi} className="grid grid-cols-5 gap-2 mb-2">
                  {week.map((d) => {
                    const key = isoDate(d);
                    const isToday = key === isoDate(today);
                    const events = allCalendarEvents.filter((e) => e.date === key);
                    return (
                      <div
                        key={key}
                        className={`p-2 rounded-sm min-h-[92px] ${isToday ? "bg-[#F1EFE7] border border-[#B08D57]" : "bg-white border border-[#E2E0D8]"}`}
                      >
                        <div className="text-[11px] text-[#8A8477] mb-1">{d.getDate()}</div>
                        <div className="flex flex-col gap-1">
                          {events.map((e) => {
                            const s = eventStyle(e.type);
                            return (
                              <div key={e.id} className="text-[10px] px-1.5 py-0.5 rounded-sm truncate" style={{ background: s.bg, color: s.text }}>
                                {e.label}
                              </div>
                            );
                          })}
                        </div>
                        {addingEventFor === key ? (
                          <div className="mt-1 flex flex-col gap-1">
                            <select
                              value={newEventDraft.type}
                              onChange={(e) => setNewEventDraft((f) => ({ ...f, type: e.target.value }))}
                              className="text-[10px] border border-[#E2E0D8] rounded-sm text-[#14213D] px-1 py-0.5 bg-white"
                            >
                              {EVENT_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                            </select>
                            <input
                              autoFocus
                              value={newEventDraft.label}
                              onChange={(e) => setNewEventDraft((f) => ({ ...f, label: e.target.value }))}
                              onKeyDown={(e) => e.key === "Enter" && addCalendarEvent(key)}
                              placeholder="Event…"
                              className="text-[10px] border border-[#E2E0D8] rounded-sm px-1 py-0.5 text-[#14213D]"
                            />
                            <button onClick={() => addCalendarEvent(key)} className="text-[10px] bg-[#14213D] text-white rounded-sm px-1 py-0.5 font-semibold">
                              Add
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => { setAddingEventFor(key); setNewEventDraft({ type: "note", label: "" }); }}
                            className="text-[10px] text-[#8A8477] hover:text-[#5B5546] mt-1"
                          >
                            + add
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </Card>
          </div>
        )}

        {view === "reporting" && (
          <div>
            <h1 className="serif text-2xl font-semibold mb-1">Reporting</h1>
            <p className="text-sm text-[#5B5546] mb-6">Time and fees by timekeeper, scoped to the perimeter below.</p>

            <Card className="p-4 mb-5">
              <SectionLabel>Reporting perimeter</SectionLabel>
              <div className="flex items-end gap-4 flex-wrap">
                <div>
                  <div className="text-[11px] text-[#8A8477] mb-1">From</div>
                  <input
                    type="date"
                    value={reportFrom}
                    onChange={(e) => setReportFrom(e.target.value)}
                    className="border border-[#E2E0D8] rounded-sm px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <div className="text-[11px] text-[#8A8477] mb-1">To</div>
                  <input
                    type="date"
                    value={reportTo}
                    onChange={(e) => setReportTo(e.target.value)}
                    className="border border-[#E2E0D8] rounded-sm px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <div className="text-[11px] text-[#8A8477] mb-1">Client</div>
                  <select
                    value={reportClientId}
                    onChange={(e) => setReportClientId(e.target.value)}
                    className="border border-[#E2E0D8] rounded-sm px-3 py-1.5 text-sm bg-white"
                  >
                    <option value="all">All clients</option>
                    {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div className="ml-auto text-right">
                  <div className="text-[11px] text-[#8A8477]">Firm totals in range</div>
                  <div className="mono text-sm font-medium">
                    {userReport.totals.hours.toFixed(1)} hrs · {fmtMoney(userReport.totals.fees)}
                  </div>
                </div>
              </div>
            </Card>

            <Card className="p-5">
              <SectionLabel>By user</SectionLabel>
              <table>
                <thead>
                  <tr>
                    <th>Timekeeper</th><th>Entries</th><th>Hours</th><th>Fees</th><th>Billed</th><th>Unbilled</th><th>Matters</th><th></th>
                  </tr>
                </thead>
                <tbody>
                  {TIMEKEEPERS.map((tk) => {
                    const u = userReport.byUser[tk];
                    const isOpen = expandedTimekeeper === tk;
                    return (
                      <React.Fragment key={tk}>
                        <tr className="cursor-pointer hover:bg-[#F7F6F2]" onClick={() => setExpandedTimekeeper(isOpen ? null : tk)}>
                          <td className="font-medium">{tk}</td>
                          <td className="mono">{u.entries}</td>
                          <td className="mono">{u.hours.toFixed(1)}</td>
                          <td className="mono">{fmtMoney(u.fees)}</td>
                          <td className="mono">{fmtMoney(u.billed)}</td>
                          <td className="mono">{fmtMoney(u.unbilled)}</td>
                          <td>{u.matters.size}</td>
                          <td className="text-[#8A8477]">{isOpen ? "▾" : "▸"}</td>
                        </tr>
                        {isOpen && (
                          <tr>
                            <td colSpan={8} className="bg-[#F7F6F2] p-0">
                              {u.rows.length === 0 ? (
                                <div className="px-4 py-3 text-[12px] text-[#8A8477]">No entries in this range.</div>
                              ) : (
                                <table>
                                  <thead>
                                    <tr><th>Date</th><th>Client</th><th>Matter</th><th>Hours</th><th>Fee</th><th>Description</th><th>Status</th></tr>
                                  </thead>
                                  <tbody>
                                    {u.rows
                                      .slice()
                                      .sort((a, b) => (a.date < b.date ? 1 : -1))
                                      .map((r) => (
                                        <tr key={r.id}>
                                          <td className="mono">{fmtDate(r.date)}</td>
                                          <td>{r.client}</td>
                                          <td>{r.matter}</td>
                                          <td className="mono">{r.hours.toFixed(1)}</td>
                                          <td className="mono">{fmtMoney(r.fee)}</td>
                                          <td>{r.desc}</td>
                                          <td>{r.billed ? <Stamp tone="forest">Billed</Stamp> : <span className="text-[11px] text-[#8A8477]">Unbilled</span>}</td>
                                        </tr>
                                      ))}
                                  </tbody>
                                </table>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </Card>
          </div>
        )}

        {view === "clients" && (
          <div>
            <div className="flex items-center justify-between mb-6">
              <h1 className="serif text-2xl font-semibold">Clients &amp; Matters</h1>
              <button
                onClick={() => setShowNewClient(true)}
                className="text-xs font-semibold px-3 py-2 bg-[#14213D] text-[#EDEDE7] rounded-sm hover:bg-[#1F2E4D]"
              >
                + New client account
              </button>
            </div>

            {showNewClient && (
              <NewClientForm onCancel={() => setShowNewClient(false)} onSubmit={addClient} />
            )}

            <div className="grid grid-cols-[260px_1fr] gap-5">
              <Card className="p-3 h-fit">
                <SectionLabel>Client accounts</SectionLabel>
                {clients.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      setSelectedClientId(c.id);
                      setSelectedMatterId(c.matters[0]?.id || null);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-sm mb-1 text-sm ${
                      selectedClientId === c.id ? "bg-[#F1EFE7] font-semibold" : "hover:bg-[#F7F6F2]"
                    }`}
                  >
                    <div>{c.name}</div>
                    <div className="mono text-[11px] text-[#8A8477]">{c.number}</div>
                  </button>
                ))}
              </Card>

              <Card className="p-5">
                {selectedClient && (
                  <>
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <div className="serif text-lg font-semibold">{selectedClient.name}</div>
                        <div className="mono text-[12px] text-[#8A8477]">{selectedClient.number}</div>
                      </div>
                      <button
                        onClick={() => setShowNewMatter(true)}
                        className="text-xs font-semibold px-3 py-1.5 border border-[#14213D] rounded-sm hover:bg-[#F7F6F2]"
                      >
                        + Open matter
                      </button>
                    </div>

                    {showNewMatter && (
                      <NewMatterForm onCancel={() => setShowNewMatter(false)} onSubmit={addMatter} />
                    )}

                    <table>
                      <thead>
                        <tr>
                          <th>Matter #</th>
                          <th>Title</th>
                          <th>Method</th>
                          <th>Rate</th>
                          <th>Trust</th>
                          <th>Unbilled WIP</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedClient.matters.map((m) => (
                          <tr
                            key={m.id}
                            className="cursor-pointer hover:bg-[#F7F6F2]"
                            onClick={() => {
                              setSelectedMatterId(m.id);
                              navigate("entry");
                            }}
                          >
                            <td className="mono">{m.number}</td>
                            <td className="font-medium">{m.title}</td>
                            <td><Stamp tone="brass">{m.billingMethod || "Hourly"}</Stamp></td>
                            <td className="mono">{fmtMoney(m.rate)}/hr</td>
                            <td className="mono">{fmtMoney(m.trustBalance)}</td>
                            <td className="mono">
                              {fmtMoney(m.time.filter((t) => !t.billed).reduce((s, t) => s + t.hours * m.rate, 0))}
                            </td>
                          </tr>
                        ))}
                        {selectedClient.matters.length === 0 && (
                          <tr>
                            <td colSpan={6} className="text-center text-[#8A8477] py-6">
                              No matters yet — open one to start tracking trust and billing.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </>
                )}
              </Card>
            </div>
          </div>
        )}

        {view === "trust" && selectedMatter && (
          <div>
            <h1 className="serif text-2xl font-semibold mb-1">Trust Ledger</h1>
            <p className="text-sm text-[#5B5546] mb-6">
              {selectedClient.name} · {selectedMatter.title} <span className="mono text-[#8A8477]">({selectedMatter.number})</span>
            </p>

            <MatterPicker clients={clients} selectedClientId={selectedClientId} selectedMatterId={selectedMatterId}
              onClient={(id) => { setSelectedClientId(id); const c = clients.find(c=>c.id===id); setSelectedMatterId(c.matters[0]?.id || null); }}
              onMatter={setSelectedMatterId} />

            <div className="grid grid-cols-[1fr_320px] gap-5 mt-5">
              <Card className="p-5">
                <div className="flex items-center justify-between mb-3">
                  <SectionLabel>Ledger entries</SectionLabel>
                  <Stamp tone={selectedMatter.trustBalance > 0 ? "forest" : "danger"}>
                    Balance {fmtMoney(selectedMatter.trustBalance)}
                  </Stamp>
                </div>
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Type</th>
                      <th>Memo</th>
                      <th>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedMatter.trustTx.map((t) => (
                      <tr key={t.id}>
                        <td className="mono">{fmtDate(t.date)}</td>
                        <td className="capitalize">{t.type}</td>
                        <td>{t.memo}</td>
                        <td className="mono" style={{ color: t.type === "deposit" ? "#1F4D3D" : "#7A2E2E" }}>
                          {t.type === "deposit" ? "+" : "−"}{fmtMoney(t.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>

              <Card className="p-5 h-fit">
                <SectionLabel>Post a transaction</SectionLabel>
                {!pendingTrust ? (
                  <form onSubmit={reviewTrustTx} className="flex flex-col gap-3">
                    <div className="flex gap-2">
                      {["deposit", "disbursement"].map((t) => (
                        <button
                          type="button"
                          key={t}
                          onClick={() => setTrustForm((f) => ({ ...f, type: t }))}
                          className={`flex-1 text-xs py-2 rounded-sm border capitalize ${
                            trustForm.type === t ? "bg-[#14213D] text-[#EDEDE7] border-[#14213D]" : "border-[#E2E0D8] text-[#5B5546]"
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                    <input
                      type="number" step="0.01" placeholder="Amount"
                      value={trustForm.amount}
                      onChange={(e) => setTrustForm((f) => ({ ...f, amount: e.target.value }))}
                      className="border border-[#E2E0D8] rounded-sm px-3 py-2 text-sm mono"
                    />
                    <input
                      type="text" placeholder="Memo"
                      value={trustForm.memo}
                      onChange={(e) => setTrustForm((f) => ({ ...f, memo: e.target.value }))}
                      className="border border-[#E2E0D8] rounded-sm px-3 py-2 text-sm"
                    />
                    <button type="submit" className="bg-[#14213D] text-white text-sm font-semibold py-2 rounded-sm hover:bg-[#1F2E4D]">
                      Submit
                    </button>
                  </form>
                ) : (
                  <GLReview
                    lines={pendingTrust.lines}
                    onConfirm={confirmTrustTx}
                    onCancel={() => setPendingTrust(null)}
                    confirmLabel="Post transaction"
                  />
                )}
              </Card>
            </div>
          </div>
        )}

        {view === "subledger" && selectedMatter && (
          <div>
            <h1 className="serif text-2xl font-semibold mb-1">Sub Ledger</h1>
            <p className="text-sm text-[#5B5546] mb-6">
              Every financial transaction posted against {selectedClient.name} · {selectedMatter.title}{" "}
              <span className="mono text-[#8A8477]">({selectedMatter.number})</span> — the detail behind the General Ledger control accounts.
            </p>

            <MatterPicker clients={clients} selectedClientId={selectedClientId} selectedMatterId={selectedMatterId}
              onClient={(id) => { setSelectedClientId(id); const c = clients.find(c=>c.id===id); setSelectedMatterId(c.matters[0]?.id || null); }}
              onMatter={setSelectedMatterId} />

            <Card className="p-5 mt-5">
              <SectionLabel>Transaction history</SectionLabel>
              <table>
                <thead>
                  <tr><th>Date</th><th>Source</th><th>Memo</th><th>Debit</th><th>Credit</th></tr>
                </thead>
                <tbody>
                  {glEntries
                    .filter((e) => e.matterId === selectedMatter.id)
                    .sort((a, b) => (a.date < b.date ? 1 : -1))
                    .flatMap((e) =>
                      e.lines.map((l, idx) => (
                        <tr key={`${e.id}-${idx}`}>
                          <td className="mono">{fmtDate(e.date)}</td>
                          <td><Stamp tone={e.source === "Trust" ? "forest" : "brass"}>{e.source}</Stamp></td>
                          <td>
                            {e.memo}
                            <span className="text-[11px] text-[#8A8477]"> — {accountName(l.account)}</span>
                          </td>
                          <td className="mono">{l.debit ? fmtMoney(l.debit) : ""}</td>
                          <td className="mono">{l.credit ? fmtMoney(l.credit) : ""}</td>
                        </tr>
                      ))
                    )}
                  {glEntries.filter((e) => e.matterId === selectedMatter.id).length === 0 && (
                    <tr><td colSpan={5} className="text-center text-[#8A8477] py-6">No transactions posted on this matter yet.</td></tr>
                  )}
                </tbody>
              </table>
            </Card>
          </div>
        )}

        {view === "gl" && (
          <div>
            <h1 className="serif text-2xl font-semibold mb-1">General Ledger</h1>
            <p className="text-sm text-[#5B5546] mb-6">Firm-wide chart of accounts and the full posted journal.</p>

            <div className="grid grid-cols-2 gap-4 mb-5">
              <Card className="p-4">
                <SectionLabel>Trial balance</SectionLabel>
                <div className="flex justify-between text-sm mono mb-1">
                  <span>Total debits</span><span>{fmtMoney(trialTotals.debit)}</span>
                </div>
                <div className="flex justify-between text-sm mono mb-2">
                  <span>Total credits</span><span>{fmtMoney(trialTotals.credit)}</span>
                </div>
                <Stamp tone={Math.abs(trialTotals.debit - trialTotals.credit) < 0.005 ? "forest" : "danger"}>
                  {Math.abs(trialTotals.debit - trialTotals.credit) < 0.005 ? "In balance" : "Out of balance"}
                </Stamp>
              </Card>
              <Card className="p-4">
                <SectionLabel>Trust reconciliation</SectionLabel>
                <div className="flex justify-between text-sm mono mb-1">
                  <span>GL Trust Liability (2000)</span><span>{fmtMoney(trustControlCheck.glTrust)}</span>
                </div>
                <div className="flex justify-between text-sm mono mb-2">
                  <span>Sum of trust sub-ledgers</span><span>{fmtMoney(trustControlCheck.subledgerTrust)}</span>
                </div>
                <Stamp tone={trustControlCheck.tied ? "forest" : "danger"}>
                  {trustControlCheck.tied ? "Tied out" : "Out of tie"}
                </Stamp>
              </Card>
            </div>

            <Card className="p-5 mb-5">
              <SectionLabel>Chart of accounts</SectionLabel>
              <table>
                <thead>
                  <tr><th>Code</th><th>Account</th><th>Type</th><th>Debit</th><th>Credit</th><th>Balance</th></tr>
                </thead>
                <tbody>
                  {glBalances.map((a) => (
                    <tr key={a.code}>
                      <td className="mono">{a.code}</td>
                      <td className="font-medium">{a.name}</td>
                      <td>{a.type}</td>
                      <td className="mono">{fmtMoney(a.debit)}</td>
                      <td className="mono">{fmtMoney(a.credit)}</td>
                      <td className="mono font-medium">{fmtMoney(a.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>

            <Card className="p-5">
              <SectionLabel>Journal</SectionLabel>
              <table>
                <thead>
                  <tr><th>Date</th><th>Source</th><th>Ref</th><th>Memo</th><th>Account</th><th>Debit</th><th>Credit</th></tr>
                </thead>
                <tbody>
                  {glEntries
                    .slice()
                    .sort((a, b) => (a.date < b.date ? 1 : -1))
                    .flatMap((e) =>
                      e.lines.map((l, idx) => (
                        <tr key={`${e.id}-${idx}`}>
                          <td className="mono">{idx === 0 ? fmtDate(e.date) : ""}</td>
                          <td>{idx === 0 ? <Stamp tone={e.source === "Trust" ? "forest" : "brass"}>{e.source}</Stamp> : ""}</td>
                          <td className="mono">{idx === 0 ? e.ref : ""}</td>
                          <td>{idx === 0 ? e.memo : ""}</td>
                          <td className="mono text-[#5B5546]">{l.account} · {accountName(l.account)}</td>
                          <td className="mono">{l.debit ? fmtMoney(l.debit) : ""}</td>
                          <td className="mono">{l.credit ? fmtMoney(l.credit) : ""}</td>
                        </tr>
                      ))
                    )}
                </tbody>
              </table>
            </Card>
          </div>
        )}

        {view === "entry" && selectedMatter && (
          <div>
            <Wordmark tagline="Time & Cost Entry" />
            <p className="text-sm text-[#5B5546] mb-2 text-center">
              {selectedClient.name} · {selectedMatter.title} <span className="mono text-[#8A8477]">({selectedMatter.number})</span>
            </p>
            <EncryptedBadge />

            <div className="mt-6">
              <MatterPicker clients={clients} selectedClientId={selectedClientId} selectedMatterId={selectedMatterId}
                onClient={(id) => { setSelectedClientId(id); const c = clients.find(c=>c.id===id); setSelectedMatterId(c.matters[0]?.id || null); }}
                onMatter={setSelectedMatterId} />
            </div>

            <div className="grid grid-cols-[1fr_320px] gap-5 mt-5">
              <Card className="p-5">
                <SectionLabel>Time entries</SectionLabel>
                <table>
                  <thead>
                    <tr><th>Date</th><th>Biller</th><th>Hours</th><th>Description</th><th>Amount</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {selectedMatter.time.map((t) => (
                      <tr key={t.id}>
                        <td className="mono">{fmtDate(t.date)}</td>
                        <td>{t.biller}</td>
                        <td className="mono">{t.hours.toFixed(1)}</td>
                        <td>{t.desc}</td>
                        <td className="mono">{fmtMoney(t.hours * selectedMatter.rate)}</td>
                        <td>{t.billed ? <Stamp tone="forest">Billed</Stamp> : <span className="text-[11px] text-[#8A8477]">Unbilled</span>}</td>
                      </tr>
                    ))}
                    {selectedMatter.time.length === 0 && (
                      <tr><td colSpan={6} className="text-center text-[#8A8477] py-6">No time recorded yet.</td></tr>
                    )}
                  </tbody>
                </table>

                <div className="mt-8">
                  <SectionLabel>Cost entries</SectionLabel>
                </div>
                <table>
                  <thead>
                    <tr><th>Date</th><th>Category</th><th>Description</th><th>Amount</th><th>Billable</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {(selectedMatter.costs || []).map((c) => (
                      <tr key={c.id}>
                        <td className="mono">{fmtDate(c.date)}</td>
                        <td>{c.category}</td>
                        <td>{c.desc}</td>
                        <td className="mono">{fmtMoney(c.amount)}</td>
                        <td>{c.billable ? <span className="text-[11px] text-[#5B5546]">Billable</span> : <span className="text-[11px] text-[#8A8477]">No-charge</span>}</td>
                        <td>
                          {!c.billable ? (
                            <span className="text-[11px] text-[#8A8477]">—</span>
                          ) : c.billed ? (
                            <Stamp tone="forest">Billed</Stamp>
                          ) : (
                            <span className="text-[11px] text-[#8A8477]">Unbilled</span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {(selectedMatter.costs || []).length === 0 && (
                      <tr><td colSpan={6} className="text-center text-[#8A8477] py-6">No costs recorded yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </Card>

              <div className="flex flex-col gap-4">
                <SkillsPanel
                  title="Time & Cost Skills"
                  groups={TIME_COST_SKILL_GROUPS}
                  query={timeCostSkillQuery}
                  setQuery={setTimeCostSkillQuery}
                  onPick={applyTimeCostSkill}
                  openGroups={timeCostSkillGroupsOpen}
                  toggleGroup={toggleTimeCostSkillGroup}
                />

                <Card className="p-5 h-fit">
                <div className="flex gap-2 mb-4">
                  {["time", "cost"].map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setEntryTab(t)}
                      className={`flex-1 text-xs py-2 rounded-sm border capitalize ${
                        entryTab === t ? "bg-[#14213D] text-[#EDEDE7] border-[#14213D]" : "border-[#E2E0D8] text-[#5B5546]"
                      }`}
                    >
                      Log {t}
                    </button>
                  ))}
                </div>

                {entryTab === "time" ? (
                  !pendingTime ? (
                    <form onSubmit={reviewTimeEntry} className="flex flex-col gap-3">
                      <select
                        value={timeForm.biller}
                        onChange={(e) => setTimeForm((f) => ({ ...f, biller: e.target.value }))}
                        className="border border-[#E2E0D8] rounded-sm px-3 py-2 text-sm bg-white"
                      >
                        {TIMEKEEPERS.map((tk) => <option key={tk} value={tk}>{tk}</option>)}
                      </select>
                      <input
                        type="number" step="0.1" placeholder="Hours"
                        value={timeForm.hours}
                        onChange={(e) => setTimeForm((f) => ({ ...f, hours: e.target.value }))}
                        className="border border-[#E2E0D8] rounded-sm px-3 py-2 text-sm mono"
                      />
                      <textarea
                        placeholder="Description"
                        value={timeForm.desc}
                        onChange={(e) => setTimeForm((f) => ({ ...f, desc: e.target.value }))}
                        className="border border-[#E2E0D8] rounded-sm px-3 py-2 text-sm h-20"
                      />
                      <div className="text-[11px] text-[#8A8477] mono">
                        {timeForm.hours ? fmtMoney(parseFloat(timeForm.hours || 0) * selectedMatter.rate) : "—"} at {fmtMoney(selectedMatter.rate)}/hr
                      </div>
                      <button type="submit" className="bg-[#14213D] text-white text-sm font-semibold py-2 rounded-sm hover:bg-[#1F2E4D]">
                        Submit
                      </button>
                    </form>
                  ) : (
                    <EntryReview
                      label="Review time entry"
                      rows={[
                        ["Timekeeper", pendingTime.biller],
                        ["Hours", pendingTime.hours.toFixed(1)],
                        ["Rate", `${fmtMoney(selectedMatter.rate)}/hr`],
                        ["Amount", fmtMoney(pendingTime.hours * selectedMatter.rate)],
                        ["Description", pendingTime.desc],
                      ]}
                      onConfirm={confirmTimeEntry}
                      onCancel={() => setPendingTime(null)}
                      confirmLabel="Post time entry"
                    />
                  )
                ) : !pendingCost ? (
                  <form onSubmit={reviewCostEntry} className="flex flex-col gap-3">
                    <select
                      value={costForm.category}
                      onChange={(e) => setCostForm((f) => ({ ...f, category: e.target.value }))}
                      className="border border-[#E2E0D8] rounded-sm px-3 py-2 text-sm bg-white"
                    >
                      {COST_CATEGORIES.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
                    </select>
                    <input
                      type="text" placeholder="Description"
                      value={costForm.desc}
                      onChange={(e) => setCostForm((f) => ({ ...f, desc: e.target.value }))}
                      className="border border-[#E2E0D8] rounded-sm px-3 py-2 text-sm"
                    />
                    <input
                      type="number" step="0.01" placeholder="Amount"
                      value={costForm.amount}
                      onChange={(e) => setCostForm((f) => ({ ...f, amount: e.target.value }))}
                      className="border border-[#E2E0D8] rounded-sm px-3 py-2 text-sm mono"
                    />
                    <label className="flex items-center gap-2 text-xs text-[#5B5546]">
                      <input
                        type="checkbox"
                        checked={costForm.billable}
                        onChange={(e) => setCostForm((f) => ({ ...f, billable: e.target.checked }))}
                      />
                      Billable to client
                    </label>
                    <button type="submit" className="bg-[#14213D] text-white text-sm font-semibold py-2 rounded-sm hover:bg-[#1F2E4D]">
                      Submit
                    </button>
                  </form>
                ) : (
                  <EntryReview
                    label="Review cost entry"
                    rows={[
                      ["Category", pendingCost.category],
                      ["Amount", fmtMoney(pendingCost.amount)],
                      ["Billable", pendingCost.billable ? "Yes" : "No — no charge"],
                      ["Description", pendingCost.desc],
                    ]}
                    onConfirm={confirmCostEntry}
                    onCancel={() => setPendingCost(null)}
                    confirmLabel="Post cost entry"
                  />
                )}
              </Card>
              </div>
            </div>

          </div>
        )}

        {view === "billing" && selectedMatter && (
          <div>
            <Wordmark tagline="Billing Assistant" />
            <p className="text-sm text-[#5B5546] mb-2 text-center max-w-xl mx-auto">
              Ask the assistant to find or edit any invoice across the firm — edits are checked against the client's billing guidelines before they post.
            </p>
            <EncryptedBadge />

            <div className="grid grid-cols-[1fr_280px] gap-5 mt-6">
              <Card className="p-0 flex flex-col" style={{ height: "560px" }}>
                <div className="px-4 py-3 border-b border-[#E2E0D8] flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full bg-[#14213D] flex items-center justify-center text-[#EDEDE7] text-[11px] font-semibold">FO</div>
                  <div className="text-sm font-semibold">Billing Assistant</div>
                  <button
                    onClick={startNewBillingChat}
                    className="ml-auto text-[11px] font-semibold text-[#5B5546] hover:text-[#14213D] border border-[#E2E0D8] rounded-full px-3 py-1"
                  >
                    + New chat
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-3">
                  {chatMessages.map((msg) => (
                    <div key={msg.id} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                      <div className={`max-w-[85%] ${msg.role === "user" ? "" : "w-full"}`}>
                        <div
                          className={`text-sm px-3 py-2 rounded-sm ${
                            msg.role === "user" ? "bg-[#14213D] text-[#EDEDE7]" : "bg-[#F1EFE7] text-[#14213D]"
                          }`}
                        >
                          {msg.text}
                        </div>

                        {msg.matches && msg.matches.length > 0 && (
                          <div className="mt-2 flex flex-col gap-2">
                            {msg.matches.map((invId) => {
                              const inv = invoices.find((i) => i.id === invId);
                              if (!inv) return null;
                              const c = clients.find((c) => c.id === inv.clientId);
                              const m = c?.matters.find((m) => m.id === inv.matterId);
                              const compliance = checkInvoiceCompliance(inv);
                              return (
                                <Card key={invId} className="p-3">
                                  <div className="flex items-center justify-between mb-1">
                                    <span className="mono font-semibold text-sm">{inv.number}</span>
                                    <Stamp tone={inv.status === "paid" ? "forest" : "brass"}>{inv.status}</Stamp>
                                  </div>
                                  <div className="text-[12px] text-[#5B5546] mb-1">{c?.name} · {m?.title}</div>
                                  <div className="mono text-sm font-medium mb-1">{fmtMoney(inv.amount)}</div>
                                  {inv.note && <div className="text-[11px] text-[#8A8477] italic mb-1">Note: {inv.note}</div>}
                                  <div className="flex items-center justify-between mt-1">
                                    {compliance.violations.length > 0 ? (
                                      <Stamp tone="danger">{compliance.violations.length} guideline issue{compliance.violations.length > 1 ? "s" : ""}</Stamp>
                                    ) : (
                                      <Stamp tone="forest">Meets billing guidelines</Stamp>
                                    )}
                                    {inv.status !== "paid" && (
                                      <button
                                        onClick={() => reviewPayment(inv)}
                                        className="text-[11px] font-semibold text-[#1F4D3D] hover:underline"
                                      >
                                        Mark paid
                                      </button>
                                    )}
                                  </div>
                                </Card>
                              );
                            })}
                          </div>
                        )}

                        {msg.edit && (() => {
                          const targetInvoice = invoices.find((i) => i.number === msg.edit.invoiceNumber);
                          if (!targetInvoice) {
                            return <div className="mt-2 text-[12px] text-[#7A2E2E]">Couldn't find invoice {msg.edit.invoiceNumber}.</div>;
                          }
                          const compliance = checkInvoiceCompliance(targetInvoice);
                          const preview =
                            msg.edit.field === "amount" ? `${fmtMoney(targetInvoice.amount)} → ${fmtMoney(parseFloat(msg.edit.value))}` :
                            msg.edit.field === "status" ? `${targetInvoice.status} → ${msg.edit.value}` :
                            `Note: "${msg.edit.value}"`;
                          return (
                            <div className="border border-[#B08D57] rounded-sm p-3 bg-[#FBF8F1] mt-2">
                              <div className="text-[11px] tracking-[0.1em] uppercase text-[#8A8477] font-semibold mb-2">
                                Proposed edit — {targetInvoice.number}
                              </div>
                              <div className="text-sm mb-2">{preview}</div>
                              <div className="text-[11px] text-[#8A8477] mb-2">
                                Billing guidelines — {compliance.client?.name}: rate cap {fmtMoney(compliance.guidelines?.rateCap || 0)}/hr,
                                {" "}cost item cap {fmtMoney(compliance.guidelines?.costItemCap || 0)}, approval over {fmtMoney(compliance.guidelines?.approvalThreshold || 0)}
                              </div>
                              {compliance.violations.length > 0 && (
                                <div className="mb-2">
                                  {compliance.violations.map((v, idx) => (
                                    <div key={idx} className="text-[12px] text-[#7A2E2E] mb-0.5">⚠ {v}</div>
                                  ))}
                                </div>
                              )}
                              {compliance.notes.length > 0 && (
                                <div className="mb-2">
                                  {compliance.notes.map((n, idx) => (
                                    <div key={idx} className="text-[12px] text-[#8A8477] mb-0.5">ⓘ {n}</div>
                                  ))}
                                </div>
                              )}
                              <div className="flex gap-2 mt-2">
                                <button
                                  onClick={() => {
                                    applyInvoiceEdit(targetInvoice, msg.edit.field, msg.edit.value, msg.edit.reason);
                                    setChatMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, edit: { ...m.edit, applied: true } } : m)));
                                  }}
                                  disabled={msg.edit.applied}
                                  className="flex-1 bg-[#1F4D3D] text-white text-sm font-semibold py-1.5 rounded-sm hover:bg-[#173B2F] disabled:opacity-50"
                                >
                                  {msg.edit.applied ? "Applied" : "Apply edit"}
                                </button>
                                {!msg.edit.applied && (
                                  <button
                                    onClick={() => setChatMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, edit: null } : m)))}
                                    className="text-sm px-3 py-1.5 text-[#8A8477] hover:text-[#5B5546]"
                                  >
                                    Dismiss
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })()}

                        {msg.generate && (() => {
                          const client = clients.find((c) => c.id === msg.generate.clientId);
                          const matter = client?.matters.find((m) => m.id === msg.generate.matterId);
                          if (!client || !matter) {
                            return <div className="mt-2 text-[12px] text-[#7A2E2E]">That matter no longer exists.</div>;
                          }
                          const { timeAmount, costAmount, amount, lines, hasUnbilled } = computeInvoiceLines(matter);
                          if (!hasUnbilled) {
                            return <div className="mt-2 text-[12px] text-[#8A8477]">No unbilled time or costs remain on {matter.title} — nothing to invoice.</div>;
                          }
                          const g = client.billingGuidelines || {};
                          const violations = [];
                          if (g.rateCap && matter.rate > g.rateCap) violations.push(`Matter rate ${fmtMoney(matter.rate)}/hr exceeds ${client.name}'s rate cap of ${fmtMoney(g.rateCap)}/hr.`);
                          const notes = [];
                          if (g.approvalThreshold && amount > g.approvalThreshold) notes.push(`Invoice total exceeds ${fmtMoney(g.approvalThreshold)} — requires manager approval before sending.`);
                          return (
                            <div className="border border-[#B08D57] rounded-sm p-3 bg-[#FBF8F1] mt-2">
                              <div className="text-[11px] tracking-[0.1em] uppercase text-[#8A8477] font-semibold mb-2">
                                Draft invoice — {client.name} · {matter.title}
                              </div>
                              <div className="text-sm mb-1">Fees: {fmtMoney(timeAmount)} · Costs: {fmtMoney(costAmount)}</div>
                              <div className="text-sm font-medium mb-2">Total: {fmtMoney(amount)}</div>
                              <table className="mb-2">
                                <thead><tr><th>Account</th><th>Debit</th><th>Credit</th></tr></thead>
                                <tbody>
                                  {lines.map((l, i) => (
                                    <tr key={i}>
                                      <td className="mono">{l.account} · {ACCOUNTS.find((a) => a.code === l.account)?.name}</td>
                                      <td className="mono">{l.debit ? fmtMoney(l.debit) : ""}</td>
                                      <td className="mono">{l.credit ? fmtMoney(l.credit) : ""}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                              {violations.length > 0 && (
                                <div className="mb-2">
                                  {violations.map((v, idx) => (
                                    <div key={idx} className="text-[12px] text-[#7A2E2E] mb-0.5">⚠ {v}</div>
                                  ))}
                                </div>
                              )}
                              {notes.length > 0 && (
                                <div className="mb-2">
                                  {notes.map((n, idx) => (
                                    <div key={idx} className="text-[12px] text-[#8A8477] mb-0.5">ⓘ {n}</div>
                                  ))}
                                </div>
                              )}
                              <div className="flex gap-2 mt-2">
                                <button
                                  onClick={() => {
                                    const number = generateInvoiceFromChat(client.id, matter.id);
                                    if (number) {
                                      setChatMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, generate: { ...m.generate, applied: true, number } } : m)));
                                    }
                                  }}
                                  disabled={msg.generate.applied}
                                  className="flex-1 bg-[#1F4D3D] text-white text-sm font-semibold py-1.5 rounded-sm hover:bg-[#173B2F] disabled:opacity-50"
                                >
                                  {msg.generate.applied ? `Generated ${msg.generate.number}` : "Generate invoice"}
                                </button>
                                {!msg.generate.applied && (
                                  <button
                                    onClick={() => setChatMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, generate: null } : m)))}
                                    className="text-sm px-3 py-1.5 text-[#8A8477] hover:text-[#5B5546]"
                                  >
                                    Dismiss
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  ))}
                  {chatLoading && <div className="text-[12px] text-[#8A8477]">Billing assistant is thinking…</div>}
                </div>

                {recentQueries.length > 0 && (
                  <div className="px-3 pt-2 flex items-center gap-2 flex-wrap border-t border-[#F1EFE7]">
                    <span className="text-[10px] tracking-[0.1em] uppercase text-[#8A8477] font-semibold">Recent</span>
                    {recentQueries.map((q, i) => (
                      <button
                        key={i}
                        onClick={() => sendChatMessage(q)}
                        className="text-[11px] px-2.5 py-1 rounded-full border border-[#E2E0D8] text-[#5B5546] hover:bg-[#F7F6F2] truncate max-w-[160px]"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={(e) => { e.preventDefault(); sendChatMessage(chatInput); }}
                  className="p-3"
                >
                  <div className="flex items-center gap-2 border border-[#E2E0D8] rounded-full px-2 py-1.5 mb-2 bg-white">
                    <input
                      type="text"
                      placeholder='Try "generate invoice for Meridian Tooling" or "unpaid invoices for Coastal"'
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      className="flex-1 px-2 py-1 text-sm outline-none bg-transparent"
                    />
                    <button
                      type="submit"
                      disabled={chatLoading}
                      className="w-8 h-8 rounded-full bg-[#14213D] text-white flex items-center justify-center hover:bg-[#1F2E4D] disabled:opacity-50 shrink-0"
                      title="Send"
                    >
                      ↵
                    </button>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button type="button" disabled title="Attach a document" className="text-[11px] px-2.5 py-1 rounded-full border border-[#E2E0D8] text-[#8A8477] cursor-not-allowed">
                      + Add
                    </button>
                    <select
                      value={billingScope}
                      onChange={(e) => setBillingScope(e.target.value)}
                      className="text-[11px] px-2.5 py-1 rounded-full border border-[#E2E0D8] text-[#5B5546] bg-white"
                      title="Limit search to a client"
                    >
                      <option value="all">All clients</option>
                      {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <button type="button" disabled title="Formatting" className="text-[11px] px-2.5 py-1 rounded-full border border-[#E2E0D8] text-[#8A8477] cursor-not-allowed">
                      Aa
                    </button>
                    <button type="button" disabled title="Voice input" className="text-[11px] px-2.5 py-1 rounded-full border border-[#E2E0D8] text-[#8A8477] cursor-not-allowed">
                      🎤
                    </button>
                  </div>
                </form>
              </Card>

              <div className="flex flex-col gap-4">
                <SkillsPanel
                  title="Billing Skills"
                  groups={BILLING_SKILL_GROUPS}
                  query={billingSkillQuery}
                  setQuery={setBillingSkillQuery}
                  onPick={applyBillingSkill}
                  openGroups={billingSkillGroupsOpen}
                  toggleGroup={toggleBillingSkillGroup}
                />

              <Card className="p-5 h-fit">
                <SectionLabel>Billing method</SectionLabel>
                <div className="mb-3">
                  <Stamp tone="brass">{selectedMatter.billingMethod || "Hourly"}</Stamp>
                </div>
                <div className="text-sm text-[#5B5546] mb-4">
                  {(selectedMatter.billingMethod || "Hourly") === "Hourly" && `Billed at ${fmtMoney(selectedMatter.rate)}/hr against logged time and billable costs.`}
                  {selectedMatter.billingMethod === "Flat Fee" && "Billed as a fixed fee, with billable costs passed through separately."}
                  {selectedMatter.billingMethod === "Contingency" && "Fee contingent on outcome; costs may still be advanced and passed through."}
                  {selectedMatter.billingMethod === "Blended Rate" && "Single blended rate applied across billers on this matter."}
                </div>

                <SectionLabel>Billing guidelines — {selectedClient.name}</SectionLabel>
                <div className="text-[12px] text-[#5B5546] mb-1">Rate cap: {fmtMoney(selectedClient.billingGuidelines?.rateCap || 0)}/hr</div>
                <div className="text-[12px] text-[#5B5546] mb-1">Cost item cap: {fmtMoney(selectedClient.billingGuidelines?.costItemCap || 0)}</div>
                <div className="text-[12px] text-[#5B5546] mb-4">Approval over: {fmtMoney(selectedClient.billingGuidelines?.approvalThreshold || 0)}</div>

                <SectionLabel>Unbilled on this matter</SectionLabel>
                <div className="text-sm mono mb-1">
                  Fees: {fmtMoney(selectedMatter.time.filter((t) => !t.billed).reduce((s, t) => s + t.hours * selectedMatter.rate, 0))}
                </div>
                <div className="text-sm mono mb-4">
                  Costs: {fmtMoney((selectedMatter.costs || []).filter((c) => !c.billed && c.billable).reduce((s, c) => s + c.amount, 0))}
                </div>
                {!pendingInvoice ? (
                  <button
                    onClick={() => reviewInvoice(selectedMatter)}
                    className="w-full text-xs font-semibold px-3 py-2 bg-[#B08D57] text-white rounded-sm hover:bg-[#9A7A49]"
                  >
                    Submit for invoice
                  </button>
                ) : (
                  <GLReview
                    lines={pendingInvoice.lines}
                    onConfirm={confirmInvoice}
                    onCancel={() => setPendingInvoice(null)}
                    confirmLabel="Generate invoice"
                  />
                )}
                {pendingPayment && (
                  <GLReview
                    lines={pendingPayment.lines}
                    onConfirm={confirmPayment}
                    onCancel={() => setPendingPayment(null)}
                    confirmLabel={`Post payment for ${pendingPayment.invoice.number}`}
                  />
                )}
              </Card>
              </div>
            </div>
          </div>
        )}
      </main>
      </div>
    </div>
  );
}

function MatterPicker({ clients, selectedClientId, selectedMatterId, onClient, onMatter }) {
  const client = clients.find((c) => c.id === selectedClientId);
  return (
    <div className="flex gap-3">
      <select
        value={selectedClientId}
        onChange={(e) => onClient(e.target.value)}
        className="border border-[#E2E0D8] rounded-sm px-3 py-2 text-sm bg-white"
      >
        {clients.map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
      </select>
      <select
        value={selectedMatterId || ""}
        onChange={(e) => onMatter(e.target.value)}
        className="border border-[#E2E0D8] rounded-sm px-3 py-2 text-sm bg-white"
      >
        {client?.matters.map((m) => (
          <option key={m.id} value={m.id}>{m.number} — {m.title}</option>
        ))}
      </select>
    </div>
  );
}

function NewClientForm({ onCancel, onSubmit }) {
  const [name, setName] = useState("");
  return (
    <Card className="p-4 mb-5">
      <form
        onSubmit={(e) => { e.preventDefault(); if (name.trim()) onSubmit(name.trim()); }}
        className="flex gap-2 items-center"
      >
        <input
          autoFocus placeholder="Client name" value={name}
          onChange={(e) => setName(e.target.value)}
          className="border border-[#E2E0D8] rounded-sm px-3 py-2 text-sm flex-1"
        />
        <button type="submit" className="text-xs font-semibold px-3 py-2 bg-[#14213D] text-white rounded-sm">Create</button>
        <button type="button" onClick={onCancel} className="text-xs px-3 py-2 text-[#8A8477]">Cancel</button>
      </form>
    </Card>
  );
}

function NewMatterForm({ onCancel, onSubmit }) {
  const [title, setTitle] = useState("");
  const [billingMethod, setBillingMethod] = useState(BILLING_METHODS[0]);
  return (
    <Card className="p-4 mb-4">
      <form
        onSubmit={(e) => { e.preventDefault(); if (title.trim()) onSubmit(title.trim(), billingMethod); }}
        className="flex gap-2 items-center"
      >
        <input
          autoFocus placeholder="Matter title" value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="border border-[#E2E0D8] rounded-sm px-3 py-2 text-sm flex-1"
        />
        <select
          value={billingMethod}
          onChange={(e) => setBillingMethod(e.target.value)}
          className="border border-[#E2E0D8] rounded-sm px-3 py-2 text-sm bg-white"
        >
          {BILLING_METHODS.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
        <button type="submit" className="text-xs font-semibold px-3 py-2 bg-[#14213D] text-white rounded-sm">Open</button>
        <button type="button" onClick={onCancel} className="text-xs px-3 py-2 text-[#8A8477]">Cancel</button>
      </form>
    </Card>
  );
}
