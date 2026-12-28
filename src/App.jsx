import { useEffect, useMemo, useState } from "react";
import { supabase } from "./lib/supabase.js";
import {
  Activity, ArrowDown, ArrowLeft, ArrowRight, BarChart3, Bell, Blocks,
  Check, ChevronDown, CircleHelp, ClipboardList, Copy, ExternalLink,
  FilePlus2, FileText, Globe2, LayoutDashboard, Link2, Menu, MoreHorizontal,
  Plus, Search, Settings2, Share2, Sparkles, SquarePen, Trash2, Type,
  Upload, Users, X
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";

const toDatabaseType = type => ({ short: "short_text", long: "long_text", choice: "multiple_choice", checkbox: "checkboxes" }[type] || type);
const fromDatabaseType = type => ({ short_text: "short", long_text: "long", multiple_choice: "choice", checkboxes: "checkbox" }[type] || type);
const createSlug = title => `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "form"}-${crypto.randomUUID().slice(0, 8)}`;

const starterQuestions = [
  { id: 1, type: "short", title: "Full name", required: true },
  { id: 2, type: "email", title: "Email address", required: true },
  { id: 3, type: "long", title: "Tell us a little about yourself", required: false }
];

const questionTypes = [
  ["short", "Short answer", "Aa"],
  ["long", "Long answer", "≡"],
  ["email", "Email", "@"],
  ["number", "Number", "123"],
  ["choice", "Multiple choice", "◉"],
  ["dropdown", "Dropdown", "⌄"],
  ["checkbox", "Checkboxes", "☑"],
  ["date", "Date", "▦"],
  ["rating", "Rating", "★"],
  ["file", "File upload", "↑"]
];

function App() {
  const [page, setPage] = useState("overview");
  const [forms, setForms] = useState([]);
  const [responses, setResponses] = useState([]);
  const [activeForm, setActiveForm] = useState(null);
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [formName, setFormName] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [showTypes, setShowTypes] = useState(false);
  const [preview, setPreview] = useState(false);
  const [publishPanel, setPublishPanel] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [compactMode, setCompactMode] = useState(() => window.localStorage.getItem("lf-compact-mode") === "true");
  const [backgroundStyle, setBackgroundStyle] = useState(() => window.localStorage.getItem("lf-background-style") || "soft");
  const [mobileNav, setMobileNav] = useState(false);
  const [toast, setToast] = useState("");
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState("signup");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authName, setAuthName] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState("");
  const [notificationEmail, setNotificationEmail] = useState("");
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [notificationSettingsLoading, setNotificationSettingsLoading] = useState(false);
  const [notificationSettingsSaving, setNotificationSettingsSaving] = useState(false);
  const [publicForm, setPublicForm] = useState(null);
  const [publicLoading, setPublicLoading] = useState(Boolean(new URLSearchParams(window.location.search).get("form")));
  const [publicValues, setPublicValues] = useState({});
  const [publicEmail, setPublicEmail] = useState("");
  const [publicSubmitting, setPublicSubmitting] = useState(false);
  const [publicUploading, setPublicUploading] = useState(false);
  const [publicSubmitted, setPublicSubmitted] = useState(false);
  const [publicError, setPublicError] = useState("");
  const publicSlug = new URLSearchParams(window.location.search).get("form");

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setAuthMessage(error.message);
      setUser(data.session?.user || null);
      setAuthReady(true);
    }).catch(error => {
      if (!active) return;
      setAuthMessage(error.message || "Unable to connect to your account.");
      setAuthReady(true);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user || null);
      setAuthReady(true);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setForms([]);
      setActiveForm(null);
      return;
    }
    let active = true;
    const loadForms = async () => {
      const { data, error } = await supabase.from("lf_forms").select("*, lf_questions(*)").order("updated_at", { ascending: false });
      if (!active) return;
      if (error) {
        notify(error.message);
        return;
      }
      const { data: submissionRows, error: submissionError } = await supabase.from("lf_submissions").select("form_id");
      if (submissionError) notify(submissionError.message);
      const responseCounts = (submissionRows || []).reduce((counts, row) => { counts[row.form_id] = (counts[row.form_id] || 0) + 1; return counts; }, {});
      const loaded = (data || []).map(form => ({
        id: form.id,
        slug: form.slug,
        title: form.title,
        description: form.description,
        theme: form.theme || {},
        settings: form.settings || {},
        status: form.status === "published" ? "Published" : form.status === "archived" ? "Archived" : "Draft",
        responses: responseCounts[form.id] || 0,
        updated: new Date(form.updated_at).toLocaleDateString(),
        questions: (form.lf_questions || []).sort((a, b) => a.position - b.position).map(question => ({
          id: question.id,
          type: fromDatabaseType(question.type),
          title: question.label,
          required: question.required,
          options: Array.isArray(question.options) ? question.options : [],
          placeholder: !Array.isArray(question.options) ? question.options?.placeholder || "" : ""
        }))
      }));
      setForms(loaded);
    };
    loadForms();
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    if (!user) {
      setResponses([]);
      return;
    }
    let active = true;
    const loadResponses = async () => {
      const { data, error } = await supabase.from("lf_submissions").select("*, lf_forms(title), lf_answers(*, lf_questions(label))").order("submitted_at", { ascending: false });
      if (!active) return;
      if (error) {
        notify(error.message);
        return;
      }
      setResponses(data || []);
    };
    loadResponses();
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    if (!user || !activeForm?.id || !activeForm?.slug) return;
    const timer = window.setTimeout(async () => {
      const { error: formError } = await supabase.from("lf_forms").update({
        title: activeForm.title,
        description: activeForm.description || "",
        status: activeForm.status === "Published" ? "published" : "draft",
        theme: activeForm.theme || {},
        settings: activeForm.settings || {},
        updated_at: new Date().toISOString()
      }).eq("id", activeForm.id).eq("owner_id", user.id);
      if (formError) {
        notify(formError.message);
        return;
      }
      const rows = (activeForm.questions || []).map((question, position) => ({
        id: question.id,
        form_id: activeForm.id,
        position,
        type: toDatabaseType(question.type),
        label: question.title || "Untitled question",
        required: Boolean(question.required),
        options: ["choice", "dropdown", "checkbox"].includes(question.type) ? question.options || [] : { placeholder: question.placeholder || "" }
      }));
      if (rows.length) {
        const { error } = await supabase.from("lf_questions").upsert(rows, { onConflict: "id" });
        if (error) notify(error.message);
      }
      const { data: existing, error: existingError } = await supabase.from("lf_questions").select("id").eq("form_id", activeForm.id);
      if (existingError) return;
      const keep = new Set(rows.map(row => row.id));
      const remove = (existing || []).map(row => row.id).filter(id => !keep.has(id));
      if (remove.length) {
        const { error } = await supabase.from("lf_questions").delete().in("id", remove);
        if (error) notify(error.message);
      }
    }, 850);
    return () => window.clearTimeout(timer);
  }, [activeForm, user]);

  useEffect(() => {
    if (!user?.id || !activeForm?.id) return;
    let active = true;
    setNotificationSettingsLoading(true);
    supabase.from("lf_notification_settings").select("recipient_email, enabled").eq("form_id", activeForm.id).maybeSingle().then(({ data, error }) => {
      if (!active) return;
      if (error) {
        notify(error.message);
      } else {
        setNotificationEmail(data?.recipient_email || "");
        setNotificationsEnabled(Boolean(data?.enabled));
      }
      setNotificationSettingsLoading(false);
    });
    return () => { active = false; };
  }, [activeForm?.id, user?.id]);

  useEffect(() => {
    if (!publicSlug) return;
    let active = true;
    const loadPublicForm = async () => {
      const { data, error } = await supabase.from("lf_forms").select("*, lf_questions(*)").eq("slug", publicSlug).eq("status", "published").maybeSingle();
      if (!active) return;
      if (error || !data) {
        setPublicError(error?.message || "This form is unavailable or has not been published.");
        setPublicLoading(false);
        return;
      }
      setPublicForm({
        id: data.id,
        slug: data.slug,
        title: data.title,
        description: data.description,
        theme: data.theme || {},
        settings: data.settings || {},
        questions: (data.lf_questions || []).sort((a, b) => a.position - b.position).map(question => ({
          id: question.id,
          type: fromDatabaseType(question.type),
          title: question.label,
          description: question.description,
          placeholder: !Array.isArray(question.options) ? question.options?.placeholder || "" : "",
          required: question.required,
          options: Array.isArray(question.options) ? question.options : []
        }))
      });
      setPublicLoading(false);
    };
    loadPublicForm();
    return () => { active = false; };
  }, [publicSlug]);

  const submitAuth = async event => {
    event.preventDefault();
    setAuthBusy(true);
    setAuthMessage("");
    try {
      if (authMode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: authEmail.trim(),
          password: authPassword,
          options: { data: { full_name: authName.trim() } }
        });
        if (error) throw error;
        if (!data.session) setAuthMessage("Account created. Check your email if confirmation is required, then sign in.");
        else setAuthMessage("Your workspace is ready.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: authEmail.trim(), password: authPassword });
        if (error) throw error;
      }
    } catch (error) {
      setAuthMessage(error.message || "Unable to complete authentication.");
    } finally {
      setAuthBusy(false);
    }
  };

  const filteredForms = useMemo(
    () => forms.filter(form => form.title.toLowerCase().includes(search.toLowerCase())),
    [forms, search]
  );

  const notify = message => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2400);
  };

  const createForm = async () => {
    const title = formName.trim() || "Untitled form";
    const slug = createSlug(title);
    const { data, error } = await supabase.from("lf_forms").insert({
      owner_id: user.id,
      title,
      description: formDescription.trim(),
      slug
    }).select().single();
    if (error) {
      notify(error.message);
      return;
    }
    const questions = starterQuestions.map((question, index) => ({
      id: crypto.randomUUID(),
      form_id: data.id,
      position: index,
      type: toDatabaseType(question.type),
      label: question.title,
      required: question.required,
      options: ["choice", "dropdown", "checkbox"].includes(question.type) ? [] : { placeholder: question.placeholder || "" }
    }));
    const { error: questionError } = await supabase.from("lf_questions").insert(questions);
    if (questionError) {
      await supabase.from("lf_forms").delete().eq("id", data.id);
      notify(questionError.message);
      return;
    }
    const form = {
      id: data.id,
      slug: data.slug,
      title: data.title,
      description: data.description,
      questions: questions.map(question => ({
        id: question.id,
        type: fromDatabaseType(question.type),
        title: question.label,
        required: question.required,
        options: [],
        placeholder: ""
      })),
      status: "Draft",
      responses: 0,
      updated: "Just now"
    };
    setForms(current => [form, ...current]);
    setActiveForm(form);
    setPage("studio");
    setShowCreate(false);
    setFormName("");
    setFormDescription("");
  };

  const createTemplate = async (title, description, types) => {
    const slug = createSlug(title);
    const { data, error } = await supabase.from("lf_forms").insert({
      owner_id: user.id,
      title,
      description,
      slug
    }).select().single();
    if (error) {
      notify(error.message);
      return;
    }
    const rows = types.map((type, index) => ({
      id: crypto.randomUUID(),
      form_id: data.id,
      position: index,
      type: toDatabaseType(type),
      label: questionTypes.find(item => item[0] === type)?.[1] || type,
      required: index < 2,
      options: ["Option 1", "Option 2"]
    }));
    const { error: questionError } = await supabase.from("lf_questions").insert(rows);
    if (questionError) {
      await supabase.from("lf_forms").delete().eq("id", data.id);
      notify(questionError.message);
      return;
    }
    const form = {
      id: data.id,
      slug: data.slug,
      title: data.title,
      description: data.description,
      questions: rows.map(row => ({ id: row.id, type: fromDatabaseType(row.type), title: row.label, required: row.required, options: row.options })),
      status: "Draft",
      responses: 0,
      updated: "Just now"
    };
    setForms(current => [form, ...current]);
    setActiveForm(form);
    setPage("studio");
  };

  const updateActive = changes => {
    setActiveForm(current => {
      if (!current) return current;
      const updated = { ...current, ...changes, updated: "Just now" };
      setForms(items => items.map(item => item.id === updated.id ? updated : item));
      return updated;
    });
  };

  const saveNotificationSettings = async () => {
    if (!activeForm?.id || !user?.id) return;
    const email = notificationEmail.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      notify("Enter a valid notification email address.");
      return;
    }
    setNotificationSettingsSaving(true);
    try {
      if (!email) {
        const { error } = await supabase.from("lf_notification_settings").delete().eq("form_id", activeForm.id).eq("owner_id", user.id);
        if (error) throw error;
        setNotificationsEnabled(false);
      } else {
        const { error } = await supabase.from("lf_notification_settings").upsert({
          form_id: activeForm.id,
          owner_id: user.id,
          recipient_email: email,
          enabled: notificationsEnabled,
          updated_at: new Date().toISOString()
        }, { onConflict: "form_id" });
        if (error) throw error;
      }
      notify(email ? "Submission notification settings saved." : "Submission notifications removed.");
    } catch (error) {
      notify(error.message || "Notification settings could not be saved.");
    } finally {
      setNotificationSettingsSaving(false);
    }
  };

  const addQuestion = type => {
    const question = {
      id: crypto.randomUUID(),
      type,
      title: questionTypes.find(item => item[0] === type)?.[1] || "New question",
      required: false,
      options: ["choice", "dropdown", "checkbox"].includes(type) ? ["Option 1", "Option 2"] : []
    };
    updateActive({ questions: [...(activeForm?.questions || []), question] });
    setShowTypes(false);
  };

  const updateQuestion = (id, changes) => {
    updateActive({ questions: activeForm.questions.map(question => question.id === id ? { ...question, ...changes } : question) });
  };

  const deleteQuestion = id => updateActive({ questions: activeForm.questions.filter(question => question.id !== id) });

  const moveQuestion = (id, direction) => {
    const questions = [...(activeForm?.questions || [])];
    const index = questions.findIndex(question => question.id === id);
    const next = index + direction;
    if (index < 0 || next < 0 || next >= questions.length) return;
    [questions[index], questions[next]] = [questions[next], questions[index]];
    updateActive({ questions });
  };

  const removeOption = (id, optionIndex) => {
    const question = activeForm.questions.find(item => item.id === id);
    updateQuestion(id, { options: (question?.options || []).filter((_, index) => index !== optionIndex) });
  };

  const exportResponses = () => {
    const rows = [["Form", "Submitted at", "Respondent email", "Answers"]];
    responses.forEach(response => {
      const answers = (response.lf_answers || []).map(item => `${item.lf_questions?.label || "Question"}: ${Array.isArray(item.answer) ? item.answer.join("; ") : typeof item.answer === "object" ? JSON.stringify(item.answer) : String(item.answer ?? "")}`).join(" | ");
      const formName = Array.isArray(response.lf_forms) ? response.lf_forms[0]?.title : response.lf_forms?.title;
      rows.push([formName || "Form", response.submitted_at, response.respondent_email || "", answers]);
    });
    const csv = rows.map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "lumen-forms-responses.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleOrganizationLogo = event => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      notify("Choose an image file for the organization logo.");
      event.target.value = "";
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      notify("Choose a logo smaller than 2 MB.");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => updateActive({ theme: { ...(activeForm?.theme || {}), organizationLogo: reader.result } });
    reader.onerror = () => notify("The logo could not be loaded.");
    reader.readAsDataURL(file);
  };

  const copyText = async text => {
    try {
      await navigator.clipboard.writeText(text);
      notify("Copied to clipboard");
    } catch {
      notify("Clipboard access is unavailable in this browser");
    }
  };


  const downloadExportFile = (form, kind) => {
    const slug = (form.title || "lumen-form").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "lumen-form";
    const schema = { formTitle: form.title, description: form.description || "", slug: form.slug, theme: form.theme || { accent: "#657bb5" }, questions: (form.questions || []).map((q, index) => ({ id: q.id, name: "q_" + index, type: q.type, label: q.title, required: Boolean(q.required), options: q.options || [], placeholder: q.placeholder || "" })) };
    const json = JSON.stringify(schema).replace(/</g, "\\u003c");
    const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const fields = schema.questions.map(q => {
      const req = q.required ? " required" : "";
      if (q.type === "long") return `<label>${esc(q.label)}<textarea name="${q.name}" placeholder="${esc(q.placeholder)}"${req}></textarea></label>`;
      if (["choice", "checkbox"].includes(q.type)) return `<fieldset><legend>${esc(q.label)}</legend>${q.options.map(option => `<label class="option"><input type="${q.type === "choice" ? "radio" : "checkbox"}" name="${q.name}" value="${esc(option)}"${q.type === "choice" ? req : ""}><span>${esc(option)}</span></label>`).join("")}</fieldset>`;
      if (["dropdown", "rating"].includes(q.type)) return `<label>${esc(q.label)}<select name="${q.name}"${req}><option value="">Choose an option</option>${(q.type === "rating" ? [1,2,3,4,5] : q.options).map(option => `<option value="${esc(option)}">${esc(option)}</option>`).join("")}</select></label>`;
      if (q.type === "file") return `<label>${esc(q.label)}<input type="text" name="${q.name}" placeholder="Configure file storage in your project"></label>`;
      return `<label>${esc(q.label)}<input name="${q.name}" type="${["email","number","date"].includes(q.type) ? q.type : "text"}" placeholder="${esc(q.placeholder)}"${req}></label>`;
    }).join("");
    const exports = {
      html: {
        name: slug + ".html",
        content: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(form.title)}</title><style>*{box-sizing:border-box}body{margin:0;padding:30px 16px;background:#f4f6fb;color:#1d2940;font:16px Arial}.card{max-width:680px;margin:auto;background:#fff;border:1px solid #e4e9f2;border-radius:18px;overflow:hidden}.cover{height:9px;background:var(--form-accent,#657bb5)}.content{padding:30px}h1{margin:0 0 10px}.org{display:flex;align-items:center;gap:12px;margin:0 0 22px}.org img{display:block;flex:0 0 54px;width:54px;height:54px;max-width:54px;object-fit:cover;object-position:center;border-radius:50%;overflow:hidden;background:#f3f5fa;padding:0}.org strong{font-size:18px}p{color:#69768d;line-height:1.6}form{display:grid;gap:18px;margin-top:24px}label,fieldset{display:grid;gap:9px;font-weight:600}fieldset{border:0;padding:0;margin:0}.option{display:flex;align-items:center;font-weight:400}input,textarea,select{width:100%;padding:12px;border:1px solid #dce3ee;border-radius:9px;font:inherit}input[type=radio],input[type=checkbox]{width:auto;margin-right:9px}button{border:0;border-radius:9px;padding:13px 18px;background:var(--form-accent,#657bb5);color:white;font-weight:700;font:inherit}#status{font-size:14px;color:var(--form-accent,#657bb5);min-height:20px}</style></head><body style="--form-accent:${esc(schema.theme.accent || "#657bb5")}"><main class="card"><div class="cover"></div><div class="content">${(schema.theme.organizationName || schema.theme.organizationLogo) ? `<div class="org">${schema.theme.organizationLogo ? `<img src="${esc(schema.theme.organizationLogo)}" alt="Organization logo">` : ""}${schema.theme.organizationName ? `<strong>${esc(schema.theme.organizationName)}</strong>` : ""}</div>` : ""}<h1>${esc(form.title)}</h1><p>${esc(form.description || "")}</p><form id="form">${fields}<label>Respondent email (optional)<input name="respondent_email" type="email"></label><button>Submit response</button><div id="status" role="status"></div></form></div></main><div class="lumen-credit">Lumen Forms</div><script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script><script>const FORM=${json};const SUPABASE_URL="https://YOUR_PROJECT.supabase.co";const SUPABASE_PUBLISHABLE_KEY="YOUR_SUPABASE_PUBLISHABLE_KEY";document.getElementById("form").addEventListener("submit",async e=>{e.preventDefault();const status=document.getElementById("status");if(SUPABASE_URL.includes("YOUR_PROJECT")||SUPABASE_PUBLISHABLE_KEY.includes("YOUR_SUPABASE")){status.textContent="Add your Supabase URL and publishable key first.";return}const data=new FormData(e.currentTarget);const answers={};FORM.questions.forEach(q=>answers[q.label]=q.type==="checkbox"?data.getAll(q.name):data.get(q.name)||"");status.textContent="Submitting...";try{const response=await fetch(SUPABASE_URL+"/rest/v1/form_submissions",{method:"POST",headers:{apikey:SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+SUPABASE_PUBLISHABLE_KEY,"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({form_slug:FORM.slug,form_title:FORM.formTitle,respondent_email:data.get("respondent_email")||null,answers})});if(!response.ok)throw new Error(await response.text());e.currentTarget.reset();status.textContent="Response submitted. Thank you."}catch(error){status.textContent="Submission failed: "+error.message}})</script></body></html>`
      },
      sql: {
        name: "supabase-setup.sql",
        content: `create table if not exists public.form_submissions (
  id uuid primary key default gen_random_uuid(),
  form_slug text not null,
  form_title text not null,
  respondent_email text,
  answers jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.form_submissions enable row level security;
revoke all on table public.form_submissions from anon, authenticated;
grant insert on table public.form_submissions to anon, authenticated;

drop policy if exists "Allow public form submissions" on public.form_submissions;
create policy "Allow public form submissions"
on public.form_submissions for insert to anon, authenticated
with check (
  length(trim(form_slug)) between 1 and 100
  and length(trim(form_title)) between 1 and 200
  and jsonb_typeof(answers) = 'object'
);
`
      },
      react: {
        name: "LumenForm.jsx",
        content: `import { useState } from "react";

export default function LumenForm({ supabase }) {
  const form = ${json};
  const [values, setValues] = useState({});
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const update = (id, value) => setValues(current => ({ ...current, [id]: value }));
  const submit = async event => {
    event.preventDefault();
    setBusy(true);
    setStatus("");
    try {
      const answers = Object.fromEntries(form.questions.map(q => [q.label, values[q.id] ?? ""]));
      const { error } = await supabase.from("form_submissions").insert({ form_slug: form.slug, form_title: form.formTitle, respondent_email: email || null, answers });
      if (error) throw error;
      setValues({});
      setEmail("");
      setStatus("Response submitted.");
    } catch (error) {
      setStatus(error.message || "Submission failed.");
    } finally {
      setBusy(false);
    }
  };
  return <form onSubmit={submit} style={{ "--form-accent": form.theme?.accent || "#657bb5", maxWidth: 680, margin: "24px auto", padding: 24, border: "1px solid #e4e9f2", borderRadius: 16, background: "#fff" }}>
    {(form.theme?.organizationName || form.theme?.organizationLogo) && <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>{form.theme?.organizationLogo && <img src={form.theme.organizationLogo} alt="Organization logo" style={{ display: "block", flex: "0 0 54px", width: 54, height: 54, maxWidth: 54, objectFit: "cover", objectPosition: "center", borderRadius: "50%", overflow: "hidden", background: "#f3f5fa", padding: 0 }} />}{form.theme?.organizationName && <strong>{form.theme.organizationName}</strong>}</div>}
    <h1>{form.formTitle}</h1>
    <p>{form.description}</p>
    {form.questions.map(q => <label key={q.id} style={{ display: "grid", gap: 8, margin: "18px 0" }}>
      <span>{q.label}{q.required ? " *" : ""}</span>
      {q.type === "long" ? <textarea required={q.required} value={values[q.id] || ""} placeholder={q.placeholder} onChange={e => update(q.id, e.target.value)} /> :
      ["choice", "dropdown", "rating"].includes(q.type) ? <select required={q.required} value={values[q.id] || ""} onChange={e => update(q.id, e.target.value)}><option value="">Choose an option</option>{(q.type === "rating" ? [1,2,3,4,5] : q.options).map(option => <option key={option}>{option}</option>)}</select> :
      q.type === "checkbox" ? q.options.map(option => <span key={option}><input type="checkbox" checked={(values[q.id] || []).includes(option)} onChange={e => update(q.id, e.target.checked ? [...(values[q.id] || []), option] : (values[q.id] || []).filter(item => item !== option))} /> {option}</span>) :
      <input type={["email","number","date"].includes(q.type) ? q.type : "text"} required={q.required} value={values[q.id] || ""} placeholder={q.placeholder} onChange={e => update(q.id, e.target.value)} />}
    </label>)}
    <label>Email (optional)<input type="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
    <button disabled={busy}>{busy ? "Submitting..." : "Submit response"}</button>
    <p role="status">{status}</p>
    <small style={{ display: "block", textAlign: "center", marginTop: 24, color: "#98a1b1", fontSize: 10 }}>Lumen Forms</small>
  </form>;
}
`
      },
      guide: {
        name: "README.md",
        content: `# ${form.title}

This export includes a standalone HTML front end, a reusable React component and a starter Supabase backend.

## Setup

1. Create your own Supabase project.
2. Run supabase-setup.sql in the Supabase SQL Editor.
3. In ${slug}.html, replace YOUR_PROJECT and YOUR_SUPABASE_PUBLISHABLE_KEY with your own project URL and publishable key.
4. Deploy the HTML file, or copy LumenForm.jsx into your React project.
5. For React, create a Supabase client and pass it as the supabase prop: <LumenForm supabase={supabase} />.

## Backend

Submissions are stored in public.form_submissions. Public users can insert submissions, but there is no public read policy. View submissions through your Supabase dashboard. Add authenticated owner-specific read policies before building a private response dashboard.

Never put a service-role or secret key in browser code. The publishable key is intended for client-side use.

File upload questions require a storage bucket and upload implementation in your own project.
`
      }
    };
    const file = exports[kind];
    if (!file) return;
    const blob = new Blob([file.content], { type: (kind === "html" ? "text/html" : kind === "sql" ? "text/sql" : kind === "guide" ? "text/markdown" : "text/plain") + ";charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = file.name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(file.name + " downloaded");
  };

  const uploadPublicFile = async (questionId, file) => {
    setPublicUploading(true);
    setPublicError("");
    try {
      const payload = new FormData();
      payload.append("slug", publicSlug);
      payload.append("question_id", questionId);
      payload.append("file", file);
      const { data, error } = await supabase.functions.invoke("lf-upload", { body: payload });
      if (error) throw error;
      setPublicValues(current => ({ ...current, [questionId]: data }));
    } catch (error) {
      setPublicError(error.message || "The file could not be uploaded.");
    } finally {
      setPublicUploading(false);
    }
  };

  const submitPublicForm = async event => {
    event.preventDefault();
    setPublicSubmitting(true);
    setPublicError("");
    try {
      const answers = (publicForm?.questions || []).map(question => ({
        question_id: question.id,
        answer: publicValues[question.id] ?? null
      }));
      const { data: submissionId, error } = await supabase.rpc("lf_submit_form", {
        p_slug: publicSlug,
        p_answers: answers,
        p_respondent_email: publicEmail.trim() || null
      });
      if (error) throw error;
      setPublicSubmitted(true);
      if (submissionId) {
        supabase.functions.invoke("lf-send-submission-notification", {
          body: { slug: publicSlug, submission_id: submissionId }
        }).catch(() => {});
      }
    } catch (error) {
      setPublicError(error.message || "Your response could not be submitted.");
    } finally {
      setPublicSubmitting(false);
    }
  };

  const navItems = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "forms", label: "My forms", icon: FileText },
    { id: "templates", label: "Templates", icon: Blocks },
    { id: "responses", label: "Responses", icon: ClipboardList },
    { id: "analytics", label: "Analytics", icon: BarChart3 }
  ];

  const startNew = () => setShowCreate(true);

  if (!authReady && !publicSlug) {
    return <div className="auth-loading"><img className="brand-mark" src={`${import.meta.env.BASE_URL}grand-lumen-icon.svg?v=grand-lumen-original`} alt="Grand Lumen" /><p>Loading Lumen Forms...</p></div>;
  }

  if (publicSlug) {
    return <PublicForm
      form={publicForm}
      loading={publicLoading}
      values={publicValues}
      setValues={setPublicValues}
      email={publicEmail}
      setEmail={setPublicEmail}
      submitting={publicSubmitting}
      uploading={publicUploading}
      submitted={publicSubmitted}
      error={publicError}
      onSubmit={submitPublicForm}
      onFileUpload={uploadPublicFile}
      embedded={new URLSearchParams(window.location.search).get("embed") === "1"}
    />;
  }

  if (!user) {
    return <AuthScreen
      mode={authMode}
      setMode={setAuthMode}
      email={authEmail}
      setEmail={setAuthEmail}
      password={authPassword}
      setPassword={setAuthPassword}
      name={authName}
      setName={setAuthName}
      busy={authBusy}
      message={authMessage}
      onSubmit={submitAuth}
    />;
  }

  return (
    <div className={`app-shell ${compactMode ? "compact-mode" : ""} background-${backgroundStyle}`}>
      <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
        <button className="brand" onClick={() => { setPage("overview"); setActiveForm(null); }}>
          <img className="brand-mark" src={`${import.meta.env.BASE_URL}grand-lumen-icon.svg?v=grand-lumen-original`} alt="Grand Lumen" />
          <span className="brand-copy"><strong>Grand Lumen</strong><small> LUMEN FORMS</small></span>
        </button>
        <div className="workspace-switch">
          <div className="workspace-avatar">LF</div>
          <div><strong>My workspace</strong><small>Personal workspace</small></div>
          <ChevronDown size={15} />
        </div>
        <button className="create-button" onClick={startNew}><Plus size={17} /> Create a form</button>
        <div className="nav-label">WORKSPACE</div>
        <nav>
          {navItems.map(item => {
            const Icon = item.icon;
            return <button key={item.id} className={`nav-item ${page === item.id ? "active" : ""}`} onClick={() => { setPage(item.id); setActiveForm(null); setMobileNav(false); }}>
              <Icon size={18} /><span>{item.label}</span>{item.id === "forms" && <small>{forms.length}</small>}
            </button>;
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card"><div className="help-icon"><Sparkles size={16} /></div><strong>Make forms work anywhere</strong><p>Publish a link or embed your form on any website.</p><button onClick={() => notify("Website embedding guide is coming next.")}>Explore sharing <ArrowRight size={14} /></button></div>
          <button className="nav-item" onClick={() => setSettingsOpen(true)}><Settings2 size={18} /><span>Settings</span></button>
          <div className="profile-row"><div className="profile-avatar">{(user.email || "LF").slice(0, 2).toUpperCase()}</div><div><strong>{user.user_metadata?.full_name || "My account"}</strong><small>{user.email}</small></div><button className="tiny-icon" onClick={() => supabase.auth.signOut()} aria-label="Sign out"><ExternalLink size={15} /></button></div>
        </div>
      </aside>

      {mobileNav && <button className="mobile-scrim" onClick={() => setMobileNav(false)} aria-label="Close navigation" />}

      <main className="main-area">
        <header className="topbar">
          <button className="mobile-menu" onClick={() => setMobileNav(true)} aria-label="Open menu"><Menu size={20} /></button>
          <div className="breadcrumb"><span>Lumen Forms</span><span>/</span><strong>{activeForm && page === "studio" ? activeForm.title : navItems.find(item => item.id === page)?.label || "Form Studio"}</strong></div>
          <div className="top-actions"><button className="icon-button" onClick={() => notify("You're all caught up.")} aria-label="Notifications"><Bell size={18} /></button><div className="top-avatar">MP</div></div>
        </header>

        {page === "studio" && activeForm ? (
          <section className="studio-page">
            <div className="studio-heading">
              <div><button className="back-link" onClick={() => { setPage("forms"); setActiveForm(null); }}><ArrowLeft size={15} /> All forms</button><h1>{activeForm.title}</h1><p>Build your form, then publish it anywhere.</p></div>
              <div className="studio-actions"><button className="secondary-button" onClick={async () => { if (!window.confirm("Delete this form and all its responses? This cannot be undone.")) return; const { error } = await supabase.from("lf_forms").delete().eq("id", activeForm.id).eq("owner_id", user.id); if (error) notify(error.message); else { setForms(current => current.filter(form => form.id !== activeForm.id)); setActiveForm(null); setPage("forms"); notify("Form deleted"); } }}><Trash2 size={15} /> Delete</button><button className="secondary-button" onClick={() => setPreview(true)}>Preview <ExternalLink size={15} /></button><button className="primary-button" onClick={async () => { const { error } = await supabase.from("lf_forms").update({ status: "published", published_at: new Date().toISOString() }).eq("id", activeForm.id).eq("owner_id", user.id); if (error) notify(error.message); else { updateActive({ status: "Published" }); setPublishPanel(true); } }}>Publish form <ArrowRight size={16} /></button></div>
            </div>
            <div className="studio-tabs"><button className="selected"> <SquarePen size={15} /> Build</button><button onClick={() => setPreview(true)}>Preview</button><button onClick={() => setPublishPanel(true)}>Share & embed</button></div>
            <div className="builder-layout">
              <div className="builder-canvas" style={{ "--form-accent": activeForm.theme?.accent || "#657bb5" }}>
                <div className="organization-editor">
                  <label className="organization-editor-preview" aria-label="Upload organization logo" title="Upload organization logo">
                    {activeForm.theme?.organizationLogo ? <img src={activeForm.theme.organizationLogo} alt="Organization logo" /> : <div className="organization-logo-placeholder"><Upload size={21} /></div>}
                    <input className="organization-logo-input" type="file" accept="image/*" onChange={handleOrganizationLogo} />
                  </label>
                  <div className="organization-editor-fields">
                    <label className="organization-name-field">Organization name<input value={activeForm.theme?.organizationName || ""} onChange={event => updateActive({ theme: { ...(activeForm.theme || {}), organizationName: event.target.value } })} placeholder="Enter your organization name" /></label>
                    <small>Tap the circle to upload your organization logo. This branding appears above the form for respondents.</small>
                  </div>
                  {activeForm.theme?.organizationLogo && <button type="button" className="tiny-icon organization-remove" onClick={() => updateActive({ theme: { ...(activeForm.theme || {}), organizationLogo: "" } })} aria-label="Remove organization logo"><X size={15} /></button>}
                </div>
                <div className="form-cover"><div className="cover-orb orb-one" /><div className="cover-orb orb-two" /><span className="cover-tag">LUMEN FORMS</span></div>
                <div className="form-intro"><input className="form-title-input" value={activeForm.title} onChange={event => updateActive({ title: event.target.value })} aria-label="Form title" /><textarea value={activeForm.description} onChange={event => updateActive({ description: event.target.value })} placeholder="Add a short description to introduce your form..." aria-label="Form description" /></div>
                <section className="lf-notification-card">
                  <div className="lf-notification-heading"><div className="lf-notification-icon"><Bell size={18} /></div><div><h3>Submission notifications</h3><p>Get an email whenever someone submits this form.</p></div></div>
                  <label className="lf-notification-email">Private notification email<input type="email" value={notificationEmail} onChange={event => setNotificationEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" disabled={notificationSettingsLoading} /></label>
                  <label className="lf-notification-toggle"><input type="checkbox" checked={notificationsEnabled} onChange={event => setNotificationsEnabled(event.target.checked)} disabled={notificationSettingsLoading || !notificationEmail.trim()} /><span>Send me an email for each new response</span></label>
                  <div className="lf-notification-footer"><small>This address is private and is never displayed to respondents.</small><button type="button" className="secondary-button" onClick={saveNotificationSettings} disabled={notificationSettingsLoading || notificationSettingsSaving}>{notificationSettingsSaving ? "Saving..." : "Save notification settings"}</button></div>
                </section>
                <div className="question-list">
                  {activeForm.questions.map((question, index) => (
                    <article className="question-card" key={question.id}>
                      <div className="question-card-top"><span className="question-number">QUESTION {String(index + 1).padStart(2, "0")}</span><div className="question-actions"><button className="tiny-icon" onClick={() => moveQuestion(question.id, -1)} disabled={index === 0} aria-label="Move question up">↑</button><button className="tiny-icon" onClick={() => moveQuestion(question.id, 1)} disabled={index === activeForm.questions.length - 1} aria-label="Move question down">↓</button><button className="tiny-icon" onClick={() => deleteQuestion(question.id)} aria-label="Delete question"><Trash2 size={15} /></button></div></div>
                      <input className="question-title" value={question.title} onChange={event => updateQuestion(question.id, { title: event.target.value })} aria-label="Question title" />
                      <select className="question-type-select" value={question.type} onChange={event => updateQuestion(question.id, { type: event.target.value, options: ["choice", "dropdown", "checkbox"].includes(event.target.value) ? question.options?.length ? question.options : ["Option 1", "Option 2"] : [] })}>{questionTypes.map(([type, label]) => <option value={type} key={type}>{label}</option>)}</select>
                      {["choice", "dropdown", "checkbox"].includes(question.type) ? <div className="option-list">{(question.options || []).map((option, optionIndex) => <div className="option-row" key={optionIndex}>{question.type === "checkbox" ? <input className="option-preview-control" type="checkbox" disabled /> : question.type === "choice" ? <input className="option-preview-control" type="radio" disabled /> : <span className="option-dot" />}<input value={option} onChange={event => updateQuestion(question.id, { options: question.options.map((value, i) => i === optionIndex ? event.target.value : value) })} /><button type="button" className="remove-option" onClick={() => removeOption(question.id, optionIndex)} aria-label="Remove option">×</button></div>)}<button type="button" className="add-option" onClick={() => updateQuestion(question.id, { options: [...(question.options || []), `Option ${(question.options || []).length + 1}`] })}><Plus size={13} /> Add option</button></div> : <div className="editor-field-preview">{question.type === "long" ? <textarea disabled placeholder={question.placeholder || "Long answer"} /> : question.type === "file" ? <div className="editor-file-preview">＋ Choose file</div> : question.type === "rating" ? <div className="editor-rating-preview">☆ ☆ ☆ ☆ ☆</div> : <input disabled type={question.type === "short" ? "text" : question.type} placeholder={question.placeholder || (question.type === "date" ? "Select a date" : question.type === "number" ? "Enter a number" : question.type === "email" ? "name@example.com" : "Your answer")} />}</div>}
                      <div className="question-footer"><span>{questionTypes.find(item => item[0] === question.type)?.[1] || question.type}</span><label className="required-toggle"><input type="checkbox" checked={question.required} onChange={event => updateQuestion(question.id, { required: event.target.checked })} /> Required</label></div>
                    </article>
                  ))}
                </div>
                <button className="add-question-button" onClick={() => setShowTypes(!showTypes)}><Plus size={17} /> Add a question</button>
                {showTypes && <div className="type-picker"><div className="type-picker-head"><strong>Choose a question type</strong><button onClick={() => setShowTypes(false)}><X size={16} /></button></div><div className="type-grid">{questionTypes.map(([type, label, glyph]) => <button key={type} onClick={() => addQuestion(type)}><span>{glyph}</span>{label}</button>)}</div></div>}
              </div>
              <aside className="builder-settings"><div className="settings-heading"><Settings2 size={17} /><strong>Form settings</strong></div><div className="setting-block"><span>Appearance</span><div className="theme-options"><button type="button" aria-label="Blue theme" title="Blue" className={`theme-swatch blue-swatch ${(activeForm.theme?.accent || "#657bb5") === "#657bb5" ? "is-selected" : ""}`} onClick={() => updateActive({ theme: { ...(activeForm.theme || {}), accent: "#657bb5" } })} /><button type="button" aria-label="Black theme" title="Black" className={`theme-swatch dark-swatch ${activeForm.theme?.accent === "#28344d" ? "is-selected" : ""}`} onClick={() => updateActive({ theme: { ...(activeForm.theme || {}), accent: "#28344d" } })} /><button type="button" aria-label="Purple theme" title="Purple" className={`theme-swatch lilac-swatch ${activeForm.theme?.accent === "#947ac4" ? "is-selected" : ""}`} onClick={() => updateActive({ theme: { ...(activeForm.theme || {}), accent: "#947ac4" } })} /><button type="button" aria-label="Green theme" title="Green" className={`theme-swatch mint-swatch ${activeForm.theme?.accent === "#4f9d89" ? "is-selected" : ""}`} onClick={() => updateActive({ theme: { ...(activeForm.theme || {}), accent: "#4f9d89" } })} /></div><small>Choose a look for your form.</small></div><div className="setting-block"><span>Form behaviour</span><label className="setting-check"><input type="checkbox" checked={activeForm.settings?.showProgress !== false} onChange={event => updateActive({ settings: { ...(activeForm.settings || {}), showProgress: event.target.checked } })} /> Show progress indicator</label><label className="setting-check"><input type="checkbox" checked={Boolean(activeForm.settings?.allowMultiple)} onChange={event => updateActive({ settings: { ...(activeForm.settings || {}), allowMultiple: event.target.checked } })} /> Allow multiple submissions</label><label className="setting-check"><input type="checkbox" checked={activeForm.settings?.showConfirmation !== false} onChange={event => updateActive({ settings: { ...(activeForm.settings || {}), showConfirmation: event.target.checked } })} /> Show confirmation message</label></div><div className="setting-note"><Sparkles size={16} /><p>Your form is saved in this preview workspace. Connect your account to publish and collect real responses.</p></div></aside>
            </div>
          </section>
        ) : (
          <section className="content-page">
            {page === "overview" && <><div className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-dot" /> YOUR FORM WORKSPACE</div><h1>Turn questions into <em>connections.</em></h1><p>Create beautiful forms, share them anywhere, and bring every response into one place.</p></div><button className="primary-button" onClick={startNew}><Plus size={17} /> Create your first form</button></div><div className="hero-panel"><div className="hero-copy"><span className="hero-kicker"><Sparkles size={14} /> A simpler way to collect information</span><h2>One form.<br /><span>Everywhere it matters.</span></h2><p>Build once. Share with a link, add it to your website, or let people scan a QR code.</p><button className="hero-cta" onClick={startNew}>Start building <ArrowRight size={16} /></button></div><div className="hero-visual"><div className="floating-card float-back"><div className="mini-lines"><i /><i /><i /></div><div className="mini-check"><Check size={16} /></div></div><div className="floating-card float-front"><div className="mini-form-top"><span>NEW FORM</span><MoreHorizontal size={16} /></div><strong>Get in touch</strong><div className="mini-field">Your name</div><div className="mini-field">Email address</div><div className="mini-submit">Send response <ArrowRight size={12} /></div></div><div className="visual-orbit orbit-a" /><div className="visual-orbit orbit-b" /><div className="visual-star">✦</div></div></div><div className="stats-grid"><div className="stat-card"><span>Total forms</span><strong>{forms.length}</strong><div><FileText size={16} /> In your workspace</div></div><div className="stat-card"><span>Total responses</span><strong>{forms.reduce((sum, form) => sum + form.responses, 0)}</strong><div><Activity size={16} /> Across all forms</div></div><div className="stat-card"><span>Published forms</span><strong>{forms.filter(form => form.status === "Published").length}</strong><div><Globe2 size={16} /> Live and shareable</div></div></div><div className="section-heading"><div><h2>Recent forms</h2><p>Pick up where you left off.</p></div><button className="text-button" onClick={() => setPage("forms")}>View all <ArrowRight size={15} /></button></div><FormList forms={forms.slice(0, 4)} openForm={form => { setActiveForm(form); setPage("studio"); }} emptyAction={startNew} /></>}

            {page === "forms" && <><div className="page-heading"><div><div className="eyebrow">YOUR WORKSPACE</div><h1>My forms</h1><p>Build, organise and manage all your forms.</p></div><button className="primary-button" onClick={startNew}><Plus size={17} /> New form</button></div><div className="list-toolbar"><div className="search-box"><Search size={17} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search your forms..." /></div><button className="filter-button">All forms <ChevronDown size={15} /></button></div><FormList forms={filteredForms} openForm={form => { setActiveForm(form); setPage("studio"); }} emptyAction={startNew} /></>}

            {page === "templates" && <><div className="page-heading"><div><div className="eyebrow">GET A HEAD START</div><h1>Form templates</h1><p>Start with a structure and make it your own.</p></div></div><div className="template-grid">{[["Contact form","Collect messages and enquiries.","✉",["short","email","long"]],["Event registration","Manage sign-ups for your next event.","◈",["short","email","choice"]],["Job application","Gather candidate information.","▤",["short","email","long","file"]],["Customer feedback","Understand the customer experience.","☆",["choice","rating","long"]],["School admission","Collect student and guardian details.","⌂",["short","date","email","long"]],["Product order","Collect order and delivery details.","◇",["short","number","dropdown"]]].map(([title, description, glyph, types]) => <button className="template-card" key={title} onClick={() => createTemplate(title, description, types)}><span className="template-glyph">{glyph}</span><strong>{title}</strong><p>{description}</p><span className="template-use">Use template <ArrowRight size={14} /></span></button>)}</div></>}

            {page === "responses" && <><div className="page-heading"><div><div className="eyebrow">WHAT PEOPLE ARE SAYING</div><h1>Responses</h1><p>All submissions from your published forms, together.</p></div></div>{responses.length ? <><div className="response-toolbar"><div><strong>{responses.length} submissions</strong><small>Responses across your published forms</small></div><button className="secondary-button" onClick={exportResponses}><Upload size={15} /> Export CSV</button></div><div className="response-list">{responses.map(response => { const formTitle = Array.isArray(response.lf_forms) ? response.lf_forms[0]?.title : response.lf_forms?.title; return <article className="response-item" key={response.id}><div className="response-item-icon"><ClipboardList size={18} /></div><div className="response-item-main"><strong>{formTitle || "Form response"}</strong><small>{new Date(response.submitted_at).toLocaleString()} {response.respondent_email ? `· ${response.respondent_email}` : ""}</small><p>{(response.lf_answers || []).slice(0, 3).map(answer => <span key={answer.id}>{answer.lf_questions?.label || "Answer"}: {answer.answer?.path ? <button className="file-download" onClick={async () => { const { data, error } = await supabase.storage.from("lumen-forms-uploads").createSignedUrl(answer.answer.path, 60); if (error) notify(error.message); else window.open(data.signedUrl, "_blank", "noopener,noreferrer"); }}>Download {answer.answer.name || "file"}</button> : Array.isArray(answer.answer) ? answer.answer.join(", ") : typeof answer.answer === "object" && answer.answer !== null ? JSON.stringify(answer.answer) : String(answer.answer ?? "")}</span>)}</p></div></article>; })}</div></> : <div className="empty-state"><div className="empty-icon"><ClipboardList size={25} /></div><h3>No responses yet</h3><p>Once people submit your published forms, responses will appear here.</p><button className="secondary-button" onClick={() => setPage("forms")}>Explore your forms <ArrowRight size={15} /></button></div>}</>}

            {page === "analytics" && <><div className="page-heading"><div><div className="eyebrow">UNDERSTAND YOUR REACH</div><h1>Analytics</h1><p>See how your forms are performing.</p></div></div><div className="stats-grid analytics-stats"><div className="stat-card"><span>Total forms</span><strong>{forms.length}</strong><div><FileText size={16} /> Created in your workspace</div></div><div className="stat-card"><span>Total responses</span><strong>{responses.length}</strong><div><Activity size={16} /> Submissions received</div></div><div className="stat-card"><span>Published forms</span><strong>{forms.filter(form => form.status === "Published").length}</strong><div><Globe2 size={16} /> Currently live</div></div></div><div className="section-heading"><div><h2>Form performance</h2><p>Response totals for each form.</p></div></div><div className="performance-list">{forms.map(form => <div className="performance-row" key={form.id}><div><strong>{form.title}</strong><small>{form.status}</small></div><strong>{form.responses || 0} responses</strong><div className="performance-track"><span style={{ width: `${responses.length ? Math.max(4, (form.responses / Math.max(...forms.map(item => item.responses || 0), 1)) * 100) : 0}%` }} /></div></div>)}</div></>}
          </section>
        )}
      </main>

      {settingsOpen && <div className="modal-backdrop settings-backdrop" onMouseDown={event => event.target === event.currentTarget && setSettingsOpen(false)}><section className="modal settings-modal" role="dialog" aria-modal="true" aria-labelledby="workspace-settings-title"><button className="modal-close" onClick={() => setSettingsOpen(false)} aria-label="Close settings"><X size={18} /></button><div className="modal-icon"><Settings2 size={21} /></div><span className="eyebrow">WORKSPACE PREFERENCES</span><h2 id="workspace-settings-title">Settings</h2><p>Adjust how your Lumen Forms workspace looks and feels.</p><div className="settings-section"><strong>Workspace appearance</strong><span>Choose a background that keeps your workspace clear and comfortable.</span><div className="background-choice"><button className={backgroundStyle === "soft" ? "choice-active" : ""} onClick={() => { setBackgroundStyle("soft"); window.localStorage.setItem("lf-background-style", "soft"); }}><span className="background-preview preview-soft" />Soft glass</button><button className={backgroundStyle === "plain" ? "choice-active" : ""} onClick={() => { setBackgroundStyle("plain"); window.localStorage.setItem("lf-background-style", "plain"); }}><span className="background-preview preview-plain" />Clean neutral</button></div></div><div className="settings-section"><strong>Display density</strong><span>Choose the spacing that works best on your screen.</span><label className="settings-toggle"><span><b>Compact workspace</b><small>Reduce spacing to show more content at once.</small></span><input type="checkbox" checked={compactMode} onChange={event => { setCompactMode(event.target.checked); window.localStorage.setItem("lf-compact-mode", String(event.target.checked)); }} /></label></div><div className="settings-section"><strong>Account</strong><span>Signed in as</span><div className="settings-account"><div className="profile-avatar">{(user.email || "LF").slice(0, 2).toUpperCase()}</div><div><b>{user.user_metadata?.full_name || "My account"}</b><small>{user.email}</small></div></div></div><button className="primary-button modal-submit" onClick={() => setSettingsOpen(false)}>Save preferences <Check size={16} /></button></section></div>}

      {showCreate && <div className="modal-backdrop" onMouseDown={event => event.target === event.currentTarget && setShowCreate(false)}><div className="modal"><button className="modal-close" onClick={() => setShowCreate(false)}><X size={18} /></button><div className="modal-icon"><FilePlus2 size={21} /></div><span className="eyebrow">NEW PROJECT</span><h2>Create a form</h2><p>Give your form a name. You can change everything later.</p><label className="field-label">Form name</label><input className="modal-input" autoFocus value={formName} onChange={event => setFormName(event.target.value)} placeholder="e.g. Customer feedback" /><label className="field-label">Description <span>Optional</span></label><textarea className="modal-input modal-textarea" value={formDescription} onChange={event => setFormDescription(event.target.value)} placeholder="What is this form for?" /><button className="primary-button modal-submit" onClick={createForm}>Create form <ArrowRight size={16} /></button></div></div>}

      {preview && activeForm && <PreviewForm form={activeForm} onClose={() => setPreview(false)} />}

      {publishPanel && activeForm && <div className="modal-backdrop" onMouseDown={event => event.target === event.currentTarget && setPublishPanel(false)}><div className="modal publish-modal"><button className="modal-close" onClick={() => setPublishPanel(false)}><X size={18} /></button><div className="modal-icon"><Share2 size={21} /></div><span className="eyebrow">SHARE YOUR FORM</span><h2>Ready to reach people?</h2><p>Your form is published. Share its public link with respondents.</p><div className="public-link-field"><input readOnly value={`${window.location.origin}${window.location.pathname}?form=${activeForm.slug}`} /><button className="secondary-button" onClick={() => copyText(`${window.location.origin}${window.location.pathname}?form=${activeForm.slug}`)}><Copy size={15} /> Copy link</button></div><div className="qr-share"><QRCodeSVG value={`${window.location.origin}${window.location.pathname}?form=${activeForm.slug}`} size={132} level="M" /><div><strong>Share with a QR code</strong><small>Anyone can scan this code to open your published form.</small></div></div><div className="share-option"><div><Blocks size={18} /><span><strong>Website embed</strong><small>Embed this published form on another website.</small></span></div><button className="secondary-button" onClick={() => copyText(`<iframe src="${window.location.origin}${window.location.pathname}?form=${activeForm.slug}&embed=1" width="100%" height="700" frameborder="0"></iframe>`)}><Copy size={14} /> Copy code</button></div><div className="export-heading"><strong>Download and use in your own project</strong><small>Export the front end and starter backend. Connect the files to your own Supabase project.</small></div><div className="export-grid"><button className="secondary-button" onClick={() => downloadExportFile(activeForm, "html")}><ArrowDown size={14} /> HTML form</button><button className="secondary-button" onClick={() => downloadExportFile(activeForm, "react")}><ArrowDown size={14} /> React component</button><button className="secondary-button" onClick={() => downloadExportFile(activeForm, "sql")}><ArrowDown size={14} /> Backend SQL</button><button className="secondary-button" onClick={() => downloadExportFile(activeForm, "guide")}><ArrowDown size={14} /> Setup guide</button></div><button className="primary-button modal-submit" onClick={() => setPublishPanel(false)}>Got it <Check size={16} /></button></div></div>}

      {toast && <div className="toast"><Check size={16} /> {toast}</div>}
      <footer className="app-footer"> <span>✦</span> A Grand Lumen experience <span>·</span> Stay Stoic. Stay Becoming.</footer>
    </div>
  );
}



function PublicForm({ form, loading, values, setValues, email, setEmail, submitting, uploading, submitted, error, onSubmit, onFileUpload, embedded }) {
  if (loading) return <div className="auth-loading"><img className="brand-mark" src={`${import.meta.env.BASE_URL}grand-lumen-icon.svg?v=grand-lumen-original`} alt="Grand Lumen" /><p>Loading form...</p></div>;
  if (!form) return <main className="public-shell"><div className="public-notice"><div className="empty-icon"><FileText size={25} /></div><h1>Form unavailable</h1><p>{error || "This form may have been unpublished or removed."}</p></div></main>;
  if (submitted) return <main className="public-shell"><div className="public-notice"><div className="success-mark"><Check size={25} /></div><h1>Response submitted</h1><p>Thank you. Your response has been received successfully.</p></div></main>;
  return (
    <main className={`public-shell ${embedded ? "public-embedded" : ""}`}>
      {!embedded && <div className="public-brand"><img className="brand-mark" src={`${import.meta.env.BASE_URL}grand-lumen-icon.svg?v=grand-lumen-original`} alt="Grand Lumen" /><strong>GRAND LUMEN</strong><small>LUMEN FORMS</small></div>}
      <form className="public-form-card" style={{ "--form-accent": form.theme?.accent || "#657bb5" }} onSubmit={onSubmit}>
        {(form.theme?.organizationName || form.theme?.organizationLogo) && <div className="public-organization">{form.theme?.organizationLogo && <img src={form.theme.organizationLogo} alt="Organization logo" />}{form.theme?.organizationName && <strong>{form.theme.organizationName}</strong>}</div>}
        <div className="public-cover" />
        <div className="public-form-heading"><span className="eyebrow">FORM</span><h1>{form.title}</h1><p>{form.description}</p></div>
        <div className="public-fields">
          {form.questions.map((question, index) => <div className="public-field" key={question.id}>
            <label>{question.title}{question.required && <b> *</b>}</label>
            {question.description && <small>{question.description}</small>}
            {["choice", "dropdown"].includes(question.type) && question.type === "dropdown" ? <select required={question.required} value={values[question.id] || ""} onChange={event => setValues(current => ({ ...current, [question.id]: event.target.value }))}><option value="">Choose an option</option>{question.options.map(option => <option key={option} value={option}>{option}</option>)}</select> :
            question.type === "choice" ? question.options.map(option => <label className="public-option" key={option}><input type="radio" name={question.id} value={option} checked={values[question.id] === option} required={question.required} onChange={event => setValues(current => ({ ...current, [question.id]: event.target.value }))} />{option}</label>) :
            question.type === "checkbox" ? question.options.map(option => <label className="public-option" key={option}><input type="checkbox" checked={(values[question.id] || []).includes(option)} onChange={event => setValues(current => ({ ...current, [question.id]: event.target.checked ? [...(current[question.id] || []), option] : (current[question.id] || []).filter(value => value !== option) }))} />{option}</label>) :
            question.type === "rating" ? <div className="rating-options">{[1,2,3,4,5].map(value => <button type="button" className={values[question.id] === value ? "rating-selected" : ""} key={value} onClick={() => setValues(current => ({ ...current, [question.id]: value }))}>{value}</button>)}</div> :
            question.type === "long" ? <textarea className="public-long-answer" required={question.required} value={values[question.id] || ""} onChange={event => setValues(current => ({ ...current, [question.id]: event.target.value }))} placeholder={question.placeholder || "Write your response..."} /> :
            question.type === "file" ? <div className="public-file-upload"><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf,text/plain" required={question.required && !values[question.id]} onChange={event => { const file = event.target.files?.[0]; if (file) onFileUpload(question.id, file); }} /><small>{uploading ? "Uploading file..." : values[question.id]?.name || "Maximum file size: 10 MB. PDF, images or text files."}</small></div> :
            <input type={question.type === "email" ? "email" : question.type === "number" ? "number" : question.type === "date" ? "date" : "text"} required={question.required} value={values[question.id] || ""} onChange={event => setValues(current => ({ ...current, [question.id]: event.target.value }))} placeholder={question.placeholder || "Type your answer"} />}
          </div>)}
        </div>
        {error && <div className="auth-message">{error}</div>}
        <label className="respondent-email">Email for receipt (optional)<input type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="name@example.com" /></label>
        <button className="primary-button public-submit" type="submit" disabled={submitting || uploading}>{uploading ? "Uploading file..." : submitting ? "Submitting..." : "Submit response"} <ArrowRight size={16} /></button>
        {!embedded && <div className="public-powered">Powered by Lumen Forms · A Grand Lumen experience</div>}
      </form>
    </main>
  );
}

function AuthScreen({ mode, setMode, email, setEmail, password, setPassword, name, setName, busy, message, onSubmit }) {
  return (
    <main className="auth-screen">
      <div className="auth-glow auth-glow-one" />
      <div className="auth-glow auth-glow-two" />
      <div className="auth-card">
        <div className="auth-brand"><img className="brand-mark" src={`${import.meta.env.BASE_URL}grand-lumen-icon.svg?v=grand-lumen-original`} alt="Grand Lumen" /><div><strong>Grand Lumen</strong><small>LUMEN FORMS</small></div></div>
        <span className="eyebrow">YOUR FORM WORKSPACE</span>
        <h1>{mode === "signup" ? "Create your workspace." : "Welcome back."}</h1>
        <p>{mode === "signup" ? "Build forms, collect responses and manage everything in one place." : "Sign in to continue building and managing your forms."}</p>
        <form onSubmit={onSubmit} className="auth-form">
          {mode === "signup" && <label>Full name<input value={name} onChange={event => setName(event.target.value)} placeholder="Your name" required autoComplete="name" /></label>}
          <label>Email address<input type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" required autoComplete="email" /></label>
          <label>Password<input type="password" value={password} onChange={event => setPassword(event.target.value)} placeholder="At least 6 characters" minLength={6} required autoComplete={mode === "signup" ? "new-password" : "current-password"} /></label>
          {message && <div className="auth-message">{message}</div>}
          <button className="primary-button" type="submit" disabled={busy}>{busy ? "Please wait..." : mode === "signup" ? "Create account" : "Sign in"} <ArrowRight size={16} /></button>
        </form>
        <div className="auth-switch">{mode === "signup" ? "Already have an account?" : "New to Lumen Forms?"} <button onClick={() => setMode(mode === "signup" ? "signin" : "signup")}>{mode === "signup" ? "Sign in" : "Create account"}</button></div>
        <div className="auth-foot">✦ A Grand Lumen experience</div>
      </div>
    </main>
  );
}

function FormList({ forms, openForm, emptyAction }) {
  if (!forms.length) return <div className="empty-state compact-empty"><div className="empty-icon"><FileText size={24} /></div><h3>No forms here yet</h3><p>Create a form from scratch or choose a template to get started.</p><button className="secondary-button" onClick={emptyAction}><Plus size={15} /> Create a form</button></div>;
  return <div className="forms-table">{forms.map(form => <button className="form-row" key={form.id} onClick={() => openForm(form)}><div className="form-file-icon"><FileText size={19} /></div><div className="form-row-title"><strong>{form.title}</strong><small>Updated {form.updated}</small></div><span className={`status-pill ${form.status === "Published" ? "published" : ""}`}>{form.status}</span><span className="response-count"><Users size={15} /> {form.responses} responses</span><ArrowRight className="row-arrow" size={17} /></button>)}</div>;
}

export default App;

function PreviewForm({ form, onClose }) {
  const [values, setValues] = useState({});
  const setValue = (id, value) => setValues(current => ({ ...current, [id]: value }));
  return <div className="preview-overlay"><header><button className="back-link" onClick={onClose}><X size={17} /> Close preview</button><span>INTERACTIVE PREVIEW</span><div /></header><div className="preview-page"><div className="preview-brand"><img className="brand-mark" src={`${import.meta.env.BASE_URL}grand-lumen-icon.svg?v=grand-lumen-original`} alt="Grand Lumen" /> LUMEN FORMS</div><form className="preview-form" style={{ "--form-accent": form.theme?.accent || "#657bb5" }} onSubmit={event => event.preventDefault()}>{(form.theme?.organizationName || form.theme?.organizationLogo) && <div className="preview-organization">{form.theme?.organizationLogo && <img src={form.theme.organizationLogo} alt="Organization logo" />}{form.theme?.organizationName && <strong>{form.theme.organizationName}</strong>}</div>}<div className="preview-cover" /><h1>{form.title}</h1><p>{form.description}</p>{form.questions.map(question => <div className="preview-question" key={question.id}><label>{question.title}{question.required && <b> *</b>}</label>{question.type === "choice" && (question.options || []).map(option => <label className="preview-option" key={option}><input type="radio" name={String(question.id)} checked={values[question.id] === option} required={question.required} onChange={() => setValue(question.id, option)} />{option}</label>)}{question.type === "checkbox" && (question.options || []).map(option => <label className="preview-option" key={option}><input type="checkbox" checked={(values[question.id] || []).includes(option)} onChange={event => setValue(question.id, event.target.checked ? [...(values[question.id] || []), option] : (values[question.id] || []).filter(item => item !== option))} />{option}</label>)}{question.type === "dropdown" && <select value={values[question.id] || ""} required={question.required} onChange={event => setValue(question.id, event.target.value)}><option value="">Choose an option</option>{(question.options || []).map(option => <option key={option} value={option}>{option}</option>)}</select>}{question.type === "rating" && <div className="rating-options">{[1,2,3,4,5].map(value => <button type="button" key={value} className={values[question.id] === value ? "rating-selected" : ""} onClick={() => setValue(question.id, value)}>{value}</button>)}</div>}{question.type === "file" && <div className="preview-answer">File upload is available on the published form.</div>}{question.type === "long" && <textarea className="public-long-answer" value={values[question.id] || ""} required={question.required} placeholder={question.placeholder || "Write your response..."} onChange={event => setValue(question.id, event.target.value)} />}{["short", "email", "number", "date"].includes(question.type) && <input type={question.type === "short" ? "text" : question.type} value={values[question.id] || ""} required={question.required} placeholder={question.placeholder || "Type your answer"} onChange={event => setValue(question.id, event.target.value)} />}</div>)}<button className="primary-button" type="submit">Test submit <ArrowRight size={15} /></button><small>Preview responses are temporary and are not submitted.</small></form></div></div>;
}
